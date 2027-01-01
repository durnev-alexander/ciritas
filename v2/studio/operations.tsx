import { notFound } from 'next/navigation'
import { Filter } from './controls'
import {
  Form,
  Buttons,
  Input,
  Text,
  Check,
  Link,
  Table,
  Head,
  list,
  type Context,
  type Row,
} from './common'
const money = (value: string) => (value == null ? '—' : String(value).replace('.', ',') + ' ₽')
const date = (d: Date) =>
  d ? d.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short' }) : '—'
const client = (r: Row) => [r.last_name, r.first_name, r.middle_name].filter(Boolean).join(' ')
const orderLink = (r: Row) =>
  'order-view.php?id=' + r.legacy_id + (Number(r.matches) > 1 ? '&source=' + r.source : '')
export async function Orders() {
  const orders = await list(
    `select h.legacy_id,h.source,h.order_number,h.ordered_at,h.total_sum,p.organization,p.first_name,p.middle_name,p.last_name,p.phone,p.email,
 count(*) over(partition by h.legacy_id) matches from sales.history h left join sales.order_parties p using(source,legacy_id)
 order by h.ordered_at desc nulls last,h.legacy_id desc,h.source limit 200`,
    [],
    true,
  )
  return (
    <div className="card">
      <Head title="Список заказов" help="Последние 200 заказов через сайт." count={orders.length}>
        <Filter id="orderList" placeholder="Номер или заказчик..." />
      </Head>
      <Table
        columns={['Заказ', 'Дата', 'Заказчик', 'Сумма', 'Контакты', 'Действия']}
        id="orderList"
        style="orders-table"
      >
        {orders.map((r) => (
          <tr
            key={r.source + r.legacy_id}
            data-filter={[r.order_number, client(r), r.organization, r.email].join(' ')}
          >
            <td className="order-number">
              <b>№ {r.order_number ?? r.legacy_id}</b>
            </td>
            <td className="order-date">{date(r.ordered_at)}</td>
            <td className="order-client">{r.organization || client(r) || '—'}</td>
            <td className="order-sum">{money(r.total_sum)}</td>
            <td className="order-contact">
              {r.phone}
              <br />
              {r.email}
            </td>
            <td className="order-actions">
              <Link href={orderLink(r)}>Открыть</Link>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
const fields: Record<string, string> = {
  organization: 'Организация',
  legal_address: 'Юридический адрес',
  post_address: 'Почтовый адрес',
  inn: 'ИНН',
  kpp: 'КПП',
  okpo: 'ОКПО',
  okonh: 'ОКОНХ',
  bank: 'Банк',
  bik: 'БИК',
  settlement_account: 'Расчётный счёт',
  correspondent_account: 'Корреспондентский счёт',
  phone: 'Телефон',
  fax: 'Факс',
  email: 'Электронная почта',
  referral_source: 'Откуда узнали',
  comments: 'Комментарий',
}
export async function OrderView({ user, id, source }: Context) {
  const rows = await list(
    `select * from sales.history h left join sales.order_parties p using(source,legacy_id) where legacy_id=$1 and ($2='' or source=$2)`,
    [id, source],
    true,
  )
  if (!rows.length) notFound()
  if (rows.length > 1)
    return (
      <div className="card">
        <Head title="Выберите заказ" help="В разных источниках совпал ID." />
        {rows.map((r) => (
          <Link key={r.source} href={orderLink({ ...r, matches: rows.length })}>
            {r.source} · № {r.order_number} · {date(r.ordered_at)}
          </Link>
        ))}
      </div>
    )
  const [r] = rows
  const key = [r.source, id]
  const lines = await list(
    'select * from sales.order_lines where source=$1 and legacy_id=$2 order by position',
    key,
    true,
  )
  const [note] = await list(
    'select *,xmin::text rev from studio.order_notes where source=$1 and legacy_id=$2',
    key,
  )
  return (
    <>
      <div className="card">
        <Head title={'№ ' + (r.order_number ?? id)} help={date(r.ordered_at)}>
          <strong>{money(r.total_sum)}</strong>
          <Link href="orders.php">← Заказы</Link>
        </Head>
        {r.detail_status === 'snapshot' ? (
          <Table columns={['Программа', 'Лицензия', 'Цена', 'Количество', 'Сумма']}>
            {lines.map((l) => (
              <tr key={l.position}>
                <td>{l.product_name}</td>
                <td>{l.title}</td>
                <td>{money(l.unit_price)}</td>
                <td>{l.quantity}</td>
                <td>{money(l.line_total)}</td>
              </tr>
            ))}
            {Number(r.shipping) > 0 && (
              <tr>
                <td colSpan={4}>Доставка</td>
                <td>{money(r.shipping)}</td>
              </tr>
            )}
            {r.extra_name && (
              <tr>
                <td colSpan={4}>{r.extra_name}</td>
                <td>{money(r.extra_price)}</td>
              </tr>
            )}
          </Table>
        ) : (
          <div className="help">
            Исторический заказ. Состав и цены на дату оформления не подтверждены. Сохранена исходная сумма.
          </div>
        )}
      </div>
      <div className="card">
        <Head title="Данные заказчика" />
        <Table columns={['Поле', 'Значение']}>
          <tr>
            <td>ФИО</td>
            <td>{client(r) || '—'}</td>
          </tr>
          {Object.entries(fields).map(([k, label]) =>
            r[k] != null && String(r[k]) !== '' ? (
              <tr key={k}>
                <td>{label}</td>
                <td>{String(r[k])}</td>
              </tr>
            ) : null,
          )}
        </Table>
      </div>
      <div className="card">
        <Head
          title="Обработка"
          help="Пометки сохраняются отдельно от заказа. Чтобы снять пометку, очистите оба поля и флажок."
        />
        <Form user={user} kind="note" row={{ ...note, legacy_id: id }}>
          <input type="hidden" name="source" value={r.source} />
          <div className="form-grid">
            <Input name="status" value={note?.status} max={100} label="Статус" />
            <Check name="processed" checked={!!note?.processed} label="Заказ обработан" />
            <Text
              name="admin_comment"
              label="Комментарий администратора"
              value={note?.admin_comment}
              limit={5000}
            />
          </div>
          <Buttons user={user} exists />
        </Form>
      </div>
    </>
  )
}

export async function CheckSystem({ user }: Context) {
  const [s] = await list('select count(*) n from catalog.products')
  const [h] = await list(
    "select count(*) n,count(*) filter(where detail_status='snapshot') detailed from sales.history",
    [],
    true,
  )
  const targets = await list('select *,xmin::text rev from ops.check_targets order by sort_order,legacy_id')
  const log = await list('select * from studio.audit order by id desc limit 20')
  return (
    <>
      <div className="card">
        <Head title="Состояние системы" help="Локальный стенд 2.0" />
        <Table columns={['Проверка', 'Результат']}>
          <tr>
            <td>PostgreSQL · каталог</td>
            <td>{s.n} программ</td>
          </tr>
          <tr>
            <td>Архив · только чтение</td>
            <td>
              {h.n} заказов, с составом — {h.detailed}
            </td>
          </tr>
          <tr>
            <td>Отправка писем и заявок</td>
            <td>Отключена</td>
          </tr>
        </Table>
      </div>
      <div className="card">
        <Head
          title="Контрольные адреса"
          help="Список для проверки перед выпуском. Внешние запросы на стенде отключены."
        />
        {[...targets, {} as Row].map((r, i) => (
          <Form style="edit-row" user={user} kind="site" row={r} key={i}>
            <Input
              name="site_url"
              label={r.legacy_id ? 'Адрес сайта' : 'Новый адрес'}
              value={r.url}
              required
              type="url"
              max={500}
            />
            <Buttons user={user} exists={!!r.legacy_id} remove sort={[i, targets.length]} />
          </Form>
        ))}
      </div>
      <div className="card">
        <Head title="Последние действия" />
        <Table columns={['Время, МСК', 'Пользователь', 'Действие', 'Запись']}>
          {log.map((r) => (
            <tr key={r.id}>
              <td>{date(r.at)}</td>
              <td>{r.actor}</td>
              <td>{r.action}</td>
              <td>
                {r.entity} {r.entity_id}
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  )
}
