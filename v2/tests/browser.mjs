import { chromium } from 'playwright-core'
import { readFileSync, existsSync } from 'node:fs'
import { load } from 'cheerio'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:18156'
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p))
if (!executablePath) throw Error('Set CHROME_PATH')
const browser = await chromium.launch({ executablePath, headless: true })
const errors = []
const context = await browser.newContext({ baseURL: base })
await context.route('**/*', (route) =>
  new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
)
const page = await context.newPage()
page.setDefaultTimeout(6000)
page.on('pageerror', (e) => errors.push(e.message.slice(0, 140)))
page.on('response', (r) => {
  if (r.status() >= 400 && r.url() !== base + '/ed_files/Screen.png')
    errors.push([new URL(r.url()).pathname, r.status()])
})
const selectors = [
  '.site-header',
  '.hero',
  'h1',
  '.product-list-card',
  '.home-news-card',
  '.product-section-nav',
  '.content-card',
  '.site-footer',
]
async function geometry() {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
  })
  return page.evaluate(
    (selectors) =>
      [...document.querySelectorAll(selectors.join(','))].map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return [x, y + scrollY, width, height].map(Math.round)
      }),
    selectors,
  )
}
async function compare(file, path, width, theme) {
  const html = load(readFileSync('.local/reference/' + file + '.html'))
  html('html').attr('data-theme', theme)
  html('img').each((_, el) => html(el).attr('src', new URL(html(el).attr('src'), base).pathname))
  html('script,noscript').remove()
  await page.setViewportSize({ width, height: width > 700 ? 850 : 844 })
  await page.route(
    base + '/baseline',
    (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.html() }),
    { times: 1 },
  )
  await page.goto('/baseline')
  const expected = await geometry()
  await page.evaluate((theme) => localStorage.setItem('ciritas_theme', theme), theme)
  await page.goto(path)
  await page.waitForSelector('[data-theme-value="' + theme + '"].active')
  assert.equal(page.url(), base + path)
  const actual = await geometry()
  assert.equal(actual.length, expected.length)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const delta = actual.map((row, i) => Math.max(...row.map((n, k) => Math.abs(n - expected[i][k]))))
  console.log(file, width, theme, 'layout difference px', Math.max(...delta))
  if (file === 'index' || file === 'product-10')
    await page.screenshot({ path: '.local/' + file + '-' + width + '-' + theme + '.png' })
  if (Math.max(...delta) > 2)
    errors.push('Layout changed: ' + file + ' ' + width + ' ' + delta.slice(0, 10))
}
try {
  for (const width of [1366, 390]) {
    for (const file of ['products', 'contacts', 'support', 'news'])
      await compare(file, '/' + file + '.php', width, 'light')
    for (const id of [5, 6, 12, 13, 15, 27, 28])
      await compare('product-' + id, '/product.php?id=' + id, width, 'light')
    for (const theme of ['light', 'dark']) {
      await compare('index', '/', width, theme)
      await compare('product-10', '/product.php?id=10', width, theme)
    }
  }
  await page.locator('[data-theme-value=light]').click()
  await page.reload()
  await page.waitForSelector('html[data-theme=light]')
  const license = page.locator('.license-row').first()
  await license.locator('[aria-label="Увеличить количество"]').click()
  await license.getByText('В корзину', { exact: true }).click()
  await page.waitForSelector('[data-cart-count]:text-is("2")')
  await page.locator('.nav-cart-link').click()
  await page.waitForSelector('.cart-total strong:text-is("3 800 ₽")')
  await page.locator('.cart-item-row .cart-qty-btn').first().click()
  await page.waitForSelector('.cart-total strong:text-is("1 900 ₽")')
  await page.locator('.cart-item-row .cart-qty-remove-btn').click()
  await page.getByText('Корзина пуста').waitFor()
  await page.goto('/products.php')
  await page.locator('input.search').fill('СППР')
  await page.waitForFunction(() => document.querySelectorAll('.product-list-card').length === 1)
  await page.locator('.product-more').click()
  await page.waitForURL(base + '/product.php?id=10')
  await page.reload()
  await page.locator('a[href="#product-shots"]').click()
  await page.waitForURL(base + '/product.php?id=10#product-shots')
  await page.goto('/support.php')
  await page.locator('.faq-topic-row').nth(1).click()
  await page.locator('.faq-question-row:visible button').first().click()
  await page.waitForSelector('.faq-answer:visible')
  await page.locator('[name=name]').fill('Тест')
  await page.locator('[name=email]').fill('preview@example.invalid')
  await page.locator('[name=message]').fill('Проверка без отправки')
  await page.locator('.support-form button').click()
  await page.getByRole('status').filter({ hasText: 'отключена' }).waitFor()
  for (const path of ['/news.php', '/contacts.php', '/product.php?id=28']) await page.goto(path)
  assert.deepEqual(errors, [])
  console.log('Chrome OK: theme, basket, search, ID, anchors, FAQ, offline form')
} finally {
  await browser.close()
}
