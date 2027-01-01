import { page, seo, type Query } from '@/lib/db'
import { Search } from '@/lib/interactive'
import { NewsEntry } from '@/lib/content'
export const generateMetadata = () => seo('/news.php')
export default async function Archive({ searchParams }: { searchParams: Query }) {
  const [{ q }, { content }] = await Promise.all([searchParams, page('/news.php')])
  const query = typeof q === 'string' ? q.trim() : ''
  const rows = content.news.filter((entry) =>
    [entry.title, ...entry.body].join(' ').toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')),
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
            rows.map((entry, i) => <NewsEntry key={i} entry={entry} />)
          ) : (
            <div className="content-card">
              <p className="muted">По вашему запросу новости не найдены.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
