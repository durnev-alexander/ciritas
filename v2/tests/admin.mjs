// Loopback only. Create our own temporary records, never overwrite editorial content.
import { chromium } from 'playwright-core'
import { readFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { load } from 'cheerio'
const base = 'http://127.0.0.1:18156'
const dir = '/admin-modern/'
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p))
if (!executablePath) throw Error('Set CHROME_PATH')
const browser = await chromium.launch({ headless: true, executablePath })
const errors = []
const tag = 'Стенд ' + randomUUID()
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 820 } })
await ctx.route('**/*', (route) =>
  new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
)
const p = await ctx.newPage()
p.setDefaultTimeout(6000)
p.on('pageerror', (e) => errors.push(e.message.slice(0, 80)))
p.on('response', (r) => {
  if (r.status() >= 400 && r.url() !== base + '/ed_files/Screen.png')
    errors.push([r.status(), new URL(r.url()).pathname])
})
const req = ctx.request
const go = async (path) => {
  const res = await p.goto(dir + path)
  assert.equal(res.status(), 200, path)
  await p.locator('.admin-page-head h1').waitFor()
}
const form = (kind) => p.locator('form:has(input[name=kind][value="' + kind + '"])')
async function fields(locator) {
  return locator.evaluate((el) =>
    Object.fromEntries([...new FormData(el)].filter(([, v]) => typeof v === 'string')),
  )
}
async function submit(path, data, status = 303, multipart = false) {
  const r = await req.post(dir + path, {
    [multipart ? 'multipart' : 'form']: data,
    headers: { origin: base },
    maxRedirects: 0,
  })
  assert.equal(
    r.status(),
    status,
    path + ' ' + data.kind + ' ' + (data.action || 'save') + ' returned ' + r.status(),
  )
  return r.headers().location
}
async function html(path) {
  const result = await req.get(path)
  assert.equal(result.status(), 200, path)
  return load(await result.text())
}
async function nav(button) {
  const [response] = await Promise.all([
    p.waitForResponse(
      (r) => r.request().isNavigationRequest() && r.request().method() === 'GET' && r.status() !== 302,
    ),
    button.click(),
  ])
  assert.equal(response.status(), 200)
  await response.finished()
  await p.waitForLoadState()
}
async function login(user) {
  await p.goto('/admin')
  assert.equal(p.url(), base + dir + 'login.php')
  await p.fill('[name=user]', user)
  await p.fill('[name=pass]', readFileSync('.local/' + user + '-password', 'utf8').trim())
  await nav(p.locator('.login-submit'))
  assert.equal(p.url(), base + dir + 'products.php')
  const session = (await ctx.cookies()).find((c) => c.name === 'ciritas_studio')
  assert.ok(
    session.httpOnly && session.secure && session.sameSite === 'Strict' && session.path === '/admin-modern',
  )
}
async function logout() {
  await nav(p.locator('.admin-nav-logout'))
  assert.equal(p.url(), base + dir + 'login.php')
  assert.equal((await req.get(dir + 'orders.php', { maxRedirects: 0 })).status(), 302)
}
async function catalog() {
  await go('product-edit.php')
  const empty = await fields(form('product'))
  await submit('product-edit.php', { ...empty, _csrf: '', name: tag }, 403)
  await p.fill('[name=name]', tag)
  await p.fill('[name=seoTitle]', tag)
  await p.fill('[name=seoDescription]', 'Описание ' + tag)
  await p
    .locator('.editor-surface')
    .first()
    .fill('Содержимое ' + tag)
  await p.locator('[name=active]').check()
  await p.locator('[name=seoIndexable]').check()
  await nav(form('product').locator('button.primary'))
  const id = new URL(p.url()).searchParams.get('id')
  assert.ok(Number(id) >= 10000)
  const edit = 'product-edit.php?id=' + id
  const assets = 'product-assets.php?id=' + id
  const path = '/product.php?id=' + id
  const canonical = 'https://www.ciritas.ru' + path
  try {
    const current = await fields(form('product'))
    const doc = await html(path)
    assert.equal(doc('title').text(), tag)
    assert.match(doc('.lead').text(), /Содержимое/)
    assert.equal(doc('meta[name=description]').attr('content'), 'Описание ' + tag)
    assert.equal(doc('link[rel=canonical]').attr('href'), canonical)
    assert.ok((await (await req.get('/sitemap.php')).text()).includes(canonical))
    await p.uncheck('[name=seoIndexable]')
    await nav(form('product').locator('button.primary'))
    await submit(edit, current, 409)
    assert.match((await html(path))('meta[name=robots]').attr('content'), /noindex/)
    assert.ok(!(await (await req.get('/sitemap.php')).text()).includes(canonical))
    console.log('SEO, canonical, noindex, sitemap, stale form OK')
    await go('products.php')
    const homeLink = 'a[href="' + path + '"]'
    const homeForm = await fields(form('home').filter({ has: p.locator('select') }))
    await submit('products.php', { ...homeForm, product_id: id })
    try {
      assert.ok((await html('/'))(homeLink).length)
    } finally {
      await go('products.php')
      const homeRow = p.locator('#home-products tbody tr').filter({ hasText: tag })
      const row = await fields(homeRow.locator('form').last())
      await submit('products.php', { ...row, action: 'delete' })
    }
    assert.equal((await html('/'))(homeLink).length, 0)
    await go(assets)
    const license = await fields(form('license'))
    await form('license').locator('[name=title]').fill(tag)
    await form('license').locator('[name=price]').fill('25.005')
    await form('license').locator('button.primary').click()
    await form('license').getByRole('alert').waitFor()
    assert.match(await form('license').getByRole('alert').innerText(), /копейки/)
    assert.equal(await form('license').locator('[name=title]').inputValue(), tag)
    await submit(assets, { ...license, title: tag, price: '25.005' }, 400)
    await form('license').locator('[name=price]').fill('25,05')
    await nav(form('license').locator('button.primary'))
    await submit('product-text-section-action.php', {
      ...(await fields(form('section'))),
      title: tag,
      content: '<p>Дополнение</p>',
    })
    const file = { name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('CIRITAS test') }
    await submit(assets, { ...(await fields(form('download'))), description: tag, upload: file }, 303, true)
    const image = {
      name: 'test.png',
      mimeType: 'image/png',
      buffer: readFileSync('public/favicon-16x16.png'),
    }
    await submit(assets, { ...(await fields(form('shot'))), title: tag, shot: image }, 303, true)
    const view = await html(path)
    assert.equal(JSON.parse(view('script[type="application/ld+json"]').text()).offers[0].price, '25.05')
    assert.match(view('#product-extra').text(), /Дополнение/)
    assert.ok((await (await req.get(view('.download-list a').attr('href'))).body()).equals(file.buffer))
    assert.ok((await (await req.get(view('.product-shot img').attr('src'))).body()).equals(image.buffer))
    await submit(assets, { ...license, title: tag, price: '30' })
    await go(assets)
    await submit(assets, { ...(await fields(form('license').nth(1))), action: 'up' })
    const offers = JSON.parse((await html(path))('script[type="application/ld+json"]').text()).offers
    assert.deepEqual(
      offers.map((l) => l.price),
      ['30.00', '25.05'],
    )
    await go(edit)
    const hidden = await fields(form('product'))
    await submit(edit, { ...hidden, action: 'delete' }, 409)
    delete hidden.active
    await submit(edit, hidden)
    for (const target of [
      path,
      view('.download-list a').attr('href'),
      view('.product-shot img').attr('src'),
    ])
      assert.equal((await req.get(target)).status(), 404)
    console.log('Resources, price, file bytes and section OK')
  } finally {
    await go(assets)
    for (const kind of ['license', 'shot', 'download', 'section']) {
      for (const el of await form(kind).all()) {
        const row = await fields(el)
        if (row.id && (row.title || row.description) === tag)
          await submit(kind === 'section' ? 'product-text-section-action.php' : assets, {
            ...row,
            action: 'delete',
          })
      }
    }
    await go(edit)
    const row = await fields(form('product'))
    assert.equal(row.name, tag)
    await submit(edit, { ...row, action: 'delete' })
    assert.equal((await req.get(path)).status(), 404)
  }
}
async function publications() {
  for (const [kind, path, list, publicUrl, inputs] of [
    [
      'news',
      'news-edit.php',
      'news.php',
      '/news.php',
      { title: tag, is_publish: 'on', news_date: '2031-01-15', full_descr: '<p>Проверка</p>' },
    ],
    [
      'faq',
      'faq-edit.php',
      'faq.php',
      '/support.php',
      { question: tag, active: 'on', answer: '<p>Проверка</p>' },
    ],
    ['page', 'page-edit.php', 'pages.php', '', { page_name: tag, content: tag }],
    ['group', 'group-edit.php', 'groups.php', '', { name: tag }],
  ]) {
    await go(path)
    const row = await fields(form(kind))
    if (kind === 'faq')
      inputs.category_id = await p.locator('[name=category_id] option').nth(1).getAttribute('value')
    await submit(path, { ...row, ...inputs })
    await go(list)
    const tr = p.locator('tr').filter({ hasText: tag })
    const link = await tr.locator('a[href*="-edit.php"]').getAttribute('href')
    await go(link)
    const remove = await fields(form(kind))
    assert.equal(remove.title || remove.question || remove.page_name || remove.name || remove.content, tag)
    try {
      if (publicUrl) assert.ok((await html(publicUrl))('body').text().includes(tag), kind)
      if (kind === 'news') assert.ok((await html('/'))('.home-news-list').text().includes(tag))
    } finally {
      await submit(link, { ...remove, action: 'delete' })
    }
    console.log(kind, 'OK')
  }
}
try {
  await login('admin')
  assert.ok((await p.locator('#productsTable tbody tr').count()) >= 8)
  await p.fill('#productSearch', 'СППР Выбор')
  await p.waitForFunction(
    () => document.querySelectorAll('#productsTable tbody tr:not([hidden])').length === 1,
  )
  await p.click('[data-theme-value=light]')
  await p.click('[data-font-size-value=large]')
  await go('products.php')
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'light')
  assert.equal(await p.locator('html').getAttribute('data-font-size'), 'large')
  await p.click('[data-font-size-value=normal]')
  await p.setViewportSize({ width: 390, height: 844 })
  for (const path of [
    'products',
    'groups',
    'orders',
    'news',
    'faq',
    'pages',
    'settings',
    'system-check',
    'product-edit.php?id=10',
    'product-assets.php?id=10',
    'group-edit.php?id=1',
  ]) {
    await go(path.includes('.') ? path : path + '.php')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
  }
  await p.setViewportSize({ width: 1366, height: 820 })
  await go('orders.php')
  const orders = await p
    .locator('#orderList tbody a')
    .evaluateAll((links) => links.map((l) => l.getAttribute('href')))
  assert.ok(orders.length)
  let snapshots = 0,
    legacy = 0,
    notes = 0
  for (const link of orders) {
    const doc = await html(dir + link)
    assert.equal(doc('input[value=note]').length, 1)
    if (!notes && !doc('input[name=rev]').val()) {
      await go(link)
      const original = await fields(form('note'))
      assert.equal(original.rev, '')
      await submit(link, { ...original, status: tag, processed: 'on' })
      await go(link)
      const updated = await fields(form('note'))
      assert.equal(updated.status, tag)
      await submit(link, { ...original, rev: updated.rev })
      const after = await html(dir + link)
      assert.equal(after('.admin-content table').text(), doc('.admin-content table').text())
      assert.equal(after('input[name=rev]').val(), '')
      notes++
    }
    if (doc('.admin-content').text().includes('Исторический заказ')) legacy++
    else if (doc('th').filter((_, el) => doc(el).text() === 'Лицензия').length) snapshots++
  }
  assert.equal(snapshots + legacy, orders.length)
  console.log('Admin screens OK. Orders:', snapshots, legacy, 'note checks', notes)
  await catalog()
  await publications()
  await logout()
  await login('editor')
  for (const path of ['orders.php', 'order-view.php?id=1', 'settings.php', 'system-check.php'])
    assert.equal((await req.get(dir + path)).status(), 403)
  await go('product-edit.php?id=10')
  assert.equal(await p.locator('.admin-content button[value=delete]').count(), 0)
  await submit('product-edit.php?id=10', { ...(await fields(form('product'))), action: 'delete' }, 403)
  await logout()
  assert.deepEqual(errors, [[400, dir + 'product-assets.php']])
  console.log('Admin Chrome OK. Roles, CSRF, session, logout, filters, appearance')
} finally {
  await browser.close()
}
