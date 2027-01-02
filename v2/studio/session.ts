import { previewDatabase, previewOrigin, remotePreview } from '../lib/preview'
import { readFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { matches, passwordRecord } from './password.mjs'
import type { PoolClient } from 'pg'
import { Pool } from 'pg'
import { NextRequest, NextResponse } from 'next/server'
import { mutate, FormError } from './write'

const pools = globalThis as typeof globalThis & { studio_admin?: Pool; studio_history?: Pool }
export function connection(user: 'studio_admin' | 'studio_history' = 'studio_admin') {
  return (pools[user] ??= new Pool({
    ...previewDatabase,
    user,
    password: readFileSync('.local/' + user, 'utf8').trim(),
    database: user === 'studio_admin' ? 'ciritas_studio' : 'ciritas_migration_lab',
    max: 4,
    statement_timeout: 5000,
    connectionTimeoutMillis: 4000,
  }))
}
export type Session = { login: string; role: 'admin' | 'editor'; csrf: string; mustChange: boolean }
export const cookie = 'ciritas_studio'
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const random = () => randomBytes(32).toString('hex')
const options = { httpOnly: true, sameSite: 'strict' as const, path: '/admin-modern', secure: true }
const root = previewOrigin + '/admin-modern/'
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
export async function identify(
  value?: string,
  db: Pool | PoolClient = connection(),
): Promise<Session | null> {
  if (!value || !/^[a-f0-9]{64}$/.test(value)) return null
  const {
    rows: [row],
  } = await db.query(
    `select login,role,must_change from studio.sessions join studio.users using(login)
  where digest=$1 and expires>now() and enabled`,
    [hash(value)],
  )
  return row
    ? { login: row.login, role: row.role, mustChange: row.must_change, csrf: hash('action:' + value) }
    : null
}
async function throttled(db: Pool | PoolClient) {
  const attempts = await db.query("select count(*) from studio.failures where at>now()-interval '5 minutes'")
  return Number(attempts.rows[0].count) >= 10
}

function ownerProof(value?: string) {
  return (
    !!value &&
    /^[a-f0-9]{64}$/.test(value) &&
    hash(value) === readFileSync('.local/bootstrap.sha256', 'utf8').trim()
  )
}

async function signIn(form: FormData, old: string, proof?: string) {
  const account = String(form.get('user') || '').trim()
  const password = String(form.get('pass') || '')
  const db = connection()
  if (await throttled(db)) return go('login.php?error=slow')
  if (account.length > 80 || account.includes('\0') || password.length > 256)
    return go('login.php?error=auth')
  const {
    rows: [row],
  } = await db.query('select salt,verifier,must_change,role from studio.users where login=$1 and enabled', [
    account,
  ])
  if (remotePreview && row?.must_change && !ownerProof(proof)) return go('login.php?error=start')
  if (!(await matches(password, row))) {
    await db.query('insert into studio.failures default values')
    return go('login.php?error=auth')
  }
  const token = random()
  const initial = row.role === 'admin' && account === 'admin' && password === 'admin'
  if (remotePreview && initial && !ownerProof(proof)) return go('login.php?error=start')
  const client = await db.connect()
  try {
    await client.query('begin')
    // Serialize issuance with a simultaneous rename or password change.
    const locked = await client.query(
      'select 1 from studio.users where login=$1 and verifier=$2 and enabled for update',
      [account, row.verifier],
    )
    if (!locked.rowCount) {
      await client.query('rollback')
      return go('login.php?error=auth')
    }
    if (initial && !row.must_change)
      await client.query('update studio.users set must_change=true where login=$1', [account])
    await client.query('delete from studio.sessions where expires<=now() or digest=$1', [hash(old)])
    await client.query("delete from studio.failures where at<now()-interval '5 minutes'")
    await client.query(
      "insert into studio.sessions(digest,login,expires) values($1,$2,now()+interval '4 hours')",
      [hash(token), account],
    )
    await client.query("insert into studio.audit(actor,action,entity) values($1,'login','session')", [
      account,
    ])
    await client.query('commit')
  } catch (e) {
    await client.query('rollback')
    throw e
  } finally {
    client.release()
  }
  const res = go(initial || row.must_change ? 'settings.php' : 'index.php')
  res.cookies.set(cookie, token, options)
  res.cookies.delete({ name: 'studio_login', path: '/admin-modern' })
  return res
}

async function changeAccount(db: PoolClient, session: Session, form: FormData) {
  if (session.role !== 'admin') throw new FormError('Доступ ограничен', 403)
  const login = String(form.get('login') || '').trim()
  const current = String(form.get('current_password') || '')
  const password = String(form.get('new_password') || '')
  if (!/^[\p{L}\p{N}._@+-]{1,80}$/u.test(login) || login.toLowerCase() === 'admin')
    throw new FormError('Укажите другое имя входа. Допустимы буквы, цифры и знаки . _ @ + -')
  if (session.mustChange && login.toLowerCase() === session.login.toLowerCase())
    throw new FormError('При первом входе нужно изменить имя администратора.')
  if (password !== form.get('confirm_password')) throw new FormError('Пароли не совпадают.')
  if (session.mustChange || password) {
    if (password.trim().length < 12 || password.length > 256)
      throw new FormError('Введите новый пароль длиной от 12 до 256 символов.')
    if (password === current || password.toLowerCase() === login.toLowerCase())
      throw new FormError('Новый пароль должен отличаться от текущего пароля и имени входа.')
  } else if (login === session.login) throw new FormError('Измените имя или укажите новый пароль.')
  if (await throttled(db)) throw new FormError('Слишком много попыток. Повторите через 5 минут.', 429)
  const {
    rows: [row],
  } = await db.query(
    "select salt, verifier from studio.users where login=$1 and role='admin' and enabled for update",
    [session.login],
  )
  if (!row || current.length > 256 || !(await matches(current, row))) {
    // Commit the failed attempt without modifying the account.
    await db.query('insert into studio.failures default values')
    return false
  }
  const { salt, verifier } = password ? await passwordRecord(password) : row
  await db.query('delete from studio.sessions where login=$1', [session.login])
  await db.query('update studio.users set login=$2,salt=$3,verifier=$4,must_change=false where login=$1', [
    session.login,
    login,
    salt,
    verifier,
  ])
  await db.query("insert into studio.audit(actor,action,entity) values($1,'credentials_changed','account')", [
    session.login,
  ])
  return true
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
  if (session?.mustChange && screen !== 'settings.php' && screen !== 'logout.php') {
    if (req.method === 'POST') return error('Сначала измените имя и пароль администратора.', 403)
    return go('settings.php', 302)
  }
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
    if (remotePreview && login && req.nextUrl.searchParams.get('start') === '1') {
      if (
        Number(req.headers.get('content-length') ?? Infinity) > 256 ||
        !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')
      )
        return error('Запрос отклонён', 403)
      const proof = new URLSearchParams(await req.text()).get('proof') || ''
      const response = go('login.php')
      if (
        ownerProof(proof) &&
        (
          await connection().query(
            "select 1 from studio.users where must_change and role='admin' and enabled",
          )
        ).rowCount
      )
        response.cookies.set('studio_setup', proof, { ...options, maxAge: 900 })
      return response
    }
    if (req.headers.get('origin') !== previewOrigin) return error('Запрос отклонён', 403)
    const size = Number(req.headers.get('content-length') ?? Infinity)
    if (size > (login || session?.mustChange ? 8192 : 9 * 1024 * 1024))
      return error('Превышен размер формы', 413)
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return error('Не удалось прочитать форму', 400)
    }
    const csrf = login ? req.cookies.get('studio_login')?.value : session?.csrf
    if (!csrf || form.get('_csrf') !== csrf) return error('Обновите страницу и повторите действие', 403)
    if (login) return signIn(form, old, req.cookies.get('studio_setup')?.value)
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
      const live = await identify(old, client)
      if (!live) throw new FormError('Сеанс завершён. Войдите повторно.', 401)
      const account = screen === 'settings.php' && form.get('kind') === 'account'
      if (live.mustChange && !account)
        throw new FormError('Сначала измените имя и пароль администратора.', 403)
      if (account) {
        const changed = await changeAccount(client, live, form)
        await client.query('commit')
        if (!changed) return error('Текущий пароль неверен.', 403)
        const next = '/admin-modern/login.php?changed=1'
        const response =
          req.headers.get('accept') === 'application/json'
            ? NextResponse.json({ next }, { headers: { 'Cache-Control': 'no-store' } })
            : go('login.php?changed=1')
        response.cookies.set(cookie, '', { ...options, maxAge: 0 })
        response.cookies.set('studio_setup', '', { ...options, maxAge: 0 })
        return response
      }
      const revisions: Record<string, string> = {}
      const dest = await mutate(client, live, screen, form, req.nextUrl.searchParams, revisions)
      await client.query('commit')
      const target = new URL(dest, root)
      target.searchParams.set('saved', '1')
      if (req.headers.get('accept') === 'application/json')
        return NextResponse.json(
          { next: target.pathname + target.search + target.hash, revisions },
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
