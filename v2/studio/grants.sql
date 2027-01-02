grant usage on schema front to studio_web;
grant select on front.pages,front.products,front.licenses,front.downloads,front.published_files to studio_web;
grant update(preview_hits) on front.downloads to studio_web;
grant select,insert,update,delete on front.preview_cart to studio_web;
grant usage on sequence front.preview_cart_id_seq to studio_web;

grant usage on schema studio,catalog,content,site,ops,media to studio_admin;
grant select,insert,update,delete on all tables in schema catalog,content,ops to studio_admin;
grant usage on all sequences in schema catalog,content,ops,studio to studio_admin;
grant select,update on site.settings to studio_admin;
grant select on studio.users,studio.templates to studio_admin;
grant update(login,salt,verifier,must_change) on studio.users to studio_admin;
grant select,insert,delete on studio.sessions,studio.failures to studio_admin;
grant select,insert,update,delete on studio.order_notes to studio_admin;
grant select,insert on media.objects,studio.audit to studio_admin;
