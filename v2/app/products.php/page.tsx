import { cards, page, seo, type Query } from '@/lib/db'
import { Search } from '@/lib/interactive'
import { ProductCard } from '@/lib/content'
export const generateMetadata = () => seo('/products.php')
export default async function Products({ searchParams }: { searchParams: Query }) {
  const [{ q }, { content }, all] = await Promise.all([searchParams, page('/products.php'), cards()])
  const query = typeof q === 'string' ? q.trim() : ''
  const rows = all.filter((p) =>
    (p.name + ' ' + p.summary).toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')),
  )
  return (
    <section className="section public-compact-section">
      <div className="container">
        <div className="section-head">
          <div>
            <h1>{content.heading}</h1>
            <p className="muted">{content.subtitle}</p>
          </div>
          <Search query={query} />
        </div>
        <div data-live-search-results="">
          {rows.length ? (
            <div className="product-list">
              {rows.map((card) => (
                <ProductCard card={card} key={card.path} />
              ))}
            </div>
          ) : (
            <div className="content-card">
              <p>По вашему запросу продукты не найдены.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
