<?php
$page = @file_get_contents('http://127.0.0.1/products.php');
exit(is_string($page) && str_contains($page,'CIRITAS-LAB') ? 0 : 1);
