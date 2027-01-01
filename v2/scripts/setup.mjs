import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { extract } from './extract.mjs'

const snapshot = await extract()
const local = {
  host: '127.0.0.1',
  port: 18157,
  user: 'preview_owner',
  password: readFileSync('.local/pg-password', 'utf8').trim(),
}
const passwordFile = '.local/web-password'
if (!existsSync(passwordFile))
  writeFileSync(passwordFile, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
const password = readFileSync(passwordFile, 'utf8').trim()
if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Invalid local credential')
const admin = new pg.Client({ ...local, database: 'postgres' })
await admin.connect()
try {
  if (!(await admin.query("select 1 from pg_roles where rolname='preview_web'")).rowCount) {
    await admin.query(`create role preview_web login password '${password}' connection limit 12`)
  }
  if (!(await admin.query("select 1 from pg_database where datname='ciritas_preview'")).rowCount) {
    await admin.query('create database ciritas_preview')
  }
} finally {
  await admin.end()
}

const db = new pg.Client({ ...local, database: 'ciritas_preview' })
await db.connect()
try {
  await db.query('begin')
  await db.query(await import('node:fs/promises').then((fs) => fs.readFile('sql/preview.sql', 'utf8')))
  for (const page of snapshot) {
    const { path, title, description, indexable, content, product } = page
    await db.query(
      `insert into pages values($1,$2,$3,$4,$5)
      on conflict(path) do update set title=excluded.title, description=excluded.description,
      indexable=excluded.indexable, content=excluded.content`,
      [path, title, description, indexable, content],
    )
    if (!product) continue
    const { id, name, summary, position, homePosition, allow, licenses, downloads } = product
    await db.query(
      `insert into products values($1,$2,$3,$4,$5,$6,$7)
      on conflict(id) do update set name=excluded.name, summary=excluded.summary,
      position=excluded.position, home_position=excluded.home_position, order_allowed=excluded.order_allowed`,
      [id, path, name, summary, position, homePosition, allow],
    )
    for (const [i, l] of licenses.entries()) {
      await db.query(
        `insert into licenses values($1,$2,$3,$4,$5)
        on conflict(id) do update set label=excluded.label,rub=excluded.rub,position=excluded.position`,
        [l.id, id, l.label, l.price, i],
      )
    }
    for (const [i, d] of downloads.entries()) {
      await db.query(
        `insert into downloads(id,product_id,label,reported,position) values($1,$2,$3,$4,$5)
        on conflict(id) do update set label=excluded.label,reported=excluded.reported,position=excluded.position`,
        [d.id, id, d.label, d.count, i],
      )
    }
  }
  const counts = (
    await db.query(`select (select count(*) from pages) pages,(select count(*) from products) products,
    (select count(*) from licenses) licenses,(select count(*) from downloads) downloads`)
  ).rows[0]
  if (
    Number(counts.pages) !== snapshot.length ||
    Number(counts.products) !== 8 ||
    Number(counts.licenses) !== 28 ||
    Number(counts.downloads) !== 36
  )
    throw Error('Reference changed. Review source identities before import.')
  await db.query('commit')
  console.log('Reference ready', counts)
} catch (error) {
  await db.query('rollback')
  throw error
} finally {
  await db.end()
}
