<?php
$config = ['host'=>'127.0.0.1','port'=>'3306','database'=>'chi_tieu','username'=>'root','password'=>'root'];
$config['upgrade_admin_phones'] = ['0347194217'];
if (is_file(__DIR__.'/config.local.php')) $config = array_replace($config, require __DIR__.'/config.local.php');
foreach (['host'=>'HOST','port'=>'PORT','database'=>'NAME','username'=>'USER','password'=>'PASSWORD'] as $key=>$suffix) {
    $value=getenv('CHI_TIEU_DB_'.$suffix);if($value!==false)$config[$key]=$value;
}
return $config;
