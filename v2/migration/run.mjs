import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { install } from './schema.mjs'
import { project } from './project.mjs'
import { sources, requireMatch } from './contract.mjs'
import { primary, verify } from './verify.mjs'

export function verifierKey() {
  const path = new URL('../.local/migration-verifier', import.meta.url)
  if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
  const key = readFileSync(path)
  requireMatch(key.length === 32, 'Missing verifier key')
  return key
}

async function writeRows(db, table, rows) {
  if (!rows.length) return
  const keys = primary[table]
  const columns = Object.keys(rows[0])
  const changes = columns.filter((c) => !keys.includes(c))
  // A different value for archived data must fail verification, never rewrite history.
  const immutable =
    table.startsWith('migration.') ||
    table.startsWith('sales.order') ||
    table === 'sales.carts' ||
    table === 'sales.cart_parties' ||
    table === 'sales.cart_items'
  const conflict = immutable
    ? 'nothing'
    : 'update set ' + changes.map((c) => c + '=excluded.' + c).join(',')
  const sql = `insert into ${table} (${columns}) values (${columns.map((_, i) => '$' + (i + 1))})
             on conflict (${keys}) do ${conflict}`
  for (const row of rows)
    await db.query(
      sql,
      columns.map((c) => row[c]),
    )
}

async function syncIdentities(db, model) {
  for (const { table, key, auto, orderSource, name } of Object.values(sources)) {
    if (!auto || orderSource) continue
    const {
      rows: [r],
    } = await db.query(`select coalesce(max(${key}),0)+1 next from ${table}`)
    const floor = Math.max(1, Number(r.next), Number(model.metadata.tables[name].next))
    requireMatch(Number.isSafeInteger(floor), name + ' invalid next ID')
    const sequence = table + '_' + key + '_seq'
    const read = async () => {
      const {
        rows: [s],
      } = await db.query(`select last_value,is_called from ${sequence}`)
      return Number(s.last_value) + Number(s.is_called)
    }
    // RESTART participates in the transaction. setval would survive a rollback.
    if ((await read()) < floor)
      await db.query(`alter table ${table} alter column ${key} restart with ${floor}`)
    requireMatch((await read()) >= floor, name + ' allocation collision')
  }
}
export async function migrate(db, frame, { dryRun = false, inspect } = {}) {
  requireMatch(!inspect || dryRun, 'Inspection requires a rollback-only transaction')
  const key = verifierKey()
  const model = project(frame, key)
  const { digest, metadata, records, raw, issues } = model
  await db.query('begin')
  try {
    await db.query('select pg_advisory_xact_lock(1782101)')
    await db.query("set local time zone 'UTC'")
    await install(db)
    const {
      rows: [previousNumbers],
    } = await db.query('select * from sales.numbering where singleton for update')
    if (previousNumbers)
      for (const key of ['last_id', 'last_number', 'last_letter']) {
        requireMatch(
          model.numbering[key] >= Number(previousNumbers[key]),
          'Counter moved backwards: ' + key,
        )
      }
    // No implicit deletions. Stop before resolving references against a reduced source.
    const previous = await db.query('select distinct source_table,source_id from migration.raw_rows')
    for (const { source_table, source_id } of previous.rows) {
      requireMatch(
        model.tables[source_table]?.has(Number(source_id)),
        source_table + ' missing previously imported ID',
      )
    }
    await writeRows(db, 'migration.snapshots', [{ digest, metadata, source: 'ciritas_lab' }])
    await writeRows(
      db,
      'migration.raw_rows',
      raw.map((r) => ({ ...r, digest })),
    )
    await writeRows(db, 'migration.issues', issues)
    for (const [name, rows] of Object.entries(records)) await writeRows(db, name, rows)
    await db.query('set constraints all immediate')
    await syncIdentities(db, model)
    const sales = await verify(db, model, key)
    if (inspect) await inspect(db)
    await db.query(dryRun ? 'rollback' : 'commit')
    return { digest, tables: model.summary, sourceRows: raw.length, ...sales }
  } catch (error) {
    await db.query('rollback')
    throw error
  }
}
