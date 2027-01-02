import type { ReactNode } from 'react'
import type { QueryResultRow } from 'pg'
import { notFound } from 'next/navigation'
import { clean } from '@/lib/content'
import { connection, type Session } from './session'
import { Editor, Remove, EditForm, ActivityControl } from './controls'

export type Row = QueryResultRow
export type Context = { user: Session; id: number; topic: number; source: string }
export async function list(sql: string, args: unknown[] = [], archive = false) {
  return (await connection(archive ? 'studio_history' : 'studio_admin').query(sql, args)).rows
}
export async function record(table: string, id: number) {
  if (!id) return {}
  const [row] = await list(`select *,xmin::text rev from ${table} where legacy_id=$1`, [id])
  return row ?? notFound()
}
export function Form({
  user,
  kind,
  row,
  children,
  product,
  action,
  formId,
  upload = false,
  style = '',
}: {
  user: Session
  kind: string
  row?: Row
  children: ReactNode
  product?: number
  action?: string
  upload?: boolean
  formId?: string
  style?: string
}) {
  return (
    <EditForm formId={formId} action={action} style={style} upload={upload}>
      <input type="hidden" name="_csrf" value={user.csrf} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={row?.legacy_id || ''} />
      <input type="hidden" name="rev" value={row?.rev || ''} />
      {product && <input type="hidden" name="product_id" value={product} />}
      {children}
    </EditForm>
  )
}
export function Input({
  label,
  name,
  value = '',
  type = 'text',
  required = false,
  placeholder,
  max = 255,
  full = false,
}: {
  label: string
  name: string
  value?: string | number
  type?: string
  required?: boolean
  placeholder?: string
  max?: number
  full?: boolean
}) {
  return (
    <label className={'field' + (full ? ' full' : '')}>
      <span className="label">{label}</span>
      <input
        className="input"
        name={name}
        defaultValue={value ?? ''}
        required={required}
        type={type}
        maxLength={max}
        placeholder={placeholder}
        min={type === 'number' ? 0 : undefined}
      />
    </label>
  )
}
export function Text({
  label,
  name,
  value = '',
  placeholder,
  help,
  rows = 3,
  limit = 100000,
}: {
  label: string
  name: string
  value?: string
  placeholder?: string
  help?: string
  rows?: number
  limit?: number
}) {
  return (
    <label className="field full">
      <span className="label">{label}</span>
      <textarea
        className="textarea"
        name={name}
        defaultValue={value ?? ''}
        rows={rows}
        maxLength={limit}
        placeholder={placeholder}
      />
      {help && <span className="help">{help}</span>}
    </label>
  )
}
export function Html({ label, name, body }: { label: string; name: string; body?: string }) {
  return <Editor label={label} name={name} original={body || ''} safe={clean(body || '')} />
}
export function Check({
  checked,
  label = 'Активен',
  name = 'active',
}: {
  checked?: boolean
  label?: string
  name?: string
}) {
  return (
    <label className="checkbox checkline">
      <input name={name} type="checkbox" defaultChecked={checked ?? true} /> {label}
    </label>
  )
}
export function Sort({ index, count, form }: { index: number; count: number; form?: string }) {
  return (
    <>
      <button
        className="btn sort-btn"
        form={form}
        name="action"
        value="up"
        disabled={!index}
        title="Выше"
        formNoValidate
      >
        ↑
      </button>
      <button
        className="btn sort-btn"
        form={form}
        name="action"
        value="down"
        disabled={index + 1 >= count}
        title="Ниже"
        formNoValidate
      >
        ↓
      </button>
    </>
  )
}
export function Activity({
  user,
  row,
  kind,
  product,
  labels,
  label = 'Активен',
}: {
  user: Session
  row: Row
  kind: string
  product?: number
  labels?: [string, string]
  label?: string
}) {
  return (
    <Form user={user} kind={kind} row={row} product={product} style="activity-form">
      <input type="hidden" name="action" value="active" />
      <ActivityControl
        on={kind === 'news' ? row.is_published : row.is_active}
        label={label}
        labels={labels}
      />
    </Form>
  )
}
export function Link({
  href,
  children,
  primary = false,
}: {
  href: string
  children: ReactNode
  primary?: boolean
}) {
  return (
    <a className={'btn' + (primary ? ' primary' : '')} href={href}>
      {children}
    </a>
  )
}
export function Table({
  columns,
  widths,
  classes = '',
  children,
  id,
  style = '',
}: {
  columns: string[]
  widths?: number[]
  classes?: string
  children: ReactNode
  id?: string
  style?: string
}) {
  return (
    <div className="table-wrap">
      <table id={id} className={'table ' + style}>
        {widths && (
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: w + '%' }} />
            ))}
          </colgroup>
        )}
        {!!columns.length && (
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c} className={classes.split(' ')[i] || undefined}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
export function Head({
  title,
  count,
  help,
  children,
}: {
  title: string
  count?: number
  help?: string
  children?: ReactNode
}) {
  return (
    <>
      <div className="toolbar list-head">
        <h2>{title}</h2>
        {help && <div className="help">{help}</div>}
        {count !== undefined && <div className="admin-products-summary">Всего: {count}</div>}
      </div>
      {children && <div className="toolbar filter-row">{children}</div>}
    </>
  )
}
export function Preview({
  html,
  section = false,
  title = '',
}: {
  html: string
  section?: boolean
  title?: string
}) {
  const css = section
    ? 'html,body{background:transparent;margin:0}body{padding:18px;line-height:1.45;color:CanvasText}h2{font-size:23px;margin:0 0 12px}p{margin:0 0 10px}body *{color:inherit!important;background:none!important}'
    : 'body{padding:10px;color:#17283c;background:white;margin:0}'
  return (
    <div
      className={
        section
          ? 'text-section-preview' + (html || title ? '' : ' text-section-preview-empty')
          : html
            ? 'page-html-preview-frame'
            : 'page-html-preview-empty'
      }
    >
      {html || title ? (
        <iframe
          title="Превью"
          sandbox=""
          loading="lazy"
          tabIndex={-1}
          srcDoc={
            '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'"><style>html,body{overflow:hidden;font:14px/1.4 Arial;overflow-wrap:anywhere}img{max-width:100%;height:auto}*:first-child{margin-top:0}' +
            css +
            '</style>' +
            (section ? '<h2>' + clean(title.replaceAll('<', '&lt;')) + '</h2>' : '') +
            clean(html)
          }
        />
      ) : section ? (
        'Превью появится после добавления'
      ) : (
        'Нет содержимого'
      )}
    </div>
  )
}
export function Position({
  form,
  index,
  count,
  style,
}: {
  form: string
  index: number
  count: number
  style: string
}) {
  return index === count ? (
    <input
      aria-label="Позиция"
      form={form}
      type="number"
      name="position"
      className={'input ' + style}
      min={1}
      max={count + 1}
      defaultValue={count + 1}
    />
  ) : (
    <div className="actions">
      <Sort form={form} index={index} count={count} />
    </div>
  )
}
export function RowActions({
  user,
  exists,
  section = false,
  disabledReason,
}: {
  disabledReason?: string
  user: Session
  exists: boolean
  section?: boolean
}) {
  return (
    <>
      <button
        className={section && !exists ? 'btn primary text-section-add' : 'btn primary'}
        name="action"
        value="save"
      >
        {exists ? 'Сохранить' : 'Добавить'}
      </button>
      {exists && user.role === 'admin' && <Remove disabled={!!disabledReason} reason={disabledReason} />}
    </>
  )
}
