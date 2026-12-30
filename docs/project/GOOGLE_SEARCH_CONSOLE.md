# CIRITAS — Google Search Console и индексирование

Версия 0.2 · 30.12.2026.

## Основной домен

Согласованный адрес: https://www.ciritas.ru/.

В v5 настроены: - 301 с прямого /index.php на /; - redirect bare host
ciritas.ru на www; - HTTPS redirect с учётом X-Forwarded-Proto; -
canonical для главной, каталога, новостей, поддержки и контактов; -
отдельный canonical для страниц product.php?id=....

Четыре legacy-файла оставлены доступными по HTTP/1.1 на www:
licenseparams.html, installparams.html, registersoft.html,
supportparams.html. Не менять без отдельного теста.

## История проверок

Снимки индексирования от 16.11.2026 и эффективности от 20.11.2026 хранятся в архиве документации v0.2. Подробные отчёты и поисковые запросы хранить вне публичного репозитория.

## Решения по старым URL

-   Форум: пользователь подтвердил, что на новом сайте его нет. Старые
    /forum/, /forum/products.php и /forum/faq.php не перенаправлять и не
    восстанавливать.
-   Продукт ID 26 удалён; URL возвращал 404. Не восстанавливать и не
    перенаправлять.
-   /uploads/Dealer/ и дилерское соглашение удалены пользователем. Не
    восстанавливать.
-   Старые FAQ URL: /faq2.php?id=7, ?id=6, ?id=5, ?id=10 и /faq.php.
    Старый сайт заархивирован; новые внутренние ссылки должны вести на
    актуальные разделы. Массовые redirects не создавать без проверки.
-   Новости: 20.11.2026 HTTP news.php перенаправлялся на HTTPS, HTTPS
    возвращал 200 OK, HTML содержал self-canonical. Google ранее выбирал
    HTTP-версию; нужно повторить URL Inspection.
-   download.php закрыт в robots.txt как endpoint загрузки;
    SEO-посадочные страницы — карточки продуктов.
-   cart.php и order.php — служебные URL, не включать в sitemap.

## Sitemap и robots

robots.txt ссылается на https://www.ciritas.ru/sitemap.xml. sitemap.xml
--- индекс, указывающий на sitemap.php. sitemap.php формирует главную,
каталог, новости, поддержку, контакты и активные индексируемые продукты.
Продукты с noindex исключаются. download/cart/order закрыты robots.txt.

В коде canonical явно не задан для about.php, faq.php и partners.php;
эти legacy-страницы не включены в sitemap. Нужна отдельная
договорённость.

## Текущий порядок проверки

1.  Открыть GSC property https://www.ciritas.ru/.
2.  Снять текущие «Индексирование → Страницы» и «Эффективность →
    Результаты поиска».
3.  Сравнить с историческими отчётами из архива.
4.  Для canonical mismatch получить полный список URL.
5.  Проверить URL Inspection главной, news.php и продуктов ID 5/6/10/15.
6.  Проверить статус sitemap.
7.  Сопоставить GSC с robots.txt, sitemap, redirects, canonical и
    внутренними ссылками.
8.  Исправлять подтверждённые причины; не запускать массовую индексацию
    без необходимости.
