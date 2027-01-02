// Loopback only. Create our own temporary records, never overwrite editorial content.
import { chromium } from 'playwright-core'
import { readFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import pg from 'pg'
import { passwordRecord } from '../studio/password.mjs'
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
const form = (kind) => p.locator('form:not(.activity-form):has(input[name=kind][value="' + kind + '"])')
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
async function login(
  user,
  password = readFileSync('.local/editor-password', 'utf8').trim(),
  target = 'products.php',
) {
  await p.goto('/admin')
  assert.equal(p.url(), base + dir + 'login.php')
  await p.fill('[name=user]', user)
  await p.fill('[name=pass]', password)
  await nav(p.locator('.login-submit'))
  assert.equal(p.url(), base + dir + target)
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
async function checkLayout() {
  for (const screen of [
    'products',
    'groups',
    'news',
    'orders',
    'faq',
    'product-assets.php?id=5',
    'settings',
    'news-edit',
  ]) {
    await go(screen.includes('.') ? screen : screen + '.php')
    const issues = await p.evaluate(() => {
      const all = (s) => Array.from(document.querySelectorAll(s))
      const box = (el) => el.getBoundingClientRect()
      const issues = []
      for (const count of all('.list-head .admin-products-summary')) {
        const comment = count.parentElement.querySelector('.help')
        if (
          !comment ||
          Math.abs(box(count).top - box(comment).top) > 2 ||
          box(comment).right > box(count).left
        )
          issues.push('count')
      }
      for (const row of all('.products-filter-row,.filter-row')) {
        const controls = [...row.children].map(box)
        if (
          box(row).top < box(row.previousElementSibling).bottom + 14 ||
          controls.some((c) => Math.abs(c.top - controls[0].top) > 4)
        )
          issues.push('toolbar')
      }
      for (const t of all('.table')) {
        const row = t.tBodies[0].rows[0]
        if (!row || !t.tHead) continue
        const headers = t.tHead.rows[0].cells
        for (const [i, cell] of [...row.cells].entries()) {
          if (box(headers[i]).x !== box(cell).x || box(headers[i]).width !== box(cell).width)
            issues.push('column ' + i)
        }
        const actions = row.querySelector('td:last-child .actions')
        if (
          actions &&
          Array.from(actions.children).some(
            (el) => box(el).height && Math.abs(box(el).top - box(actions).top) > 3,
          )
        )
          issues.push('actions')
      }
      for (const el of all('.admin-content input[type=checkbox]')) {
        if (box(el).width !== 38 || box(el).height !== 38 || getComputedStyle(el).appearance !== 'none')
          issues.push('checkbox')
      }
      for (const input of all('.settings-card input[name=value]')) {
        if (box(input.form.querySelector('button')).top - box(input).bottom < 19) issues.push('save gap')
      }
      return issues
    })
    assert.deepEqual(issues, [], screen)
  }
  const body = p.frameLocator('.tox-edit-area iframe').first().locator('body[contenteditable=true]')
  await body.fill('Текст до переключения темы')
  await p.keyboard.press('Control+Alt+p')
  await p.locator('.tox-dialog').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.tox-dialog').waitFor({ state: 'hidden' })
  await p.click('[data-theme-value=dark]')
  await p.waitForFunction(
    () =>
      window.tinymce.get().length === 2 &&
      window.tinymce.get().every((ed) => ed.initialized && ed.options.get('skin') === 'oxide-dark'),
  )
  assert.match(await body.innerText(), /переключения темы/)
  assert.match((await fields(form('news'))).short_descr, /переключения темы/)
  await p.click('[data-theme-value=light]')
  console.log('Admin table alignment, form spacing, checkboxes and editor theme OK')
}
async function catalog() {
  await go('product-edit.php')
  const empty = await fields(form('product'))
  await submit('product-edit.php', { ...empty, _csrf: '', name: tag }, 403)
  await p.fill('[name=name]', tag)
  await p.fill('[name=seoTitle]', tag)
  await p.fill('[name=seoDescription]', 'Описание ' + tag)
  await p
    .frameLocator('.tox-edit-area iframe')
    .first()
    .locator('body[contenteditable=true]')
    .fill('Содержимое ' + tag)
  await p.locator('[name=active]').check()
  await p.locator('[name=orderAllow]').check()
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
    await p.locator('#license [name=title]').fill(tag)
    await p.locator('#license [name=price]').fill('25.005')
    await form('license').locator('button.primary').click()
    await form('license').getByRole('alert').waitFor()
    assert.match(await form('license').getByRole('alert').innerText(), /копейки/)
    assert.equal(await p.locator('#license [name=title]').inputValue(), tag)
    await submit(assets, { ...license, title: tag, price: '25.005' }, 400)
    await p.locator('#license [name=price]').fill('25,05')
    await nav(form('license').locator('button.primary'))
    await p.fill('#section [name=title]', tag)
    await p.click('#section .section-preview button')
    const modal = p.locator('#section [role=dialog]')
    await modal
      .frameLocator('iframe.tox-edit-area__iframe')
      .locator('body[contenteditable=true]')
      .fill('Дополнение')
    await nav(modal.locator('button.primary'))
    const file = { name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('CIRITAS test') }
    await submit(assets, { ...(await fields(form('download'))), description: tag, upload: file }, 303, true)
    const image = {
      name: 'test.png',
      mimeType: 'image/png',
      buffer: readFileSync('public/favicon-16x16.png'),
    }
    await submit(assets, { ...(await fields(form('shot'))), title: tag, shot: image }, 303, true)
    let view = await html(path)
    assert.equal(JSON.parse(view('script[type="application/ld+json"]').text()).offers[0].price, '25.05')
    assert.match(view('#product-extra').text(), /Дополнение/)
    assert.ok((await (await req.get(view('.download-list a').attr('href'))).body()).equals(file.buffer))
    assert.ok((await (await req.get(view('.product-shot img').attr('src'))).body()).equals(image.buffer))
    await go(assets)
    const shot = p.locator('#shot tbody tr').first()
    const viewer = shot.locator('dialog.admin-shot-viewer')
    const open = shot.locator('.asset-shot-preview')
    const picker = shot.locator('[name=shot]')
    const oldShot = await fields(form('shot').first())
    assert.equal(await p.locator('#shot input[type=file]').count(), 2)
    for (const close of [
      () => viewer.locator('img').click(),
      () => p.mouse.click(5, 5),
      () => p.keyboard.press('Escape'),
    ]) {
      await open.click()
      await viewer.waitFor()
      assert.equal(
        await viewer.evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor),
        'rgba(0, 0, 0, 0.78)',
      )
      await close()
      await viewer.waitFor({ state: 'hidden' })
      assert.equal(p.url(), base + dir + assets)
    }
    const replacement = {
      ...image,
      name: 'replacement.png',
      buffer: readFileSync('public/favicon-32x32.png'),
    }
    await picker.setInputFiles(replacement)
    const toggle = shot.locator('.activity-form [name=active]')
    for (const on of [false, true]) {
      await toggle.click()
      await shot.locator('.activity-form [name=active]' + (on ? ':checked' : ':not(:checked)')).waitFor()
      assert.equal(await picker.evaluate((el) => el.files[0].name), replacement.name)
      const live = await html(path)
      assert.equal(live('.product-shot img').length, Number(on))
      if (on) assert.equal(live('.product-shot img').attr('src'), view('.product-shot img').attr('src'))
    }
    await nav(shot.locator('button[value=save]'))
    const changedShot = await fields(form('shot').first())
    assert.equal(changedShot.id, oldShot.id)
    assert.equal(changedShot.title, oldShot.title)
    assert.equal(await toggle.isChecked(), true)
    view = await html(path)
    for (const url of [
      view('.product-shot img').attr('src'),
      new URL(await open.locator('img').getAttribute('src'), base + dir).href,
    ]) {
      assert.ok((await (await req.get(url)).body()).equals(replacement.buffer))
    }
    console.log('Modal, three close methods, immediate activity, replacement with stable ID OK')
    await submit(assets, { ...license, position: '1', title: tag, price: '30' })
    await go(assets)
    assert.equal(Number(await p.locator('#license [name=price]').first().inputValue()), 30)
    await p.locator('#license tbody tr').nth(1).locator('button[value=up]').click()
    await p.waitForFunction(() => Number(document.querySelector('#license [name=price]').value) === 25.05)
    const offers = JSON.parse((await html(path))('script[type="application/ld+json"]').text()).offers
    assert.deepEqual(
      offers.map((l) => l.price),
      ['25.05', '30.00'],
    )
    await go(edit)
    const hidden = await fields(form('product'))
    await submit(edit, { ...hidden, action: 'delete' }, 409)
    delete hidden.active
    await submit(edit, hidden)
    for (const target of [path, view('.download-list a').attr('href'), view('.product-shot img').attr('src')])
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
    await submit(edit, { ...row, action: 'delete' }, 409)
    await submit(edit, { ...row, shortDescr: '', about: '', features: '', priceDescr: '' })
    await go(edit)
    await submit(edit, { ...(await fields(form('product'))), action: 'delete' })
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
      inputs.category_id = await p.locator('[name=category_id] option').first().getAttribute('value')
    await submit(path, { ...row, ...inputs })
    await go(list)
    const tr = p.locator('tr').filter({ hasText: tag })
    const link = await tr.locator('a[href*="-edit.php"]').getAttribute('href')
    await go(link)
    let remove = await fields(form(kind))
    assert.equal(remove.title || remove.question || remove.page_name || remove.name || remove.content, tag)
    try {
      if (publicUrl) assert.ok((await html(publicUrl))('body').text().includes(tag), kind)
      if (kind === 'news') assert.ok((await html('/'))('.home-news-list').text().includes(tag))
    } finally {
      if (kind === 'news') {
        await submit(link, { ...remove, action: 'delete' }, 409)
        delete remove.is_publish
        await submit(link, remove)
        await go(link)
        remove = await fields(form(kind))
      }
      await submit(link, { ...remove, action: 'delete' })
    }
    console.log(kind, 'OK')
  }
}
const owner = new pg.Client({
  host: '127.0.0.1',
  port: 18157,
  user: 'preview_owner',
  database: 'ciritas_studio',
  password: readFileSync('.local/pg-password', 'utf8').trim(),
})
const initialUser = 'test-' + randomUUID(),
  changedUser = 'test-' + randomUUID()
