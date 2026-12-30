# CIRITAS — архитектура и техническая реализация

Версия 0.3 · 30.12.2026\
Опубликованный выпуск v5 — b225bda.

Подробное соответствие экранов, полей и шаблонов версии 1.5 приведено в [карте админки](ADMIN_MAP.md). Для [версии 2.0](ROADMAP_2.md) утверждены React и PostgreSQL. Серверный фреймворк ещё не выбран.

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

Все конечные URL сохраняются при переходе на React и PostgreSQL. Путь с расширением `.php` и прежними параметрами остаётся внешним адресом страницы независимо от внутреннего обработчика. Прямой запрос, обновление страницы и переход внутри React должны приводить к тому же адресу и содержимому. См. [критерии приёмки](ROADMAP_2.md#url).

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

### Сессия администратора

С выпуска b225bda у админки отдельная сессионная cookie `CIRITASADMIN` для текущего хоста и пути `/admin-modern/`. Код задаёт HttpOnly и SameSite=Lax. Настройка Strict сохраняется. Secure включён по умолчанию, в том числе при завершении TLS на прокси. Только конфигурация локального стенда отключает Secure для HTTP. На хостинге не задавать `admin.cookie_secure = false`.

При входе меняется идентификатор. Выход уничтожает административную сессию и удаляет cookie с теми же атрибутами. Публичные формы сохраняют свою сессию. При первом открытии после обновления потребуется повторный вход.

## 9. Локальная конфигурация 1.5

В [Docker Desktop](LOCAL_LAB.md) Apache обслуживает PHP из образа web. Конфигурация стенда подставляется при сборке, параметры доступа поступают из локального окружения. Только web доступен с Windows через loopback. С MySQL он общается в сети private по имени db. Данные сохраняются в отдельном именованном томе.

В тестовой схеме подтверждены все 19 таблиц из раздела 3. У csProductSeo, csHomeProducts и csSystemCheckSites движок InnoDB, у остальных MyISAM. Основное соединение использует cp1251, поле csSoftProducts.ShortDescr имеет тип MEDIUMTEXT, csProductSeo.SeoTitle — VARCHAR(255) в utf8mb4. Параметры рабочей БД проверяются отдельно. При тестах оформления учитывать движки cart, cart_items и csOrders и проверять итоговые записи при сбоях.

Код может готовить схему при открытии экранов. Модуль app/home_products.php создаёт csHomeProducts при отсутствии и заполняет пустую подборку. Редактор продукта проверяет ёмкость ShortDescr и вызывает создание csProductSeo при отсутствии. Учитывать это при проверке прав SQL и планировании миграции.

## 10. Публикация и границы проверки

30.12.2026 владелец обновил сайт из PowerShell по SSH. В Bash после перехода в каталог сайта проверяются ветка v5, исходный коммит и отсутствие локальных изменений. Затем выполняется `git fetch origin v5`. После сверки FETCH_HEAD с проверенным выпуском применяется `git merge --ff-only` с указанием проверенного коммита и сверяется `git rev-parse HEAD`. Вывод Git подтвердил оба обновления в режиме fast-forward, сначала до 81e36b1, затем до b225bda. Реквизиты доступа и команды для конкретного сервера хранятся локально.

Версии PHP и MySQL на хостинге, настройки прокси, полная схема БД и права SQL-пользователя требуют отдельного подтверждения.
