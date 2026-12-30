<?php
require __DIR__ . '/../app/bootstrap.php';
ini_set('session.use_strict_mode', '1');
ini_set('session.cookie_httponly', '1');
session_start();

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
