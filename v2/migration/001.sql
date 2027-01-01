create table migration.model (version integer primary key);
create table migration.snapshots (
  digest text primary key, captured_at timestamptz not null default now(),
  source text not null check(source='ciritas_lab'), metadata jsonb not null
);
create table migration.raw_rows (
  digest text references migration.snapshots, source_table text, source_id bigint,
  fields jsonb not null, sha256 text not null, primary key(digest,source_table,source_id)
);
create table migration.issues (
  digest text references migration.snapshots, source_table text, source_id bigint, reason text,
  primary key(digest,source_table,source_id,reason)
);

alter table sales.carts add foreign key (archive_source,archive_id)
  references sales.orders(source,legacy_id) match full deferrable initially deferred;
create unique index one_home_position_per_product on catalog.home_products(soft_product_id);
create index home_sort on catalog.home_products(sort_order,legacy_id);
create index cart_items_cart on sales.cart_items(cart_id);
create index cart_items_price on sales.cart_items(price_id);
create index orders_date on sales.orders(ordered_at,legacy_id);
create index orders_legacy_number on sales.orders(order_number);
create unique index v15_number on sales.orders(order_number) where source='csOrdersV15';
create unique index v15_cart on sales.orders(cart_id) where source='csOrdersV15';

create table sales.order_lines (
  source text not null check(source='csOrdersV15'), legacy_id bigint not null,
  position integer not null check(position>0), item_id bigint not null,
  product_id bigint not null, price_id bigint not null,
  product_name text not null, title text not null,
  quantity integer not null check(quantity between 1 and 999),
  unit_price numeric(18,2) not null check(unit_price>=0),
  line_total numeric(18,2) not null check(line_total=unit_price*quantity),
  resolved_item_id bigint references sales.cart_items(legacy_id) deferrable initially deferred,
  resolved_product_id bigint references catalog.products(legacy_id) deferrable initially deferred,
  resolved_price_id bigint references catalog.licenses(legacy_id) deferrable initially deferred,
  primary key(source,legacy_id,position), unique(source,legacy_id,item_id),
  foreign key(source,legacy_id) references sales.order_snapshots(source,legacy_id) deferrable initially deferred
);
create table sales.numbering (
  singleton boolean primary key default true check(singleton),
  last_id bigint not null, last_number bigint not null, last_letter bigint not null,
  writes_enabled boolean not null default false check (not writes_enabled)
);

create view sales.cart_state as
 select c.legacy_id, c.legacy_order_reference, c.archive_id, o.legacy_id as snapshot_order_id,
        c.legacy_order_reference<>0 or o.legacy_id is not null as is_closed
 from sales.carts c left join sales.orders o on o.source='csOrdersV15' and o.cart_id=c.legacy_id;

create view sales.history as
 select o.*,case when s.legacy_id is not null then 'snapshot'
                else 'legacy_unverified' end as detail_status,
        s.shipping, s.extra_id, s.extra_name, s.extra_price
 from sales.orders o left join sales.order_snapshots s using(source,legacy_id);

-- File references only. No HTTP or filesystem access during migration.
create view media.files as
 select 'csSoftShots' as source,legacy_id,'FileFull' as field,file_full_path as path from catalog.screenshots
 union all select 'csSoftShots',legacy_id,'FileThumb',file_thumb_path from catalog.screenshots
 union all select 'csSoftDownloads',legacy_id,'File',file_path from catalog.downloads
 union all select 'csNews',legacy_id,'PhotoFull',photo_full_path from content.news
 union all select 'csNews',legacy_id,'PhotoThumb',photo_thumb_path from content.news;
