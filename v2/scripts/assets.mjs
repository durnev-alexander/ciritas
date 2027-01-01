import { copyFile, cp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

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
