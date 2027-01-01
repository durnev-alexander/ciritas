-- Isolated public reference only. No accounts or order history from MySQL.
create table if not exists pages (
  path text primary key, title text not null, description text not null,
  indexable boolean not null, content jsonb not null
);
create table if not exists products (
  id integer primary key check (id > 0 and id <> 26),
  path text not null unique references pages(path),
  name text not null, summary text not null, position integer not null,
  home_position integer, order_allowed boolean not null,
  check (path='/product.php?id=' || id)
);
create table if not exists licenses (
  id integer primary key, product_id integer not null references products(id),
  label text not null, rub numeric(14,2) not null check (rub >= 0), position integer not null
);
create table if not exists downloads (
  id integer primary key, product_id integer not null references products(id),
  label text not null, reported bigint not null check (reported >= 0), position integer not null,
  preview_hits bigint not null default 0
);
create table if not exists preview_cart (
  id integer generated always as identity primary key,
  cart_key text not null, license_id integer not null references licenses(id),
  quantity integer not null check (quantity between 1 and 999),
  unique (cart_key, license_id)
);
revoke all on schema public from public;
grant usage on schema public to preview_web;
grant select on pages, products, licenses, downloads to preview_web;
grant update (preview_hits) on downloads to preview_web;
grant select, insert, update, delete on preview_cart to preview_web;
grant usage on sequence preview_cart_id_seq to preview_web;
