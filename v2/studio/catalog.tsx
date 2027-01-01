import { notFound } from 'next/navigation'
import { Rich } from '@/lib/content'
import { Filter, Remove } from './controls'
import {
  Form,
  Buttons,
  Input,
  Text,
  Html,
  Check,
  Link,
  Table,
  Head,
  Badge,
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
                <Badge on={r.is_active} />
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
                      <Remove disabled={r.used} />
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
          columns={['Номер', 'Название', 'Сортировка', 'Действия']}
        >
          {featured.map((r, i) => (
            <tr key={r.legacy_id}>
              <td className="home-products-number">{i + 1}</td>
              <td>
                <strong>{r.name}</strong>
                {!r.is_active && <Badge on={false} />}
              </td>
              <td>
                <Form user={user} kind="home" row={r} style="actions">
                  <Sort index={i} count={featured.length} />
                </Form>
              </td>
              <td>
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
      <div className="toolbar">
        <Link href="products.php">← Продукты</Link>
        {!!id && (
          <div className="actions">
            <Link href={'product-assets.php?id=' + id}>Ресурсы</Link>
            {p.is_active && (
              <a className="btn" href={'/product.php?id=' + id} target="_blank" rel="noopener">
                На сайте ↗
              </a>
            )}
          </div>
        )}
      </div>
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
          <div className="actions">
            <Check checked={p.is_active} />
            <Check checked={p.order_allowed} name="orderAllow" label="Разрешить заказ" />
          </div>
          <Input type="number" name="orderIndex" label="Порядок" value={p.sort_order ?? 0} />
          <Html label="Краткое описание (HTML)" name="shortDescr" body={p.short_descr} />
          <Text label="Описание цены" name="priceDescr" value={p.price_descr} limit={250} />
          <Html label="О программе (HTML)" name="about" body={p.about} />
          <Html label="Возможности (HTML)" name="features" body={p.features} />
          <div className="field full">
            <h2>SEO и продвижение</h2>
          </div>
          <Input full name="seoTitle" label="SEO Title (до 255 символов)" value={p.seo_title} />
          <Text
            name="seoDescription"
            label="Meta Description (до 500 символов)"
            limit={500}
            value={p.seo_description}
          />
          <Text
            name="seoKeywords"
            label="Целевые поисковые запросы (для планирования)"
            value={p.seo_keywords}
          />
          <Check
            checked={p.is_indexable}
            name="seoIndexable"
            label="Разрешить индексацию программы поисковыми системами"
          />
        </div>
        <div className="actions">
          <button className="btn primary">Сохранить</button>
          <Link href="products.php">Отмена</Link>
        </div>
      </Form>
    </div>
  )
}
export async function Groups({ user }: Context) {
  const rows = await list(groupsSql)
  return (
    <div className="card">
      <Head title="Группы продуктов" count={rows.length}>
        <Link href="group-edit.php" primary>
          + Добавить группу
        </Link>
      </Head>
      <Table columns={['ID', 'Группа', 'Видимость', 'Сортировка', 'Действия']}>
        {rows.map((r, i) => (
          <tr key={r.legacy_id}>
            <td>{r.legacy_id}</td>
            <td>
              <b>{r.name}</b>
              <div className="help">{r.description}</div>
            </td>
            <td>
              <Badge on={r.is_active} />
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
                  <Form user={user} kind="group" row={r}>
                    <Remove />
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
    'select legacy_id,name,xmin::text rev from catalog.products where soft_group_id=$1 order by sort_order,legacy_id',
    [id],
  )
  return (
    <>
      <div className="card">
        <Form user={user} row={g} kind="group">
          <div className="form-grid">
            <Input name="name" label="Название" required max={127} value={g.name} />
            <Check checked={g.is_active} />
            <Text name="description" label="Описание" value={g.description} />
          </div>
          <div className="actions">
            <button className="btn primary">Сохранить</button>
            <Link href="groups.php">К группам</Link>
          </div>
        </Form>
      </div>
      {!!id && (
        <div className="card">
          <Head title="Продукты группы" count={rows.length} />
          {rows.map((r, i) => (
            <Form key={r.legacy_id} user={user} row={r} kind="product" style="toolbar">
              <Link href={'product-edit.php?id=' + r.legacy_id}>{r.name}</Link>
              <span className="actions">
                <Sort index={i} count={rows.length} />
              </span>
            </Form>
          ))}
        </div>
      )}
    </>
  )
}
const resources = [
  ['download', 'Файлы для скачивания', 'downloads'],
  ['license', 'Цены на лицензии', 'licenses'],
  ['shot', 'Скриншоты', 'screenshots'],
  ['section', 'Текстовые разделы', 'product_sections'],
]
export async function Assets({ id, user }: Context) {
  if (!id) notFound()
  const product = await record('catalog.products', id)
  const cards = await Promise.all(
    resources.map(async ([kind, title, table]) => {
      const section = kind === 'section',
        shot = kind === 'shot',
        file = kind === 'download'
      const rows = await list(
        `select *,xmin::text rev from catalog.${table} where ${section ? 'product_id' : 'soft_product_id'}=$1 order by sort_order,legacy_id`,
        [id],
      )
      return (
        <div className="card" id={kind} key={kind}>
          <Head
            title={title}
            count={rows.length}
            help={
              shot
                ? 'Первый активный скриншот служит обложкой в каталоге.'
                : section
                  ? 'Отображаются после основных блоков карточки.'
                  : undefined
            }
          />
          {[...rows, {}].map((r, i) => {
            const existing = Boolean(r.legacy_id)
            const image = shot && (r.file_full_path || r.file_thumb_path)
            const preview = image?.startsWith?.('/photos/v2-') ? '/admin-modern' + image : image
            return (
              <Form
                key={i}
                user={user}
                row={r}
                kind={kind}
                product={id}
                upload={shot || file}
                style="edit-row"
                action={section ? 'product-text-section-action.php' : undefined}
              >
                {!existing && <h3>Добавить запись</h3>}
                <div className="form-grid">
                  <Input
                    label={file ? 'Описание файла' : shot ? 'Подпись' : 'Название'}
                    name={file ? 'description' : 'title'}
                    required={!shot}
                    value={r.description ?? r.name ?? r.title}
                  />
                  {kind === 'license' && <Input label="Цена, ₽" name="price" required value={r.price} />}
                  {file && <Input label="Файл" name="file" value={r.file_path} />}
                  {preview && (
                    <a href={preview} target="_blank" rel="noopener">
                      <img className="thumb" src={preview} alt={r.name} />
                    </a>
                  )}
                  {(shot || file) && (
                    <label className="field">
                      <span className="label">Загрузить файл до 8 МБ</span>
                      <input
                        type="file"
                        name={shot ? 'shot' : 'upload'}
                        accept={shot ? 'image/png,image/jpeg,image/gif' : undefined}
                      />
                    </label>
                  )}
                  {section && <Html label="Содержание (HTML)" name="content" body={r.content} />}
                  <Check checked={r.is_active} />
                  {file && existing && (
                    <div className="help">
                      ID {r.legacy_id} · Скачиваний {Number(r.downloads) + Number(r.preview_hits)}
                    </div>
                  )}
                </div>
                <Buttons user={user} exists={existing} sort={[i, rows.length]} remove />
              </Form>
            )
          })}
        </div>
      )
    }),
  )
  return (
    <>
      <div className="card">
        <Head title={product.name} />
        <div className="actions">
          <Link href={'product-edit.php?id=' + id}>← Изменить продукт</Link>
          {resources.map(([k, label]) => (
            <Link key={k} href={'#' + k}>
              {label}
            </Link>
          ))}
          {product.is_active && <Link href={'/product.php?id=' + id}>На сайте</Link>}
        </div>
      </div>
      {cards}
    </>
  )
}
