<?php
$config = [
    'host' => getenv('CHI_TIEU_DB_HOST') ?: 'localhost',
    'port' => getenv('CHI_TIEU_DB_PORT') ?: '3306',
    'database' => getenv('CHI_TIEU_DB_NAME') ?: 'lrwcbrks_chitieu',
    'username' => getenv('CHI_TIEU_DB_USER') ?: 'lrwcbrks_chitieu',
    'password' => getenv('CHI_TIEU_DB_PASSWORD') !== false ? getenv('CHI_TIEU_DB_PASSWORD') : '3LjN%4QgRFw^;(-U',
];
// Server-specific credentials remain outside the distributed source configuration.
if (is_file(__DIR__.'/config.local.php')) $config = array_replace($config, require __DIR__.'/config.local.php');
return $config;
