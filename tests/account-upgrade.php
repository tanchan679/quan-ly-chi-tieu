<?php
// Actual handlers against an isolated in-memory SQLite database. Only MySQL's
// FOR UPDATE clause is omitted here; concurrency still needs MySQL verification.
require __DIR__.'/../api/finance/upgrade.php';
class Reply extends RuntimeException {public $data;public $status;function __construct($data,$status){$this->data=$data;$this->status=$status;}}
function out($data,int $status=200): void {throw new Reply($data,$status);}
function fail(string $message,int $status=422,string $code=''): void {global $db;if($db->inTransaction())$db->rollBack();throw new Reply(['error'=>$message],$status);}
function run(string $sql,array $args=[]): PDOStatement {global $db;$s=$db->prepare(str_replace(' FOR UPDATE','',$sql));$s->execute($args);return $s;}
function positiveID($v): int {if(filter_var($v,FILTER_VALIDATE_INT)===false||(int)$v<1)fail('ID',422);return (int)$v;}
function textField($v,int $max): string {if(!is_string($v)||mb_strlen(trim($v))>$max)fail('text',422);return trim($v);}
function callUpgrade($resource,$method,$body,$user,$status){try{handleUpgrade($resource,$method,$body,$user);throw new Exception('Missing response');}catch(Reply $r){if($r->status!==$status)throw new Exception("Expected $status, got {$r->status}: ".json_encode($r->data));return $r->data;}}
$db=new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$db->exec('CREATE TABLE ct_users(id INTEGER PRIMARY KEY,display_name TEXT,phone TEXT); INSERT INTO ct_users VALUES(1,"Owner","0900000001"),(2,"Other","0900000002"),(3,"Admin","0900000003"); CREATE TABLE ct_upgrade_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER UNIQUE,status TEXT,proof BLOB,proof_mime TEXT,reason TEXT DEFAULT "",created_at TEXT DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT,reviewed_by INTEGER)');
$owner=['id'=>1];$other=['id'=>2];$admin=['id'=>3,'phone'=>'0347194217'];
$img=imagecreatetruecolor(20,40);ob_start();imagepng($img);$image='data:image/png;base64,'.base64_encode(ob_get_clean());imagedestroy($img);
callUpgrade('upgrade','POST',['image'=>'data:image/svg+xml;base64,AAAA'],$owner,422);
callUpgrade('upgrade','POST',['image'=>'data:image/png;base64,AAAA'],$owner,422);
$r=callUpgrade('upgrade','POST',['image'=>$image],$owner,201)['request'];assert($r['status']==='pending');$_GET=['id'=>$r['id']];
callUpgrade('upgrade','POST',['image'=>$image],$owner,409);
callUpgrade('upgrade_proof','GET',[],$other,404);
callUpgrade('upgrade','PUT',['image'=>$image],$other,409);
$previous=$r;
$r=callUpgrade('upgrade','PUT',['image'=>$image],$owner,200)['request'];
assert($r['id']!==$previous['id']&&$r['status']==='pending');
callUpgrade('upgrade','PUT',['image'=>$image],$owner,409);
callUpgrade('upgrade_review','PUT',['id'=>$previous['id'],'status'=>'approved'],$admin,404);
$_GET=['id'=>$r['id']];

callUpgrade('upgrade_review','GET',[],$owner,403);
callUpgrade('upgrade_review','PUT',['id'=>$r['id'],'status'=>'rejected','reason'=>''],$admin,422);
callUpgrade('upgrade_review','PUT',['id'=>$r['id'],'status'=>'rejected','reason'=>'Chưa thấy giao dịch'],$admin,200);
$r=callUpgrade('upgrade','GET',[],$owner,200)['request'];assert($r['status']==='rejected'&&$r['reason']==='Chưa thấy giao dịch');
callUpgrade('upgrade','DELETE',[],$other,409);
callUpgrade('upgrade','DELETE',[],$owner,200);assert(run('SELECT proof FROM ct_upgrade_requests WHERE user_id=1')->fetchColumn()===null);
$new=callUpgrade('upgrade','POST',['image'=>$image],$owner,201)['request'];assert($new['id']!==$r['id']);
callUpgrade('upgrade','DELETE',[],$owner,409); // old ID must not cancel a newer submission
callUpgrade('upgrade_review','PUT',['id'=>$r['id'],'status'=>'approved'],$admin,404);
callUpgrade('upgrade_review','PUT',['id'=>$new['id'],'status'=>'approved'],$admin,200);
callUpgrade('upgrade_review','PUT',['id'=>$new['id'],'status'=>'rejected','reason'=>'stale review'],$admin,409);
$_GET=['id'=>$new['id']];callUpgrade('upgrade','DELETE',[],$owner,409);
callUpgrade('upgrade','PUT',['image'=>$image],$owner,409);
callUpgrade('upgrade','POST',['image'=>$image],$owner,409);
assert(callUpgrade('upgrade','GET',[],$owner,200)['request']['status']==='approved');
echo "PASS: image validation, ownership, admin permissions, submit/reject/cancel/resubmit/approve, stale requests and duplicate prevention (SQLite).\n";
