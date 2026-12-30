# CIRITAS — архитектура и техническая реализация

Версия 0.2 · 30.12.2026\
Источник: GitHub, ветка v5, HEAD
ccfb8f934e26e796af05fa26bb48b74b223c0709.

Подробное соответствие экранов, полей и шаблонов версии 1.5 приведено в [карте админки](ADMIN_MAP.md). Для 2.0 утверждён переход на PostgreSQL.

## 1. Стек по коду

-   Серверная часть: PHP без видимого framework.
-   Системная диагностика проверяет PHP 8.1+.
-   БД: MySQL/MariaDB через PDO.
-   Legacy-соединение по умолчанию использует charset latin1; функция
    legacy() конвертирует Windows-1251/legacy-строки в UTF-8 при
    необходимости.
-   SEO использует отдельное PDO-соединение utf8mb4.
-   Клиентская часть: HTML, CSS и JavaScript без видимого npm/Vite build
    pipeline.
-   Почта: собственный SMTP-клиент и PHP mail().
-   HTTPS и redirects: Apache .htaccess; учитывается X-Forwarded-Proto.

Версии PHP и MySQL на рабочем хостинге подтвердить через
/admin-modern/system-check.php и панель хостинга.

## 2. Структура

Корневые публичные точки входа: index.php, products.php, product.php,
news.php, support.php, contacts.php, cart.php, order.php.
Legacy-страницы: about.php, faq.php, partners.php, prices.php.

app/: bootstrap/PDO, корзина/заказы/почта, карточки продуктов, SEO,
JSON-LD, дополнительные тексты, настройки главной.

admin-modern/: продукты, группы, ресурсы продуктов, дополнительные
HTML-разделы, заказы, новости, FAQ, страницы, настройки и проверка
системы.

assets/: CSS, JS, логотипы и иконки публичной части. Есть отдельные
логотипы для светлой и тёмной тем.

config/: базовая и пример локальной конфигурации. Реальный
config/local.php исключён из Git.

Внешние каталоги Uploads, uploads и photos не хранятся в Git; пути
задаются локальной конфигурацией. Не удалять их при деплое.

## 3. Основные таблицы legacy-БД

По SQL-запросам кода используются csSoftProducts, csSoftGroups,
csSoftPrices, csSoftShots, csSoftDownloads, prod_descr, csProductSeo,
csHomeProducts, csNews, csPages, faq_category, faq, csPartners, cart,
cart_items, csOrders, csPriceItems, csSettings и csSystemCheckSites.

Полной схемы БД и набора миграций в дереве v5 не обнаружено. Код
проверяет наличие отдельных колонок через SHOW COLUMNS, поддерживая
разные варианты legacy-схемы. Перед изменением БД сверять фактическую
схему и делать backup.

## 4. Страница продукта

product.php загружает активный продукт из csSoftProducts, активные цены,
скриншоты и загрузки. Основное описание и возможности берутся из полей
продукта; дополнительные разделы — из prod_descr. SEO читается через
product_seo_find(). Canonical строится как
https://www.ciritas.ru/product.php?id={ID}. Общий layout выводит title,
meta description, canonical и noindex при выключенной индексируемости.
JSON-LD SoftwareApplication формируется из фактических данных продукта и
лицензий.

## 5. SEO и sitemap

csProductSeo содержит ProductID, SeoTitle (255), SeoDescription (500),
SeoKeywords и IsIndexable. Таблица создаётся кодом при необходимости из
редактора продукта. Продукты с IsIndexable=0 исключаются из
динамического sitemap.

sitemap.xml — sitemap index, указывающий на sitemap.php. Динамический
sitemap содержит главную, каталог, новости, поддержку, контакты и
активные индексируемые продукты. lastmod не формируется.

## 6. Canonical и redirects

Основной адрес — https://www.ciritas.ru/.

В .htaccess: - прямой запрос к корневому /index.php получает 301 на
главную; - bare host ciritas.ru перенаправляется на www; - остальные
пути переводятся на HTTPS с учётом X-Forwarded-Proto; - /admin
перенаправляется 302 на /admin-modern/login.php; - четыре legacy-файла
остаются доступными по HTTP/1.1 на www: licenseparams.html,
installparams.html, registersoft.html, supportparams.html.

Эти исключения нужны старым механизмам лицензирования. Не удалять без
отдельного согласования и теста.

Общий layout задаёт canonical для главной, каталога, новостей, поддержки
и контактов. Продукт передаёт свой canonical. Для about.php, faq.php и
partners.php в просмотренном коде canonical явно не задаётся; их
SEO-статус требует решения.

## 7. robots.txt

Закрывает внутренние директории, корзину/заказ и download endpoint;
блокирует параметр поиска q. Указывает sitemap
https://www.ciritas.ru/sitemap.xml.

## 8. Заказы и диагностика

Корзина использует cart и cart_items, cookies cartID и cartCode.
Оформление создаёт csOrders с ProductID=0; состав заказа остаётся в
cart_items; cart.IsOrdered связывается с ID заказа. Дополнительные
услуги берутся из csPriceItems, PriceSectionID=7.

System Check проверяет PHP 8.1+, PDO, PDO MySQL, mbstring, соединение с
БД, ключевые таблицы, Uploads/photos и настройки почты. Это не заменяет
полный тест заказа, почты и production deployment.

## 9. Что подтвердить

Production/test пути, сервер и команду деплоя; версии PHP/MySQL и proxy
settings; фактическую схему БД и права SQL-пользователя; безопасное
содержимое config/config.php.
