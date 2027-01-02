import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { matches, passwordRecord } from './password.mjs'
import { load } from 'cheerio'
import pg from 'pg'
import { install } from '../migration/schema.mjs'
import { extract } from '../scripts/extract.mjs'

const local = (label) => new URL('../.local/' + label, import.meta.url)
function secret(label) {
  const file = local(label)
  if (!existsSync(file))
    writeFileSync(file, randomBytes(24).toString('base64url'), { flag: 'wx', mode: 0o600 })
  const value = readFileSync(file, 'utf8').trim()
  if (!/^[\w-]{32}$/.test(value)) throw Error('Unexpected local credential')
  return value
}
async function connect(database) {
  const db = new pg.Client({
    database,
    user: 'preview_owner',
    host: '127.0.0.1',
    port: 18157,
    password: readFileSync(local('pg-password'), 'utf8').trim(),
  })
  await db.connect()
  return db
}
async function seed(db, pages, cart) {
  const q = (sql, args) => db.query(sql, args)
  const insert = async (table, data) => {
    const cols = Object.keys(data)
    await q(
      `insert into ${table} (${cols}) values (${cols.map((_, i) => '$' + (i + 1))})`,
      Object.values(data),
    )
  }
  await insert('studio.users', {
    login: 'admin',
    role: 'admin',
    must_change: true,
    ...(await passwordRecord('admin')),
  })
  await insert('studio.users', {
    login: 'editor',
    role: 'editor',
    ...(await passwordRecord(secret('editor-password'))),
  })
  const [home, , news, contacts, support, ...products] = pages
  for (const { path, title, description, indexable, content } of pages.slice(0, 5)) {
    const { heading, subtitle, sections } = content
    await insert('studio.templates', {
      path,
      title,
      description,
      indexable,
      content: {
        heading,
        subtitle,
        sections: sections?.map(({ title, subtitle }) => ({ title, subtitle, body: '' })),
      },
    })
  }
  const [copy, address, phone, email] = home.content.footer
  const settings = {
    FooterCopyright: copy,
    FooterPostalAddress: address.replace(/^Почтовый адрес: |,$/g, ''),
    FooterPhone: phone.replace(/^тел\.: |,$/g, ''),
    FooterEmail: email.replace(/^email: /, ''),
    HomeNewsCount: String(home.content.news.length),
  }
  for (const [name, value] of Object.entries(settings)) await insert('site.settings', { name, value })
  for (const [i, page_name] of ['MainPage', 'Contacts', 'Requisites', 'Support'].entries()) {
    const section = i === 3 ? support.content.sections[0] : contacts.content.sections[i]
    await insert('content.pages', { page_name, content: section.body })
  }
  for (const n of [...news.content.news].reverse()) {
    const [day, month, year] = n.date.split('.').map(Number)
    await insert('content.news', {
      published_on_epoch: Date.UTC(year, month - 1, day) / 1000,
      title: n.title,
      short_descr: n.body.length > 1 ? n.body[0] : '',
      full_descr: n.body.at(-1) || '',
      photo_full_path: '',
      photo_thumb_path: '',
      is_published: true,
    })
  }
  for (const [i, t] of support.content.topics.entries())
    await insert('content.faq_categories', {
      legacy_id: t.id,
      title: t.label,
      sort_order: i,
      is_active: true,
    })
  for (const [i, t] of support.content.questions.entries())
    await insert('content.faq_entries', {
      legacy_id: t.id,
      category_id: t.topic,
      resolved_category_id: t.topic,
      question: t.label,
      answer: t.answer,
      sort_order: i,
      is_active: true,
    })
  // Internal IDs not present in public HTML are local to this rehearsal.
  await insert('catalog.groups', {
    name: 'Программы ЦИРИТАС',
    description: '',
    sort_order: 1,
    is_active: true,
    price_descr: '',
  })
  for (const { product: p, content: c, title, description, indexable } of products) {
    const id = p.id
    await insert('catalog.products', {
      legacy_id: id,
      soft_group_id: 1,
      resolved_soft_group_id: 1,
      name: p.name,
      short_descr: c.lead,
      order_allowed: p.allow,
      price_descr: '',
      about: c.about,
      features: c.features.replace(/^<h2>Возможности<\/h2>/, ''),
      sort_order: p.position,
      price_comment: '',
      is_active: true,
    })
    await insert('catalog.product_seo', {
      product_id: id,
      resolved_product_id: id,
      seo_title: title,
      seo_description: description,
      seo_keywords: null,
      is_indexable: indexable,
    })
    const parent = { soft_product_id: id, resolved_soft_product_id: id }
    if (p.homePosition !== null)
      await insert('catalog.home_products', { ...parent, sort_order: p.homePosition })
    for (const [i, l] of p.licenses.entries())
      await insert('catalog.licenses', {
        ...parent,
        legacy_id: l.id,
        title: l.label,
        price: l.price,
        sort_order: i,
        is_active: true,
      })
    for (const [i, l] of p.downloads.entries())
      await insert('catalog.downloads', {
        ...parent,
        legacy_id: l.id,
        description: l.label,
        downloads: l.count,
        file_path: '',
        sort_order: i,
        is_active: true,
      })
    for (const [i, s] of c.shots.entries())
      await insert('catalog.screenshots', {
        ...parent,
        name: s.label,
        file_full_path: s.href,
        file_thumb_path: s.src,
        sort_order: i,
        is_active: true,
      })
    for (const [i, html] of c.extras.entries()) {
      const $ = load(html, null, false)
      const title = $('h2').first().text()
      $('h2').first().remove()
      await insert('catalog.product_sections', {
        product_id: id,
        resolved_product_id: id,
        title,
        content: $.html(),
        sort_order: i,
        is_active: true,
      })
    }
  }
  for (const row of cart) await insert('front.preview_cart', row)
  await q('set constraints all immediate')
  for (const [table, pk] of Object.entries({
    'catalog.products': 'legacy_id',
    'catalog.licenses': 'legacy_id',
    'catalog.downloads': 'legacy_id',
    'content.faq_categories': 'legacy_id',
    'content.faq_entries': 'legacy_id',
    'front.preview_cart': 'id',
  })) {
    const {
      rows: [r],
    } = await q(`select greatest(max(${pk})+1,10000) n from ${table}`)
    await q(`alter table ${table} alter column ${pk} restart with ${Number(r.n)}`)
  }
}
async function setup() {
  const owner = await connect('postgres')
  try {
    for (const name of ['studio_web', 'studio_admin', 'studio_history']) {
      const { rows } = await owner.query(
        'select rolsuper,rolcreatedb,rolcreaterole from pg_roles where rolname=$1',
        [name],
      )
      if (!rows.length)
        await owner.query(`create role ${name} login password '${secret(name)}' connection limit 12`)
      else if (Object.values(rows[0]).some(Boolean) || !existsSync(local(name)))
        throw Error('Unknown database role')
    }
    if (!(await owner.query("select 1 from pg_database where datname='ciritas_studio'")).rowCount) {
      await owner.query('create database ciritas_studio template template0')
      await owner.query('revoke all on database ciritas_studio from public')
    }
    await owner.query('grant connect on database ciritas_studio to studio_web,studio_admin')
    await owner.query('grant connect on database ciritas_migration_lab to studio_history')
  } finally {
    await owner.end()
  }
  const history = await connect('ciritas_migration_lab')
  try {
    await history.query(
      'grant usage on schema sales to studio_history; grant select on sales.history,sales.order_lines,sales.order_parties,sales.cart_state,sales.numbering to studio_history',
    )
  } finally {
    await history.end()
  }
  const db = await connect('ciritas_studio')
  try {
    await db.query('begin')
    await db.query('select pg_advisory_xact_lock(200018156)')
    const fresh = !(await db.query("select to_regclass('studio.users') as t")).rows[0].t
    const sql = (file) => db.query(readFileSync(new URL(file, import.meta.url), 'utf8'))
    if (fresh) {
      const pages = await extract()
      const legacy = await connect('ciritas_preview')
      let cart
      try {
        cart = (await legacy.query('select id,cart_key,license_id,quantity from preview_cart')).rows
      } finally {
        await legacy.end()
      }
      await install(db)
      await sql('002.sql')
      await seed(db, pages, cart)
      await db.query('set constraints all immediate')
    } else if (
      !(
        await db.query(
          "select 1 from information_schema.columns where table_schema='studio' and table_name='users' and column_name='must_change'",
        )
      ).rowCount
    ) {
      // One-time transition of the original generated local account only.
      await db.query('alter table studio.users add column must_change boolean not null default false')
      const {
        rows: [admin],
      } = await db.query(
        "select salt,verifier from studio.users where login='admin' and role='admin' and enabled for update",
      )
      const legacy = local('admin-password')
      if (admin && existsSync(legacy) && (await matches(readFileSync(legacy, 'utf8').trim(), admin))) {
        const { salt, verifier } = await passwordRecord('admin')
        await db.query("delete from studio.sessions where login='admin'")
        await db.query("update studio.users set salt=$1,verifier=$2,must_change=true where login='admin'", [
          salt,
          verifier,
        ])
        await db.query(
          "insert into studio.audit(actor,action,entity) values('setup','initial_setup','account')",
        )
      }
    }
    const historyDb = await connect('ciritas_migration_lab')
    try {
      const {
        rows: [numbers],
      } = await historyDb.query('select last_number,last_letter from sales.numbering')
      if (!numbers) throw Error('Missing order counters')
      const defaults = {
        NumberRecordsPerPage: '30',
        ContactEmail: 'support@ciritas.ru',
        LastOrderNumber: numbers.last_number,
        DealersEditPageAccess: '5,6,7,8,9,10,11,12,13',
        DealersOrderTime: '20',
        LastLetterNum: numbers.last_letter,
      }
      for (const [name, value] of Object.entries(defaults))
        await db.query(
          'insert into site.settings(name,value) select $1,$2 where not exists(select from site.settings where name=$1)',
          [name, value],
        )
    } finally {
      await historyDb.end()
    }
    await sql('views.sql')
    await sql('grants.sql')
    if (fresh) {
      if ((await db.query('select count(*) n from front.pages')).rows[0].n !== '13')
        throw Error('Missing public routes')
    }
    await db.query('commit')
    console.log(
      'STUDIO READY',
      (
        await db.query(
          'select (select count(*) from front.products) products,(select count(*) from front.pages) pages,(select count(*) from front.licenses) licenses,(select count(*) from front.downloads) files',
        )
      ).rows[0],
    )
  } catch (e) {
    await db.query('rollback')
    throw e
  } finally {
    await db.end()
  }
}
setup().catch((e) => {
  console.error(e.code || e.message, e.position || '', e.stack?.match(/setup\.mjs:\d+/)?.[0])
  process.exitCode = 1
})
