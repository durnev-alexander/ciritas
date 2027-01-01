'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export function EditForm({
  action,
  style,
  upload,
  children,
}: {
  action?: string
  style: string
  upload: boolean
  children: ReactNode
}) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  return (
    <form
      method="post"
      action={action}
      className={style}
      encType={upload ? 'multipart/form-data' : undefined}
      aria-busy={pending}
      onSubmit={async (e) => {
        e.preventDefault()
        if (pending) return
        const form = e.currentTarget
        const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter)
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
            const { next } = await response.json()
            if (typeof next !== 'string' || !next.startsWith('/admin-modern/')) throw Error()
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
        id={groups ? 'productSearch' : undefined}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </>
  )
}

export function Remove({ disabled = false }: { disabled?: boolean }) {
  const [open, set] = useState(false)
  return (
    <>
      <button type="button" className="btn" disabled={disabled} onClick={() => set(true)}>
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

export function Editor({
  name,
  label,
  original,
  safe,
}: {
  name: string
  label: string
  original: string
  safe: string
}) {
  const [mode, setMode] = useState(0)
  const [value, setValue] = useState(original)
  const surface = useRef<HTMLDivElement>(null)
  const [editedSource, setSource] = useState(false)
  const tools = [
    ['B', 'bold'],
    ['I', 'italic'],
    ['U', 'underline'],
    ['Абзац', 'formatBlock', 'p'],
    ['H2', 'formatBlock', 'h2'],
    ['H3', 'formatBlock', 'h3'],
    ['Список', 'insertUnorderedList'],
    ['1.', 'insertOrderedList'],
    ['Ссылка', 'createLink'],
    ['Очистить', 'removeFormat'],
  ]
  function command(cmd: string, param?: string) {
    if (cmd === 'createLink') {
      const url = window.prompt('Адрес ссылки')
      if (!url || !/^(https?:\/\/|mailto:|tel:|\/[^/]|#)/i.test(url)) return
      param = url
    }
    surface.current?.focus()
    document.execCommand(cmd, false, param)
    if (surface.current) setValue(surface.current.innerHTML)
  }
  return (
    <div className="field full">
      <div className="label">{label}</div>
      <div className="rich-tools">
        {['Редактор', 'HTML', 'Предпросмотр'].map((s, i) => (
          <button
            key={s}
            type="button"
            className={'btn' + (i === mode ? ' chosen' : '')}
            onClick={() => setMode(i)}
            disabled={i === 0 && editedSource}
            title={i === 0 && editedSource ? 'Сохраните HTML для возврата в редактор' : s}
          >
            {s}
          </button>
        ))}
      </div>
      <div hidden={mode !== 0}>
        <div className="rich-tools">
          {tools.map(([text, cmd, param]) => (
            <button
              type="button"
              key={text}
              className="btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => command(cmd, param)}
            >
              {text}
            </button>
          ))}
        </div>
        <div
          ref={surface}
          className="textarea editor-surface"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label={label}
          aria-multiline="true"
          onPaste={(e) => {
            e.preventDefault()
            command('insertText', e.clipboardData.getData('text/plain'))
          }}
          onDrop={(e) => e.preventDefault()}
          dangerouslySetInnerHTML={{ __html: safe }}
          onInput={(e) => setValue(e.currentTarget.innerHTML)}
        />
      </div>
      <textarea
        className="textarea html-editor"
        hidden={mode !== 1}
        rows={10}
        aria-label={label + ' исходный код'}
        name={name}
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setSource(true)
        }}
      />
      {mode === 2 && (
        <iframe
          title={'Предпросмотр ' + label}
          className="editor-preview"
          sandbox=""
          srcDoc={`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{font:16px/1.5 Arial;color:#17283c;overflow-wrap:anywhere}a{pointer-events:none}</style>${value}`}
        />
      )}
    </div>
  )
}
