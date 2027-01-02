import { previewHost } from '@/lib/preview'
import { headers, cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { identify, cookie, restricted } from '@/studio/session'
import { Icon } from '@/studio/icons'
import { Appearance } from '@/studio/controls'
import { Products, ProductEdit, Assets, Groups, GroupEdit } from '@/studio/catalog'
import { News, NewsEdit, Faq, FaqEdit, Pages, PageEdit, Settings } from '@/studio/content'
import { Orders, OrderView, CheckSystem } from '@/studio/operations'
import { type Context, record } from '@/studio/common'
import type { ComponentType } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }
const menu: Record<string, string> = {
  products: 'Продукты',
  groups: 'Группы',
  orders: 'Заказы',
  news: 'Новости',
  faq: 'FAQ',
  pages: 'Страницы',
  settings: 'Настройки',
  'system-check': 'Проверка системы',
}
const views: Record<string, [ComponentType<Context>, string, string?]> = {
  products: [Products, 'products'],
  'product-edit': [ProductEdit, 'products', 'продукта'],
  'product-assets': [Assets, 'products', 'Ресурсы продукта'],
  groups: [Groups, 'groups'],
  'group-edit': [GroupEdit, 'groups', 'группы'],
  orders: [Orders, 'orders'],
  'order-view': [OrderView, 'orders', 'Заказ'],
  news: [News, 'news'],
  'news-edit': [NewsEdit, 'news', 'новости'],
  faq: [Faq, 'faq'],
  'faq-edit': [FaqEdit, 'faq', 'ЧАВО'],
  pages: [Pages, 'pages'],
  'page-edit': [PageEdit, 'pages', 'страницы'],
  settings: [Settings, 'settings'],
  'system-check': [CheckSystem, 'system-check'],
}
function Logos({ login = false }) {
  return (
    <>
      {['light', 'dark'].map((t) => (
        <img
          key={t}
          className={(login ? 'login' : 'admin') + '-brand-logo admin-logo-' + t}
          src={'/assets/img/ciritas-logo-' + t + '.png'}
          alt="ЦИРИТАС"
        />
      ))}
    </>
  )
}
function Login({ csrf, error, changed }: { csrf: string; error: string; changed: boolean }) {
  return (
    <div className="login-wrap">
      <title>Вход — ЦИРИТАС</title>
      <div className="login-card">
        <div className="login-brand">
          <Logos login />
        </div>
        <p className="muted login-subtitle">Вход в административную панель</p>
        {changed && !error && <p role="status">Данные сохранены. Войдите с новым именем или паролем.</p>}
        {error && (
          <div role="alert" className="flash">
            {error === 'start'
              ? 'Для первого входа откройте админку через файл запуска на вашем компьютере.'
              : error === 'slow'
                ? 'Слишком много попыток. Повторите вход через 5 минут.'
                : 'Неверное имя пользователя или пароль.'}
          </div>
        )}
        <form method="post" className="login-form">
          <input type="hidden" name="_csrf" value={csrf} />
          <div className="field">
            <label className="label" htmlFor="admin-user">
              Имя пользователя
            </label>
            <input className="input" id="admin-user" name="user" autoComplete="username" required />
          </div>
          <div className="field">
            <label className="label" htmlFor="admin-pass">
              Пароль
            </label>
            <input
              className="input"
              id="admin-pass"
              type="password"
              name="pass"
              autoComplete="current-password"
              required
            />
          </div>
          <button className="btn login-submit" type="submit">
            Войти
          </button>
        </form>
      </div>
    </div>
  )
}
function Logout({ csrf }: { csrf: string }) {
  return (
    <form method="post" action="logout.php" className="admin-logout">
      <input type="hidden" name="_csrf" value={csrf} />
      <button className="admin-nav-link admin-nav-logout" type="submit">
        <Icon name="logout" />
        <span>Выход из системы</span>
      </button>
    </form>
  )
}
type Props = {
  params: Promise<{ screen?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
export default async function Panel({ params, searchParams }: Props) {
  const h = await headers(),
    path = h.get('x-ciritas-panel')
  if (!path || path !== (await params).screen?.join('/') || h.get('host') !== previewHost) notFound()
  const query = await searchParams
  const get = (key: string) => (typeof query[key] === 'string' ? query[key] : '')
  const number = (key: string) => {
    const value = get(key) || '0'
    if (!/^\d{1,10}$/.test(value)) notFound()
    return Number(value)
  }
  if (path === 'login.php')
    return <Login csrf={h.get('x-login-form') || ''} error={get('error')} changed={get('changed') === '1'} />
  const user = await identify((await cookies()).get(cookie)?.value)
  if (!user) redirect('/admin-modern/login.php')
  if (user.role !== 'admin' && restricted.includes(path)) notFound()
  if (user.mustChange && !['settings.php', 'logout.php'].includes(path))
    redirect('/admin-modern/settings.php')
  if (path === 'logout.php')
    return (
      <div className="login-wrap">
        <div className="login-card">
          <Logout csrf={user.csrf} />
          <a href="products.php">Вернуться</a>
        </div>
      </div>
    )
  const key = path.slice(0, -4)
  if (!Object.hasOwn(views, key)) notFound()
  const [View, active, detail] = views[key]
  const id = number('id')
  const newTitle: Record<string, string> = {
    'product-edit': 'Новый продукт',
    'group-edit': 'Новая группа',
    'news-edit': 'Новая новость',
    'faq-edit': 'Новое ЧАВО',
    'page-edit': 'Новая страница',
  }
  const title =
    key === 'order-view'
      ? 'Заказ #' + id
      : key === 'page-edit' && id
        ? 'Страница: ' + (await record('content.pages', id)).page_name
        : key === 'product-assets' && id
          ? 'Ресурсы: ' + (await record('catalog.products', id)).name
          : key.endsWith('-edit')
            ? id
              ? 'Редактирование ' + detail
              : newTitle[key]
            : detail || menu[active]
  const saved = get('saved') === '1'
  return (
    <div className="admin-shell">
      <title>{title + ' — ЦИРИТАС Admin'}</title>
      <link rel="stylesheet" href={'/admin-modern/assets/css/screen-' + key + '.css'} />
      <aside className="admin-sidebar">
        <a className="admin-brand" href="products.php">
          <Logos />
        </a>
        <nav className="admin-nav">
          {Object.entries(menu).map(([k, label]) =>
            (
              user.mustChange ? k === 'settings' : user.role === 'admin' || !restricted.includes(k + '.php')
            ) ? (
              <a
                className={'admin-nav-link' + (active === k ? ' active' : '')}
                aria-current={active === k ? 'page' : undefined}
                key={k}
                href={k + '.php'}
              >
                <Icon name={k === 'system-check' ? 'check' : k} />
                <span>{label}</span>
              </a>
            ) : null,
          )}
          <Logout csrf={user.csrf} />
        </nav>
        <Appearance />
      </aside>
      <main className="admin-main">
        <div className="admin-topbar">
          <div className="admin-breadcrumb">
            <strong>{title}</strong>
          </div>
          <div className="admin-user">
            <span className="admin-user-avatar">{user.role === 'admin' ? 'А' : 'Р'}</span>
            <span>{user.role === 'admin' ? 'Администратор' : 'Редактор'}</span>
          </div>
        </div>
        <div className="admin-content">
          <div className="admin-page-head">
            <div>
              <h1>{title}</h1>
            </div>
          </div>
          <View user={user} id={id} topic={number('topic')} source={get('source')} />
        </div>
        <div
          id="adminStatusBar"
          className={'admin-status-bar ' + (saved ? 'success' : 'empty')}
          role="status"
        >
          {saved ? 'Изменения сохранены' : ''}
        </div>
      </main>
    </div>
  )
}
