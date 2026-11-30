<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require dirname(__DIR__).'/db.php';require dirname(__DIR__).'/auth.php';
function run(string $sql,array $args=[]): PDOStatement {global $db;$s=$db->prepare($sql);$s->execute($args);return $s;}
function fail(string $message,int $status=422,string $code=''): void {throw new RuntimeException($code,$status);}
$db=database();$phone='test-'.bin2hex(random_bytes(8));$blocked=false;
for($i=1;$i<=41;$i++){
 $_SERVER['REMOTE_ADDR']='192.0.2.'.$i;
 try{authLimit('security-test',$phone);}catch(RuntimeException $e){if($e->getCode()!==429||$i!==41)throw $e;$blocked=true;}
}
if(!$blocked)throw new RuntimeException('Distributed attempts were not blocked');
if((int)run('SELECT hits FROM ct_auth_attempts WHERE bucket=?',[hash('sha256','security-test|account|'.$phone)])->fetchColumn()!==41)throw new RuntimeException('Rejected attempts were not committed');
echo "PASS: account limit blocks distributed IP attempts and preserves rejected counters.\n";
