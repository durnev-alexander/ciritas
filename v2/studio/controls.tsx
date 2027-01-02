'use client'
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

export function EditForm({
  formId,
  action,
  style,
  upload,
  children,
}: {
  formId?: string
  action?: string
  style: string
  upload: boolean
  children: ReactNode
}) {
  const router = useRouter()
  const [refreshing, refresh] = useTransition()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  return (
    <form
      id={formId}
      method="post"
      action={action}
      className={style}
      encType={upload ? 'multipart/form-data' : undefined}
      aria-busy={pending || refreshing}
      onSubmit={async (e) => {
        e.preventDefault()
        if (pending || refreshing) return
        const form = e.currentTarget
        const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter)
        const group = data.get('kind')
        const subsection = group === 'general' || group === 'footer'
        if (subsection) {
          for (const key of [...data.keys()]) {
            if (!key.startsWith('before_')) continue
            const field = key.slice(7)
            if (data.get(field) === data.get(key)) {
              data.delete(field)
              data.delete(key)
              data.delete('rev_' + field)
            }
          }
        }
        const operation = data.get('action')
        const quick = operation === 'active' || operation === 'up' || operation === 'down'
        if (quick) {
          // Sorting never uploads a pending file or saves unrelated draft fields.
          for (const name of [...data.keys()]) {
            if (
              !['_csrf', 'kind', 'id', 'rev', 'product_id', 'topic_filter', 'action'].includes(name) &&
              !(operation === 'active' && name === 'active')
            )
              data.delete(name)
          }
        }
        setPending(true)
        setMessage('')
        try {
          // A submit button named "action" shadows HTMLFormElement.action.
          const response = await fetch(action || location.href, {
            method: 'POST',
            body: data,
            headers: { Accept: 'application/json' },
            redirect: 'error',
          })
          if (response.ok) {
            const { next, revisions } = await response.json()
            if (typeof next !== 'string' || !next.startsWith('/admin-modern/')) throw Error()
            if (quick || subsection) {
              if (subsection) {
                for (const field of Object.keys(revisions)) {
                  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement
                  const value = String(data.get(field)).trim()
                  input('rev_' + field).value = revisions[field]
                  input('before_' + field).value = value
                  if (input(field).value === data.get(field)) input(field).value = value
                }
              } else refresh(() => router.refresh())
              setPending(false)
              const status = document.getElementById('adminStatusBar')
              if (status) {
                status.className = 'admin-status-bar success'
                status.textContent = subsection
                  ? Object.keys(revisions).length
                    ? 'Изменения сохранены'
                    : 'Нет изменений'
                  : operation === 'active'
                    ? 'Активность сохранена'
                    : 'Порядок сохранён'
              }
              return
            }
            const target = new URL(next, location.origin)
            if (target.pathname === location.pathname && target.search === location.search) {
              history.replaceState(null, '', target)
              location.reload()
            } else location.assign(target)
            return
          }
          if (!response.headers.get('content-type')?.startsWith('text/plain')) throw Error()
          setMessage(await response.text())
        } catch {
          setMessage(
            'Сохранение не подтверждено. Проверьте запись в другой вкладке перед повторной отправкой.',
          )
        }
        setPending(false)
        form.querySelector<HTMLButtonElement>('.admin-modal [type=button]')?.click()
        requestAnimationFrame(() => form.querySelector('[role=alert]')?.scrollIntoView({ block: 'center' }))
      }}
    >
      {children}
      {message && (
        <div role="alert" className="flash">
          {message}
        </div>
      )}
    </form>
  )
}

export function ActivityControl({
  on,
  label,
  labels,
}: {
  on: boolean
  label: string
  labels?: [string, string]
}) {
  return labels ? (
    <button
      type="submit"
      className={'badge activity-badge ' + (on ? 'on' : 'off')}
      name="active"
      value={on ? '0' : '1'}
      aria-label={label}
      aria-pressed={on}
      title={on ? 'Скрыть' : 'Показать'}
    >
      {labels[on ? 0 : 1]}
    </button>
  ) : (
    <input
      type="checkbox"
      aria-label={label}
      name="active"
      value="1"
      checked={on}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    />
  )
}

export function ShotViewer({ src, alt }: { src: string; alt: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        className="asset-shot-preview"
        aria-haspopup="dialog"
        aria-label={'Открыть скриншот' + (alt ? ' — ' + alt : '')}
        onClick={() => dialog.current?.showModal()}
      >
        <img src={src} alt={alt} />
      </button>
      <dialog
        ref={dialog}
        className="admin-shot-viewer"
        aria-label="Просмотр скриншота"
        onClick={(event) => event.currentTarget.close()}
      >
        <img src={src} alt={alt} className="admin-shot-viewer-image" />
      </dialog>
    </>
  )
}

export function Appearance() {
  const [theme, setTheme] = useState('dark'),
    [size, setSize] = useState('normal')
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme || 'dark')
    setSize(document.documentElement.dataset.fontSize || 'normal')
  }, [])
  function set(value: string, font = false) {
    if (font) setSize(value)
    else setTheme(value)
    document.documentElement.dataset[font ? 'fontSize' : 'theme'] = value
    try {
      localStorage.setItem(font ? 'ciritas_admin_font_size' : 'ciritas_theme', value)
    } catch {}
  }
  return (
    <div className="admin-sidebar-bottom">
      <div className="admin-theme-label">Тема оформления</div>
      <div className="admin-theme-switch" role="group" aria-label="Тема оформления">
        {['light', 'dark'].map((t, i) => (
          <button
            key={t}
            type="button"
            className={'admin-theme-button' + (t === theme ? ' active' : '')}
            aria-pressed={t === theme}
            data-theme-value={t}
            title={i ? 'Тёмная тема' : 'Светлая тема'}
            onClick={() => set(t)}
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
        ))}
      </div>
      <div className="admin-theme-label">Размер текста</div>
      <div className="admin-font-switch" role="group" aria-label="Размер текста">
        {['small', 'normal', 'large'].map((t, i) => (
          <button
            key={t}
            type="button"
            className={'admin-font-button' + (size === t ? ' active' : '')}
            data-font-size-value={t}
            title={['Мелкий текст', 'Обычный текст', 'Крупный текст'][i]}
            aria-pressed={size === t}
            onClick={() => set(t, true)}
          >
            A
          </button>
        ))}
      </div>
    </div>
  )
}

