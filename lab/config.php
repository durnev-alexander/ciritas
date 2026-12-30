<?php
declare(strict_types=1);
if (!getenv('LAB_DB') || !getenv('LAB_ADMIN')) {
    throw new RuntimeException('Lab environment required');
}
return [
    'db' => ['host'=>'db','name'=>'ciritas_lab','user'=>'lab','port'=>3306,
             'password'=>getenv('LAB_DB'),'charset'=>'utf8mb4'],
    'admin' => ['username'=>'lab','password_hash'=>password_hash(getenv('LAB_ADMIN'), PASSWORD_DEFAULT)],
    'site' => ['uploads_path'=>'/var/www/html/Uploads','photos_path'=>'/var/www/html/photos',
               'photos_url'=>'/photos/','uploads_url'=>'/Uploads/','name'=>'CIRITAS-LAB'],
    'mail' => ['enabled'=>false,'transport'=>'disabled','host'=>'','from'=>'lab@example.invalid',
               'order_to'=>'lab@example.invalid','support_to'=>'lab@example.invalid'],
];
