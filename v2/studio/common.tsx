import type { ReactNode } from 'react'
import type { QueryResultRow } from 'pg'
import { notFound } from 'next/navigation'
import { clean } from '@/lib/content'
import { connection, type Session } from './session'
import { Editor, Remove, EditForm } from './controls'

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
  style?: string
}) {
  return (
    <EditForm action={action} style={style} upload={upload}>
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
  max = 255,
  full = false,
}: {
  label: string
  name: string
  value?: string | number
  type?: string
  required?: boolean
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
        min={type === 'number' ? 0 : undefined}
      />
    </label>
  )
}
export function Text({
  label,
  name,
  value = '',
  rows = 3,
  limit = 100000,
}: {
  label: string
  name: string
  value?: string
  rows?: number
  limit?: number
}) {
  return (
    <label className="field full">
      <span className="label">{label}</span>
      <textarea className="textarea" name={name} defaultValue={value ?? ''} rows={rows} maxLength={limit} />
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
export function Buttons({
  user,
  exists,
  sort,
  remove = false,
}: {
  user: Session
  exists: boolean
  sort?: [number, number]
  remove?: boolean
}) {
  return (
    <div className="actions">
      <button name="action" value="save" className="btn primary">
        {exists ? 'Сохранить' : 'Добавить'}
      </button>
      {exists && sort && <Sort index={sort[0]} count={sort[1]} />}
      {exists && remove && user.role === 'admin' && <Remove />}
    </div>
  )
}
export function Sort({ index, count }: { index: number; count: number }) {
  return (
    <>
      <button
        className="btn sort-btn"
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
export function Badge({ on }: { on: boolean }) {
  return <span className={'badge ' + (on ? 'on' : 'off')}>{on ? 'Активен' : 'Скрыт'}</span>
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
  children,
  id,
  style = '',
}: {
  columns: string[]
  children: ReactNode
  id?: string
  style?: string
}) {
  return (
    <div className="table-wrap">
      <table id={id} className={'table ' + style}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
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
    <div className="toolbar">
      <div>
        <h2>{title}</h2>
        {help && <div className="help">{help}</div>}
      </div>
      {children}
      {count !== undefined && <div className="admin-products-summary">Всего: {count}</div>}
    </div>
  )
}
