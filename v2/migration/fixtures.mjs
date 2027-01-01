// Synthetic frames are appended in memory. They never go back to MySQL.
import { sources } from './contract.mjs'
import { cp1251 } from './decode.mjs'

export const hex = (value) => Buffer.from(String(value)).toString('hex').toUpperCase()
export const num = (hexValue) => Number(Buffer.from(hexValue, 'hex').toString())
export function append(frame, name, values) {
  const cells = {}
  for (const f of sources[name].fields) {
    const fallback = f.type === 'text' ? '' : f.type.startsWith('numeric') ? '0.00' : 0
    const value = Object.hasOwn(values, f.src) ? values[f.src] : fallback
    cells[f.src] =
      value === null
        ? null
        : f.charset?.startsWith('cp1251')
          ? cp1251(String(value)).toString('hex').toUpperCase()
          : hex(value)
  }
  frame.tables[name].rows.push(cells)
  return cells
}

export function contentFixture(base) {
  const f = structuredClone(base)
  append(f, 'csNews', {
    ID: 5001,
    NewsDate: 1704067200,
    Title: 'Новости Ёж',
    IsPublish: 1,
    FullDescr: '<p>Текст &amp; ссылки</p>',
    PhotoFull: 'Uploads/Photo.JPG',
    PhotoThumb: 'uploads/Photo.JPG',
  })
  append(f, 'csNews', { ID: 5002, NewsDate: 0, Title: 'Нет даты' })
  append(f, 'csPages', { ID: 5010, PageName: 'PricesHeaderTop', Content: 'Первая строка' })
  append(f, 'csPages', { ID: 5011, PageName: 'PricesHeaderTop', Content: 'Вторая строка' })
  append(f, 'csPartners', { ID: 5001, URL: 'https://example.invalid/', Descr: 'Партнёр' })
  append(f, 'csSoftDownloads', {
    ID: 5001,
    SoftProductID: 1,
    Description: 'Тест',
    File: 'Downloads/File.zip',
    Downloads: 345,
  })
  append(f, 'csSoftShots', { ID: 5001, SoftProductID: 1, FileFull: 'a.jpg', FileThumb: 'a-sm.jpg' })
  append(f, 'csSystemCheckSites', { ID: 5001, Url: 'https://example.invalid/путь' })
  append(f, 'faq_category', { ID: 5001, Title: 'Вопросы' })
  append(f, 'faq', { ID: 5001, CategoryID: 5001, Question: 'Где?', Answer: 'Здесь.' })
  append(f, 'prod_descr', { ID: 5001, ProductID: 1, Content: 'Скрытый раздел', IsActive: 0 })
  append(f, 'csSoftProducts', { ID: 5001, SoftGroupID: 1, Name: 'Тестовый продукт' })
  append(f, 'csProductSeo', { ProductID: 5001, SeoTitle: 'Тест 🚚', SeoKeywords: null, SeoDescription: '' })
  append(f, 'cart', { ID: 5001, INN: '0000012345', RAccount: '000100', Code: 'local-fixture' })
  append(f, 'cart_items', {
    ID: 5001,
    CartID: 5001,
    ProductID: 1,
    PriceID: num(f.tables.csSoftPrices.rows[0].ID),
    Amount: 2,
  })
  return f
}

export function multiLineFixture(base) {
  const f = structuredClone(base)
  const id = 8100
  append(f, 'cart', { ID: id, Code: 'local-sale' })
  const items = f.tables.csSoftPrices.rows.slice(0, 2).map((license, i) => {
    const item = { ID: id + i, ProductID: 1, PriceID: num(license.ID), Amount: i + 2 }
    append(f, 'cart_items', { ...item, CartID: id })
    return {
      ...item,
      ProductName: 'Сохранённое название',
      Title: 'Лицензия ' + i,
      Price: i ? '2.05' : '1.01',
      LineTotal: i ? '6.15' : '2.02',
    }
  })
  const doc = {
    version: 1,
    zType: 0,
    Delivery: 1,
    DeliveryPrice: '1000.00',
    items,
    extra: { ID: num(f.tables.csPriceItems.rows[0].ID), Name: 'Дополнение', Price: '0.13' },
    TotalSum: '1008.30',
  }
  append(f, 'csOrdersV15', {
    ID: id,
    CartID: id,
    OrderNumber: 9123,
    TotalSum: doc.TotalSum,
    OrderSnapshot: JSON.stringify(doc),
  })
  f.tables.csSoftPrices.rows[0].Price = hex('678.99')
  f.tables.csOrderSequenceV15.rows[0].LastID = hex(9200)
  append(f, 'csSettings', { ID: 9000, Name: 'LastOrderNumber', Value: '0010020' })
  return f
}

// A separate artificial cohort exercises sparse IDs, repeated numbers and incomplete history.
export function archiveFixture(base) {
  const f = structuredClone(base)
  for (let i = 1; i <= 2800; i++) {
    const group = i <= 273 ? ((i - 1) % 135) + 1 : i
    append(f, 'csOrders', {
      ID: 20000 + i,
      OrderNumber: 40000 + group,
      OrderDate: i % 3 ? 1600000000 : 0,
      TotalSum: '87.65',
      INN: '000111',
      Comments: 'CIRITAS-LAB archive',
    })
  }
  for (let i = 1; i <= 208; i++) {
    const ID = 30000 + i
    const ref = i <= 203 ? 20000 + i : i <= 205 ? 40000 + i + 1000 : 60000 + i
    append(f, 'cart', { ID, IsOrdered: ref, TotalSum: i <= 199 ? '0.00' : '87.65', Code: 'synthetic-' + i })
    if (i <= 6)
      append(f, 'cart_items', {
        ID,
        CartID: ID,
        ProductID: 1,
        PriceID: num(f.tables.csSoftPrices.rows[0].ID),
        Amount: 1,
      })
  }
  return f
}
