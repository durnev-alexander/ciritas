'use client'
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react'
import type { License } from './db'
import { money, kopecks } from './money'

type State = { csrf: string; items: Record<string, { amount: number; item_id: number }> }
type Controls = State & { save: (id: number, amount: number) => void; busy: boolean }
const Store = createContext<Controls | null>(null)
export function CartProvider({ children }: { children: ReactNode }) {
  const [state, apply] = useState<State>({ csrf: '', items: {} })
  const [busy, pending] = useState(false)
  const [failed, error] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const res = await fetch('/cart.php?ajax=state', { cache: 'no-store', signal: controller.signal })
        if (!res.ok) throw Error()
        apply(await res.json())
        error(false)
      } catch {
        if (!controller.signal.aborted) error(true)
      }
    }
    void refresh()
    const onRestore = (e: PageTransitionEvent) => {
      if (e.persisted) void refresh()
    }
    window.addEventListener('pageshow', onRestore)
    return () => {
      controller.abort()
      window.removeEventListener('pageshow', onRestore)
    }
  }, [])
  async function save(id: number, amount: number) {
    if (!state.csrf || lock.current || amount < 0 || amount > 999 || !Number.isInteger(amount)) return
    const item = state.items[id]
    lock.current = true
    pending(true)
    try {
      const body = new URLSearchParams({
        _csrf: state.csrf,
        action: item ? (amount ? 'update' : 'remove') : 'add',
        item_id: String(item?.item_id || ''),
        price_id: String(id),
        amount: String(amount),
        _ajax: '1',
      })
      const res = await fetch('/cart.php', { method: 'POST', body })
      if (!res.ok) throw Error()
      apply(await res.json())
      error(false)
    } catch {
      error(true)
    } finally {
      lock.current = false
      pending(false)
    }
  }
  return (
    <Store.Provider value={{ ...state, save, busy }}>
      {children}
      {failed && <p role="alert">Не удалось обновить корзину. Обновите страницу.</p>}
    </Store.Provider>
  )
}
export function CartBadge() {
  const { items } = useContext(Store)!
  const count = Object.values(items).reduce((sum, item) => sum + item.amount, 0)
  return (
    <span data-cart-count="" className="nav-cart-count" hidden={!count} aria-hidden="true">
      {count || ''}
    </span>
  )
}
export function Quantity({ id, compact = false }: { id: number; compact?: boolean }) {
  const { items, save, busy, csrf } = useContext(Store)!
  const item = items[id]
  const [draft, set] = useState(String(item?.amount || 1))
  useEffect(() => set(String(item?.amount || 1)), [item?.amount])
  const amount = Number(draft)
  const trash = amount <= 1
  const label = trash ? 'Удалить из корзины' : 'Уменьшить количество'
  function change(n: number) {
    if (item) save(id, n)
    else set(String(n))
  }
  const control = (
    <div className={'cart-qty-control' + (compact ? '' : ' cart-catalog-qty')}>
      <button
        className={'cart-qty-btn' + (trash ? ' cart-qty-remove-btn' : '')}
        type="button"
        title={label}
        aria-label={label}
        disabled={busy || (!item && trash)}
        onClick={() => change(trash ? 0 : amount - 1)}
      >
        {trash ? (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
          </svg>
        ) : (
          '−'
        )}
      </button>
      <input
        className="cart-qty-input"
        type="number"
        name="amount"
        min={1}
        max={999}
        required
        aria-label="Количество лицензий"
        value={draft}
        disabled={busy}
        onChange={(e) => set(e.target.value)}
        onBlur={() => {
          if (!Number.isInteger(amount) || amount < 1 || amount > 999) set(String(item?.amount || 1))
          else if (item && item.amount !== amount) save(id, amount)
        }}
      />
      <button
        type="button"
        className="cart-qty-btn"
        disabled={busy || amount >= 999}
        title="Увеличить количество"
        aria-label="Увеличить количество"
        onClick={() => change(amount + 1)}
      >
        +
      </button>
    </div>
  )
  return compact ? (
    control
  ) : (
    <form
      className="inline-form"
      method="post"
      action="/cart.php"
      onSubmit={(e) => {
        e.preventDefault()
        if (!item) save(id, amount)
      }}
    >
      <input type="hidden" name="price_id" value={id} />
      {control}
      <button
        type="submit"
        disabled={!csrf || busy}
        className={'btn btn-primary' + (item ? ' btn-in-cart' : '')}
      >
        {item ? 'В корзине' : 'В корзину'}
      </button>
    </form>
  )
}
export function Basket({ licenses }: { licenses: (License & { name: string })[] }) {
  const { items, csrf } = useContext(Store)!
  const [q, filter] = useState('')
  const selected = licenses.filter((l) => items[l.id])
  const cost = (l: License) => kopecks(l.rub) * BigInt(items[l.id].amount)
  const rows = licenses.filter((l) =>
    (l.name + ' ' + l.label).toLowerCase().includes(q.toLowerCase().trim()),
  )
  return (
    <>
      <div className="content-card cart-content-card">
        {!csrf ? (
          <p>Загрузка…</p>
        ) : !selected.length ? (
          <>
            <h2>Корзина пуста</h2>
            <p className="muted">Добавьте нужную лицензию из списка ниже.</p>
          </>
        ) : (
          <>
            <div className="cart-list">
              {selected.map((l) => (
                <article key={l.id} className="cart-item-row">
                  <div className="cart-field cart-product">
                    <div className="cart-field-label">Продукт</div>
                    <div className="cart-field-value cart-product-value">
                      <div className="cart-product-line">
                        <strong>{l.name}</strong>
                        <span className="cart-license-inline">{l.label}</span>
                      </div>
                    </div>
                  </div>
                  <div className="cart-metrics">
                    <div className="cart-field cart-price">
                      <div className="cart-field-label">Цена</div>
                      <div className="cart-field-value">{money(l.rub)}</div>
                    </div>
                    <div className="cart-field cart-quantity">
                      <div className="cart-field-label">Количество</div>
                      <div className="cart-field-value">
                        <Quantity compact id={l.id} />
                      </div>
                    </div>
                    <div className="cart-field cart-sum">
                      <div className="cart-field-label">Сумма</div>
                      <div className="cart-field-value">{money(cost(l))}</div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div className="cart-total">
              <span>Итого</span>
              <strong>{money(selected.reduce((sum, l) => sum + cost(l), 0n))}</strong>
            </div>
            <div className="product-actions cart-actions">
              <p>Тестовый стенд. Оформление отключено.</p>
              <button className="btn btn-primary" disabled>
                Оформить заказ
              </button>
            </div>
          </>
        )}
      </div>
      <div className="content-card cart-license-catalog">
        <div className="cart-license-head">
          <div>
            <h2>Продукты и лицензии</h2>
            <p className="muted">Список продуктов и лицензий с учетом фильтра</p>
          </div>
          <div className="cart-license-search">
            <input
              className="search"
              placeholder="Поиск"
              aria-label="Поиск лицензий"
              value={q}
              onChange={(e) => filter(e.target.value)}
            />
          </div>
        </div>
        <div className="license-list">
          {rows.map((l) => (
            <div className="license-row" key={l.id}>
              <div>
                <div>
                  <strong>{l.name}</strong> {l.label}
                </div>
                <div className="muted">{money(l.rub)}</div>
              </div>
              <Quantity id={l.id} />
            </div>
          ))}
        </div>
        {!rows.length && <p>Лицензии не найдены.</p>}
      </div>
    </>
  )
}
