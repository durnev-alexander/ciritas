import { previewDatabase } from './preview'
import { readFileSync } from 'node:fs'
import { cache } from 'react'
import { Pool } from 'pg'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

export const origin = 'https://www.ciritas.ru'
export type Card = { path: string; name: string; summary: string; image: string }
export type Article = { title: string; date: string; body: string[] }
export type Section = { title: string; subtitle: string; body: string }
export type Topic = { id: number; label: string }
export type Question = { id: number; topic: number; label: string; answer: string }
export type License = { id: number; label: string; rub: string }
export type Product = {
  id: number
  order_allowed: boolean
  licenses: License[]
  downloads: { id: number; label: string; count: string }[]
}
type Document<T> = {
  path: string
  title: string
  description: string
  indexable: boolean
  content: T & { heading: string; subtitle: string }
}
type Pages = {
  '/': { news: Article[]; footer: string[] }
  '/news.php': { news: Article[] }
  '/products.php': object
  '/contacts.php': { sections: Section[] }
  '/support.php': { sections: Section[]; topics: Topic[]; questions: Question[] }
  [k: `/product.php?id=${number}`]: {
    lead: string
    features: string
    about: string
    extras: string[]
    shots: { label: string; href: string; src: string }[]
    schemaName: string
    schemaDescription: string
  }
}

// Never fall back to credentials from the parent project or the user's environment.
const shared = globalThis as typeof globalThis & { previewDB?: Pool }
export function db() {
  return (shared.previewDB ??= new Pool({
    ...previewDatabase,
    database: 'ciritas_studio',
    user: 'studio_web',
    options: '-c search_path=front',
    password: readFileSync('.local/studio_web', 'utf8').trim(),
    max: 4,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  }))
}
export const page = cache(async <P extends keyof Pages>(path: P) => {
  const result = await db().query<Document<Pages[P]>>('select * from pages where path=$1', [path])
  return result.rows[0] ?? notFound()
})
export async function seo(path: keyof Pages): Promise<Metadata> {
  const doc = await page(path)
  return {
    title: doc.title,
    description: doc.description || undefined,
    alternates: { canonical: origin + doc.path },
    robots: doc.indexable ? undefined : 'noindex,follow',
  }
}
export async function cards(featured = false) {
  return (
    await db().query<Card>(
      `select path,name,summary,content->>'image' image
    from products join pages using(path)
    where not $1::boolean or home_position is not null
    order by case when $1 then home_position else position end`,
      [featured],
    )
  ).rows
}
export async function details(id: number) {
  const result = await db().query<Product>(
    `select p.id,p.order_allowed,
    coalesce((select json_agg(json_build_object('id',l.id,'label',l.label,'rub',l.rub::text) order by l.position)
      from licenses l where l.product_id=p.id),'[]') licenses,
    coalesce((select json_agg(json_build_object('id',d.id,'label',d.label,'count',(d.reported+d.preview_hits)::text) order by d.position)
      from downloads d where d.product_id=p.id),'[]') downloads
    from products p where p.id=$1`,
    [id],
  )
  return result.rows[0] ?? notFound()
}
export type Query = Promise<Record<string, string | string[] | undefined>>
export function idOf(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : 0
}
