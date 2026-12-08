<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require __DIR__.'/db.php';
require __DIR__.'/auth-migrate.php';
$p=database();
migrateAccountRoles($p);
$p->exec(file_get_contents(__DIR__.'/upgrade.sql'));
echo "Đã cập nhật bảng yêu cầu và lịch sử nâng cấp VIP.\n";
