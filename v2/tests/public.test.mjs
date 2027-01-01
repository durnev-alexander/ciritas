import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { readFileSync } from 'node:fs'
import { load } from 'cheerio'
import { extract } from '../scripts/extract.mjs'

const site = 'https://www.ciritas.ru'
const local = 'http://127.0.0.1:18156'
const pages = await extract()
const get = (path, options) => fetch(local + path, { redirect: 'manual', ...options })
const clean = (s) => s.replace(/\s+/g, ' ').trim()
const href = (s) => new URL(s, site).href
const values = (set, read) => set.toArray().map((el, i) => read(set.eq(i)))
const ref = (path) =>
  load(
    readFileSync(
      '.local/reference/' +
        (path === '/' ? 'index' : path.slice(1).replace('.php?id=', '-').replace('.php', '')) +
        '.html',
    ),
  )
const ld = ($) => JSON.parse($('script[type="application/ld+json"]').text() || 'null')
const fileIds = new Set()
// Stable public identities. A new snapshot alone cannot authorize a changed URL.
const downloads = {
  5: [23, 100, 101, 102, 103, 104, 106],
  6: [82, 93, 26, 25, 111, 112],
  10: [42, 43, 45, 109, 107, 108],
  12: [89, 55, 97, 54],
  13: [61, 59, 62, 60],
  15: [64, 65, 99, 98, 110],
  27: [80, 81, 79],
  28: [90],
}
for (const { path } of pages) {
  test('SSR ' + path, async () => {
    const original = ref(path)
    const response = await get(path)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('x-robots-tag'), /noindex/)
    const $ = load(await response.text())
    assert.equal($('head title').text(), original('title').text())
    assert.equal(
      $('head meta[name=description]').attr('content'),
      original('meta[name=description]').attr('content'),
    )
    assert.equal($('head meta[name=robots]').attr('content'), original('meta[name=robots]').attr('content'))
    assert.equal($('head link[rel=canonical]').attr('href'), site + path)
    assert.deepEqual(ld($), ld(original))
    for (const selector of [
      'h1',
      'h2',
      'h3',
      '.product-list-html',
      '.home-news-html',
      '.news-html',
      '.product-html',
      '.product-shot-title',
      '.license-row strong',
      '.license-row .muted',
      '.faq-question-toggle',
      '.faq-answer',
      '.contacts-section-card .public-page-html',
    ]) {
      const texts = (reader) => values(reader(selector), (n) => clean(n.text()))
      const a = texts(original),
        b = texts($)
      assert.equal(b.length, a.length, selector)
      for (let i = 0; i < a.length; i++) assert.ok(a[i] === b[i], selector + ' #' + i)
    }
    for (const selector of [
      '.product-more',
      '.product-section-nav a',
      '.product-shot',
      '.download-list a',
    ]) {
      const links = (reader) => values(reader(selector), (el) => href(el.attr('href')))
      assert.deepEqual(links($), links(original))
    }
    for (const link of values($('.download-list a'), (el) => el.attr('href'))) fileIds.add(link)
    if (path.startsWith('/product.php?')) {
      const id = new URL(path, site).searchParams.get('id')
      assert.deepEqual(
        values($('.download-list a'), (el) => el.attr('href')),
        downloads[id].map((file) => '/download.php?id=' + file),
      )
    }
    for (const anchor of values($('.product-section-nav a'), (el) => el.attr('href')))
      assert.equal($(anchor).length, 1)
    const images = (reader) => values(reader('main img'), (el) => new URL(el.attr('src'), site).pathname)
    assert.deepEqual(images($), images(original))
    assert.equal($('script[src*="yandex"]').length, 0)
  })
}

