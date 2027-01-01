import { writeFileSync } from 'node:fs'
import { readLab, target } from './lab.mjs'
import { migrate } from './run.mjs'

let db
try {
  const frame = readLab()
  db = await target()
  const result = await migrate(db, frame)
  const { tables, digest, ...summary } = result
  writeFileSync(
    new URL('../.local/migration-report.json', import.meta.url),
    JSON.stringify(result, null, 2),
    { mode: 0o600 },
  )
  console.log('CIRITAS MIGRATION OK', Object.keys(tables).length, 'tables', digest.slice(0, 12))
  console.table(
    Object.entries(tables).map(([name, { rows, fields, nulls, empty }]) => ({
      name,
      rows,
      fields,
      nulls,
      empty,
    })),
  )
  console.log(JSON.stringify(summary))
  if (Object.keys(result.anomalies).length) console.warn('Review required. Check the local report.')
} catch (error) {
  // A server error may include personal data in its detail. Only print the SQLSTATE.
  console.error('Migration stopped:', error.code || error.message)
  process.exitCode = 1
} finally {
  await db?.end()
}
