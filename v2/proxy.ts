import { previewOrigin, previewHost, remotePreview } from './lib/preview'
import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'node:fs/promises'
import { getCart, changeCart } from './lib/cart-api'
import { panel } from './studio/session'
import { db } from './lib/db'

const files = new Set([
  '/licenseparams.html',
  '/installparams.html',
  '/registersoft.html',
  '/supportparams.html',
])
export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone()
  const path = url.pathname
  const host = request.headers.get('host')
  const www = host === 'www.ciritas.ru'
  const publicHost = www || host === 'ciritas.ru'
  const http = request.headers.get('x-forwarded-proto') === 'http'
  if (host !== previewHost && (remotePreview || !publicHost)) return new NextResponse(null, { status: 421 })
  if (path === '/admin' || path === '/admin/')
    return NextResponse.redirect(
      (publicHost ? 'https://www.ciritas.ru' : previewOrigin) + '/admin-modern/login.php' + url.search,
      302,
    )
  if (
    (path === '/admin-modern' || path.startsWith('/admin-modern/')) &&
    !path.startsWith('/admin-modern/assets/')
  ) {
    if (publicHost) return new NextResponse(null, { status: 404 })
    return panel(request, path.slice('/admin-modern/'.length) || 'index.php')
  }
  if (/^\/photos\/v2-[0-9a-f]{64}\.(jpg|png|gif)$/.test(path)) {
    const {
      rows: [file],
    } = await db().query('select mime,data from published_files where path=$1', [path])
    return file
      ? new NextResponse(new Uint8Array(file.data), {
          headers: { 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff' },
        })
      : new NextResponse(null, { status: 404 })
  }
  if (files.has(path) && (www || !publicHost)) {
    if (!['GET', 'HEAD'].includes(request.method)) return new NextResponse(null, { status: 405 })
    const name = '.local/legacy' + path
    try {
      const [content, type] = await Promise.all([
        readFile(name),
        readFile(name.replace('.html', '.type'), 'utf8'),
      ])
      return new NextResponse(request.method === 'HEAD' ? null : new Uint8Array(content), {
        headers: {
          'Content-Type': type.trim(),
          'Content-Length': String(content.length),
          'Content-Security-Policy': "sandbox; default-src 'none'",
        },
      })
    } catch {
      return new NextResponse(null, { status: 404 })
    }
  }
  if (path === '/index.php' || (publicHost && (!www || http))) {
    const target = publicHost ? 'https://www.ciritas.ru' : previewOrigin
    return NextResponse.redirect(target + (path === '/index.php' ? '/' : path) + url.search, 301)
  }
  if (path === '/cart.php' && request.method === 'POST') return changeCart(request)
  if (path === '/cart.php' && url.searchParams.get('ajax') === 'state' && request.method === 'GET')
    return getCart(request)
  if (path === '/support.php' && request.method === 'POST') return new NextResponse(null, { status: 405 })
  const headers = new Headers(request.headers)
  headers.delete('x-ciritas-panel')
  return NextResponse.next({ request: { headers } })
}
