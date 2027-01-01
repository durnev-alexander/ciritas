import { readFileSync } from 'node:fs'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Pool } from 'pg'
import { NextRequest, NextResponse } from 'next/server'
import { mutate, FormError } from './write'

const pools = globalThis as typeof globalThis & { studio_admin?: Pool; studio_history?: Pool }
export function connection(user: 'studio_admin' | 'studio_history' = 'studio_admin') {
  return (pools[user] ??= new Pool({
    host: '127.0.0.1',
    port: 18157,
    user,
    password: readFileSync('.local/' + user, 'utf8').trim(),
    database: user === 'studio_admin' ? 'ciritas_studio' : 'ciritas_migration_lab',
    max: 4,
    statement_timeout: 5000,
    connectionTimeoutMillis: 4000,
  }))
}
export type Session = { login: string; role: 'admin' | 'editor'; csrf: string }
export const cookie = 'ciritas_studio'
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const random = () => randomBytes(32).toString('hex')
const options = { httpOnly: true, sameSite: 'strict' as const, path: '/admin-modern', secure: true }
const root = 'http://127.0.0.1:18156/admin-modern/'
const go = (path: string, status = 303) => NextResponse.redirect(root + path, status)
export const routes = [
  'products',
  'product-edit',
  'product-assets',
  'groups',
  'group-edit',
  'orders',
  'order-view',
  'faq',
  'faq-edit',
  'news',
  'news-edit',
  'pages',
  'page-edit',
  'settings',
  'system-check',
  'logout',
  'login',
  'product-text-section-action',
  'home-products',
  'index',
]
export const restricted = ['orders.php', 'order-view.php', 'system-check.php', 'settings.php']
export async function identify(value?: string): Promise<Session | null> {
  if (!value || !/^[a-f0-9]{64}$/.test(value)) return null
  const {
    rows: [row],
  } = await connection().query(
    `select login,role from studio.sessions join studio.users using(login)
  where digest=$1 and expires>now() and enabled`,
    [hash(value)],
  )
  return row ? { login: row.login, role: row.role, csrf: hash('action:' + value) } : null
}
async function signIn(form: FormData, old: string) {
  const account = String(form.get('user') || '')
    .trim()
    .slice(0, 80)
  const password = String(form.get('pass') || '').slice(0, 256)
  const db = connection()
  const attempts = await db.query(
    "select count(*) from studio.failures where at>now()-interval '5 minutes'",
  )
  if (Number(attempts.rows[0].count) >= 10) return go('login.php?error=slow')
  const {
    rows: [row],
  } = await db.query('select salt,verifier from studio.users where login=$1 and enabled', [account])
  const derived = (await promisify(scrypt)(password, row?.salt || random(), 64)) as Buffer
  if (!row || !timingSafeEqual(derived, Buffer.from(row.verifier, 'hex'))) {
    await db.query('insert into studio.failures default values')
    return go('login.php?error=auth')
  }
  const token = random()
  await db.query('delete from studio.sessions where expires<=now() or digest=$1', [hash(old)])
  await db.query("delete from studio.failures where at<now()-interval '5 minutes'")
  await db.query(
    "insert into studio.sessions(digest,login,expires) values($1,$2,now()+interval '4 hours')",
    [hash(token), account],
  )
  await db.query("insert into studio.audit(actor,action,entity) values($1,'login','session')", [account])
  const res = go('index.php')
  res.cookies.set(cookie, token, options)
  res.cookies.delete({ name: 'studio_login', path: '/admin-modern' })
  return res
}
function error(message: string, status: number) {
  return new NextResponse(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
export async function panel(req: NextRequest, screen: string) {
  const login = screen === 'login.php'
  const photo = /^photos\/v2-[0-9a-f]{64}\.(png|jpg|gif)$/.test(screen)
  if (!photo && !routes.some((r) => r + '.php' === screen)) return error('Страница не найдена', 404)
  const old = req.cookies.get(cookie)?.value || ''
  const session = await identify(old)
  if (photo) {
    if (!session || !['GET', 'HEAD'].includes(req.method)) return error('Файл недоступен', 404)
    const {
      rows: [file],
    } = await connection().query(
      'select mime,data from media.objects where path=$1 and exists(select from catalog.screenshots where file_full_path=$1 or file_thumb_path=$1)',
      ['/' + screen],
    )
    if (!file) return error('Файл недоступен', 404)
    return new NextResponse(req.method === 'HEAD' ? null : new Uint8Array(file.data), {
      headers: {
        'Content-Type': file.mime,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }
  if (!login && !session)
    return req.method === 'POST'
      ? error('Сеанс завершён. Скопируйте изменения и войдите повторно.', 401)
      : go('login.php', 302)
  if (session?.role === 'editor' && restricted.includes(screen)) return error('Доступ ограничен', 403)
  if (req.method === 'POST') {
    if (req.headers.get('origin') !== 'http://127.0.0.1:18156') return error('Запрос отклонён', 403)
    const size = Number(req.headers.get('content-length') ?? Infinity)
    if (size > (login ? 4096 : 9 * 1024 * 1024)) return error('Превышен размер формы', 413)
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return error('Не удалось прочитать форму', 400)
    }
    const csrf = login ? req.cookies.get('studio_login')?.value : session?.csrf
    if (!csrf || form.get('_csrf') !== csrf) return error('Обновите страницу и повторите действие', 403)
    if (login) return signIn(form, old)
    if (!session) return error('Войдите повторно', 403)
    if (screen === 'logout.php') {
      await connection().query('delete from studio.sessions where digest=$1', [hash(old)])
      const res = go('login.php')
      res.cookies.set(cookie, '', { ...options, maxAge: 0 })
      return res
    }
    const client = await connection().connect()
    try {
      await client.query('begin')
      await client.query('select pg_advisory_xact_lock(2018156)')
      const dest = await mutate(client, session, screen, form, req.nextUrl.searchParams)
      await client.query('commit')
      const target = new URL(dest, root)
      target.searchParams.set('saved', '1')
      if (req.headers.get('accept') === 'application/json')
        return NextResponse.json(
          { next: target.pathname + target.search + target.hash },
          { headers: { 'Cache-Control': 'no-store' } },
        )
      return NextResponse.redirect(target, 303)
    } catch (e) {
      await client.query('rollback')
      if (e instanceof FormError) return error(e.message, e.status)
      if ((e as { code?: string }).code === '23505') return error('Такая запись уже существует', 409)
      if ((e as { code?: string }).code === '23503')
        return error('Запись используется. Сначала проверьте связанные записи.', 409)
      return error('Изменения не сохранены. Проверьте поля и повторите попытку.', 400)
    } finally {
      client.release()
    }
  }
  if (!['GET', 'HEAD'].includes(req.method)) return error('Метод недоступен', 405)
  if (screen === 'index.php' || (login && session)) return go('products.php', 302)
  if (screen === 'home-products.php') return go('products.php#home-products', 302)
  if (screen === 'product-text-section-action.php') return error('Требуется форма раздела', 405)
  const headers = new Headers(req.headers)
  headers.set('x-ciritas-panel', screen)
  const nonce = random()
  headers.set('x-login-form', nonce)
  const res = NextResponse.next({ request: { headers } })
  if (login) res.cookies.set('studio_login', nonce, { ...options, maxAge: 900 })
  res.headers.set('Cache-Control', 'private, no-store')
  return res
}
