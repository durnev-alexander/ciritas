import { page } from '@/lib/db'
import { Theme } from '@/lib/interactive'
import { CartProvider, CartBadge } from '@/lib/cart'
import type { ReactNode } from 'react'
import { headers } from 'next/headers'

export const dynamic = 'force-dynamic'
const beforePaint =
  "try{document.documentElement.dataset.theme=localStorage.getItem('ciritas_theme')==='dark'?'dark':'light'}catch{document.documentElement.dataset.theme='light'}"
export default async function Layout({ children }: { children: ReactNode }) {
  const admin = (await headers()).get('x-ciritas-panel')
  if (admin)
    return (
      <html lang="ru" suppressHydrationWarning>
        <head>
          <script
            dangerouslySetInnerHTML={{
              __html:
                "try{let r=document.documentElement.dataset;r.theme=localStorage.getItem('ciritas_theme')||'" +
                (admin === 'login.php' ? 'light' : 'dark') +
                "';r.fontSize=localStorage.getItem('ciritas_admin_font_size')||'normal'}catch{}",
            }}
          />
          {['admin', 'button-unify', 'notice', 'modal', 'studio'].map((name) => (
            <link key={name} rel="stylesheet" href={'/admin-modern/assets/css/' + name + '.css'} />
          ))}
        </head>
        <body>{children}</body>
      </html>
    )
  const {
    content: { footer },
  } = await page('/')
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon.ico?v=20261113" sizes="any" />
        {[32, 16].map((n) => (
          <link
            key={n}
            rel="icon"
            type="image/png"
            sizes={n + 'x' + n}
            href={'/favicon-' + n + 'x' + n + '.png?v=20261113'}
          />
        ))}
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=20261113" />
        <script dangerouslySetInnerHTML={{ __html: beforePaint }} />
        {['site', 'cart-inline', 'public-compact', 'public-tweaks'].map((file) => (
          <link rel="stylesheet" key={file} href={'/assets/css/' + file + '.css'} />
        ))}
      </head>
      <body>
        <CartProvider>
          <header className="site-header">
            <div className="container nav">
              <a className="brand" href="/">
                {['light', 'dark'].map((theme) => (
                  <img
                    key={theme}
                    className={'brand-logo brand-logo-' + theme}
                    src={'/assets/img/ciritas-logo-' + theme + '.png'}
                    alt="ЦИРИТАС"
                  />
                ))}
              </a>
              <div className="nav-right">
                <nav>
                  <a href="/products.php">Продукты</a>
                  <a href="/news.php">Новости</a>
                  <a href="/support.php">Поддержка</a>
                  <a href="/contacts.php">Контакты</a>
                  <a className="nav-cart-link" href="/cart.php">
                    Корзина
                    <CartBadge />
                  </a>
                </nav>
                <Theme />
              </div>
            </div>
          </header>
          <main>{children}</main>
        </CartProvider>
        <footer className="site-footer">
          <div className="container site-footer-row">
            <div className="site-footer-copy">{footer[0]}</div>
            <div className="site-footer-contact">
              <span className="site-footer-address">{footer[1]}</span>{' '}
              <span className="site-footer-phone">{footer[2]}</span>{' '}
              <span className="site-footer-email">{footer[3]}</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
