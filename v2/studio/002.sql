create schema studio;
create schema front;
create table studio.users (
  login text primary key, salt text not null, verifier text not null,
  must_change boolean not null default false,
  role text not null check(role in ('admin','editor')), enabled boolean not null default true
);
create table studio.sessions (
  digest text primary key, login text not null references studio.users,
  created timestamptz not null default now(), expires timestamptz not null
);
create table studio.failures (at timestamptz not null default now());
create table studio.audit (
 id bigint generated always as identity primary key, at timestamptz not null default now(),
 actor text not null, action text not null, entity text not null, entity_id bigint
);
create table studio.order_notes (
 source text not null, legacy_id bigint not null, status text not null, processed boolean not null,
 admin_comment text not null, primary key(source,legacy_id)
);
create table studio.templates (
 path text primary key, title text not null, description text not null,
 indexable boolean not null, content jsonb not null
);
create table media.objects (
 path text primary key, label text not null, mime text not null, data bytea not null,
 sha256 text not null, created_at timestamptz default now()
);
alter table catalog.downloads add column preview_hits bigint not null default 0;
create table front.preview_cart (
 id integer generated always as identity primary key, cart_key text not null,
 license_id bigint references catalog.licenses(legacy_id) not null,
 quantity integer not null check(quantity between 1 and 999),unique(cart_key,license_id)
);
