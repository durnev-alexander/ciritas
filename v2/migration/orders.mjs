import { requireMatch } from './contract.mjs'
import { utf8 } from './decode.mjs'

function amount(value) {
  requireMatch(typeof value === 'string' && /^\d+\.\d{2}$/.test(value), 'Invalid snapshot amount')
  return BigInt(value.replace('.', ''))
}
function positive(id) {
  return Number.isSafeInteger(id) && id > 0
}
function exactKeys(item, list) {
  requireMatch(
    item && Object.keys(item).sort().join(',') === list.split(' ').sort().join(','),
    'Unknown snapshot format',
  )
}
export function parseSale(row, tables, issue) {
  let doc
  try {
    doc = JSON.parse(utf8.decode(row.OrderSnapshot))
  } catch {
    throw Error('Unreadable order snapshot')
  }
  exactKeys(doc, 'version zType Delivery DeliveryPrice items extra TotalSum')
  requireMatch(
    doc.version === 1 &&
      [0, 1].includes(doc.zType) &&
      [0, 1].includes(doc.Delivery) &&
      Array.isArray(doc.items) &&
      doc.items.length > 0,
    'Unknown snapshot version, flags or item list',
  )
  let total = amount(doc.DeliveryPrice)
  requireMatch(doc.Delivery === 1 || total === 0n, 'Unexpected shipping charge')
  const extra = doc.extra
  if (extra !== null) {
    exactKeys(extra, 'ID Name Price')
    requireMatch(positive(extra.ID) && typeof extra.Name === 'string', 'Invalid extra')
    total += amount(extra.Price)
  }
  const foundExtra = extra && tables.csPriceItems.get(extra.ID)?.PriceSectionID === 7
  if (extra && !foundExtra) issue('snapshot_extra_missing')
  const seen = new Set()
  const lines = doc.items.map((line, i) => {
    exactKeys(line, 'ID ProductID PriceID ProductName Title Amount Price LineTotal')
    requireMatch(
      [line.ID, line.ProductID, line.PriceID, line.Amount].every(positive) &&
        line.Amount <= 999 &&
        typeof line.ProductName === 'string' &&
        typeof line.Title === 'string' &&
        !seen.has(line.ID),
      'Invalid line identity or quantity',
    )
    seen.add(line.ID)
    const sum = amount(line.LineTotal)
    requireMatch(amount(line.Price) * BigInt(line.Amount) === sum, 'Line total mismatch')
    total += sum
    const item = tables.cart_items.get(line.ID)
    const linked =
      item?.CartID === row.CartID &&
      item.ProductID === line.ProductID &&
      item.PriceID === line.PriceID &&
      item.Amount === line.Amount
    const licensed = tables.csSoftPrices.get(line.PriceID)?.SoftProductID === line.ProductID
    const product = tables.csSoftProducts.has(line.ProductID)
    if (!linked) issue('snapshot_item_unlinked')
    if (!licensed || !product) issue('snapshot_catalog_unlinked')
    return {
      source: 'csOrdersV15',
      legacy_id: row.ID,
      position: i + 1,
      item_id: line.ID,
      product_id: line.ProductID,
      price_id: line.PriceID,
      product_name: line.ProductName,
      title: line.Title,
      quantity: line.Amount,
      unit_price: line.Price,
      line_total: line.LineTotal,
      resolved_item_id: linked ? line.ID : null,
      resolved_product_id: product ? line.ProductID : null,
      resolved_price_id: licensed ? line.PriceID : null,
    }
  })
  requireMatch(total === amount(doc.TotalSum) && total === amount(row.TotalSum), 'Order total mismatch')
  return {
    lines,
    snapshot: {
      document: doc,
      shipping: doc.DeliveryPrice,
      extra_id: extra?.ID ?? null,
      extra_name: extra?.Name ?? null,
      extra_price: extra?.Price ?? '0.00',
      resolved_extra_id: foundExtra ? extra.ID : null,
    },
  }
}

export function counters(tables, metadata) {
  const seq = tables.csOrderSequenceV15.get(1)
  requireMatch(tables.csOrderSequenceV15.size === 1 && seq, 'Missing sequence')
  const sales = [...tables.csOrders.values(), ...tables.csOrdersV15.values()]
  const max = (field, ...initial) =>
    sales.reduce((n, row) => Math.max(n, row[field]), Math.max(0, ...initial))
  const settings = (name) => {
    const rows = [...tables.csSettings.values()].filter((r) => r.Name === name)
    requireMatch(
      rows.length > 0 && rows.every((r) => /^\d+$/.test(r.Value) && Number.isSafeInteger(Number(r.Value))),
      'Unknown counter',
    )
    return Math.max(...rows.map((r) => Number(r.Value)))
  }
  return {
    singleton: true,
    last_id: max(
      'ID',
      seq.LastID,
      Number(metadata.tables.csOrders.next) - 1,
      Number(metadata.tables.csOrdersV15.next) - 1,
    ),
    last_number: max('OrderNumber', seq.LastNumber, settings('LastOrderNumber')),
    last_letter: settings('LastLetterNum'),
    writes_enabled: false,
  }
}
