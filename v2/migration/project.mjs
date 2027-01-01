import { sources, references, requireMatch } from './contract.mjs'
import { relations } from './schema.mjs'
import { decodeFrame } from './decode.mjs'
import { parseSale, counters } from './orders.mjs'

function group(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const list = groups.get(row[key]) || []
    list.push(row)
    groups.set(row[key], list)
  }
  return groups
}

export function project(frame, key) {
  const input = decodeFrame(frame, key)
  const { tables, metadata, digest } = input
  const records = Object.fromEntries([...relations.keys()].map((name) => [name, []]))
  records['sales.order_lines'] = []
  const issues = []
  const byCart = group(tables.cart_items.values(), 'CartID')
  const modernCarts = group(tables.csOrdersV15.values(), 'CartID')
  const archiveCarts = group(tables.cart.values(), 'IsOrdered')
  const sales = [...tables.csOrders.values(), ...tables.csOrdersV15.values()]
  const numbers = group(sales, 'OrderNumber')
  const closed = new Set()
  for (const source of Object.values(sources)) {
    const { name, table, fields, pk, orderSource } = source
    const refs = references(source)
    for (const row of tables[name].values()) {
      const id = row[pk]
      const problems = new Set()
      const issue = (reason) => problems.add(reason)
      const parts = {}
      const identity = orderSource ? { source: name, legacy_id: id } : { [source.key]: id }
      for (const f of fields) {
        const target = (parts[f.dest] ??= { ...identity })
        const time = f.type === 'timestamptz' || f.type === 'date'
        target[time ? f.column + '_epoch' : f.column] = row[f.src]
      }
      const core = parts[table]
      for (const { field, target, column } of refs) {
        const ref = row[field.src]
        const optional = (orderSource && field.src !== 'CartID') || name === 'cart'
        const linked =
          target.name === 'csSoftPrices' && row.ProductID
            ? tables.csSoftPrices.get(ref)?.SoftProductID === row.ProductID
            : target.name === 'csPriceItems'
              ? tables.csPriceItems.get(ref)?.PriceSectionID === 7
              : tables[target.name].has(ref)
        core[column] = ref !== 0 && linked ? ref : null
        if (core[column] === null && (!optional || ref !== 0)) issue('unresolved_' + field.src)
      }
      if (name === 'cart') {
        const ref = row.IsOrdered
        const archive = ref !== 0 && tables.csOrders.get(ref)
        const modern = modernCarts.has(id)
        const single = ref !== 0 && archiveCarts.get(ref).length === 1 && !tables.csOrdersV15.has(ref)
        if (modern || ref !== 0) {
          closed.add(id)
          if (!byCart.has(id)) issue('closed_empty')
        }
        if (ref !== 0) {
          if (modern || !single) issue('ambiguous_cart')
          if (!archive) issue('orphan_archive_reference')
          if (!archive && numbers.has(ref)) issue('number_only_reference')
          if (archive && archive.TotalSum !== row.TotalSum) issue('archive_cart_sum_differs')
        }
        // Do not infer a link from order number, customer details or current prices.
        core.archive_id = archive && single && !modern ? ref : null
        core.archive_source = core.archive_id === null ? null : 'csOrders'
      }
      if (orderSource) {
        if (row.OrderNumber <= 0) issue('nonpositive_number')
        if (numbers.get(row.OrderNumber).length > 1) issue('duplicate_number')
        if (tables.csOrders.has(id) && tables.csOrdersV15.has(id)) issue('overlapping_order_id')
        if (name === 'csOrders') {
          if (!archiveCarts.has(id)) issue('archive_without_cart')
          if ((archiveCarts.get(id)?.length ?? 0) > 1) issue('archive_multiple_carts')
          core.cart_id = null
          core.resolved_cart_id = null
        } else {
          requireMatch(modernCarts.get(row.CartID).length === 1, 'Cart reused by V15')
          const { lines, snapshot } = parseSale(row, tables, issue)
          if ((byCart.get(row.CartID)?.length ?? 0) !== lines.length) issue('cart_line_count_changed')
          Object.assign(parts['sales.order_snapshots'], snapshot)
          records['sales.order_lines'].push(...lines)
        }
      }
      for (const [dest, part] of Object.entries(parts)) records[dest].push(part)
      for (const reason of problems) issues.push({ digest, source_table: name, source_id: id, reason })
    }
  }
  const numbering = counters(tables, metadata)
  records['sales.numbering'] = [numbering]
  return { ...input, records, closed, issues, numbering }
}
