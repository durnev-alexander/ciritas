import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'node:fs/promises'
import { getCart, changeCart } from './lib/cart-api'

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
  if (host !== '127.0.0.1:18156' && !publicHost) return new NextResponse(null, { status: 421 })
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
    const target = publicHost ? 'https://www.ciritas.ru' : 'http://127.0.0.1:18156'
    return NextResponse.redirect(target + (path === '/index.php' ? '/' : path) + url.search, 301)
  }
  if (path === '/cart.php' && request.method === 'POST') return changeCart(request)
  if (path === '/cart.php' && url.searchParams.get('ajax') === 'state' && request.method === 'GET')
    return getCart(request)
  if (path === '/support.php' && request.method === 'POST') return new NextResponse(null, { status: 405 })
  return NextResponse.next()
}
