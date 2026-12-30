FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod headers \
 && php -r 'exit(extension_loaded("mbstring") ? 0 : 1);' \
 && printf '%s\n' 'session.name=CIRITAS15LAB' 'session.use_strict_mode=1' 'session.cookie_httponly=1' 'session.cookie_samesite=Lax' 'display_errors=Off' 'log_errors=On' 'sendmail_path=/bin/false' > /usr/local/etc/php/conf.d/lab.ini
WORKDIR /var/www/html
COPY *.php ./
COPY app/ app/
COPY admin-modern/ admin-modern/
COPY assets/ assets/
COPY includes/ includes/
COPY lab/apache.conf /etc/apache2/conf-enabled/zz-lab.conf
COPY lab/config.php config/config.php
COPY lab/ready.php lab/check.php /opt/lab/
RUN mkdir -p photos Uploads storage && chown www-data:www-data photos Uploads storage \
 && find /var/www/html /opt/lab -name '*.php' -print0 | xargs -0 -n1 php -l > /tmp/lint.txt
