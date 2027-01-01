// Explicit 1.5 contract. Never derive identifiers or SQL types from an incoming row.
const party = [
  ['Organization', 'varchar(255)', 'organization', 'text'],
  ['LegalAddress', 'varchar(255)', 'legal_address', 'text'],
  ['PostAddress', 'varchar(255)', 'post_address', 'text'],
  ['INN', 'varchar(50)', 'inn', 'text'],
  ['KPP', 'varchar(50)', 'kpp', 'text'],
  ['OKPO', 'varchar(50)', 'okpo', 'text'],
  ['OKONH', 'varchar(50)', 'okonh', 'text'],
  ['BIK', 'varchar(50)', 'bik', 'text'],
  ['Bank', 'varchar(255)', 'bank', 'text'],
  ['RAccount', 'varchar(50)', 'settlement_account', 'text'],
  ['KAccount', 'varchar(50)', 'correspondent_account', 'text'],
  ['Fax', 'varchar(50)', 'fax', 'text'],
  ['Phone', 'varchar(50)', 'phone', 'text'],
  ['Email', 'varchar(50)', 'email', 'text'],
  ['LastName', 'varchar(50)', 'last_name', 'text'],
  ['FirstName', 'varchar(50)', 'first_name', 'text'],
  ['MiddleName', 'varchar(50)', 'middle_name', 'text'],
  ['WhereFrom', 'varchar(255)', 'referral_source', 'text'],
  ['Comments', 'text', 'comments', 'text'],
]
const order = [
  ['ID', 'int', 'legacy_id', 'bigint'],
  ['OrderNumber', 'int', 'order_number', 'bigint'],
  ['OrderDate', 'int', 'ordered_at', 'timestamptz'],
  ['ProductID', 'int', 'legacy_product_id', 'bigint'],
  ['PriceID', 'int', 'legacy_price_id', 'bigint'],
  ['Amount', 'int', 'legacy_quantity', 'integer'],
  ['TotalSum', 'decimal(7,2)', 'total_sum', 'numeric(18,2)'],
  ...party,
]
export const sources = {
  cart: define('cart', 'sales.carts', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['zDate', 'int', 'created_at', 'timestamptz'],
    ['Code', 'varchar(127)', 'legacy_code_verifier', 'bytea'],
    ['zType', 'int', 'buyer_type', 'integer'],
    ['Delivery', 'int', 'delivery', 'integer'],
    ['ExtraProduct', 'int', 'extra_product_id', 'bigint'],
    ['TotalSum', 'decimal(7,2)', 'total_sum', 'numeric(18,2)'],
    ...party,
    ['IsOrdered', 'int', 'legacy_order_reference', 'bigint'],
  ]),
  cart_items: define('cart_items', 'sales.cart_items', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['CartID', 'int', 'cart_id', 'bigint'],
    ['ProductID', 'int', 'product_id', 'bigint'],
    ['PriceID', 'int', 'price_id', 'bigint'],
    ['Amount', 'int', 'quantity', 'integer'],
  ]),
  csHomeProducts: define('csHomeProducts', 'catalog.home_products', [
    ['ID', 'int unsigned', 'legacy_id', 'bigint'],
    ['SoftProductID', 'int', 'soft_product_id', 'bigint'],
    ['SortOrder', 'int', 'sort_order', 'integer'],
  ]),
  csNews: define('csNews', 'content.news', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['NewsDate', 'int', 'published_on', 'date'],
    ['Title', 'varchar(127)', 'title', 'text'],
    ['ShortDescr', 'varchar(255)', 'short_descr', 'text'],
    ['FullDescr', 'text', 'full_descr', 'text'],
    ['PhotoFull', 'varchar(50)', 'photo_full_path', 'text'],
    ['PhotoThumb', 'varchar(50)', 'photo_thumb_path', 'text'],
    ['IsPublish', 'tinyint(1)', 'is_published', 'boolean'],
  ]),
  csOrderSequenceV15: define('csOrderSequenceV15', 'sales.counters', [
    ['ID', 'tinyint', 'legacy_id', 'bigint'],
    ['LastID', 'int', 'last_id', 'bigint'],
    ['LastNumber', 'int', 'last_number', 'bigint'],
    ['Enabled', 'tinyint', 'enabled', 'boolean'],
  ]),
  csOrders: define('csOrders', 'sales.orders', [...order]),
  csOrdersV15: define('csOrdersV15', 'sales.orders', [
    ...order,
    ['CartID', 'int', 'cart_id', 'bigint'],
    ['OrderSnapshot', 'mediumblob', 'original_bytes', 'bytea'],
  ]),
  csPages: define('csPages', 'content.pages', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['PageName', 'varchar(127)', 'page_name', 'text'],
    ['Content', 'text', 'content', 'text'],
  ]),
  csPartners: define('csPartners', 'content.partners', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['URL', 'text', 'url', 'text'],
    ['Descr', 'text', 'descr', 'text'],
  ]),
  csPriceItems: define('csPriceItems', 'catalog.price_items', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['PriceSectionID', 'int', 'price_section_id', 'bigint'],
    ['Name', 'varchar(127)', 'name', 'text'],
    ['Description', 'varchar(255)', 'description', 'text'],
    ['IsSinglePrice', 'tinyint(1)', 'is_single_price', 'boolean'],
    ['Price', 'decimal(8,2)', 'price', 'numeric(18,2)'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
  ]),
  csProductSeo: define('csProductSeo', 'catalog.product_seo', [
    ['ProductID', 'int', 'product_id', 'bigint'],
    ['SeoTitle', 'varchar(255)', 'seo_title', 'text'],
    ['SeoDescription', 'varchar(500)', 'seo_description', 'text'],
    ['SeoKeywords', 'text', 'seo_keywords', 'text'],
    ['IsIndexable', 'tinyint(1)', 'is_indexable', 'boolean'],
  ]),
  csSettings: define('csSettings', 'site.settings', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['Name', 'varchar(127)', 'name', 'text'],
    ['Value', 'varchar(127)', 'value', 'text'],
  ]),
  csSoftDownloads: define('csSoftDownloads', 'catalog.downloads', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['SoftProductID', 'int', 'soft_product_id', 'bigint'],
    ['Description', 'varchar(255)', 'description', 'text'],
    ['File', 'varchar(255)', 'file_path', 'text'],
    ['Downloads', 'int', 'downloads', 'bigint'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
  ]),
  csSoftGroups: define('csSoftGroups', 'catalog.groups', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['Name', 'varchar(127)', 'name', 'text'],
    ['Description', 'varchar(255)', 'description', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
    ['PriceDescr', 'varchar(250)', 'price_descr', 'text'],
  ]),
  csSoftPrices: define('csSoftPrices', 'catalog.licenses', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['SoftProductID', 'int', 'soft_product_id', 'bigint'],
    ['Title', 'varchar(255)', 'title', 'text'],
    ['Price', 'decimal(9,2)', 'price', 'numeric(18,2)'],
    ['SortOrder', 'int', 'sort_order', 'integer'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
  ]),
  csSoftProducts: define('csSoftProducts', 'catalog.products', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['SoftGroupID', 'int', 'soft_group_id', 'bigint'],
    ['Name', 'varchar(127)', 'name', 'text'],
    ['ShortDescr', 'mediumtext', 'short_descr', 'text'],
    ['OrderAllow', 'int', 'order_allowed', 'boolean'],
    ['PriceDescr', 'varchar(250)', 'price_descr', 'text'],
    ['About', 'text', 'about', 'text'],
    ['Features', 'text', 'features', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['PriceComment', 'text', 'price_comment', 'text'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
  ]),
  csSoftShots: define('csSoftShots', 'catalog.screenshots', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['SoftProductID', 'int', 'soft_product_id', 'bigint'],
    ['Name', 'varchar(127)', 'name', 'text'],
    ['FileFull', 'varchar(50)', 'file_full_path', 'text'],
    ['FileThumb', 'varchar(50)', 'file_thumb_path', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'tinyint(1)', 'is_active', 'boolean'],
  ]),
  csSystemCheckSites: define('csSystemCheckSites', 'ops.check_targets', [
    ['ID', 'int unsigned', 'legacy_id', 'bigint'],
    ['Url', 'varchar(500)', 'url', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
  ]),
  faq: define('faq', 'content.faq_entries', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['CategoryID', 'int', 'category_id', 'bigint'],
    ['Question', 'text', 'question', 'text'],
    ['Answer', 'text', 'answer', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'int', 'is_active', 'boolean'],
  ]),
  faq_category: define('faq_category', 'content.faq_categories', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['Title', 'varchar(127)', 'title', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'int', 'is_active', 'boolean'],
  ]),
  prod_descr: define('prod_descr', 'catalog.product_sections', [
    ['ID', 'int', 'legacy_id', 'bigint'],
    ['ProductID', 'int', 'product_id', 'bigint'],
    ['Title', 'varchar(127)', 'title', 'text'],
    ['Content', 'text', 'content', 'text'],
    ['OrderIndex', 'int', 'sort_order', 'integer'],
    ['IsActive', 'int', 'is_active', 'boolean'],
  ]),
}

