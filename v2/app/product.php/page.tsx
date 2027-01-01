import { details, idOf, origin, page, seo, type Query } from '@/lib/db'
import { Rich } from '@/lib/content'
import { Quantity } from '@/lib/cart'
import { money } from '@/lib/money'

type Props = { searchParams: Query }
export async function generateMetadata({ searchParams }: Props) {
  return seo(`/product.php?id=${idOf((await searchParams).id)}`)
}
export default async function Detail({ searchParams }: Props) {
  const id = idOf((await searchParams).id)
  const [{ path, content: c }, { licenses, downloads, order_allowed }] = await Promise.all([
    page(`/product.php?id=${id}`),
    details(id),
  ])
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: c.schemaName,
    url: origin + path,
    applicationCategory: 'BusinessApplication',
    publisher: { '@type': 'Organization', name: 'CIRITAS', url: origin + '/' },
    description: c.schemaDescription,
    offers: licenses.length
      ? licenses.map((l) => ({
          '@type': 'Offer',
          url: origin + path + '#product-prices',
          price: l.rub,
          priceCurrency: 'RUB',
          name: l.label,
        }))
      : undefined,
  }
  const nav = [
    [c.features, 'features', 'Возможности'],
    [c.about, 'about', 'О программе'],
    [c.shots.length, 'shots', 'Скриншоты'],
    [licenses.length, 'prices', 'Цены и лицензии'],
    [downloads.length, 'downloads', 'Скачать'],
    [c.extras.length, 'extra', 'Дополнительная информация'],
  ].filter((row) => row[0])
  const rich = 'content-card product-html product-detail-section'
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />
      <section className="section">
        <div className="container">
          <a href="/products.php">← Все продукты</a>
          <h1>{c.heading}</h1>
          <Rich className="lead product-html" body={c.lead} />
          {!!nav.length && (
            <nav className="product-section-nav" aria-label="Разделы программы">
              {nav.map(([, slug, label]) => (
                <a key={slug} href={'#product-' + slug}>
                  {label}
                </a>
              ))}
            </nav>
          )}
          <Rich id="product-features" className={rich} body={c.features} />
          <Rich id="product-about" className={rich} body={c.about} />
          {!!c.shots.length && (
            <div id="product-shots" className="content-card product-detail-section">
              <h2>Скриншоты</h2>
              <div className="product-shot-grid">
                {c.shots.map((s) => (
                  <a key={s.href} className="product-shot" href={s.href} target="_blank" rel="noopener">
                    <span className="product-shot-title">{s.label}</span>
                    <img src={s.src} alt={s.label} />
                  </a>
                ))}
              </div>
            </div>
          )}
          {!!licenses.length && (
            <div id="product-prices" className="content-card product-detail-section">
              <h2>Цены и лицензии</h2>
              <div className="license-list">
                {licenses.map((l) => (
                  <div key={l.id} className="license-row">
                    <div>
                      <strong>{l.label}</strong>
                      <div className="muted">{money(l.rub)}</div>
                    </div>
                    {order_allowed && <Quantity id={l.id} />}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!!downloads.length && (
            <div id="product-downloads" className="content-card product-detail-section">
              <h2>Скачать</h2>
              <ul className="download-list">
                {downloads.map((d) => (
                  <li key={d.id}>
                    <a href={'/download.php?id=' + d.id}>{d.label}</a>
                    {!!Number(d.count) && <span className="muted">Скачиваний: {d.count}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {c.extras.map((body, i) => (
            <Rich key={i} id={i ? undefined : 'product-extra'} className={rich} body={body} />
          ))}
        </div>
      </section>
    </>
  )
}
