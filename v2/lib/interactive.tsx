'use client'
import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { Question, Topic } from './db'

export function Theme() {
  const [current, set] = useState('light')
  useEffect(() => set(document.documentElement.dataset.theme || 'light'), [])
  function apply(theme: string) {
    document.documentElement.dataset.theme = theme
    set(theme)
    try {
      localStorage.setItem('ciritas_theme', theme)
    } catch {}
  }
  return (
    <div className="theme-switch" role="group" aria-label="Тема оформления">
      {['light', 'dark'].map((theme, i) => {
        const label = i ? 'Тёмная тема' : 'Светлая тема'
        return (
          <button
            type="button"
            key={theme}
            className={'theme-button' + (current === theme ? ' active' : '')}
            aria-pressed={current === theme}
            data-theme-value={theme}
            onClick={() => apply(theme)}
            title={label}
            aria-label={label}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {i ? (
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              ) : (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.41M17.66 6.34l1.41-1.41" />
                </>
              )}
            </svg>
          </button>
        )
      })}
    </div>
  )
}
export function Search({ query }: { query: string }) {
  const router = useRouter()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  function run(q: string) {
    clearTimeout(timer.current)
    router.replace(location.pathname + (q ? '?q=' + encodeURIComponent(q) : ''), { scroll: false })
  }
  return (
    <form
      data-live-search=""
      onSubmit={(e) => {
        e.preventDefault()
        run(String(new FormData(e.currentTarget).get('q') || ''))
      }}
    >
      <input
        name="q"
        className="search"
        defaultValue={query}
        placeholder="Поиск"
        aria-label="Поиск"
        autoComplete="off"
        onChange={(e) => {
          clearTimeout(timer.current)
          const q = e.target.value
          timer.current = setTimeout(() => run(q), 220)
        }}
      />
    </form>
  )
}
export function SupportForm() {
  const [notice, show] = useState(false)
  return (
    <form
      className="support-form"
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        show(true)
      }}
    >
      <div className="support-honeypot" aria-hidden="true">
        <label>
          Сайт
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="form-grid-public">
        <label className="field">
          Имя
          <input className="input" name="name" maxLength={150} required />
        </label>
        <label className="field">
          Эл. ящик
          <input className="input" type="email" name="email" maxLength={254} required />
        </label>
      </div>
      <label className="field">
        Тема
        <select className="input" name="topic">
          {['Вопрос', 'Ошибка', 'Предложение', 'Важно'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Сообщение
        <textarea className="input support-message" name="message" rows={8} maxLength={10000} required />
      </label>
      <div className="support-actions">
        <button className="btn btn-primary" type="submit">
          Отправить
        </button>
      </div>
      {notice && <p role="status">Тестовый стенд. Отправка писем отключена.</p>}
    </form>
  )
}
export function Faq({ topics, questions }: { topics: Topic[]; questions: Question[] }) {
  const [topic, pick] = useState(topics[0]?.id)
  const [open, toggle] = useState<number | null>(null)
  function choose(id: number) {
    pick(id)
    toggle(null)
  }
  return (
    <>
      <div className="faq-subsection">
        <h3>Темы</h3>
        <div className="table-responsive">
          <table className="faq-public-table faq-topics-public">
            <thead>
              <tr>
                <th>Название темы</th>
                <th>Вопросов</th>
              </tr>
            </thead>
            <tbody>
              {topics.map(({ id, label }) => (
                <tr
                  key={id}
                  className={'faq-topic-row' + (id === topic ? ' active' : '')}
                  role="button"
                  tabIndex={0}
                  aria-pressed={topic === id}
                  data-topic-id={id}
                  onClick={() => choose(id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      choose(id)
                    }
                  }}
                >
                  <td>{label}</td>
                  <td>{questions.filter((q) => q.topic === id).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="faq-subsection">
        <h3>Вопросы</h3>
        <div className="table-responsive">
          <table className="faq-public-table faq-questions-public">
            <thead>
              <tr>
                <th>Вопрос</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q) => (
                <tr
                  key={q.id}
                  className="faq-question-row"
                  data-topic-id={q.topic}
                  data-question-id={q.id}
                  hidden={q.topic !== topic}
                >
                  <td>
                    <button
                      className="faq-question-toggle"
                      type="button"
                      aria-expanded={open === q.id}
                      aria-controls={'faqAnswer' + q.id}
                      onClick={() => toggle(open === q.id ? null : q.id)}
                    >
                      {q.label}
                    </button>
                    <div
                      className="faq-answer public-page-html"
                      id={'faqAnswer' + q.id}
                      hidden={open !== q.id}
                      dangerouslySetInnerHTML={{ __html: q.answer }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
