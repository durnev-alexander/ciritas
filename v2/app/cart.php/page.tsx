import { db } from '@/lib/db'
import { Basket } from '@/lib/cart'
export const metadata = { title: 'Корзина — ЦИРИТАС', robots: 'noindex,follow' }
export default async function Cart() {
  const { rows } = await db()
    .query(`select l.id,p.name,l.label,l.rub from licenses l join products p on p.id=l.product_id
    where order_allowed order by p.position,l.position`)
  return (
    <section className="section public-compact-section cart-public-section">
      <div className="container">
        <link rel="stylesheet" href="/assets/css/cart.css" />
        <div className="section-head">
          <div>
            <h1>Корзина</h1>
            <p className="muted">Выбранные лицензии для оформления заказа</p>
          </div>
        </div>
        <Basket licenses={rows} />
      </div>
    </section>
  )
}
