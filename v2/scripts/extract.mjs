import { load } from 'cheerio'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const www = 'https://www.ciritas.ru'
const items = (set, read) => set.toArray().map((n, i) => read(set.eq(i), i))
const text = (el) => el.text().trim()
const html = (el) => el.html()?.trim() || ''
const number = (s) => {
  assert.match(s ?? '', /^[1-9]\d{0,8}$/)
  return Number(s)
}
const queryId = (el, file) => {
  const url = new URL(el.attr('href'), www)
  assert.equal(url.origin + url.pathname, www + '/' + file + '.php')
  return number(url.searchParams.get('id'))
}
const news = (el) => ({
  title: text(el.children('h2,h3')),
  date: text(el.find('time,p.muted').first()),
  body: items(el.children('.news-html,.home-news-html'), html),
})
const section = (el) => ({
  title: text(el.children('h2')),
  subtitle: text(el.children('p.muted')),
  body: html(el.children('.public-page-html')),
})

async function read(file, path) {
  const $ = load(await readFile('.local/reference/' + file + '.html', 'utf8'))
  assert.equal($('link[rel=canonical]').attr('href'), www + path)
  assert.equal($('h1').length, 1)
  $('main img,main a').each((_, node) => {
    const attr = node.name === 'img' ? 'src' : 'href'
    const url = $(node).attr(attr) || ''
    $(node).attr(attr, url.replace(/^https?:\/\/(?:www\.)?ciritas\.ru\//i, '/'))
  })
  const page = {
    path,
    title: text($('title')),
    description: $('meta[name=description]').attr('content') || '',
    indexable: !$('meta[name=robots][content*=noindex]').length,
    content: { heading: text($('h1')), subtitle: text($('.hero p,.section-head p.muted').first()) },
  }
  return { $, page }
}

export async function extract() {
  const { page: home, $: front } = await read('index', '/')
  const { page: catalog, $: list } = await read('products', '/products.php')
  const { page: archive, $: articles } = await read('news', '/news.php')
  const { page: contacts, $: info } = await read('contacts', '/contacts.php')
  const { page: support, $: help } = await read('support', '/support.php')
  const pages = [home, catalog, archive, contacts, support]
  const featured = items(front('.product-more'), (a) => queryId(a, 'product'))
  home.content.footer = ['copy', 'address', 'phone', 'email'].map((k) => text(front('.site-footer-' + k)))
  home.content.news = items(front('.home-news-card'), news)
  archive.content.news = items(articles('.news-entry'), news)
  contacts.content.sections = items(info('.contacts-section-card'), section)
  support.content.sections = items(
    help('.support-info-card,.support-request-card,.support-faq-card'),
    section,
  )
  support.content.topics = items(help('.faq-topic-row'), (el) => ({
    id: number(el.attr('data-topic-id')),
    label: text(el.find('td').first()),
  }))
  support.content.questions = items(help('.faq-question-row'), (el) => ({
    id: number(el.attr('data-question-id')),
    topic: number(el.attr('data-topic-id')),
    label: text(el.find('button')),
    answer: html(el.find('.faq-answer')),
  }))
  const cards = list('.product-list-card')
  for (let position = 0; position < cards.length; position++) {
    const card = cards.eq(position)
    const id = queryId(card.find('.product-more'), 'product')
    const { $, page } = await read('product-' + id, '/product.php?id=' + id)
    const data = JSON.parse($('script[type="application/ld+json"]').text())
    assert.equal(data.url, www + page.path)
    const licenses = items($('.license-row'), (row, i) => {
      const offer = data.offers[i]
      const label = text(row.find('strong'))
      assert.equal(offer.name, label)
      assert.equal(offer.priceCurrency, 'RUB')
      assert.match(offer.price, /^\d+\.\d\d$/)
      assert.equal(Number(text(row.find('.muted')).replace(/[^\d]/g, '')), Math.round(Number(offer.price)))
      return { id: number(row.find('[name=price_id]').attr('value')), label, price: offer.price }
    })
    assert.equal(licenses.length, data.offers?.length ?? 0)
    const downloads = items($('.download-list li'), (el) => ({
      id: queryId(el.find('a'), 'download'),
      label: text(el.find('a')),
      count: Number(text(el.find('.muted')).replace(/\D/g, '')),
    }))
    page.product = {
      id,
      position,
      name: text(card.find('.product-list-title')),
      summary: html(card.find('.product-list-html')),
      homePosition: featured.includes(id) ? featured.indexOf(id) : null,
      allow: licenses.length > 0,
      licenses,
      downloads,
    }
    Object.assign(page.content, {
      image: card.find('img').attr('src') || '',
      lead: html($('.lead.product-html')),
      features: html($('#product-features')),
      about: html($('#product-about')),
      extras: items(
        $('.product-detail-section.product-html').not('#product-features,#product-about'),
        html,
      ),
      shots: items($('.product-shot'), (a) => ({
        href: a.attr('href'),
        src: a.find('img').attr('src'),
        label: text(a.find('.product-shot-title')),
      })),
      schemaName: data.name,
      schemaDescription: data.description,
    })
    for (const { src, href } of page.content.shots) {
      for (const uri of [src, href]) assert.match(uri, /^\/photos\/[\w.-]+$/)
    }
    pages.push(page)
  }
  assert.deepEqual(
    pages
      .slice(5)
      .map((p) => p.product.id)
      .sort((a, b) => a - b),
    [5, 6, 10, 12, 13, 15, 27, 28],
  )
  return pages
}
