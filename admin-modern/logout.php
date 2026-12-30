<?php
require __DIR__ . '/bootstrap.php';

$_SESSION = [];
$cookie = session_get_cookie_params();
unset($cookie['lifetime']);
$cookie['expires'] = time() - 3600;
setcookie(session_name(), '', $cookie);
session_destroy();
redirect('login.php');
