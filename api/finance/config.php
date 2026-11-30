<?php
return [
    'host' => getenv('CHI_TIEU_DB_HOST') ?: '127.0.0.1',
    'port' => getenv('CHI_TIEU_DB_PORT') ?: '3306',
    'database' => 'chi_tieu',
    'username' => getenv('CHI_TIEU_DB_USER') ?: 'root',
    'password' => getenv('CHI_TIEU_DB_PASSWORD') !== false ? getenv('CHI_TIEU_DB_PASSWORD') : 'root',
];
