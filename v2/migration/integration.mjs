import assert from 'node:assert/strict'
import { readLab, target } from './lab.mjs'
import { migrate } from './run.mjs'
import { append, archiveFixture, contentFixture, hex, multiLineFixture, num } from './fixtures.mjs'

const base = readLab()
const db = await target()
let passed = 0
const check = async (name, task) => {
  await task()
  console.log('PASS', ++passed, name)
}
const trial = (frame, inspect) => migrate(db, frame, { dryRun: true, inspect })
const scalar = async (sql) => (await db.query({ text: sql, rowMode: 'array' })).rows[0][0]
const state = async () =>
  scalar(`select jsonb_build_array(
  (select count(*) from migration.snapshots),(select count(*) from migration.raw_rows),
  (select count(*) from sales.orders),(select sum(total_sum) from sales.orders),
  (select count(*) from sales.order_lines),(select count(*) from migration.issues),
  (select last_number from sales.numbering),(select last_value from content.news_legacy_id_seq),
  (select count(*) from content.news),(select sum(price) from catalog.licenses))`)

try {
  const first = await migrate(db, base)
  const original = await state()
  await check('second snapshot and repeat import without duplicates', async () => {
    const second = await migrate(db, readLab())
    assert.deepEqual(second, first)
    assert.deepEqual(await state(), original)
    assert.equal(Object.keys(first.tables).length, 21)
    assert.equal(
      Object.values(first.tables).reduce((n, t) => n + t.fields, 0),
      178,
    )
    assert.equal(
      await scalar('select count(*) from sales.order_parties'),
      String(base.tables.csOrders.rows.length + base.tables.csOrdersV15.rows.length),
    )
    assert.equal(
      await scalar("select count(*) from pg_constraint where contype='f' and not convalidated"),
      '0',
    )
    assert.equal(
      await scalar("select has_database_privilege('preview_web',current_database(),'CONNECT')"),
      false,
    )
  })
  await check(
    'all source tables, Cyrillic, UTF-8, NULL, paths, dates, leading zeros, open cart',
    async () => {
      const report = await trial(contentFixture(base), async () => {
        assert.equal(
          await scalar(
            "select count(*) from content.pages where page_name='PricesHeaderTop' and legacy_id in (5010,5011)",
          ),
          '2',
        )
        assert.equal(await scalar('select title from content.news where legacy_id=5001'), 'Новости Ёж')
        assert.equal(
          await scalar('select published_on::text from content.news where legacy_id=5001'),
          '2024-01-01',
        )
        assert.equal(await scalar('select published_on from content.news where legacy_id=5002'), null)
        assert.equal(
          await scalar("select count(distinct path) from media.files where legacy_id=5001 and path<>''"),
          '5',
        )
        assert.equal(
          await scalar('select resolved_category_id from content.faq_entries where legacy_id=5001'),
          '5001',
        )
        assert.equal(
          await scalar(
            "select seo_title from catalog.product_seo where product_id=5001 and seo_keywords is null and seo_description=''",
          ),
          'Тест 🚚',
        )
        assert.equal(await scalar('select is_closed from sales.cart_state where legacy_id=5001'), false)
        assert.equal(await scalar('select inn from sales.cart_parties where legacy_id=5001'), '0000012345')
        assert.equal(await scalar('select last_value from content.news_legacy_id_seq'), '5003')
      })
      assert.ok(Object.values(report.tables).every((t) => t.rows > 0))
      assert.deepEqual(report.anomalies, first.anomalies)
      assert.deepEqual(await state(), original)
    },
  )
  await check('multi-line order, cents, shipping, extra, frozen prices, reserved counters', async () => {
    const r = await trial(multiLineFixture(base), async () => {
      assert.equal(
        await scalar('select sum(line_total) from sales.order_lines where legacy_id=8100'),
        '8.17',
      )
      assert.equal(await scalar('select total_sum from sales.history where legacy_id=8100'), '1008.30')
      assert.equal(await scalar('select is_closed from sales.cart_state where legacy_id=8100'), true)
      assert.equal(await scalar('select count(*) from sales.order_lines where legacy_id=8100'), '2')
    })
    assert.equal(r.nextId, 9201)
    assert.equal(r.nextNumber, 10021)
    assert.equal(r.writesEnabled, false)
    assert.deepEqual(await state(), original)
  })
  await check('2800 additional archive orders, 135 repeated numbers, incomplete cart history', async () => {
    const r = await trial(archiveFixture(base), async () => {
      assert.equal(
        await scalar(`select count(*) from (select order_number from sales.orders where source='csOrders'
        and legacy_id>20000 group by order_number having count(*)>1) d`),
        '135',
      )
      assert.equal(
        await scalar("select sum(total_sum) from sales.orders where source='csOrders' and legacy_id>20000"),
        '245420.00',
      )
      assert.equal(
        await scalar(
          "select count(*) from sales.history where detail_status='legacy_unverified' and legacy_id>20000",
        ),
        '2800',
      )
      assert.equal(
        await scalar(
          'select count(*) from sales.cart_state where legacy_id>30000 and archive_id is not null',
        ),
        '203',
      )
    })
    const expected = {
      duplicate_number: 273,
      archive_without_cart: 2597,
      closed_empty: 202,
      archive_cart_sum_differs: 199,
      orphan_archive_reference: 5,
      number_only_reference: 2,
    }
    for (const [name, count] of Object.entries(expected))
      assert.equal(r.anomalies[name], count + (first.anomalies[name] || 0), name)
    assert.equal(r.lines, first.lines)
    assert.deepEqual(await state(), original)
  })
  await check('cross-source ID collision and missing item references remain explicit', async () => {
    const f = structuredClone(base)
    const id = num(f.tables.csOrdersV15.rows[0].ID)
    append(f, 'csOrders', { ID: id, OrderNumber: 12456, TotalSum: '1.23' })
    append(f, 'cart_items', { ID: 9512, CartID: 9099, ProductID: 9077, PriceID: 9001, Amount: 7 })
    const r = await trial(f, async () => {
      assert.equal((await db.query('select source from sales.orders where legacy_id=$1', [id])).rowCount, 2)
      assert.equal(
        await scalar(
          'select cart_id from sales.cart_items where legacy_id=9512 and resolved_cart_id is null',
        ),
        '9099',
      )
    })
    assert.equal(r.anomalies.overlapping_order_id, 2)
    assert.equal(r.anomalies.unresolved_PriceID, 1)
    assert.equal(r.anomalies.unresolved_ProductID, 1)
  })
  for (const [name, edit, reason] of [
    [
      'schema drift',
      (t) => {
        t.csPages.columns.Unmapped = ['int']
      },
      /field count/,
    ],
    [
      'unrecognized charset',
      (t) => {
        t.csNews.columns.Title[1] = 'latin1_swedish_ci'
      },
      /definition/,
    ],
    [
      'invalid UTF-8',
      (t) => {
        t.csProductSeo.rows[0].SeoTitle = 'FFFF'
      },
      /conversion failed/,
    ],
    [
      'corrupt line total',
      (t) => {
        const row = t.csOrdersV15.rows[0]
        const doc = JSON.parse(Buffer.from(row.OrderSnapshot, 'hex'))
        doc.items[0].LineTotal = '999999.00'
        row.OrderSnapshot = hex(JSON.stringify(doc))
      },
      /Line total mismatch/,
    ],
    [
      'changed order amount',
      (t) => {
        t.csOrdersV15.rows[0].TotalSum = hex('99999.98')
      },
      /Order total mismatch/,
    ],
    [
      'support counter regression',
      (t) => {
        const row = t.csSettings.rows.find((r) => r.Name === hex('LastLetterNum'))
        row.Value = hex(0)
      },
      /Counter moved backwards/,
    ],
    [
      'missing archive row',
      (t) => {
        t.csOrders.rows.pop()
      },
      /missing previously imported ID/,
    ],
    [
      'rewritten historical amount',
      (t) => {
        t.csOrders.rows[0].TotalSum = hex('321.34')
      },
      /failed readback/,
    ],
  ]) {
    await check('reject ' + name, async () => {
      const f = structuredClone(base)
      edit(f.tables)
      await assert.rejects(trial(f), reason)
      assert.deepEqual(await state(), original)
    })
  }
  await check('rollback after all writes including sequence restart', async () => {
    await assert.rejects(
      trial(contentFixture(base), async () => {
        throw Error('Simulated interruption')
      }),
      /Simulated interruption/,
    )
    assert.deepEqual(await state(), original)
  })
  await check('foreign key violation rolls back the entire trial', async () => {
    await assert.rejects(
      trial(contentFixture(base), async () => {
        await db.query(
          'update content.faq_entries set category_id=97531, resolved_category_id=97531 where legacy_id=5001',
        )
      }),
      { code: '23503' },
    )
    assert.deepEqual(await state(), original)
  })
  await check('fresh MySQL frame and target still match after trials', async () => {
    assert.deepEqual(await trial(readLab()), first)
    assert.deepEqual(await state(), original)
  })
  console.log('CIRITAS MIGRATION TESTS OK', passed)
} catch (error) {
  console.error(
    'Failed after',
    passed,
    'checks:',
    error.code || error.message,
    error.stack?.match(/integration\.mjs:\d+/)?.[0],
  )
  process.exitCode = 1
} finally {
  await db.end()
}
