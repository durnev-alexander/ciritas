import {
  Form,
  Buttons,
  Check,
  Input,
  Text,
  Html,
  Link,
  Table,
  Head,
  Badge,
  Sort,
  list,
  record,
  type Context,
  type Row,
} from './common'
import { Remove, Filter } from './controls'

export async function News({ user }: Context) {
  const rows = await list(
    "select *,xmin::text rev,to_char(published_on,'DD.MM.YYYY') as day from content.news order by published_on desc nulls last,legacy_id desc",
  )
  const [setting] = await list(
    "select *,xmin::text rev from site.settings where name='HomeNewsCount' order by legacy_id limit 1",
  )
  return (
    <>
      <div className="card">
        <Head title="Новости сайта" count={rows.length}>
          <Filter id="newsTable" placeholder="Поиск по заголовку..." />
          <Link primary href="news-edit.php">
            + Добавить новость
          </Link>
        </Head>
        {setting && (
          <Form user={user} kind="setting" row={setting} style="toolbar">
            <Input
              label="Количество новостей на главной"
              type="number"
              required
              name="value"
              value={setting.value}
            />
            <Buttons user={user} exists />
          </Form>
        )}
        <Table columns={['Дата', 'Заголовок', 'Публикация', 'Действия']} id="newsTable">
          {rows.map((r) => (
            <tr key={r.legacy_id} data-filter={r.title}>
              <td>{r.day}</td>
              <td>{r.title}</td>
              <td>{r.is_published ? 'Опубликовано' : 'Черновик'}</td>
              <td>
                <div className="actions">
                  <Link href={'news-edit.php?id=' + r.legacy_id}>Изменить</Link>
                  {user.role === 'admin' && (
                    <Form user={user} kind="news" row={r}>
                      <Remove />
                    </Form>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  )
}
export async function NewsEdit({ id, user }: Context) {
  const r = await record('content.news', id)
  const day = id
    ? (await list('select published_on::text as day from content.news where legacy_id=$1', [id]))[0]?.day
    : new Date().toISOString().slice(0, 10)
  return (
    <div className="card">
      <Head title="Публикация">
        <Link href="news.php">← Новости</Link>
      </Head>
      <Form user={user} row={r} kind="news">
        <div className="form-grid">
          <Input label="Заголовок" name="title" required max={127} value={r.title} />
          <Input label="Дата" name="news_date" type="date" required value={day} />
          <Check label="Опубликовать" name="is_publish" checked={r.is_published} />
        </div>
        <Html label="Краткое описание" name="short_descr" body={r.short_descr} />
        <Html label="Полный текст" name="full_descr" body={r.full_descr} />
        <Buttons user={user} exists={!!id} remove />
      </Form>
    </div>
  )
}

const topics = 'select *,xmin::text rev from content.faq_categories order by sort_order,legacy_id'
export async function Faq({ topic, user }: Context) {
  const groups = await list(topics)
  const entries = await list(
    `select q.*,q.xmin::text rev,c.title from content.faq_entries q left join content.faq_categories c on c.legacy_id=q.category_id
 where $1::bigint=0 or q.category_id=$1 order by c.sort_order,c.legacy_id,q.sort_order,q.legacy_id`,
    [topic],
  )
  const filter = <input type="hidden" name="topic_filter" value={topic} />
  return (
    <>
      <div className="card">
        <Head title="Темы" count={groups.length}>
          <Link href="faq.php">Все вопросы</Link>
        </Head>
        {[...groups, {} as Row].map((r, i) => (
          <Form key={i} kind="topic" user={user} row={r} style="edit-row toolbar">
            {filter}
            <Input
              required
              label={r.legacy_id ? 'Название темы' : 'Новая тема'}
              name="title"
              value={r.title}
            />
            <Check checked={r.is_active} label="Активна" />
            <Buttons exists={!!r.legacy_id} user={user} remove sort={[i, groups.length]} />
            {r.legacy_id && (
              <Link
                primary={Number(r.legacy_id) === topic}
                href={'faq.php?topic=' + r.legacy_id + '#questions'}
              >
                Вопросы
              </Link>
            )}
          </Form>
        ))}
      </div>
      <div className="card" id="questions">
        <Head title="Вопросы и ответы" count={entries.length}>
          <Filter id="questionsList" />
          <Link primary href={'faq-edit.php?topic=' + topic}>
            + Добавить вопрос
          </Link>
        </Head>
        <Table id="questionsList" columns={['Тема', 'Вопрос', 'Видимость', 'Действия']}>
          {entries.map((r, i) => {
            const first = r.category_id !== entries[i - 1]?.category_id,
              last = r.category_id !== entries[i + 1]?.category_id
            return (
              <tr key={r.legacy_id} data-filter={r.question}>
                <td>{r.title}</td>
                <td>{r.question}</td>
                <td>
                  <Badge on={r.is_active} />
                </td>
                <td>
                  <Form user={user} kind="faq" style="actions" row={r}>
                    {filter}
                    <Link href={'faq-edit.php?id=' + r.legacy_id + '&topic=' + topic}>Изменить</Link>
                    <Sort index={first ? 0 : 1} count={(first ? 1 : 2) + (last ? 0 : 1)} />
                    {user.role === 'admin' && <Remove />}
                  </Form>
                </td>
              </tr>
            )
          })}
        </Table>
      </div>
    </>
  )
}
export async function FaqEdit({ topic, user, id }: Context) {
  const groups = await list(topics)
  const r = await record('content.faq_entries', id)
  return (
    <div className="card">
      <Head title="Вопрос и ответ">
        <Link href={'faq.php?topic=' + topic}>← FAQ</Link>
      </Head>
      <Form user={user} kind="faq" row={r}>
        <input type="hidden" name="topic_filter" value={topic} />
        <label className="field">
          <span className="label">Тема</span>
          <select
            className="select"
            required
            name="category_id"
            defaultValue={r.category_id || topic || ''}
          >
            <option value="">Выберите тему</option>
            {groups.map((g) => (
              <option key={g.legacy_id} value={g.legacy_id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
        <Check checked={r.is_active} />
        <Text label="Вопрос" name="question" value={r.question} limit={5000} />
        <Html label="Ответ" name="answer" body={r.answer} />
        <Buttons user={user} exists={!!id} remove />
      </Form>
    </div>
  )
}
const names: Record<string, string> = {
  MainPage: 'О компании',
  Contacts: 'Контакты',
  Requisites: 'Реквизиты',
  Support: 'Поддержка',
  SupportMessage: 'Шаблон обращения',
}
export async function Pages() {
  const rows = await list('select legacy_id,page_name from content.pages order by legacy_id')
  return (
    <div className="card">
      <Head title="Тексты страниц" count={rows.length}>
        <Link primary href="page-edit.php">
          + Добавить страницу
        </Link>
      </Head>
      <Table columns={['ID', 'Название', 'Ключ', 'Действия']}>
        {rows.map((r) => (
          <tr key={r.legacy_id}>
            <td>{r.legacy_id}</td>
            <td>{names[r.page_name] || 'Текстовый блок'}</td>
            <td>{r.page_name}</td>
            <td>
              <Link href={'page-edit.php?id=' + r.legacy_id}>Изменить</Link>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
export async function PageEdit({ id, user }: Context) {
  const r = await record('content.pages', id)
  return (
    <div className="card">
      <Head
        title={names[r.page_name] || r.page_name || 'Новый текстовый блок'}
        help={id ? r.page_name : 'Новый блок не создаёт дополнительный публичный URL.'}
      >
        <Link href="pages.php">← Страницы</Link>
      </Head>
      <Form user={user} row={r} kind="page">
        {!id && <Input label="Ключ" name="page_name" required max={127} />}
        <Html label="Содержание" name="content" body={r.content} />
        <Buttons user={user} exists={!!id} remove={!Object.hasOwn(names, r.page_name)} />
      </Form>
    </div>
  )
}
export async function Settings({ user }: Context) {
  const labels: Record<string, string> = {
    FooterCopyright: 'Авторские права',
    FooterPostalAddress: 'Почтовый адрес',
    FooterPhone: 'Телефон',
    FooterEmail: 'Электронная почта',
  }
  const rows = await list(
    'select *,xmin::text rev from site.settings where name=any($1) order by legacy_id',
    [Object.keys(labels)],
  )
  const [n] = await list('select last_id,last_number,last_letter from sales.numbering', [], true)
  return (
    <>
      <div className="card">
        <Head title="Подвал сайта" />
        {rows.map((r) => (
          <Form user={user} kind="setting" row={r} key={r.legacy_id} style="edit-row">
            <Input label={labels[r.name]} name="value" value={r.value} full />
            <Buttons user={user} exists />
          </Form>
        ))}
      </div>
      {n && (
        <div className="card">
          <Head title="Счётчики" help="Данные тестовой миграции. Только чтение." />
          <Table columns={['ID заказа', 'Номер заказа', 'Номер письма']}>
            <tr>
              <td>{n.last_id}</td>
              <td>{n.last_number}</td>
              <td>{n.last_letter}</td>
            </tr>
          </Table>
        </div>
      )}
    </>
  )
}
