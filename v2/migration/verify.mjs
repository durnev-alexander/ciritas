import { isDeepStrictEqual } from 'node:util'
import { sources, requireMatch } from './contract.mjs'
import { relations } from './schema.mjs'
import { cp1251, sha } from './decode.mjs'
import { createHmac } from 'node:crypto'

export const primary = {
  'sales.order_lines': ['source', 'legacy_id', 'position'],
  'sales.numbering': ['singleton'],
  'migration.issues': ['digest', 'source_table', 'source_id', 'reason'],
  'migration.raw_rows': ['digest', 'source_table', 'source_id'],
  'migration.snapshots': ['digest'],
  ...Object.fromEntries([...relations].map(([table, t]) => [table, t.keys])),
}
function equal(actual, expected) {
  if (typeof expected === 'number') return actual !== null && String(expected) === String(actual)
  return isDeepStrictEqual(actual, expected)
}
async function verifyRows(db, table, records, digest) {
  const filter = digest ? ' where digest=$1' : ''
  const { rows } = await db.query('select * from ' + table + filter, digest ? [digest] : [])
  requireMatch(rows.length === records.length, table + ' row count changed')
  const key = (row) => JSON.stringify(primary[table].map((c) => String(row[c])))
  const indexed = new Map(rows.map((row) => [key(row), row]))
  for (const expected of records) {
    const row = indexed.get(key(expected))
    requireMatch(row && indexed.delete(key(expected)), table + ' missing or duplicate identity')
    for (const [name, value] of Object.entries(expected)) {
      requireMatch(equal(row[name], value), table + '.' + name + ' failed readback')
    }
    if (table === 'migration.raw_rows') {
      const fields = sources[row.source_table].fields
      requireMatch(sha(fields.map((f) => [f.src, row.fields[f.src]])) === row.sha256, 'Raw row checksum')
    }
  }
  return rows
}

// Reconstruct the original field bytes independently from the typed PostgreSQL rows.
// The cart verifier is one-way, so compare it against the original in the restricted area.
function roundTrip(raw, loaded, key) {
  let fieldsChecked = 0
  const idx = new Map()
  for (const [table, rows] of Object.entries(loaded)) {
    if (!relations.has(table)) continue
    const keys = primary[table]
    idx.set(table, new Map(rows.map((row) => [keys.map((k) => row[k]).join('/'), row])))
  }
  for (const { source_table, source_id, fields } of raw) {
    const src = sources[source_table]
    const id = src.orderSource ? source_table + '/' + source_id : String(source_id)
    for (const f of src.fields) {
      const row = idx.get(f.dest).get(id)
      const value = row[f.column + (['date', 'timestamptz'].includes(f.type) ? '_epoch' : '')]
      const hex = fields[f.src]
      const label = source_table + '.' + f.src + ' reverse comparison'
      if (hex === null) requireMatch(value === null, label)
      else {
        const bytes = Buffer.from(hex, 'hex')
        if (f.src === 'Code')
          requireMatch(createHmac('sha256', key).update(bytes).digest().equals(value), label)
        else if (f.type === 'bytea') requireMatch(bytes.equals(value), label)
        else {
          const text = f.type === 'boolean' ? (value ? '1' : '0') : String(value)
          const recovered = f.charset?.startsWith('cp1251') ? cp1251(text) : Buffer.from(text)
          requireMatch(recovered.equals(bytes), label)
        }
      }
      fieldsChecked++
    }
  }
  return fieldsChecked
}

export async function verify(db, model, key) {
  const { records, digest, metadata, issues, closed, tables, raw } = model
  await verifyRows(db, 'migration.snapshots', [{ digest, metadata, source: 'ciritas_lab' }], digest)
  const audit = await verifyRows(
    db,
    'migration.raw_rows',
    raw.map((row) => ({ ...row, digest })),
    digest,
  )
  await verifyRows(db, 'migration.issues', issues, digest)
  const loaded = {}
  for (const [table, rows] of Object.entries(records)) loaded[table] = await verifyRows(db, table, rows)
  const fieldsChecked = roundTrip(audit, loaded, key)
  const states = await db.query('select legacy_id,is_closed,snapshot_order_id from sales.cart_state')
  const carts = new Map([...tables.csOrdersV15.values()].map((r) => [r.CartID, r.ID]))
  for (const c of states.rows) {
    const id = Number(c.legacy_id)
    requireMatch(
      closed.has(id) === c.is_closed && equal(c.snapshot_order_id, carts.get(id) ?? null),
      'Cart closure differs',
    )
  }
  const check = await db.query(`select count(*) bad from sales.history h
    left join lateral (select sum(line_total) subtotal,count(*) items from sales.order_lines l
        where (l.source,l.legacy_id)=(h.source,h.legacy_id)) x on true
    where (h.source='csOrdersV15' and (h.detail_status<>'snapshot' or x.items=0
      or x.subtotal+h.extra_price+h.shipping is distinct from h.total_sum))
       or (h.source='csOrders' and (h.detail_status<>'legacy_unverified' or x.items<>0))`)
  requireMatch(check.rows[0].bad === '0', 'History integrity failed')
  const { rows: orders } = await db.query(`select source,count(*) orders,sum(total_sum) total
    from sales.orders group by source order by source`)
  for (const name of ['csOrders', 'csOrdersV15']) {
    const total = [...tables[name].values()].reduce((s, r) => s + BigInt(r.TotalSum.replace('.', '')), 0n)
    const found = orders.find((r) => r.source === name)
    requireMatch(
      BigInt((found?.total ?? '0').replace('.', '')) === total &&
        Number(found?.orders ?? 0) === tables[name].size,
      'Sales differ',
    )
  }
  const {
    rows: [lines],
  } = await db.query(
    `select count(*) as lines,sum(quantity) units,sum(line_total) subtotal from sales.order_lines`,
  )
  const {
    rows: [fees],
  } = await db.query(`select sum(shipping) shipping,sum(extra_price) extras from sales.order_snapshots`)
  const {
    rows: [dates],
  } = await db.query(`select
    (select count(*) from sales.orders where extract(epoch from ordered_at) is distinct from nullif(ordered_at_epoch,0))+
    (select count(*) from sales.carts where extract(epoch from created_at) is distinct from nullif(created_at_epoch,0))+
    (select count(*) from content.news where published_on is distinct from
      date '1970-01-01'+floor(nullif(published_on_epoch,0)/86400.0)::integer) bad`)
  requireMatch(dates.bad === '0', 'Time conversion failed')
  const anomalies = {}
  for (const issue of issues) anomalies[issue.reason] = (anomalies[issue.reason] || 0) + 1
  return {
    fieldsChecked,
    orders,
    ...lines,
    ...fees,
    carts: states.rowCount,
    closed: closed.size,
    anomalies,
    nextId: model.numbering.last_id + 1,
    nextNumber: model.numbering.last_number + 1,
    nextLetter: model.numbering.last_letter + 1,
    writesEnabled: false,
  }
}
