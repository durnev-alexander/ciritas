import { copyFile, cp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
await cp('../admin-modern/assets/css', 'public/admin-modern/assets/css', { recursive: true })
// Use the 1.5 checkbox in every admin form, including the new order note.
const buttons = 'public/admin-modern/assets/css/button-unify.css'
await writeFile(
  buttons,
  (await readFile(buttons, 'utf8')).replaceAll(
    '.faq-active-field input[type="checkbox"]',
    '.admin-content input[type="checkbox"]',
  ),
)
await copyFile('studio/studio.css', 'public/admin-modern/assets/css/studio.css')
// Ship exactly the TinyMCE tools used by admin-modern, with no remote requests.
for (const part of [
  'tinymce.min.js',
  'icons/default',
  'models/dom',
  'themes/silver',
  'plugins/lists',
  'plugins/link',
  'plugins/code',
  'plugins/preview',
  'skins/ui/oxide',
  'skins/ui/oxide-dark',
  'skins/content/default',
  'skins/content/dark',
  'license.md',
  'notices.txt',
]) {
  await cp('node_modules/tinymce/' + part, 'public/admin-modern/assets/tinymce/' + part, {
    recursive: true,
  })
}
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
  let source = await readFile('../admin-modern/' + screen + '.php', 'utf8')
  if (screen === 'product-assets')
    source += '\n' + (await readFile('../admin-modern/includes/product-text-sections.php', 'utf8'))
  const css = Array.from(source.matchAll(/^\s*<style>([\s\S]*?)<\/style>/gim), (m) => m[1])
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
