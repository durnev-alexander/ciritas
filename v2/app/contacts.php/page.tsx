import { page, seo } from '@/lib/db'
import { Intro } from '@/lib/content'
export const generateMetadata = () => seo('/contacts.php')
export default async function Contacts() {
  const { content } = await page('/contacts.php')
  return (
    <section className="section contacts-section public-compact-section">
      <div className="container">
        <link rel="stylesheet" href="/assets/css/contacts.css" />
        <div className="section-head">
          <div>
            <h1>{content.heading}</h1>
            <p className="muted">{content.subtitle}</p>
          </div>
        </div>
        {content.sections.map((item) => (
          <div key={item.title} className="content-card contacts-section-card">
            <Intro item={item} />
          </div>
        ))}
      </div>
    </section>
  )
}
