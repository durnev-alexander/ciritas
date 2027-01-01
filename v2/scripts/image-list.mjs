import { readFileSync, readdirSync } from 'node:fs'
import { load } from 'cheerio'

const images = new Set()
for (const name of readdirSync('.local/reference')) {
  if (!name.endsWith('.html')) continue
  const $ = load(readFileSync('.local/reference/' + name))
  $('main img').each((_, el) => {
    const url = new URL(el.attribs.src, 'https://www.ciritas.ru')
    if (!['www.ciritas.ru', 'ciritas.ru'].includes(url.host)) throw Error('Unexpected image host')
    images.add(url.pathname)
  })
}
for (const path of images) console.log(path)
