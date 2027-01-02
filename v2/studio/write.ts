import { settings } from './settings'
import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import type { Session } from './session'

export class FormError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
function check(ok: unknown, message = 'Проверьте поля формы', status = 400): asserts ok {
  if (!ok) throw new FormError(message, status)
}
const entities = {
  product: 'catalog.products',
  group: 'catalog.groups',
  home: 'catalog.home_products',
  license: 'catalog.licenses',
  download: 'catalog.downloads',
  shot: 'catalog.screenshots',
  section: 'catalog.product_sections',
  news: 'content.news',
  topic: 'content.faq_categories',
  faq: 'content.faq_entries',
  page: 'content.pages',
  setting: 'site.settings',
  site: 'ops.check_targets',
} as const
const actions: Record<string, string[]> = {
  'products.php': ['product', 'home'],
  'product-edit.php': ['product'],
  'group-edit.php': ['product', 'group'],
  'groups.php': ['group'],
  'product-assets.php': ['license', 'shot', 'download', 'section'],
  'product-text-section-action.php': ['section'],
  'news.php': ['news', 'setting'],
  'news-edit.php': ['news'],
  'faq.php': ['topic', 'faq'],
  'faq-edit.php': ['faq'],
  'pages.php': ['page'],
  'page-edit.php': ['page'],
  'settings.php': ['general', 'footer'],
  'system-check.php': ['site'],
  'order-view.php': ['note'],
}
const assetTypes = ['license', 'shot', 'download', 'section']
const stale = 'Запись уже изменена. Обновите страницу и проверьте данные перед сохранением.'
type Fields = Record<string, string | number | boolean | null>
function numeric(value: string, max = 999999999) {
  check(/^\d+$/.test(value) && Number(value) <= max)
  return Number(value)
}
async function blob(db: PoolClient, file: File, image: boolean) {
  check(file.size > 0 && file.size <= 8388608, 'Файл должен занимать не более 8 МБ.')
  const data = Buffer.from(await file.arrayBuffer())
  const sha = createHash('sha256').update(data).digest('hex')
  let mime = 'application/octet-stream'
  let path = '/Uploads/v2-' + sha
  if (image) {
    const prefix = data.subarray(0, 8).toString('hex')
    const ext =
      prefix === '89504e470d0a1a0a'
        ? 'png'
        : prefix.startsWith('ffd8ff')
          ? 'jpg'
          : prefix.startsWith('47494638')
            ? 'gif'
            : ''
    check(ext, 'Используйте PNG, JPEG или GIF.')
    path = '/photos/v2-' + sha + '.' + ext
    mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
  }
  const label = file.name.replace(/[/\\\x00-\x1f]/g, '_').slice(-200)
  await db.query(
    'insert into media.objects(path,label,mime,data,sha256) values($1,$2,$3,$4,$5) on conflict(path) do nothing',
    [path, label, mime, data, sha],
  )
  return path
}
// Keep the deletion rules shared between the product list and the actual operation.
export function described(product: Record<string, unknown>) {
  return ['short_descr', 'about', 'features', 'price_descr'].some((field) =>
    String(product[field] ?? '').trim(),
  )
}
export async function orderedProducts(ids: number[]) {
  if (!ids.length) return new Set<number>()
  const { connection } = await import('./session')
  const { rows } = await connection('studio_history').query(
    `select legacy_product_id as product from sales.history where legacy_product_id=any($1::bigint[])
    union select product_id from sales.order_lines where product_id=any($1::bigint[])`,
    [ids],
  )
  return new Set(rows.map((r) => Number(r.product)))
}
export async function mutate(
  db: PoolClient,
  session: Session,
  screen: string,
  form: FormData,
  params: URLSearchParams,
  revisions: Record<string, string>,
) {
  const val = (key: string, limit = 500000) => {
    const value = String(form.get(key) ?? '').replace(/\r\n/g, '\n')
    check(value.length <= limit && !value.includes('\0'))
    return value
  }
  const required = (k: string, n = 255) => {
    const s = val(k, n).trim()
    check(s, 'Заполните обязательные поля.')
    return s
  }
  const kind = val('kind')
  const action = val('action') || 'save'
  let id = numeric(val('id') || '0')
  check(actions[screen]?.includes(kind), 'Действие недоступно', 403)
  const audit = async () => {
    await db.query('insert into studio.audit(actor,action,entity,entity_id) values($1,$2,$3,$4)', [
      session.login,
      action,
      kind,
      id,
    ])
  }
  if (kind === 'general' || kind === 'footer') {
    check(session.role === 'admin' && screen === 'settings.php' && action === 'save', 'Доступ ограничен', 403)
    for (const name of Object.keys(settings[kind])) {
      if (!form.has(name)) continue
      const value = val(name, 255).trim()
      check(form.has('before_' + name) && form.has('rev_' + name))
      if (value === val('before_' + name).trim()) continue
      const {
        rows: [r],
      } = await db.query(
        'select legacy_id,value,xmin::text rev from site.settings where name=$1 order by legacy_id limit 1 for update',
        [name],
      )
      check(r, stale, 409)
      if (value === r.value) {
        revisions[name] = r.rev
        continue
      }
      check(r.rev === val('rev_' + name), stale, 409)
      if (name === 'ContactEmail' || (name === 'FooterEmail' && value))
        check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Укажите корректный адрес электронной почты.')
      if (name === 'DealersEditPageAccess' && value)
        check(/^\d+(?:\s*,\s*\d+)*$/.test(value), 'Укажите номера страниц через запятую.')
      if (['LastOrderNumber', 'LastLetterNum', 'DealersOrderTime', 'NumberRecordsPerPage'].includes(name)) {
        check(/^\d{1,9}$/.test(value), name + ' — укажите целое неотрицательное число.')
        if (name === 'NumberRecordsPerPage')
          check(Number(value) > 0, 'Количество записей должно быть больше нуля.')
        if (name === 'LastOrderNumber' || name === 'LastLetterNum') {
          const { connection } = await import('./session')
          const {
            rows: [floor],
          } = await connection('studio_history').query('select last_number,last_letter from sales.numbering')
          check(
            floor &&
              BigInt(value) >= BigInt(name === 'LastOrderNumber' ? floor.last_number : floor.last_letter),
            'Номер не может быть меньше последнего номера в архиве.',
          )
        }
      }
      id = r.legacy_id
      const result = await db.query(
        'update site.settings set value=$1 where legacy_id=$2 returning xmin::text rev',
        [value, id],
      )
      revisions[name] = result.rows[0].rev
      await audit()
    }
    return 'settings.php#' + kind
  }
  if (kind === 'note') {
    check(session.role === 'admin' && id && action === 'save')
    const source = val('source')
    check(['csOrders', 'csOrdersV15'].includes(source) && id === Number(params.get('id')))
    check(!params.has('source') || params.get('source') === source)
    const { connection } = await import('./session')
    check(
      (
        await connection('studio_history').query(
          'select 1 from sales.history where source=$1 and legacy_id=$2 and ($3::boolean or (select count(*) from sales.history where legacy_id=$2)=1)',
          [source, id, params.has('source')],
        )
      ).rowCount,
    )
    const existing = await db.query(
      'select xmin::text rev from studio.order_notes where source=$1 and legacy_id=$2',
      [source, id],
    )
    check((existing.rows[0]?.rev ?? '') === val('rev'), stale, 409)
    if (!val('status').trim() && !val('admin_comment').trim() && !form.has('processed')) {
      await db.query('delete from studio.order_notes where source=$1 and legacy_id=$2', [source, id])
    } else
      await db.query(
        `insert into studio.order_notes values($1,$2,$3,$4,$5)
   on conflict(source,legacy_id) do update set status=excluded.status,processed=excluded.processed,admin_comment=excluded.admin_comment`,
        [source, id, val('status', 100), form.has('processed'), val('admin_comment', 5000)],
      )
    await audit()
    return 'order-view.php?id=' + id + (params.has('source') ? '&source=' + source : '')
  }
  const table = entities[kind as keyof typeof entities]
  const {
    rows: [old],
  } = id
    ? await db.query(`select *,xmin::text rev from ${table} where legacy_id=$1 for update`, [id])
    : { rows: [] }
  if (id) check(old && old.rev === val('rev'), stale, 409)
  let dest = screen
  let parent = 0
  let partition = ''
  let values: number[] = []
  if (assetTypes.includes(kind)) {
    parent = numeric(val('product_id'))
    check(parent > 0 && (screen === 'product-text-section-action.php' || parent === Number(params.get('id'))))
    const field = kind === 'section' ? 'product_id' : 'soft_product_id'
    check(!old || Number(old[field]) === parent)
    partition = ' where ' + field + '=$1'
    values = [parent]
    dest = 'product-assets.php?id=' + parent + '#' + kind
  }
  if (kind === 'faq') {
    partition = ' where category_id=$1'
    values = [action === 'save' ? numeric(required('category_id')) : Number(old?.category_id || 0)]
  }
  if (screen === 'faq.php' || screen === 'faq-edit.php')
    dest = 'faq.php?topic=' + numeric(val('topic_filter') || '0')
  if (screen === 'group-edit.php' && kind === 'product') {
    check(
      ['up', 'down', 'active'].includes(action) && Number(old?.soft_group_id) === Number(params.get('id')),
    )
    partition = ' where soft_group_id=$1'
    values = [Number(params.get('id'))]
    dest = 'group-edit.php?id=' + values[0]
  }
  async function saveOrder(ids: (string | number)[]) {
    await db.query(
      `update ${table} t set sort_order=x.pos from unnest($1::bigint[]) with ordinality x(id,pos)
      where t.legacy_id=x.id and t.sort_order<>x.pos`,
      [ids],
    )
  }
  if (kind === 'home') dest = 'products.php#home-products'
  if (action === 'active') {
    check(id && (assetTypes.includes(kind) || ['topic', 'product', 'group', 'news', 'faq'].includes(kind)))
    const field = kind === 'news' ? 'is_published' : 'is_active'
    const value = val('active')
    check(['0', '1', ''].includes(value))
    await db.query(`update ${table} set ${field}=$1 where legacy_id=$2`, [value === '1', id])
  } else if (action === 'delete') {
    check(
      id && kind !== 'setting' && (kind === 'home' || session.role === 'admin'),
      'Недостаточно прав для удаления.',
      403,
    )
    if (kind === 'news') check(!old.is_published, 'Сначала снимите новость с публикации.', 409)
    if (kind === 'topic')
      check(
        !(await db.query('select 1 from content.faq_entries where category_id=$1 limit 1', [id])).rowCount,
        'Нельзя удалить непустую тему.',
        409,
      )
    if (kind === 'product') {
      check(!described(old), 'Нельзя удалить продукт с описанием.', 409)
      check(!(await orderedProducts([id])).size, 'Продукт используется в заказе.', 409)
      check(
        !(
          await db.query(
            `select 1 from catalog.licenses where soft_product_id=$1 union all select 1 from catalog.downloads where soft_product_id=$1
       union all select 1 from catalog.screenshots where soft_product_id=$1 union all select 1 from catalog.product_sections where product_id=$1
       union all select 1 from catalog.home_products where soft_product_id=$1`,
            [id],
          )
        ).rowCount,
        'Сначала проверьте ресурсы и главную страницу.',
        409,
      )
      await db.query('delete from catalog.product_seo where product_id=$1', [id])
    }
    if (kind === 'page')
      check(
        !['MainPage', 'Support', 'Contacts', 'Requisites'].includes(old.page_name),
        'Системная страница используется.',
        409,
      )
    await db.query(`delete from ${table} where legacy_id=$1`, [id])
    if (kind === 'product') dest = 'products.php'
    if (kind === 'news') dest = 'news.php'
    if (kind === 'page') dest = 'pages.php'
    if (kind === 'group') dest = 'groups.php'
  } else if (action === 'up' || action === 'down') {
    check(id && Object.hasOwn(old, 'sort_order'))
    const { rows } = await db.query(
      `select legacy_id from ${table}${partition} order by sort_order,legacy_id for update`,
      values,
    )
    const i = rows.findIndex((r) => Number(r.legacy_id) === id)
    const j = i + (action === 'up' ? -1 : 1)
    check(i >= 0 && rows[j], 'Невозможно переместить запись')
    const ids = rows.map((r) => r.legacy_id)
    ids.splice(j, 0, ...ids.splice(i, 1))
    await saveOrder(ids)
  } else {
    check(action === 'save')
    const active = old && (assetTypes.includes(kind) || kind === 'topic') ? old.is_active : form.has('active')
    const data: Fields = {}
    if (
      (!id && !['page', 'setting', 'news'].includes(kind)) ||
      (kind === 'faq' && Number(old?.category_id) !== values[0])
    ) {
      data.sort_order = (
        await db.query(`select coalesce(max(sort_order),0)+1 n from ${table}${partition}`, values)
      ).rows[0].n
    }
    if (assetTypes.includes(kind)) {
      if (kind === 'section') Object.assign(data, { product_id: parent, resolved_product_id: parent })
      else Object.assign(data, { soft_product_id: parent, resolved_soft_product_id: parent })
      data.is_active = active
    }
    switch (kind) {
      case 'product': {
        const group = numeric(required('group'))
        Object.assign(data, {
          name: required('name', 127),
          soft_group_id: group,
          resolved_soft_group_id: group,
          is_active: active,
          order_allowed: form.has('orderAllow'),
          sort_order: numeric(val('orderIndex') || '0'),
          price_descr: val('priceDescr', 250),
          price_comment: old?.price_comment || '',
          short_descr: val('shortDescr'),
          about: val('about'),
          features: val('features'),
        })
        break
      }
      case 'group':
        Object.assign(data, {
          name: required('name', 127),
          description: val('description'),
          price_descr: old?.price_descr || '',
          is_active: active,
        })
        break
      case 'home': {
        check(!id)
        const product = numeric(required('product_id'))
        Object.assign(data, { soft_product_id: product, resolved_soft_product_id: product })
        break
      }
      case 'license': {
        const price = required('price').replace(',', '.')
        check(/^\d{1,7}(\.\d{1,2})?$/.test(price), 'Укажите цену с точностью до копейки.')
        Object.assign(data, { price, title: required('title') })
        break
      }
      case 'shot':
      case 'download': {
        const shot = kind === 'shot'
        const file = form.get(shot ? 'shot' : 'upload')
        const path = file instanceof File && file.size ? await blob(db, file, shot) : null
        if (shot) {
          check(old || path, 'Выберите изображение')
          Object.assign(data, {
            name: val('title', 127),
            file_full_path: path || old.file_full_path,
            file_thumb_path: path || old.file_thumb_path,
          })
        } else {
          const existing = val('file', 255)
          if (!path && existing !== old?.file_path)
            check(
              existing.startsWith('/Uploads/') &&
                (await db.query('select 1 from media.objects where path=$1', [existing])).rowCount,
              'Выберите ранее загруженный файл.',
            )
          Object.assign(data, {
            description: required('description'),
            file_path: path || existing,
            downloads: old?.downloads ?? 0,
          })
        }
        break
      }
      case 'section':
        Object.assign(data, { title: required('title'), content: val('content') })
        break
      case 'news': {
        const date = required('news_date')
        check(
          /^\d{4}-\d\d-\d\d$/.test(date) &&
            Number.isFinite(Date.parse(date)) &&
            new Date(date).toISOString().startsWith(date),
        )
        Object.assign(data, {
          title: required('title', 127),
          short_descr: val('short_descr'),
          full_descr: val('full_descr'),
          published_on_epoch: Date.parse(date) / 1000,
          is_published: form.has('is_publish'),
          photo_full_path: old?.photo_full_path || '',
          photo_thumb_path: old?.photo_thumb_path || '',
        })
        dest = 'news.php'
        break
      }
      case 'topic':
        Object.assign(data, { title: required('title'), is_active: active })
        break
      case 'faq': {
        const category = numeric(required('category_id'))
        Object.assign(data, {
          category_id: category,
          resolved_category_id: category,
          question: required('question', 5000),
          answer: val('answer'),
          is_active: active,
        })
        dest = 'faq.php?topic=' + category
        break
      }
      case 'page': {
        Object.assign(data, {
          page_name: old?.page_name || required('page_name', 127),
          content: val('content'),
        })
        dest = 'pages.php'
        break
      }
      case 'setting': {
        check(old && screen === 'news.php' && old.name === 'HomeNewsCount')
        data.value = String(numeric(required('value'), 50))
        break
      }
      case 'site': {
        const url = required('site_url', 500)
        check(/^https?:\/\/[^\s]+$/.test(url), 'Укажите URL сайта.')
        data.url = url
        break
      }
    }
    const cols = Object.keys(data)
    if (!id) {
      const sql = `insert into ${table} (${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning legacy_id`
      id = Number((await db.query(sql, Object.values(data))).rows[0].legacy_id)
      if (form.has('position') && (assetTypes.includes(kind) || kind === 'topic' || kind === 'site')) {
        const { rows } = await db.query(
          `select legacy_id from ${table}${partition} order by sort_order,legacy_id for update`,
          values,
        )
        const ids = rows.map((r) => Number(r.legacy_id)).filter((other) => other !== id)
        const position = numeric(required('position'), ids.length + 1)
        check(position >= 1)
        ids.splice(position - 1, 0, id)
        await saveOrder(ids)
      }
    } else {
      await db.query(
        `update ${table} set ${cols.map((k, i) => k + '=$' + (i + 1))} where legacy_id=$${cols.length + 1}`,
        [...Object.values(data), id],
      )
    }
    if (kind === 'product') {
      await db.query(
        `insert into catalog.product_seo(product_id,resolved_product_id,seo_title,seo_description,seo_keywords,is_indexable)
      values ($1,$1,$2,$3,$4,$5) on conflict(product_id) do update set seo_title=excluded.seo_title,
       seo_description=excluded.seo_description,seo_keywords=excluded.seo_keywords,is_indexable=excluded.is_indexable`,
        [
          id,
          val('seoTitle', 255),
          val('seoDescription', 500),
          val('seoKeywords') || null,
          form.has('seoIndexable'),
        ],
      )
      dest = 'product-edit.php?id=' + id
    }
    if (kind === 'group') dest = 'group-edit.php?id=' + id
    if (kind === 'topic') dest = 'faq.php?topic=' + id
  }
  await audit()
  return dest
}