export function Filter({
  id,
  groups,
  placeholder = 'Поиск',
}: {
  id: string
  groups?: string[]
  placeholder?: string
}) {
  const [q, set] = useState(''),
    [group, select] = useState('')
  useEffect(() => {
    for (const row of document.querySelectorAll<HTMLElement>('#' + id + ' [data-filter]')) {
      row.hidden =
        Boolean(group && group !== row.dataset.group) ||
        !(row.dataset.filter || '').toLowerCase().includes(q.trim().toLowerCase())
    }
  }, [id, q, group])
  return (
    <>
      {groups && (
        <select
          className="select products-group-filter"
          id="productGroupFilter"
          aria-label="Группа"
          value={group}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Все группы</option>
          {groups.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      )}
      <input
        className={'input ' + (groups ? 'products-search' : 'filter')}
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        id={
          groups
            ? 'productSearch'
            : (
                {
                  newsTable: 'newsSearch',
                  groupsTable: 'groupSearch',
                  faqTopicsTable: 'faqTopicSearch',
                  faqItemsTable: 'faqSearch',
                } as Record<string, string>
              )[id]
        }
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </>
  )
}

export function Remove({ disabled = false, reason }: { disabled?: boolean; reason?: string }) {
  const [open, set] = useState(false)
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        title={disabled ? reason : undefined}
        onClick={() => set(true)}
      >
        Удалить
      </button>
      {open && (
        <div
          className="admin-modal"
          onKeyDown={(e) => {
            if (e.key === 'Escape') set(false)
          }}
        >
          <div className="admin-modal-backdrop" onClick={() => set(false)} />
          <div
            className="admin-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Подтверждение удаления"
          >
            <h2>Подтверждение удаления</h2>
            <p>Удалить запись? Это действие нельзя отменить.</p>
            <div className="admin-modal-actions">
              <button type="button" className="btn" autoFocus onClick={() => set(false)}>
                Отмена
              </button>
              <button className="btn danger" formNoValidate name="action" value="delete">
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export { Editor } from './editor'
export function TopicSelect({ options, value }: { options: { id: string; title: string }[]; value: number }) {
  return (
    <select
      id="faqTopicFilter"
      className="select faq-filter-topic"
      aria-label="Тема ЧАВО"
      value={value}
      onChange={(e) => location.assign('faq.php?topic=' + e.target.value + '#questions')}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.title}
        </option>
      ))}
    </select>
  )
}
export function Picker({
  form,
  shot,
  path,
  existing,
}: {
  form: string
  shot: boolean
  path: string
  existing: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [filename, choose] = useState('')
  return (
    <div className={'asset-file-field' + (existing ? ' replacement' : '') + (filename ? ' chosen' : '')}>
      <input
        className="input"
        form={form}
        aria-label={shot ? 'Имя изображения' : 'Имя файла'}
        name={shot ? undefined : 'file'}
        placeholder={shot ? 'Выберите изображение' : 'Имя файла в Uploads'}
        key={filename}
        defaultValue={filename || path}
        readOnly={shot || !!filename}
      />
      <input
        ref={input}
        type="file"
        className="asset-file-picker"
        form={form}
        tabIndex={-1}
        name={shot ? 'shot' : 'upload'}
        accept={shot ? 'image/png,image/jpeg,image/gif' : undefined}
        onChange={(e) => choose(e.target.files?.[0]?.name || '')}
      />
      <button
        type="button"
        className="btn asset-file-trigger"
        title="Выбрать файл до 8 МБ"
        onClick={() => input.current?.click()}
      >
        …
      </button>
    </div>
  )
}
export function SectionDialog({
  title,
  form,
  content,
  preview,
  editor,
}: {
  title: string
  form: string
  content: string
  preview: ReactNode
  editor: ReactNode
}) {
  const [open, set] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.tox-dialog')) set(false)
    }
    document.addEventListener('keydown', escape)
    document.body.classList.add('admin-modal-open')
    const source = trigger.current
    return () => {
      document.removeEventListener('keydown', escape)
      document.body.classList.remove('admin-modal-open')
      source?.focus({ preventScroll: true })
    }
  }, [open])
  return (
    <>
      <div className="section-preview">
        {preview}
        <button
          ref={trigger}
          type="button"
          onClick={() => {
            const owner = document.getElementById(form) as HTMLFormElement | null
            if (owner?.reportValidity()) set(true)
          }}
          aria-label="Редактировать текст"
          title="Редактировать текст"
        />
      </div>
      {!open && <input type="hidden" form={form} name="content" value={content} />}
      {open && (
        <div className="admin-modal product-text-editor-modal">
          <div className="admin-modal-backdrop" onClick={() => set(false)} />
          <div
            className="admin-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Редактирование текста"
          >
            <h2>Редактирование текста{title ? ' — ' + title : ''}</h2>
            {editor}
            <div className="admin-modal-actions">
              <button className="btn primary" form={form} name="action" value="save">
                Сохранить
              </button>
              <button type="button" className="btn" autoFocus onClick={() => set(false)}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
