import { settings } from './settings'
import {
  Form,
  Input,
  Html,
  Link,
  Table,
  Head,
  Activity,
  Sort,
  Position,
  RowActions,
  Preview,
  list,
  record,
  type Context,
  type Row,
} from './common'
import { Remove, Filter, TopicSelect } from './controls'

export async function News({ user }: Context) {
  const rows = await list(
    "select *,xmin::text rev,to_char(published_on,'DD.MM.YYYY') as day from content.news order by published_on desc nulls last,legacy_id desc",
  )
  const [setting] = await list(
    "select *,xmin::text rev from site.settings where name='HomeNewsCount' order by legacy_id limit 1",
  )

  return (
    <>
      {setting && (
        <div className="card">
          <Head
            title="Новости на главной"
            help="Количество последних опубликованных новостей, выводимых под списком программ. Значение 0 отключает блок."
          />
          <Form user={user} kind="setting" row={setting} style="toolbar news-count">
            <input
              name="value"
              type="number"
              aria-label="Количество новостей на главной"
              className="input"
              min={0}
              max={50}
              required
              defaultValue={setting.value}
            />
            <button className="btn primary">Сохранить</button>
          </Form>
        </div>
      )}
      <div className="card">
        <Head title="Новости" count={rows.length} help="Создание и редактирование новостей сайта.">
          <Filter id="newsTable" placeholder="Поиск по названию новости..." />
          <Link primary href="news-edit.php">
            + Добавить новость
          </Link>
        </Head>
        <Table
          style="news-table"
          id="newsTable"
          columns={['Дата', 'Заголовок', 'Статус', 'Действия']}
          classes="news-date news-title news-status news-actions"
        >
          {rows.map((r) => (
            <tr key={r.legacy_id} data-filter={r.title}>
              <td className="news-date">{r.day}</td>
              <td className="news-title">{r.title}</td>
              <td className="news-status">
                <Activity
                  user={user}
                  row={r}
                  kind="news"
                  label="Публикация"
                  labels={['Опубликована', 'Скрыта']}
                />
              </td>
              <td className="news-actions">
                <div className="actions">
                  <Link href={'news-edit.php?id=' + r.legacy_id}>Изменить</Link>
                  {user.role === 'admin' && (
                    <Form user={user} kind="news" row={r}>
                      <Remove disabled={r.is_published} reason="Сначала снимите новость с публикации." />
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
      <Form user={user} row={r} kind="news">
        <div className="form-grid">
          <div className="field full news-date-publish-row">
            <div className="news-date-field">
              <label htmlFor="newsDate">Дата</label>
              <input
                className="input"
                id="newsDate"
                name="news_date"
                required
                type="date"
                defaultValue={day}
              />
            </div>
            <label className="news-publish-field">
              <input type="checkbox" name="is_publish" defaultChecked={r.is_published ?? true} /> Опубликовать
            </label>
          </div>
          <Input label="Заголовок" full name="title" required max={127} value={r.title} />
          <Html label="Краткий текст (HTML)" name="short_descr" body={r.short_descr} />
          <Html label="Полный текст (HTML)" name="full_descr" body={r.full_descr} />
        </div>
        <p className="muted">
          Поля описания сохраняются как HTML и на публичной странице отображаются с сохранёнными тегами.
        </p>
        <div className="actions">
          <button className="btn primary">Сохранить</button>
          <Link href="news.php">Отмена</Link>
        </div>
      </Form>
    </div>
  )
}

const topics = `select c.*,c.xmin::text rev, exists(select 1 from content.faq_entries where category_id=c.legacy_id) used
 from content.faq_categories c order by c.sort_order,c.legacy_id`
export async function Faq({ topic, user }: Context) {
  const groups = await list(topics)
  const selected = groups.some((g) => Number(g.legacy_id) === topic)
    ? topic
    : Number(groups[0]?.legacy_id || 0)
  const entries = await list(
    'select *,xmin::text rev from content.faq_entries where category_id=$1 order by sort_order,legacy_id',
    [selected],
  )
  const filter = <input type="hidden" name="topic_filter" value={selected} />
  return (
    <>
      <div className="card">
        <Head
          title="Темы ЧАВО"
          help="Темы объединяют связанные вопросы и задают порядок их показа на сайте."
          count={groups.length}
        >
          <Filter id="faqTopicsTable" placeholder="Поиск по названию темы..." />
        </Head>
        <Table
          id="faqTopicsTable"
          style="faq-topics-table"
          columns={['Тема', 'Активна', 'Сортировка', 'Действия']}
          classes="faq-topic-title faq-topic-active faq-topic-sort faq-topic-actions"
        >
          {[...groups, {} as Row].map((r, i) => {
            const form = 'topic-' + (r.legacy_id || 'add')
            return (
              <tr key={form} data-title={r.title} data-filter={r.title}>
                <td className="faq-topic-title">
                  <input
                    className="input"
                    form={form}
                    required
                    aria-label="Название темы"
                    placeholder="Название темы"
                    name="title"
                    defaultValue={r.title}
                  />
                </td>
                <td className="faq-topic-active">
                  {r.legacy_id ? (
                    <Activity user={user} row={r} kind="topic" label="Активна" />
                  ) : (
                    <input type="checkbox" form={form} aria-label="Активна" name="active" defaultChecked />
                  )}
                </td>
                <td className="faq-topic-sort">
                  <Position form={form} index={i} count={groups.length} style="faq-topic-position" />
                </td>
                <td className="faq-topic-actions">
                  <Form user={user} kind="topic" row={r} formId={form} style="actions">
                    {filter}
                    <RowActions
                      user={user}
                      exists={!!r.legacy_id}
                      disabledReason={r.used ? 'Нельзя удалить непустую тему.' : undefined}
                    />
                  </Form>
                </td>
              </tr>
            )
          })}
        </Table>
      </div>
      <div className="card" id="questions">
        <Head
          title="ЧАВО"
          count={entries.length}
          help="Показаны вопросы только выбранной темы. Сортировка выполняется внутри неё."
        >
          {selected ? (
            <TopicSelect
              value={selected}
              options={groups.map((g) => ({ id: g.legacy_id, title: g.title }))}
            />
          ) : (
            <span className="faq-filter-empty">Сначала добавьте тему</span>
          )}
          <Filter id="faqItemsTable" placeholder="Поиск по тексту вопроса..." />
          {selected ? (
            <Link href={'faq-edit.php?topic=' + selected} primary>
              + Добавить ЧАВО
            </Link>
          ) : (
            <button className="btn" disabled>
              + Добавить ЧАВО
            </button>
          )}
        </Head>
        <Table
          id="faqItemsTable"
          style="faq-items-table"
          columns={['Вопрос', 'Активность', 'Сортировка', 'Действия']}
          classes="faq-question faq-active faq-sort faq-actions"
        >
          {entries.map((r, i) => (
            <tr key={r.legacy_id} data-filter={r.question}>
              <td className="faq-question">
                <strong>{r.question}</strong>
              </td>
              <td className="faq-active">
                <Activity user={user} row={r} kind="faq" label="Активность" labels={['Активно', 'Скрыто']} />
              </td>
              <td className="faq-sort">
                <Form user={user} row={r} kind="faq" style="actions">
                  {filter}
                  <Sort index={i} count={entries.length} />
                </Form>
              </td>
              <td className="faq-actions">
                <div className="actions">
                  <Link href={'faq-edit.php?id=' + r.legacy_id + '&topic=' + selected}>Изменить</Link>
                  {user.role === 'admin' && (
                    <Form kind="faq" user={user} row={r}>
                      {filter}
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
export async function FaqEdit({ topic, user, id }: Context) {
  const groups = await list(topics)
  if (!groups.length)
    return (
      <div className="card">
        <div className="help">Сначала создайте тему ЧАВО в разделе FAQ.</div>
        <div className="actions order-back">
          <Link href="faq.php">Вернуться к FAQ</Link>
        </div>
      </div>
    )
  const r = await record('content.faq_entries', id)
  const selected = r.category_id || topic || groups[0]?.legacy_id || ''
  return (
    <div className="card">
      <Form user={user} kind="faq" row={r}>
        <input type="hidden" name="topic_filter" value={selected} />
        <div className="form-grid">
          <label className="field full">
            <span className="label">Тема</span>
            <select className="select" required name="category_id" defaultValue={selected}>
              {groups.map((g) => (
                <option key={g.legacy_id} value={g.legacy_id}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="field full faq-question-active-row">
            <div className="faq-question-field">
              <label htmlFor="faqQuestion">Вопрос</label>
              <input
                className="input"
                id="faqQuestion"
                name="question"
                defaultValue={r.question}
                required
                maxLength={5000}
              />
            </div>
            <label className="faq-active-field">
              <input type="checkbox" name="active" defaultChecked={r.is_active ?? false} /> Активен
            </label>
          </div>
          <Html label="Ответ (HTML)" name="answer" body={r.answer} />
        </div>
        <div className="actions">
          <button className="btn primary">Сохранить</button>
          <Link href={'faq.php?topic=' + selected + '#questions'}>Отмена</Link>
        </div>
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
  const rows = await list(
    'select legacy_id,page_name,content from content.pages order by page_name,legacy_id',
  )
  return (
    <div className="card">
      <Head
        title="Тексты для сайта"
        help="Данные тексты отображаются на страницах публичного сайта"
        count={rows.length}
      >
        <Link primary href="page-edit.php">
          + Добавить страницу
        </Link>
      </Head>
      <Table
        style="pages-table"
        columns={['Превью', 'Страница', 'Действия']}
        classes="page-preview-col page-name-col page-actions-col"
      >
        {rows.map((r) => (
          <tr key={r.legacy_id}>
            <td className="page-preview-col">
              <Preview html={r.content} />
            </td>
            <td className="page-name-col">{r.page_name}</td>
            <td className="page-actions-col">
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
      <Form user={user} row={r} kind="page">
        <div className="form-grid">
          {id ? (
            <label className="field full">
              <span className="label">Название</span>
              <input className="input" defaultValue={r.page_name} disabled />
            </label>
          ) : (
            <Input label="Ключ" name="page_name" full required max={127} />
          )}
          <Html label="Содержимое (HTML)" name="content" body={r.content} />
        </div>
        <div className="actions">
          <button className="btn primary">Сохранить</button>
          <Link href="pages.php">Отмена</Link>
          {!!id && user.role === 'admin' && !Object.hasOwn(names, r.page_name) && <Remove />}
        </div>
      </Form>
    </div>
  )
}

function Account({ user }: Pick<Context, 'user'>) {
  return (
    <div className="card settings-card" id="account">
      <h2>Учётная запись администратора</h2>
      <p className="help">
        {user.mustChange
          ? 'Первый вход. Задайте новое имя и пароль, чтобы открыть остальные разделы.'
          : 'Чтобы изменить только имя, оставьте оба поля нового пароля пустыми.'}{' '}
        После сохранения все сеансы этой учётной записи завершатся.
      </p>
      <Form user={user} kind="account" action="settings.php">
        <div className="form-grid">
          <label className="field">
            <span className="label">
              {user.mustChange ? 'Новое имя администратора' : 'Имя администратора'}
            </span>
            <input
              className="input"
              name="login"
              required
              maxLength={80}
              autoComplete="username"
              defaultValue={user.mustChange ? '' : user.login}
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span className="label">Текущий пароль</span>
            <input
              className="input"
              name="current_password"
              type="password"
              required
              maxLength={256}
              autoComplete="current-password"
            />
          </label>
          <label className="field">
            <span className="label">Новый пароль</span>
            <input
              className="input"
              name="new_password"
              type="password"
              required={user.mustChange}
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
              placeholder="От 12 символов"
            />
          </label>
          <label className="field">
            <span className="label">Повторите новый пароль</span>
            <input
              className="input"
              name="confirm_password"
              type="password"
              required={user.mustChange}
              maxLength={256}
              autoComplete="new-password"
            />
          </label>
        </div>
        <div className="actions">
          <button className="btn primary">Сохранить и войти заново</button>
        </div>
      </Form>
    </div>
  )
}
export async function Settings({ user }: Context) {
  if (user.mustChange) return <Account user={user} />
  const rows = await list(
    'select distinct on(name) name,value,xmin::text rev from site.settings where name=any($1) order by name,legacy_id',
    [[...Object.keys(settings.general), ...Object.keys(settings.footer)]],
  )
  const [n] = await list('select last_id from sales.numbering', [], true)
  return (
    <>
      <Account user={user} />
      {(['general', 'footer'] as const).map((group) => (
        <div className="card settings-card" key={group} id={group}>
          <h2>{group === 'general' ? 'Общие настройки' : 'Настройки футера'}</h2>
          <Form user={user} kind={group}>
            <div className="grid">
              {Object.entries(settings[group]).map(([name, label]) => {
                const row = rows.find((r) => r.name === name)
                if (!row) return null
                return (
                  <div key={name}>
                    <input type="hidden" name={'rev_' + name} value={row.rev} />
                    <input type="hidden" name={'before_' + name} value={row.value ?? ''} />
                    <Input label={label} name={name} value={row.value} />
                  </div>
                )
              })}
            </div>
            <div className="actions">
              <button className="btn primary">Сохранить</button>
              {group === 'general' && n && (
                <span className="help">Последний ID заказа — {n.last_id}. Архив заказов не изменяется.</span>
              )}
            </div>
          </Form>
        </div>
      ))}
    </>
  )
}
