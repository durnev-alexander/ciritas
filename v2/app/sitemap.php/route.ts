import { db, origin } from '@/lib/db'
export async function GET() {
  const { rows } = await db().query<{ path: string }>(`select path from pages left join products using(path)
    where indexable order by array_position(array['/','/products.php','/news.php','/support.php','/contacts.php'],path),id`)
  const entries = rows.map(
    ({ path }) => '<url><loc>' + origin + encodeURI(path).replaceAll('&', '&amp;') + '</loc></url>',
  )
  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...entries,
      '</urlset>',
    ].join('\n'),
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
