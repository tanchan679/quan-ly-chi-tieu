<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require __DIR__.'/db.php';
database()->exec(file_get_contents(__DIR__.'/upgrade.sql'));
echo "Đã tạo bảng yêu cầu nâng cấp.\n";
