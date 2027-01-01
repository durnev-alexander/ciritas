import { cards, page, seo } from '@/lib/db'
import { NewsEntry, ProductCard } from '@/lib/content'

export const generateMetadata = () => seo('/')
export default async function Home() {
  const [{ content }, products] = await Promise.all([page('/'), cards(true)])
  return (
    <div className="home-page">
      <section className="hero">
        <div className="container">
          <h1>{content.heading}</h1>
          <p>{content.subtitle}</p>
        </div>
      </section>
      <section className="section home-products-section public-compact-section">
        <div className="container">
          <div className="section-head">
            <div>
              <h2>Продукты</h2>
              <p className="muted">Основные продукты ЦИРИТАС</p>
            </div>
            <a href="/products.php">Все продукты →</a>
          </div>
          <div className="product-list">
            {products.map((card) => (
              <ProductCard home card={card} key={card.path} />
            ))}
          </div>
        </div>
      </section>
      {!!content.news.length && (
        <section className="section home-news-section public-compact-section">
          <div className="container">
            <div className="section-head">
              <div>
                <h2>Новости</h2>
                <p className="muted">Последние новости ЦИРИТАС</p>
              </div>
              <a href="/news.php">Все новости →</a>
            </div>
            <div className="home-news-list">
              {content.news.map((entry, i) => (
                <NewsEntry home key={i} entry={entry} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
