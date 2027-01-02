import { described, orderedProducts } from './write'
import { Editor } from './editor'
import { notFound } from 'next/navigation'
import { Rich, clean } from '@/lib/content'
import { Filter, Remove, SectionDialog, Picker, ShotViewer } from './controls'
import {
  Form,
  RowActions,
  Position,
  Preview,
  type Row,
  Input,
  Text,
  Html,
  Check,
  Link,
  Table,
  Head,
  Activity,
  Sort,
  list,
  record,
  type Context,
} from './common'

const groupsSql = 'select *,xmin::text rev from catalog.groups order by sort_order,legacy_id'
export async function Products({ user }: Context) {
  const rows = await list(`select p.*,p.xmin::text rev,g.name group_name,
    exists(select from catalog.licenses where soft_product_id=p.legacy_id union all select from catalog.screenshots where soft_product_id=p.legacy_id
      union all select from catalog.downloads where soft_product_id=p.legacy_id union all select from catalog.product_sections where product_id=p.legacy_id
      union all select from catalog.home_products where soft_product_id=p.legacy_id) used
    from catalog.products p left join catalog.groups g on g.legacy_id=p.resolved_soft_group_id order by g.sort_order,g.legacy_id,p.sort_order,p.legacy_id`)
  const ordered = await orderedProducts(
    user.role === 'admin'
      ? rows.filter((row) => !row.used && !described(row)).map((r) => Number(r.legacy_id))
      : [],
  )
  const featured = await list(
    `select h.*,h.xmin::text rev,p.name,p.is_active from catalog.home_products h join catalog.products p on p.legacy_id=h.soft_product_id order by h.sort_order,h.legacy_id`,
  )
  const options = rows.filter((r) => !featured.some((h) => r.legacy_id === h.soft_product_id))
  return (
    <>
      <div className="card">
        <Head title="Список программ" help="Все программы из базы данных." count={rows.length} />
        <div className="toolbar products-filter-row">
          <Filter
            id="productsTable"
            groups={[...new Set(rows.map((r) => r.group_name))]}
            placeholder="Поиск по названию..."
          />
          <a href="product-edit.php" className="btn primary products-add-button">
            + Добавить продукт
          </a>
        </div>
        <Table
          columns={['ID', 'Название', 'Группа', 'Видимость', 'Заказ', 'Действия']}
          id="productsTable"
          style="products-table"
          classes="product-id product-name product-group product-status product-order products-actions-head"
        >
          {rows.map((r) => (
            <tr key={r.legacy_id} data-filter={r.name} data-group={r.group_name}>
              <td>{r.legacy_id}</td>
              <td>
                <b>{r.name}</b>
                <Rich className="help product-short-html" body={r.short_descr} />
              </td>
              <td>{r.group_name}</td>
              <td>
                <Activity user={user} kind="product" row={r} labels={['Активен', 'Скрыт']} />
              </td>
              <td>
                <span className={'badge ' + (r.order_allowed ? 'on' : 'off')}>
                  {r.order_allowed ? 'Разрешён' : 'Запрещён'}
                </span>
              </td>
              <td className="products-actions-cell">
                <div className="actions">
                  <Link href={'product-edit.php?id=' + r.legacy_id}>Изменить</Link>
                  <Link href={'product-assets.php?id=' + r.legacy_id}>Ресурсы</Link>
                  {user.role === 'admin' && (
                    <Form user={user} kind="product" row={r}>
                      <Remove
                        disabled={r.used || described(r) || ordered.has(Number(r.legacy_id))}
                        reason="У продукта есть описание, ресурсы или связанные записи."
                      />
                    </Form>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </div>
      <div className="card products-tools-card" id="home-products">
        <Head
          title="Продукты на главной"
          help="Состав и порядок программ, которые показываются на главной странице публичного сайта."
          count={featured.length}
        />
        <Table
          style="products-table home-products-table"
          classes="home-products-number home-products-name home-products-sort home-products-actions"
          columns={['Номер', 'Название', 'Сортировка', 'Действия']}
        >
          {featured.map((r, i) => (
            <tr key={r.legacy_id}>
              <td className="home-products-number">{i + 1}</td>
              <td className="home-products-name">
                <strong>{r.name}</strong>
                {!r.is_active && <span className="badge off">Неактивен</span>}
              </td>
              <td className="home-products-sort">
                <Form user={user} kind="home" row={r} style="actions">
                  <Sort index={i} count={featured.length} />
                </Form>
              </td>
              <td className="home-products-actions">
                <Form user={user} kind="home" row={r}>
                  <button className="btn danger" name="action" value="delete">
                    Убрать
                  </button>
                </Form>
              </td>
            </tr>
          ))}
        </Table>
        {options.length > 0 && (
          <div className="products-add-home">
            <h3>Добавить программу на главную</h3>
            <Form user={user} kind="home" style="toolbar products-add-home-form">
              <select className="select" name="product_id" aria-label="Добавить программу">
                {options.map((r) => (
                  <option key={r.legacy_id} value={r.legacy_id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button className="btn primary">Добавить</button>
            </Form>
          </div>
        )}
      </div>
    </>
  )
}
export async function ProductEdit({ id, user }: Context) {
  const [p] = id
    ? await list(
        `select p.*,p.xmin::text rev,s.seo_title,s.seo_description,s.seo_keywords,s.is_indexable
 from catalog.products p left join catalog.product_seo s on s.product_id=p.legacy_id where p.legacy_id=$1`,
        [id],
      )
    : [{}]
  if (!p) notFound()
  const groups = await list(groupsSql)
  return (
    <div className="card">
      <Form kind="product" user={user} row={p}>
        <div className="form-grid">
          <Input label="Название" name="name" max={127} required value={p.name} />
          <label className="field">
            <span className="label">Группа</span>
            <select name="group" className="select" required defaultValue={p.soft_group_id}>
              {groups.map((g) => (
                <option key={g.legacy_id} value={g.legacy_id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <Input type="number" name="orderIndex" label="Порядок" value={p.sort_order ?? 0} />
          <div className="field">
            <Check checked={p.is_active} label="Активен на сайте" />
            <Check name="orderAllow" checked={p.order_allowed ?? false} label="Разрешить оформление заказа" />
          </div>
          <Html label="Краткое описание (HTML)" name="shortDescr" body={p.short_descr} />
          <Text label="Описание цены" name="priceDescr" value={p.price_descr} limit={250} />
          <Html label="О программе (HTML)" name="about" body={p.about} />
          <Html label="Возможности (HTML)" name="features" body={p.features} />
          <div className="field full seo-heading">
            <h2>SEO и продвижение</h2>
            <div className="help">
              Настройки для поисковых систем. Если SEO-заголовок пустой, используется название программы.
              Пустое описание не добавляет meta description.
            </div>
          </div>
          <Input
            full
            placeholder="Название программы и решаемая задача — ЦИРИТАС"
            name="seoTitle"
            label="SEO Title (до 255 символов)"
            value={p.seo_title}
          />
          <Text
            name="seoDescription"
            placeholder="Краткое и конкретное описание преимуществ программы"
            label="Meta Description (до 500 символов)"
            limit={500}
            value={p.seo_description}
          />
          <Text
            name="seoKeywords"
            placeholder="Один запрос на строку"
            help="Запросы сохраняются только в админке. Поисковые системы не используют метатег keywords для ранжирования."
            label="Целевые поисковые запросы (для планирования, не meta keywords)"
            value={p.seo_keywords}
          />
          <div className="field full">
            <Check
              checked={p.is_indexable}
              name="seoIndexable"
              label="Разрешить индексацию программы поисковыми системами"
            />
            <div className="help">При отключении страница получает noindex и исключается из Sitemap.</div>
          </div>
        </div>
        <div className="actions product-edit-actions">
          <button className="btn primary">Сохранить</button>
          {id ? (
            <Link href={'product-assets.php?id=' + id}>Файлы, скриншоты и цены</Link>
          ) : (
            <button type="button" className="btn" disabled>
              Файлы, скриншоты и цены
            </button>
          )}
          <a className="btn product-edit-back" href="products.php">
            Отмена
          </a>
        </div>
      </Form>
    </div>
  )
}

export async function Groups({ user }: Context) {
  const rows = await list(
    `select g.*,g.xmin::text rev,(select count(*)::int from catalog.products p where p.soft_group_id=g.legacy_id) products from catalog.groups g order by sort_order,legacy_id`,
  )
  return (
    <div className="card">
      <Head
        title="Служебный справочник"
        help="Группы используются только в админке. Порядок групп определяет их сортировку на публичной странице продуктов."
        count={rows.length}
      >
        <Filter id="groupsTable" placeholder="Поиск по названию группы..." />
        <Link href="group-edit.php" primary>
          + Добавить группу
        </Link>
      </Head>
      <Table
        style="groups-table"
        id="groupsTable"
        columns={['Группа', 'Описание', 'Продуктов', 'Статус', 'Сортировка', 'Действия']}
      >
        {rows.map((r, i) => (
          <tr key={r.legacy_id} data-filter={r.name}>
            <td>
              <b>{r.name}</b>
            </td>
            <td>{r.description}</td>
            <td>{r.products}</td>
            <td>
              <Activity user={user} kind="group" row={r} label="Активна" labels={['Активна', 'Скрыта']} />
            </td>
            <td>
              <Form user={user} row={r} kind="group" style="actions">
                <Sort index={i} count={rows.length} />
              </Form>
            </td>
            <td>
              <div className="actions">
                <Link href={'group-edit.php?id=' + r.legacy_id}>Изменить</Link>
                {user.role === 'admin' && (
                  <Form user={user} row={r} kind="group">
                    <Remove disabled={!!r.products} reason="В группе есть продукты." />
                  </Form>
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
export async function GroupEdit({ user, id }: Context) {
  const g = await record('catalog.groups', id)
  const rows = await list(
    'select legacy_id,name,is_active,xmin::text rev from catalog.products where soft_group_id=$1 order by sort_order,legacy_id',
    [id],
  )
  return (
    <>
      <div className="card">
        <Form user={user} row={g} kind="group">
          <div className="form-grid">
            <Input name="name" label="Название" required max={127} value={g.name} />
            <div className="field">
              <span className="label">Статус</span>
              <Check checked={g.is_active} label="Показывать как активную" />
            </div>
            <Text name="description" label="Описание" value={g.description} rows={5} />
          </div>
          <div className="actions">
            <button className="btn primary">Сохранить</button>
            <Link href="groups.php">Отмена</Link>
          </div>
        </Form>
      </div>
      {!!id && (
        <div className="card">
          <Head
            title="Программы группы"
            help="Программы показаны в порядке их индекса сортировки. Стрелки меняют этот индекс внутри текущей группы."
            count={rows.length}
          />
          <Table
            style="group-products-table"
            columns={['Программа', 'Статус', 'Сортировка']}
            classes="group-product-name group-product-status group-product-sort"
          >
            {rows.map((r, i) => (
              <tr key={r.legacy_id}>
                <td className="group-product-name">
                  <b>{r.name}</b>
                </td>
                <td className="group-product-status">
                  <Activity
                    user={user}
                    kind="product"
                    row={r}
                    label="Активна"
                    labels={['Активна', 'Скрыта']}
                  />
                </td>
                <td className="group-product-sort">
                  <Form user={user} row={r} kind="product" style="actions">
                    <Sort index={i} count={rows.length} />
                  </Form>
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  )
}
const resources = [
  {
    kind: 'download',
    table: 'downloads',
    title: 'Файлы для скачивания',
    help: 'Можно загрузить новый файл в каталог Uploads или оставить существующее имя файла.',
    style: 'asset-files-table',
    prefix: 'asset',
    labels: ['Описание', 'Файл'],
    classes: 'asset-description asset-file',
  },
  {
    kind: 'license',
    table: 'licenses',
    title: 'Цены на лицензии',
    help: 'Здесь укажите все виды лицензий и их цены',
    style: 'asset-prices-table',
    prefix: 'asset-price',
    labels: ['Название', 'Цена'],
    classes: 'asset-price-title asset-price-value',
  },
  {
    kind: 'shot',
    table: 'screenshots',
    title: 'Скриншоты',
    help: 'Скриншоты выводятся в заданном порядке. Первый активный скриншот используется как изображение программы в списках.',
    style: 'asset-shots-table',
    prefix: 'asset-shot',
    labels: ['Скрин', 'Описание'],
    classes: 'asset-shot asset-shot-description',
  },
  {
    kind: 'section',
    table: 'product_sections',
    title: 'Текстовые разделы',
    help: 'Дополнительные HTML-разделы выводятся на странице программы после блока «Возможности».',
    style: 'product-text-sections-table',
    prefix: 'text-section',
    labels: ['Превью', 'Заголовок'],
    classes: 'text-section-preview-col text-section-title',
  },
]
export async function Assets({ user, id }: Context) {
  if (!id) notFound()
  const product = await record('catalog.products', id)
  const cards = await Promise.all(
    resources.map(async ({ kind, table, title, help, style, prefix, labels, classes }) => {
      const section = kind === 'section',
        file = kind === 'download',
        shot = kind === 'shot'
      const rows = await list(
        `select *,xmin::text rev from catalog.${table} where ${section ? 'product_id' : 'soft_product_id'}=$1 order by sort_order,legacy_id`,
        [id],
      )
      return (
        <div className="card" id={kind} key={kind}>
          <Head title={title} help={help} count={rows.length} />
          <Table
            columns={[...labels, 'Активен', 'Сортировка', 'Действия']}
            style={style}
            classes={classes + ' ' + prefix + '-active ' + prefix + '-sort ' + prefix + '-action'}
          >
            {[...rows, {} as Row].map((r, i) => {
              const exists = !!r.legacy_id,
                form = kind + '-' + (r.legacy_id || 'add')
              const image = r.file_full_path || r.file_thumb_path || ''
              const preview = image.startsWith('/photos/v2-') ? '/admin-modern' + image : image
              return (
                <tr key={form} className={section && exists ? 'text-section-row' : undefined}>
                  {file ? (
                    <>
                      <td className="asset-description">
                        <input
                          aria-label="Описание"
                          className="input"
                          form={form}
                          name="description"
                          required
                          placeholder="Описание загрузки"
                          defaultValue={r.description}
                        />
                      </td>
                      <td
                        className="asset-file"
                        title={
                          exists
                            ? 'ID ' +
                              r.legacy_id +
                              ' · Скачиваний ' +
                              (Number(r.downloads) + Number(r.preview_hits))
                            : undefined
                        }
                      >
                        <Picker form={form} path={r.file_path || ''} shot={false} existing={exists} />
                      </td>
                    </>
                  ) : shot ? (
                    <>
                      <td className="asset-shot">
                        {!preview && exists && (
                          <div className="asset-shot-preview empty">Нет изображения</div>
                        )}
                        {preview && <ShotViewer src={preview} alt={r.name || ''} />}
                        <Picker form={form} path="" shot existing={exists} />
                      </td>
                      <td className="asset-shot-description">
                        <input
                          aria-label="Описание скриншота"
                          className="input"
                          form={form}
                          name="title"
                          placeholder="Описание скриншота"
                          defaultValue={r.name}
                        />
                      </td>
                    </>
                  ) : section ? (
                    <>
                      <td className="text-section-preview-col">
                        <SectionDialog
                          form={form}
                          title={r.title || ''}
                          content={r.content || ''}
                          preview={<Preview section title={r.title} html={r.content || ''} />}
                          editor={
                            <Editor
                              form={form}
                              label=""
                              name="content"
                              original={r.content || ''}
                              safe={clean(r.content || '')}
                            />
                          }
                        />
                      </td>
                      <td className="text-section-title">
                        <input
                          className="input"
                          aria-label="Заголовок раздела"
                          form={form}
                          name="title"
                          placeholder="Заголовок раздела"
                          required
                          defaultValue={r.title}
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="asset-price-title">
                        <input
                          className="input"
                          aria-label="Название лицензии"
                          form={form}
                          name="title"
                          placeholder="Название лицензии"
                          required
                          defaultValue={r.title}
                        />
                      </td>
                      <td className="asset-price-value">
                        <input
                          aria-label="Цена"
                          className="input"
                          form={form}
                          name="price"
                          inputMode="decimal"
                          required
                          defaultValue={r.price ?? '0'}
                        />
                      </td>
                    </>
                  )}
                  <td className={prefix + '-active'}>
                    {exists ? (
                      <Activity user={user} kind={kind} row={r} product={id} />
                    ) : (
                      <input type="checkbox" form={form} aria-label="Активен" name="active" defaultChecked />
                    )}
                  </td>
                  <td className={prefix + '-sort'}>
                    <Position form={form} index={i} count={rows.length} style={prefix + '-position'} />
                  </td>
                  <td className={prefix + '-action'}>
                    <Form
                      kind={kind}
                      user={user}
                      row={r}
                      product={id}
                      formId={form}
                      style="actions"
                      upload={file || shot}
                      action={section ? 'product-text-section-action.php' : undefined}
                    >
                      <RowActions user={user} exists={exists} section={section} />
                    </Form>
                  </td>
                </tr>
              )
            })}
          </Table>
        </div>
      )
    }),
  )
  return (
    <>
      {cards}
      <div className="actions assets-back">
        <Link href={'product-edit.php?id=' + id}>← К продукту</Link>
        {product.is_active && (
          <a className="btn" href={'/product.php?id=' + id} target="_blank" rel="noopener">
            Открыть на сайте ↗
          </a>
        )}
      </div>
    </>
  )
}