test('Sitemaps, robots and old download links', async () => {
  const xml = load(await (await get('/sitemap.php')).text(), { xmlMode: true })
  assert.deepEqual(values(xml('loc'), (n) => n.text()).sort(), pages.map((p) => site + p.path).sort())
  assert.match(await (await get('/sitemap.xml')).text(), /https:\/\/www\.ciritas\.ru\/sitemap\.php/)
  assert.equal((await get('/robots.txt')).status, 200)
  assert.equal(fileIds.size, 36)
  for (const path of fileIds) assert.equal((await get(path, { method: 'HEAD' })).status, 200)
  const sample = await get('/download.php?id=42')
  assert.match(sample.headers.get('content-disposition'), /^attachment;/)
  assert.match(await sample.text(), /Sample only. Download 42/)
  assert.equal((await get('/download.php?id=0')).status, 404)
})
test('Query strings and genuine 404 responses', async () => {
  const res = await get('/product.php?id=10&utm_source=test')
  assert.equal(res.status, 200)
  assert.equal(load(await res.text())('link[rel=canonical]').attr('href'), site + '/product.php?id=10')
  for (const path of ['/product.php', '/product.php?id=26', '/product.php?id=9876543', '/not-found.php']) {
    assert.equal((await get(path)).status, 404, path)
  }
  const result = load(await (await get('/products.php?q=' + encodeURIComponent('вЫбОр'))).text())
  assert.ok(result('.product-more[href="/product.php?id=10"]').length)
})
// Exercise the production Host rules through a loopback TCP connection only.
function localHTTP(path, proto = 'http', method = 'HEAD') {
  return new Promise((resolve, reject) => {
    request(
      {
        host: '127.0.0.1',
        port: 18156,
        path,
        method,
        headers: { host: 'www.ciritas.ru', 'x-forwarded-proto': proto },
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            version: res.httpVersion,
            body: Buffer.concat(chunks),
          }),
        )
      },
    )
      .on('error', reject)
      .end()
  })
}
test('Legacy redirects preserve query parameters', async () => {
  for (const path of ['/index.php', '/index.php?ref=one&ref=two', '/support.php', '/product.php?id=12']) {
    const res = await localHTTP(path, path.startsWith('/index') ? 'https' : 'http')
    assert.equal(res.status, 301)
    assert.equal(res.headers.location, site + path.replace('/index.php', '/'))
  }
})
for (const name of ['installparams', 'licenseparams', 'registersoft', 'supportparams']) {
  test('Legacy HTTP/1.1 ' + name, async () => {
    const path = '/' + name + '.html'
    for (const method of ['HEAD', 'GET']) {
      const res = await localHTTP(path, 'http', method)
      assert.equal(res.status, 200)
      assert.equal(res.version, '1.1')
      assert.equal(
        res.headers['content-type'],
        readFileSync('.local/legacy/' + name + '.type', 'utf8').trim(),
      )
      assert.ok(res.body.equals(method === 'GET' ? readFileSync('.local/legacy' + path) : Buffer.alloc(0)))
    }
  })
}
test('Cart sessions persist locally and are isolated', async () => {
  async function session() {
    const response = await get('/cart.php?ajax=state')
    const cookie = response.headers.get('set-cookie')
    assert.ok(cookie?.includes('HttpOnly'))
    const { csrf } = await response.json()
    const headers = { cookie: cookie.split(';')[0], origin: local }
    return {
      read: async () => (await get('/cart.php?ajax=state', { headers })).json(),
      write: (params) =>
        get('/cart.php', {
          method: 'POST',
          headers,
          body: new URLSearchParams({ _csrf: csrf, ...params }),
        }),
    }
  }
  const a = await session(),
    b = await session()
  const price_id = pages.find((p) => p.product?.id === 10).product.licenses[0].id
  const add = { action: 'add', price_id, amount: 2 }
  assert.equal((await a.write({ ...add, _csrf: '' })).status, 403)
  assert.equal((await a.write({ ...add, amount: 1000 })).status, 400)
  assert.equal((await a.write(add)).status, 200)
  const { item_id, amount } = (await a.read()).items[price_id]
  assert.equal(amount, 2)
  assert.deepEqual((await b.read()).items, {})
  const remove = { action: 'remove', item_id }
  assert.equal((await b.write(remove)).status, 409)
  assert.equal((await a.write({ action: 'update', item_id, amount: 3 })).status, 200)
  assert.equal((await a.read()).items[price_id].amount, 3)
  assert.equal((await a.write(remove)).status, 200)
  assert.deepEqual((await a.read()).items, {})
})
