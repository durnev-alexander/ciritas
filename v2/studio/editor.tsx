'use client'
import { useEffect, useRef, useState } from 'react'
import type { Editor as TinyEditor, TinyMCE } from 'tinymce'

const assets = '/admin-modern/assets/tinymce'
let pending: Promise<TinyMCE> | undefined
function library() {
  if (!pending)
    pending = new Promise<TinyMCE>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = assets + '/tinymce.min.js'
      script.onload = () => {
        const api = (window as Window & { tinymce?: TinyMCE }).tinymce
        if (api) resolve(api)
        else {
          pending = undefined
          reject(Error('TinyMCE'))
        }
      }
      script.onerror = () => {
        pending = undefined
        reject(Error('TinyMCE'))
      }
      document.head.appendChild(script)
    })
  return pending
}
const heights: Record<string, number> = {
  shortDescr: 10,
  features: 8,
  about: 10,
  short_descr: 8,
  full_descr: 14,
  answer: 16,
  content: 18,
}
type Props = { label: string; name: string; original: string; safe: string; form?: string }
export function Editor({ label, name, original, safe, form }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [theme, setTheme] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const root = document.documentElement
    const update = () => setTheme(root.dataset.theme || 'light')
    update()
    const observer = new MutationObserver(update)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const target = ref.current
    const output = field.current
    if (!theme || !target || !output) return
    let gone = false
    let instance: TinyEditor | undefined
    const dark = theme === 'dark'
    library()
      .then(async (tiny) => {
        if (gone) return
        await tiny.init({
          target,
          base_url: assets,
          suffix: '.min',
          license_key: 'gpl',
          menubar: false,
          branding: false,
          promotion: false,
          skin: dark ? 'oxide-dark' : 'oxide',
          content_css: dark ? 'dark' : 'default',
          plugins: 'lists link code preview',
          toolbar:
            'undo redo | blocks | bold italic underline | bullist numlist | link | alignleft aligncenter alignright | removeformat | code',
          toolbar_mode: 'wrap',
          min_height: 260,
          resize: true,
          browser_spellcheck: true,
          contextmenu: false,
          entity_encoding: 'raw',
          convert_urls: false,
          automatic_uploads: false,
          paste_data_images: false,
          setup(editor) {
            instance = editor
            editor.addShortcut('ctrl+alt+p', 'Предпросмотр', () => editor.execCommand('mcePreview'))
            // Saving an unrelated field must not rewrite legacy HTML via TinyMCE's serializer.
            editor.on('input change undo redo SetContent', () => {
              if (editor.initialized && !gone) output.value = editor.getContent()
            })
          },
        })
        if (gone) instance?.remove()
      })
      .catch(() => {
        if (!gone) setFailed(true)
      })
    return () => {
      gone = true
      instance?.remove()
    }
  }, [theme])
  return (
    <div className="field full">
      {label && <div className="label">{label}</div>}
      <textarea hidden name={name} ref={field} form={form} defaultValue={original} />
      <textarea
        aria-label={label || 'Текст раздела'}
        className="textarea html-editor"
        ref={ref}
        rows={heights[name] || 10}
        defaultValue={safe}
        onInput={(e) => {
          if (field.current) field.current.value = e.currentTarget.value
        }}
      />
      {failed && (
        <div className="help" role="alert">
          Редактор не загрузился. Доступно редактирование исходного HTML.
        </div>
      )}
    </div>
  )
}
