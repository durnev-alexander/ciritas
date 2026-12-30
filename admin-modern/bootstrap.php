<?php
require __DIR__ . '/../app/bootstrap.php';

// The admin site uses HTTPS even when TLS terminates at the hosting proxy.
// Only the isolated HTTP lab opts out in its server-side configuration.
if (!session_start([
    'name' => 'CIRITASADMIN',
    'use_strict_mode' => true,
    'use_cookies' => true,
    'use_only_cookies' => true,
    'cookie_lifetime' => 0,
    'cookie_path' => '/admin-modern/',
    'cookie_domain' => '',
    'cookie_secure' => cfg('admin.cookie_secure', true) !== false,
    'cookie_httponly' => true,
    'cookie_samesite' => strtolower((string)ini_get('session.cookie_samesite')) === 'strict' ? 'Strict' : 'Lax',
])) {
    http_response_code(500);
    exit('Не удалось начать сессию. Повторите вход.');
}

function cfg2(string $path, mixed $default = null): mixed { return cfg($path, $default); }
function aesc(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function a_legacy(string|null $s): string { return legacy($s); }
function admin_db_text(string $value): string {
    $charset=strtolower((string)cfg('db.charset','latin1'));
    if($value===''||str_contains($charset,'utf8')) return $value;
    return mb_convert_encoding($value,'Windows-1251','UTF-8');
}

$admin = (array)cfg2('admin', []);
$adminUser = (string)($admin['username'] ?? getenv('CIRITAS_ADMIN_USER') ?: '');
$adminHash = (string)($admin['password_hash'] ?? getenv('CIRITAS_ADMIN_PASSWORD_HASH') ?: '');

function admin_logged_in(): bool { return !empty($_SESSION['ciritas_admin']); }
function admin_require_login(): void { if (!admin_logged_in()) { header('Location: login.php'); exit; } }
function csrf_token(): string { if (empty($_SESSION['_csrf'])) $_SESSION['_csrf']=bin2hex(random_bytes(24)); return $_SESSION['_csrf']; }
function csrf_check(): void {
    $expected = $_SESSION['_csrf'] ?? null;
    $provided = $_POST['_csrf'] ?? null;
    if (!is_string($expected) || $expected === '' || !is_string($provided)
        || !hash_equals($expected, $provided)) {
        http_response_code(419);
        exit('CSRF validation failed');
    }
}
function redirect(string $to): never { header('Location: '.$to); exit; }
function column_exists(string $table, string $column): bool {
    static $cache=[]; $k="$table.$column"; if(isset($cache[$k])) return $cache[$k];
    try { $q=db()->prepare("SHOW COLUMNS FROM `$table` LIKE ?"); $q->execute([$column]); return $cache[$k]=(bool)$q->fetch(); }
    catch(Throwable) { return $cache[$k]=false; }
}
