<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require __DIR__.'/db.php';require __DIR__.'/auth.php';
function fail(string $message,int $status=422): void {fwrite(STDERR,$message."\n");exit(1);}
function run(string $sql,array $args=[]): PDOStatement {global $db;$s=$db->prepare($sql);$s->execute($args);return $s;}
$phone=normalizePhone($argv[1]??'');$db=database();$db->beginTransaction();
$owner=run('SELECT * FROM ct_legacy_owner WHERE id=1 FOR UPDATE')->fetch();
if($owner&&$owner['phone']!==$phone)fail('Dữ liệu cũ đã được chỉ định cho số khác.');
if(!$owner)run('INSERT INTO ct_legacy_owner(id,phone) VALUES(1,?)',[$phone]);
$user=run('SELECT id FROM ct_users WHERE phone=?',[$phone])->fetch();
if($user)claimLegacy((int)$user['id'],$phone);$db->commit();echo "Đã chỉ định tài khoản sở hữu dữ liệu cũ.\n";
