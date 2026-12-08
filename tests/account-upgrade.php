<?php
// Actual handlers against an isolated in-memory SQLite database. Only MySQL's
// FOR UPDATE is omitted and MySQL text matching is approximated in SQLite.
define('VIP_PROOF_DIRECTORY',sys_get_temp_dir().'/vip-proof-test-'.bin2hex(random_bytes(8)));
register_shutdown_function(static function(){
 foreach(glob(VIP_PROOF_DIRECTORY.'/*') as $file)unlink($file);
 if(is_dir(VIP_PROOF_DIRECTORY))rmdir(VIP_PROOF_DIRECTORY);
});
require __DIR__.'/../api/finance/upgrade.php';
class Reply extends RuntimeException {public $data;public $status;function __construct($data,$status){$this->data=$data;$this->status=$status;}}
function out($data,int $status=200): void {throw new Reply($data,$status);}
function fail(string $message,int $status=422,string $code=''): void {global $db;if($db->inTransaction())$db->rollBack();throw new Reply(['error'=>$message],$status);}
function run(string $sql,array $args=[]): PDOStatement {global $db;$s=$db->prepare(str_replace([' FOR UPDATE','CONVERT(u.display_name USING utf8mb4)'],['','u.display_name'],$sql));$s->execute($args);return $s;}
function positiveID($v): int {if(filter_var($v,FILTER_VALIDATE_INT)===false||(int)$v<1)fail('ID',422);return (int)$v;}
function textField($v,int $max): string {if(!is_string($v)||mb_strlen(trim($v))>$max)fail('text',422);return trim($v);}
function callUpgrade($resource,$method,$body,$user,$status){try{handleUpgrade($resource,$method,$body,$user);throw new Exception('Missing response');}catch(Reply $r){if($r->status!==$status)throw new Exception("Expected $status, got {$r->status}: ".json_encode($r->data));return $r->data;}}
$db=new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$fold=static fn($value)=>mb_strtolower(strtr($value,['ặ'=>'a','ă'=>'a','Đ'=>'D','đ'=>'d']),'UTF-8');
$db->sqliteCreateCollation('utf8mb4_unicode_ci',static fn($a,$b)=>strcmp($fold($a),$fold($b)));
$db->sqliteCreateFunction('LOCATE',static fn($needle,$haystack)=>(($index=strpos($fold($haystack),$fold($needle)))===false?0:$index+1),2);
$db->sqliteCreateFunction('UNIX_TIMESTAMP',static fn($value)=>$value===null?null:strtotime($value.' UTC'),1);
$db->exec('CREATE TABLE ct_users(id INTEGER PRIMARY KEY,display_name TEXT,phone TEXT,created_at TEXT); INSERT INTO ct_users VALUES(1,"Owner","0900000001","2000-01-01"),(2,"Other","0900000002",CURRENT_TIMESTAMP),(3,"Admin","0900000003","2000-01-01"); CREATE TABLE ct_vip_settings(id INTEGER PRIMARY KEY,wait_days INTEGER); INSERT INTO ct_vip_settings VALUES(1,365); CREATE TABLE ct_upgrade_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER UNIQUE,status TEXT,proof_url TEXT,proof_mime TEXT,reason TEXT DEFAULT "",created_at TEXT DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT,reviewed_by INTEGER); CREATE TABLE ct_upgrade_history(id INTEGER PRIMARY KEY AUTOINCREMENT,request_id INTEGER,user_id INTEGER,action TEXT,reason TEXT,event_at TEXT,UNIQUE(request_id,action)); CREATE TABLE ct_upgrade_history_proofs(request_id INTEGER PRIMARY KEY,user_id INTEGER,proof_url TEXT,proof_mime TEXT)');
$owner=['id'=>1,'role'=>2];$other=['id'=>2,'role'=>2,'phone'=>'0347194217'];$admin=['id'=>3,'role'=>'1','phone'=>'0900000003'];
assert(upgradeAdmin(['role'=>1]));
assert(!upgradeAdmin(['phone'=>'0347194217']));
assert(!upgradeAdmin(['role'=>3]));
$img=imagecreatetruecolor(20,40);ob_start();imagepng($img);$image='data:image/png;base64,'.base64_encode(ob_get_clean());imagedestroy($img);
callUpgrade('vip_settings','GET',[],$other,403);
assert(callUpgrade('vip_settings','GET',[],$admin,200)['wait_days']===365);
callUpgrade('vip_settings','PUT',['wait_days'=>-1],$admin,422);
callUpgrade('upgrade','POST',['image'=>$image],$other,403);
assert(!vipWaitingPeriodEnded(vipAccountAccess(2)));
assert(vipWaitingPeriodEnded(vipAccountAccess(1)));
assert(callUpgrade('vip_settings','PUT',['wait_days'=>0],$admin,200)['wait_days']===0);
assert(vipWaitingPeriodEnded(vipAccountAccess(2)));
callUpgrade('vip_settings','PUT',['wait_days'=>365],$admin,200);
try{requireVipForExtendedPeriods(1);throw new Exception('Expected Standard period restriction');}
catch(Reply $r){assert($r->status===403);}
requireVipForExtendedPeriods(2);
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
callUpgrade('upgrade','DELETE',[],$owner,200);assert(run('SELECT proof_url FROM ct_upgrade_requests WHERE user_id=1')->fetchColumn()===null);
$new=callUpgrade('upgrade','POST',['image'=>$image],$owner,201)['request'];assert($new['id']!==$r['id']);
callUpgrade('upgrade','DELETE',[],$owner,409); // old ID must not cancel a newer submission
callUpgrade('upgrade_review','PUT',['id'=>$r['id'],'status'=>'approved'],$admin,404);
callUpgrade('upgrade_review','PUT',['id'=>$new['id'],'status'=>'approved'],$admin,200);
callUpgrade('upgrade_review','PUT',['id'=>$new['id'],'status'=>'rejected','reason'=>'stale review'],$admin,409);
$_GET=['id'=>$new['id']];callUpgrade('upgrade','DELETE',[],$owner,409);
callUpgrade('upgrade','PUT',['image'=>$image],$owner,409);
callUpgrade('upgrade','POST',['image'=>$image],$owner,409);
assert(callUpgrade('upgrade','GET',[],$owner,200)['request']['status']==='approved');
assert(vipAccountAccess(1)['approved']);
requireVipForExtendedPeriods(1);
callUpgrade('vip_history','GET',[],$other,403);
callUpgrade('vip_accounts','DELETE',['reason'=>'Đối soát lại giao dịch'],$admin,200);
callUpgrade('vip_accounts','DELETE',['reason'=>'Thu hồi lần hai'],$admin,409);
$_GET=[];
$history=callUpgrade('vip_history','GET',[],$admin,200);
assert(array_column($history['events'],'action')===['revoked','approved','rejected']);
assert($history['events'][0]['reason']==='Đối soát lại giao dịch');
assert($history['events'][2]['reason']==='Chưa thấy giao dịch');
assert($history['events'][0]['event_at']!==null);
assert($history['next_before']===null);
for($i=0;$i<20;$i++)run("INSERT INTO ct_upgrade_history(request_id,user_id,action,reason,event_at) VALUES(?,1,'approved','',CURRENT_TIMESTAMP)",[1000+$i]);
$first=callUpgrade('vip_history','GET',[],$admin,200);
assert(count($first['events'])===20&&$first['next_before']!==null);
$_GET=['id'=>$first['next_before']];
$next=callUpgrade('vip_history','GET',[],$admin,200);
assert(count($next['events'])===3&&$next['next_before']===null);
assert($next['events'][0]['id']<$first['next_before']);
run('UPDATE ct_users SET display_name=?,phone=? WHERE id=1',['Đặng Văn An','0347-194-217']);
run("INSERT INTO ct_upgrade_history(request_id,user_id,action,reason,event_at) VALUES(2000,2,'approved','',CURRENT_TIMESTAMP)");
$_GET=['q'=>'dang van an'];
$search=callUpgrade('vip_history','GET',[],$admin,200);
assert(count($search['events'])===20&&$search['events'][0]['display_name']==='Đặng Văn An');
$_GET=['q'=>'0347 194 217','id'=>$search['next_before']];
assert(count(callUpgrade('vip_history','GET',[],$admin,200)['events'])===3);
$_GET=['q'=>'missing'];
assert(callUpgrade('vip_history','GET',[],$admin,200)['events']===[]);
$oldApproval=$history['events'][1];
assert($oldApproval['has_proof']===true&&$history['events'][0]['has_proof']===true);
assert(run('SELECT COUNT(*) FROM ct_upgrade_history_proofs WHERE request_id=?',[$new['id']])->fetchColumn()===1);
$_GET=['id'=>$oldApproval['id']];
callUpgrade('vip_history_proof','GET',[],$owner,403);
$_GET=['id'=>99999];
callUpgrade('vip_history_proof','GET',[],$admin,404);
$_GET=[];
callUpgrade('upgrade','POST',['image'=>$image],$owner,201);
assert(run('SELECT id FROM ct_upgrade_requests WHERE id=?',[$new['id']])->fetchColumn()===false);
$url=run('SELECT proof_url FROM ct_upgrade_history_proofs WHERE request_id=?',[$new['id']])->fetchColumn();
assert(is_string($url)&&is_file(proofPath($url)));
assert(proofPath('uploads/vip-proofs/../../config.php')===null);
echo "PASS: image validation, ownership, admin permissions, submit/reject/cancel/resubmit/approve, stale requests, duplicate prevention, VIP history, archived proof and pagination (SQLite).\n";
