import { previewOrigin, remotePreview } from './preview'
import { NextRequest, NextResponse } from 'next/server'
import { createHash, randomBytes } from 'node:crypto'
import { db, idOf } from '@/lib/db'

const cookie = 'ciritas_preview_cart'
const token = (key: string) =>
  createHash('sha256')
    .update('csrf:' + key)
    .digest('hex')
function current(req: NextRequest) {
  const value = req.cookies.get(cookie)?.value
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null
}
async function summary(key: string) {
  const { rows } = await db().query(
    'select l.id as license_id,c.id as item_id,c.quantity as amount from preview_cart c join licenses l on l.id=c.license_id join products p on p.id=l.product_id where p.order_allowed and cart_key=$1',
    [key],
  )
  const items = Object.fromEntries(rows.map(({ license_id, ...item }) => [license_id, item]))
  return NextResponse.json(
    { ok: true, csrf: token(key), items },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
export async function getCart(req: NextRequest) {
  const key = current(req)
  if (key) return summary(key)
  const created = randomBytes(32).toString('hex')
  const res = await summary(created)
  res.cookies.set(cookie, created, { httpOnly: true, secure: remotePreview, sameSite: 'lax', path: '/' })
  return res
}
export async function changeCart(req: NextRequest) {
  const key = current(req)
  const fail = (status: number) => NextResponse.json({ ok: false }, { status })
  if (!key || req.headers.get('origin') !== previewOrigin) return fail(403)
  if (!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return fail(415)
  if (Number(req.headers.get('content-length') ?? Infinity) > 2048) return fail(413)
  const body = new URLSearchParams(await req.text())
  if (body.get('_csrf') !== token(key)) return fail(403)
  const action = body.get('action')
  const amount = idOf(body.get('amount'))
  const item = idOf(body.get('item_id'))
  if (action !== 'remove' && (!amount || amount > 999)) return fail(400)
  let result
  if (action === 'add') {
    result = await db().query(
      `insert into preview_cart(cart_key,license_id,quantity)
      select $1,l.id,$3 from licenses l join products p on p.id=l.product_id
      where l.id=$2 and order_allowed on conflict(cart_key,license_id) do nothing`,
      [key, idOf(body.get('price_id')), amount],
    )
  } else if (action === 'update') {
    result = await db().query('update preview_cart set quantity=$3 where cart_key=$1 and id=$2', [
      key,
      item,
      amount,
    ])
  } else if (action === 'remove') {
    result = await db().query('delete from preview_cart where cart_key=$1 and id=$2', [key, item])
  } else return fail(400)
  return result.rowCount ? summary(key) : fail(409)
}
