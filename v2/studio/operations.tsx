import { notFound } from 'next/navigation'
import { Filter } from './controls'
import {
  Form,
  RowActions,
  Position,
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
const money = (value: string) =>
  value == null
    ? '—'
    : Number(value).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽'
const date = (d: Date) =>
  d
    ? d
        .toLocaleString('ru-RU', {
          timeZone: 'Europe/Moscow',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(',', '')
    : '—'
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
        columns={['Заказ', 'Дата', 'Клиент', 'Сумма', 'Телефон / E-mail', 'Действия']}
        id="orderList"
        style="orders-table"
        classes="order-number order-date order-client order-sum order-contact order-actions"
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
            <td className="order-contact">{[r.phone, r.email].filter(Boolean).join(' ')}</td>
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
    <div className="card">
      <div className="section-title">
        <div>
          <h2>№ {r.order_number ?? id}</h2>
          <div className="muted">{date(r.ordered_at)}</div>
        </div>
        <strong>{money(r.total_sum)}</strong>
      </div>
      {r.detail_status === 'snapshot' ? (
        <>
          <div className="grid order-summary-grid">
            <div className="card">
              <div className="muted">Позиций в заказе</div>
              <b>{lines.length}</b>
            </div>
            <div className="card">
              <div className="muted">Доставка</div>
              <b>{money(r.shipping)}</b>
            </div>
            <div className="card">
              <div className="muted">Дополнительно</div>
              <b>{r.extra_name || 'Не выбрано'}</b>
              {r.extra_name && <div className="muted">{money(r.extra_price)}</div>}
            </div>
          </div>
          <h3>Состав заказа</h3>
          <Table
            style="order-items-table"
            widths={[28, 30, 14, 10, 18]}
            columns={['Продукт', 'Лицензия', 'Цена', 'Кол-во', 'Сумма']}
          >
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
                <td colSpan={4}>Курьерская доставка</td>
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
        </>
      ) : (
        <p className="help">
          Исторический заказ. Состав и цены на дату оформления не подтверждены. Сохранена исходная сумма.
        </p>
      )}
      <Form user={user} kind="note" style="order-note" row={{ ...note, legacy_id: id }}>
        <input type="hidden" name="source" value={r.source} />
        <div className="form-grid">
          <Input name="status" value={note?.status} max={100} label="Статус" />
          <div className="field">
            <span className="label">Обработка</span>
            <Check name="processed" checked={!!note?.processed} label="Заказ обработан" />
          </div>
          <Text
            name="admin_comment"
            rows={4}
            label="Комментарий менеджера"
            value={note?.admin_comment}
            limit={5000}
          />
        </div>
        <div className="actions">
          <button className="btn primary">Сохранить состояние</button>
          <span className="help">Пометки сохраняются отдельно от заказа.</span>
        </div>
      </Form>
      <h3>Реквизиты заказа</h3>
      <Table style="order-details-table" widths={[28, 72]} columns={[]}>
        <tr>
          <th>ФИО</th>
          <td>{client(r) || '—'}</td>
        </tr>
        {Object.entries(fields).map(([k, label]) =>
          r[k] != null && String(r[k]) !== '' ? (
            <tr key={k}>
              <th>{label}</th>
              <td>{String(r[k])}</td>
            </tr>
          ) : null,
        )}
      </Table>
      <div className="actions order-back">
        <Link href="orders.php">← К списку</Link>
      </div>
    </div>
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
        <Head
          title="Готовность к эксплуатации"
          help="Проверка окружения и обязательных зависимостей локального стенда 2.0."
        />
        <Table columns={['Проверка', 'Статус', 'Подробности']}>
          <tr>
            <td>PostgreSQL · каталог</td>
            <td>
              <span className="badge on">Доступен</span>
            </td>
            <td>{s.n} программ</td>
          </tr>
          <tr>
            <td>Архив · только чтение</td>
            <td>
              <span className="badge on">Доступен</span>
            </td>
            <td>
              {h.n} заказов, с составом — {h.detailed}
            </td>
          </tr>
          <tr>
            <td>Отправка писем и заявок</td>
            <td>
              <span className="badge off">Отключена</span>
            </td>
            <td>Тестовый режим</td>
          </tr>
        </Table>
      </div>
      <div className="card">
        <Head
          title="Работоспособность сайтов"
          count={targets.length}
          help="Список для проверки перед выпуском. Внешние запросы на стенде отключены."
        />
        <Table
          style="site-check-table"
          columns={['Имя сайта', 'Активность', 'Сортировка', 'Действия']}
          classes="site-check-name site-check-status site-check-sort site-check-actions"
        >
          {[...targets, {} as Row].map((r, i) => {
            const form = 'site-' + (r.legacy_id || 'add')
            return (
              <tr key={form}>
                <td className="site-check-name">
                  <input
                    aria-label="Адрес сайта"
                    placeholder="Адрес сайта"
                    className="input"
                    form={form}
                    name="site_url"
                    type="url"
                    maxLength={500}
                    required
                    defaultValue={r.url}
                  />
                </td>
                <td className="site-check-status">{r.legacy_id ? 'Не проверялся' : '—'}</td>
                <td className="site-check-sort">
                  <Position form={form} count={targets.length} index={i} style="site-check-position" />
                </td>
                <td className="site-check-actions">
                  <Form user={user} kind="site" row={r} formId={form} style="actions">
                    <RowActions user={user} exists={!!r.legacy_id} />
                  </Form>
                </td>
              </tr>
            )
          })}
        </Table>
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
