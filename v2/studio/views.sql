create or replace view front.products as
 select p.legacy_id::int id, '/product.php?id='||p.legacy_id path, p.name,p.short_descr summary,
 row_number() over(order by g.sort_order,g.legacy_id,p.sort_order,p.legacy_id) position,
 h.sort_order home_position,p.order_allowed
 from catalog.products p left join catalog.groups g on g.legacy_id=p.resolved_soft_group_id
 left join catalog.home_products h on h.resolved_soft_product_id=p.legacy_id where p.is_active;

create or replace view front.licenses as
 select l.legacy_id::int id,l.soft_product_id::int product_id,l.title label,l.price rub,l.sort_order position
 from catalog.licenses l join front.products p on p.id=l.resolved_soft_product_id where l.is_active;
create or replace view front.downloads as
 select legacy_id id,soft_product_id product_id,description label,downloads reported,
 preview_hits,sort_order position,file_path
 from catalog.downloads where is_active and resolved_soft_product_id in (select id from front.products)
 with local check option;
create or replace view front.published_files as
 select path,label,mime,data from media.objects o where
 exists(select 1 from front.downloads d where d.file_path=o.path)
 or exists(select 1 from catalog.screenshots s join front.products p on p.id=s.resolved_soft_product_id
 where s.is_active and o.path in (s.file_full_path,s.file_thumb_path));
create or replace view front.news as
 select legacy_id,title,to_char(published_on,'DD.MM.YYYY') date,short_descr,full_descr
 from content.news where is_published order by published_on desc nulls last,legacy_id desc;
create or replace view front.settings as
 select distinct on(name) name,value from site.settings
 where name in ('FooterCopyright','FooterPhone','FooterPostalAddress','FooterEmail','HomeNewsCount')
 order by name,legacy_id;
create or replace view front.texts as
 select distinct on(page_name) page_name,content from content.pages
 where page_name in ('MainPage','Contacts','Requisites','Support') order by page_name,legacy_id;

create or replace view front.pages as
 select t.path,t.title,t.description,t.indexable,
 t.content || case t.path
 when '/' then jsonb_build_object('footer',jsonb_build_array(
   (select value from front.settings where name='FooterCopyright'),
   'Почтовый адрес: '||(select value from front.settings where name='FooterPostalAddress')||',',
   'тел.: '||(select value from front.settings where name='FooterPhone')||',',
   'email: '||(select value from front.settings where name='FooterEmail')),
 'news',coalesce((select jsonb_agg(jsonb_build_object('title',title,'date',date,'body',array[full_descr]) order by to_date(date,'DD.MM.YYYY') desc nulls last,legacy_id desc)
 from (select * from front.news limit (select value::integer from front.settings where name='HomeNewsCount')) n),'[]'))
 when '/news.php' then jsonb_build_object('news',coalesce((select jsonb_agg(jsonb_build_object(
 'title',title,'date',date,'body',array_remove(array[nullif(short_descr,''),nullif(full_descr,'')],null))
 order by to_date(date,'DD.MM.YYYY') desc nulls last,legacy_id desc) from front.news),'[]'))
 when '/contacts.php' then jsonb_build_object('sections',(
   select jsonb_agg((t.content->'sections'->(i-1))||jsonb_build_object('body',coalesce(x.content,'')) order by i)
   from (values(1,'MainPage'),(2,'Contacts'),(3,'Requisites')) v(i,k)
   left join front.texts x on x.page_name=v.k))
 when '/support.php' then jsonb_build_object(
   'sections',jsonb_set(t.content->'sections','{0,body}',to_jsonb(coalesce((select content from front.texts where page_name='Support'),''))),
   'topics',coalesce((select jsonb_agg(jsonb_build_object('id',legacy_id,'label',title) order by sort_order,legacy_id)
     from content.faq_categories where is_active),'[]'),
   'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.legacy_id,'topic',q.category_id,'label',q.question,'answer',q.answer)
     order by c.sort_order,q.sort_order,q.legacy_id) from content.faq_entries q join content.faq_categories c on c.legacy_id=q.resolved_category_id
     where q.is_active and c.is_active),'[]'))
 else '{}'::jsonb end as content
 from studio.templates t
 union all
 select p.path,coalesce(nullif(seo.seo_title,''),p.name||' — ЦИРИТАС'),coalesce(seo.seo_description,''),coalesce(seo.is_indexable,true),
 jsonb_build_object('heading',p.name,'lead',p.summary,'schemaName',p.name,'schemaDescription',coalesce(seo.seo_description,''),
   'features',case when btrim(d.features)='' then '' else '<h2>Возможности</h2>'||d.features end,'about',d.about,
   'image',coalesce(sh.list->0->>'src',''),'shots',coalesce(sh.list,'[]'),
   'extras',coalesce((select jsonb_agg('<h2>'||replace(replace(replace(x.title,'&','&amp;'),'<','&lt;'),'>','&gt;')||'</h2>'||x.content
     order by x.sort_order,x.legacy_id) from catalog.product_sections x
     where x.resolved_product_id=p.id and x.is_active and btrim(x.content)<>''),'[]'))
 from front.products p join catalog.products d on d.legacy_id=p.id
 left join catalog.product_seo seo on seo.resolved_product_id=p.id
 left join lateral (select jsonb_agg(jsonb_build_object('label',name,
   'href',coalesce(nullif(file_full_path,''),file_thumb_path),'src',coalesce(nullif(file_full_path,''),file_thumb_path))
   order by sort_order,legacy_id) list from catalog.screenshots
   where resolved_soft_product_id=p.id and is_active and (file_full_path<>'' or file_thumb_path<>'')) sh on true;
