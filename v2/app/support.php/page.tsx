import { page, seo } from '@/lib/db'
import { Intro, clean } from '@/lib/content'
import { SupportForm, Faq } from '@/lib/interactive'
export const generateMetadata = () => seo('/support.php')
export default async function Support() {
  const { content } = await page('/support.php')
  const [info, request, faq] = content.sections
  return (
    <section className="section public-compact-section">
      <div className="container">
        <link rel="stylesheet" href="/assets/css/support.css" />
        <div className="section-head">
          <div>
            <h1>{content.heading}</h1>
            <p className="muted">{content.subtitle}</p>
          </div>
        </div>
        <div className="content-card support-info-card">
          <Intro item={info} />
        </div>
        <div className="content-card support-request-card">
          <Intro item={request} />
          <SupportForm />
        </div>
        <div className="content-card support-faq-card">
          <Intro item={faq} />
          <Faq
            topics={content.topics}
            questions={content.questions.map((q) => ({ ...q, answer: clean(q.answer) }))}
          />
        </div>
      </div>
    </section>
  )
}