async function accountTest() {
  const first = randomUUID(),
    next = randomUUID()
  const { salt, verifier } = await passwordRecord(first)
  await owner.query(
    "insert into studio.users(login,role,must_change,salt,verifier) values($1,'admin',true,$2,$3)",
    [initialUser, salt, verifier],
  )
  await login(initialUser, first, 'settings.php')
  assert.equal(await p.locator('.settings-card').count(), 1)
  const account = await fields(form('account'))
  const redirect = await req.get(dir + 'products.php', { maxRedirects: 0 })
  assert.equal(new URL(redirect.headers().location, base).href, base + dir + 'settings.php')
  await submit('settings.php', { ...account, kind: 'general' }, 403)
  const update = { ...account, current_password: first, new_password: next, confirm_password: next }
  await submit('settings.php', update, 400)
  await submit(
    'settings.php',
    { ...update, login: changedUser, new_password: first, confirm_password: first },
    400,
  )
  for (const [name, value] of Object.entries({ ...update, login: changedUser }))
    if (!['_csrf', 'id', 'rev', 'kind'].includes(name))
      await form('account')
        .locator('[name="' + name + '"]')
        .fill(value)
  await nav(form('account').locator('button.primary'))
  assert.equal(p.url(), base + dir + 'login.php?changed=1')
  assert.equal((await req.get(dir + 'orders.php', { maxRedirects: 0 })).status(), 302)
  await login(changedUser, next)
  console.log('Mandatory change, session invalidation and fresh login OK')
}
async function settingsTest() {
  await go('settings.php')
  assert.deepEqual(
    await p
      .locator('.settings-card')
      .evaluateAll((nodes) => nodes.map((n) => [n.id, n.querySelectorAll('button.primary').length])),
    [
      ['account', 1],
      ['general', 1],
      ['footer', 1],
    ],
  )
  for (const [kind, key, untouched] of [
    ['general', 'NumberRecordsPerPage', 'LastOrderNumber'],
    ['footer', 'FooterPostalAddress', 'FooterPhone'],
  ]) {
    const f = form(kind),
      initial = await fields(f)
    const value = kind === 'general' ? String(Number(initial[key]) === 31 ? 32 : 31) : tag
    const revision = async () =>
      (
        await owner.query(
          'select value,xmin::text as rev from site.settings where name=$1 order by legacy_id limit 1',
          [key],
        )
      ).rows[0]
    const save = async (v) => {
      await f.locator('[name="' + key + '"]').fill(v)
      const [r] = await Promise.all([
        p.waitForResponse((r) => r.request().method() === 'POST'),
        f.locator('button.primary').click(),
      ])
      assert.equal(r.status(), 200)
      assert.deepEqual(Object.keys((await r.json()).revisions), [key])
      await f.locator('xpath=self::*[@aria-busy="false"]').waitFor()
      assert.equal((await revision()).value, v)
    }
    try {
      await save(value)
      await submit('settings.php', { ...initial, [key]: kind === 'general' ? '333' : 'stale' }, 409)
      await save(initial[key])
      const [r] = await Promise.all([
        p.waitForResponse((r) => r.request().method() === 'POST'),
        f.locator('button.primary').click(),
      ])
      assert.deepEqual((await r.json()).revisions, {})
      await go('settings.php')
      assert.equal((await fields(form(kind)))['rev_' + untouched], initial['rev_' + untouched])
    } finally {
      await owner.query('update site.settings set value=$1 where name=$2 and value=$3', [
        initial[key],
        key,
        value,
      ])
    }
  }
  console.log('One save per subsection, only dirty fields, stale update and repeat save OK')
  await go('products.php')
}
try {
  await owner.connect()
  await accountTest()
  await settingsTest()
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
  await checkLayout()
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
  try {
    await owner.query('delete from studio.sessions where login=any($1)', [[initialUser, changedUser]])
    await owner.query('delete from studio.users where login=any($1)', [[initialUser, changedUser]])
  } finally {
    await owner.end()
  }
}