const innodb = ['csOrdersV15', 'csOrderSequenceV15', 'csHomeProducts', 'csProductSeo', 'csSystemCheckSites']
function define(name, table, entries) {
  const orderSource = table === 'sales.orders'
  const auto = !['csProductSeo', 'csOrderSequenceV15'].includes(name)
  const pk = entries[0][0]
  const fields = entries.map(([src, mysql, column, type]) => {
    const charset =
      type === 'text' || src === 'Code'
        ? name === 'csProductSeo'
          ? 'utf8mb4_unicode_ci'
          : name === 'csSystemCheckSites'
            ? 'utf8mb4_0900_ai_ci'
            : 'cp1251_general_ci'
        : null
    const dest = party.some(([key]) => key === src)
      ? orderSource
        ? 'sales.order_parties'
        : 'sales.cart_parties'
      : src === 'OrderSnapshot'
        ? 'sales.order_snapshots'
        : table
    return { src, mysql, column, type, nullable: src === 'SeoKeywords', charset, dest }
  })
  return { name, table, fields, auto, orderSource, pk, key: fields[0].column }
}

const secondary = {
  cart_items: ['CartID', 'PriceID'],
  csHomeProducts: ['!SoftProductID', 'SortOrder,ID'],
  csOrdersV15: ['!OrderNumber', '!CartID', 'OrderDate,ID'],
}
export function requireMatch(value, msg) {
  if (!value) throw new Error(msg)
}
export function validateSchema(frame) {
  requireMatch(frame.timezone === 'UTC', 'Check source timezone before interpreting dates')
  requireMatch(
    Object.keys(frame.tables).sort().join() === Object.keys(sources).sort().join(),
    'Unexpected table set',
  )
  for (const { name, fields, pk, auto } of Object.values(sources)) {
    const { columns, indexes, next, engine } = frame.tables[name]
    requireMatch(engine === (innodb.includes(name) ? 'InnoDB' : 'MyISAM'), name + ' storage engine')
    requireMatch(Object.keys(columns).length === fields.length, name + ' field count')
    requireMatch(!auto || /^[1-9]\d*$/.test(String(next)), name + ' missing allocation position')
    for (const { src, mysql, charset, nullable } of fields) {
      const [type, collation, allows, key, extra] = columns[src] || []
      requireMatch(
        type === mysql &&
          collation === charset &&
          allows === (nullable ? 'YES' : 'NO') &&
          (key === 'PRI') === (src === pk) &&
          extra === (auto && src === pk ? 'auto_increment' : ''),
        name + '.' + src + ' definition',
      )
    }
    const keys = Object.values(indexes)
      .map((parts) => (parts[0][1] ? '' : '!') + parts.map(([key]) => key).join(','))
      .sort()
    requireMatch(
      JSON.stringify(keys) === JSON.stringify(['!' + pk, ...(secondary[name] || [])].sort()),
      name + ' index drift',
    )
  }
}

// Keep the original number even for a dangling reference. Only the resolved column is a foreign key.
export const links = {
  csSoftProducts: { SoftGroupID: 'csSoftGroups' },
  csHomeProducts: { SoftProductID: 'csSoftProducts' },
  csProductSeo: { ProductID: 'csSoftProducts' },
  prod_descr: { ProductID: 'csSoftProducts' },
  csSoftShots: { SoftProductID: 'csSoftProducts' },
  csSoftDownloads: { SoftProductID: 'csSoftProducts' },
  csSoftPrices: { SoftProductID: 'csSoftProducts' },
  faq: { CategoryID: 'faq_category' },
  cart: { ExtraProduct: 'csPriceItems' },
  cart_items: { CartID: 'cart', ProductID: 'csSoftProducts', PriceID: 'csSoftPrices' },
  csOrders: { ProductID: 'csSoftProducts', PriceID: 'csSoftPrices' },
  csOrdersV15: { ProductID: 'csSoftProducts', PriceID: 'csSoftPrices', CartID: 'cart' },
}

export function references(source) {
  return Object.entries(links[source.name] || {}).map(([key, target]) => {
    const field = source.fields.find((f) => f.src === key)
    return { field, target: sources[target], column: 'resolved_' + field.column }
  })
}
