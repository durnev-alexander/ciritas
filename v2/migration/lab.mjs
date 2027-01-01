import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = fileURLToPath(new URL('../../', import.meta.url))
const database = 'ciritas_migration_lab'
export function readLab() {
  if (['DOCKER_HOST', 'LAB_ADMIN', 'LAB_DB'].some((k) => process.env[k]))
    throw Error('Unexpected lab override')
  const read = spawnSync(
    'docker',
    [
      '--context',
      'desktop-linux',
      'compose',
      '-p',
      'ciritas-v15',
      '--env-file',
      'lab/.env.lab',
      '-f',
      'lab/compose.yaml',
      '-f',
      'lab/compose.local.yaml',
      'exec',
      '-T',
      'web',
      'php',
    ],
    {
      cwd: root,
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 32 * 1024 * 1024,
      input: readFileSync(new URL('read-lab.php', import.meta.url)),
      encoding: 'utf8',
    },
  )
  if (read.status !== 0)
    throw Error(read.stderr?.match(/Lab snapshot rejected at step \d+/)?.[0] || 'Check ciritas-v15 health')
  try {
    return JSON.parse(read.stdout)
  } catch {
    throw Error('Unexpected source frame')
  }
}

async function connect(name) {
  const db = new pg.Client({
    host: '127.0.0.1',
    port: 18157,
    user: 'preview_owner',
    database: name,
    password: readFileSync(new URL('../.local/pg-password', import.meta.url), 'utf8').trim(),
    connectionTimeoutMillis: 4000,
    statement_timeout: 30000,
    lock_timeout: 5000,
  })
  await db.connect()
  return db
}
export async function target() {
  const admin = await connect('postgres')
  try {
    await admin.query('select pg_advisory_lock(2178157)')
    const found = await admin.query(
      'select pg_get_userbyid(datdba) as owner from pg_database where datname=$1',
      [database],
    )
    if (!found.rowCount) {
      await admin.query("create database ciritas_migration_lab template template0 encoding 'UTF8'")
      await admin.query('revoke all on database ciritas_migration_lab from public')
    } else if (found.rows[0].owner !== 'preview_owner') throw Error('Unexpected target owner')
  } finally {
    await admin.end()
  }
  const db = await connect(database)
  try {
    const check = await db.query(
      `select current_database()=$1 and current_user='preview_owner'
      and not has_database_privilege('preview_web',$1,'CONNECT') and
      current_setting('server_version_num')::int between 170000 and 179999 as ok`,
      [database],
    )
    if (!check.rows[0].ok) throw Error('Unexpected PostgreSQL target or access rights')
    return db
  } catch (e) {
    await db.end()
    throw e
  }
}
