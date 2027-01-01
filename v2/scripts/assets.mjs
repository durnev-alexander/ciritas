import { copyFile, cp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
await cp('../admin-modern/assets/css', 'public/admin-modern/assets/css', { recursive: true })
await copyFile('studio/studio.css', 'public/admin-modern/assets/css/studio.css')
for (const screen of [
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
]) {
  const source = await readFile('../admin-modern/' + screen + '.php', 'utf8')
  const css = Array.from(source.matchAll(/<style>([\s\S]*?)<\/style>/gi), (m) => m[1])
    .filter((s) => !s.includes('<?'))
    .join('\n')
  await writeFile('public/admin-modern/assets/css/screen-' + screen + '.css', css)
}

// Source files of 1.5 stay untouched. Never copy uploads or runtime configuration.
for (const folder of ['css', 'img'])
  await cp('../assets/' + folder, 'public/assets/' + folder, { recursive: true })
for (const name of [
  'favicon.ico',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
  'sitemap.xml',
  'robots.txt',
]) {
  if (existsSync('../' + name)) await copyFile('../' + name, 'public/' + name)
}
for (const source of ['contacts', 'support', 'cart']) {
  const php = await readFile('../' + source + '.php', 'utf8')
  const css = php.match(/<style>([\s\S]*?)<\/style>/i)?.[1]
  if (!css || css.includes('<?')) throw Error('Review ' + source + ' CSS')
  await writeFile('public/assets/css/' + source + '.css', css)
}
if (existsSync('.local/media')) {
  for (const dir of ['photos', 'uploads', 'ed_files']) {
    if (existsSync('.local/media/' + dir))
      await cp('.local/media/' + dir, 'public/' + dir, { recursive: true })
  }
}
