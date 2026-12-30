<?php
ini_set('display_errors','0');
header_remove('X-Powered-By');
require __DIR__.'/db.php';
require __DIR__.'/auth.php';
require __DIR__.'/upgrade.php';
require __DIR__.'/category-pair-usage.php';
require __DIR__.'/category-visibility.php';
require __DIR__.'/category-parent.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
function out($data, int $status=200): void { http_response_code($status); echo json_encode(['data'=>$data],JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE|JSON_THROW_ON_ERROR); exit; }
function fail(string $message,int $status=422,string $code=''): void {global $db;if(isset($db)&&$db->inTransaction())$db->rollBack();http_response_code($status);echo json_encode(['error'=>$message,'code'=>$code],JSON_UNESCAPED_UNICODE);exit;}
function run(string $sql,array $args=[]): PDOStatement { global $db; $s=$db->prepare($sql); $s->execute($args); return $s; }
function record(string $table,int $id): array { global $uid;$v=run("SELECT * FROM $table WHERE id=? AND user_id=?",[$id,$uid])->fetch(); if(!$v) fail('Không tìm thấy dữ liệu.',404); return $v; }
function validType($type): string { if(!in_array($type,['income','expense'],true)) fail('Loại thu chi không hợp lệ.'); return $type; }
function monthRange(): array {
 if(isset($_GET['year'])) { $y=$_GET['year']; if(!is_string($y)||!preg_match('/^\d{4}$/',$y)||$y<'1000'||$y>'9998') fail('Năm không hợp lệ.'); return [$y.'-01-01',((int)$y+1).'-01-01']; }

 $m=$_GET['month']??date('Y-m');
 if(!is_string($m)||!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/',$m)||substr($m,0,4)<'1000'||substr($m,0,4)>'9998') fail('Tháng không hợp lệ.');
 $d=new DateTimeImmutable($m.'-01'); return [$d->format('Y-m-d'),$d->modify('+1 month')->format('Y-m-d')];
}
function textField($v,int $max): string { if(!is_string($v)||mb_strlen(trim($v))>$max) fail('Nội dung quá dài hoặc không hợp lệ.'); return trim($v); }
function positiveID($v): int { if(filter_var($v,FILTER_VALIDATE_INT)===false||(int)$v<1) fail('ID không hợp lệ.'); return (int)$v; }
try {
 $method=$_SERVER['REQUEST_METHOD']; $r=$_GET['resource']??'health';
 if(!in_array($r,['admin_users','mail_settings','mail_history','mail_test','default_categories','upgrade','upgrade_review','upgrade_pending_count','vip_accounts','vip_settings','vip_history','vip_history_proof','upgrade_proof','health','category_usage','categories','transactions','summary','balance','category_order','auth_session','auth_login','auth_register','auth_recovery_email','auth_reset_request','auth_reset_confirm','auth_logout','auth_profile','auth_password','auth_avatar','auth_app_pin','auth_app_pin_verify','auth_app_pin_account','auth_app_pin_delete','auth_budget','auth_view_settings','auth_faceid_register_options','auth_faceid_register','auth_faceid_options','auth_faceid_verify','auth_faceid_remove'],true)) fail('Không tìm thấy API.',404);
 if(!in_array($method,['GET','POST','PUT','DELETE'],true)||in_array($r,['health','summary','balance','category_usage'],true)&&$method!=='GET') fail('Phương thức không hỗ trợ.',405);
 if($r==='category_order'&&$method!=='POST') fail('Phương thức không hỗ trợ.',405);
 if((int)($_SERVER['CONTENT_LENGTH']??0)>2200000)fail('Nội dung gửi lên quá lớn.',413);
 $body=[];
 if(in_array($method,['POST','PUT'],true)||($method==='DELETE'&&$r==='vip_accounts')) {
   $raw=file_get_contents('php://input',false,null,0,2200001);if(strlen($raw)>2200000)fail('Nội dung gửi lên quá lớn.',413);
   try { $body=json_decode($raw,true,32,JSON_THROW_ON_ERROR); } catch(Throwable $e) { fail('JSON không hợp lệ.'); }
   if(!is_array($body)||(array_keys($body) === range(0, count($body) - 1))) fail('Cần gửi một đối tượng JSON.');
 }
 startAuth();
 // Opening the login form does not require a database connection.
 if($r==='auth_session'&&$method==='GET'&&empty($_SESSION['user_id'])&&!readLoginCookie()){$token=$_SESSION['csrf'];session_write_close();out(['user'=>null,'csrf_token'=>$token]);}
 $db=database();
 if($r==='health') out(['status'=>'ok']);
 if(strpos($r,'auth_')===0)handleAuth($r,$method,$body);
 $account=currentUser();if(!$account)fail('Vui lòng đăng nhập để tiếp tục.',401,'AUTH_REQUIRED');
 $uid=(int)$account['id'];assertAccount($account);if($method!=='GET')csrfCheck();session_write_close();
 if($r==='admin_users')handleAdminUsers($method,$account,$body);
 if(in_array($r,['mail_settings','mail_history','mail_test'],true))handleMailAdmin($r,$method,$body,$account);
 if($r==='default_categories')handleDefaultCategories($method,$body,$account);
 if(in_array($r,['upgrade','upgrade_review','upgrade_pending_count','vip_accounts','vip_settings','vip_history','vip_history_proof','upgrade_proof'],true))handleUpgrade($r,$method,$body,$account);
 if($method==='GET'&&in_array($r,['transactions','summary'],true)&&(isset($_GET['year'])||isset($_GET['all'])))requireVipForExtendedPeriods($uid);
 if($r==='category_usage')out(run('SELECT primary_category_id,secondary_category_id,usage_count FROM ct_category_pair_usage WHERE user_id=?',[$uid])->fetchAll());
 if($r==='balance') out(['balance'=>(string)run("SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END),0) FROM ct_transactions WHERE user_id=?",[$uid])->fetchColumn()]);
 if($r==='summary') {
   [$start,$end]=monthRange();
   $v=run("SELECT COALESCE(SUM(CASE WHEN type='expense' THEN 1 ELSE 0 END),0) expense_count, COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) income, COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) expense FROM ct_transactions WHERE user_id=? AND occurred_on>=? AND occurred_on<?",[$uid,$start,$end])->fetch();
   $v['balance']=number_format((float)$v['income']-(float)$v['expense'],2,'.','');
   $v['breakdown']=run("SELECT c.id category_id,c.name name,SUM(t.amount) total FROM ct_transactions t JOIN ct_categories c ON c.id=t.category_id WHERE t.user_id=? AND t.type='expense' AND t.occurred_on>=? AND t.occurred_on<? GROUP BY c.id,c.name ORDER BY total DESC",[$uid,$start,$end])->fetchAll(); out($v);
 }
 $table=$r==='categories'?'ct_categories':'ct_transactions';
 $select="SELECT t.*,UNIX_TIMESTAMP(t.created_at) created_at_epoch,c.name category_name,c.color category_color,c.icon category_icon,s.name secondary_category_name FROM ct_transactions t JOIN ct_categories c ON c.id=t.category_id AND c.user_id=t.user_id LEFT JOIN ct_categories s ON s.id=t.secondary_category_id AND s.user_id=t.user_id";
 if($method==='GET') {
   if($r==='categories') out(run('SELECT c.id,c.name,c.type,c.color,c.icon,c.sort_order,c.parent_id,c.show_primary,c.show_secondary,EXISTS(SELECT 1 FROM ct_transactions t WHERE t.user_id=c.user_id AND (t.category_id=c.id OR t.secondary_category_id=c.id)) AS in_use FROM ct_categories c WHERE c.user_id=? ORDER BY c.type,c.sort_order,c.id',[$uid])->fetchAll());
   if(isset($_GET['all'])) { if($_GET['all']!=='1') fail('Bộ lọc thời gian không hợp lệ.');$args=[$uid];$where=' WHERE t.user_id=?'; }
   else { [$start,$end]=monthRange();$args=[$uid,$start,$end];$where=' WHERE t.user_id=? AND t.occurred_on>=? AND t.occurred_on<?'; }
   if(isset($_GET['type'])) { $where.=' AND t.type=?'; $args[]=validType($_GET['type']); }
   out(run($select.$where.' ORDER BY t.occurred_on DESC,t.created_at DESC,t.id DESC',$args)->fetchAll());
 }
 $id=0;
 if($method!=='POST') { $id=positiveID($_GET['id']??null);  }
 // Serialize category and transaction mutations to preserve hierarchy/type rules under concurrency.
 $db->beginTransaction();
 run('SELECT id FROM ct_categories WHERE user_id=? ORDER BY id FOR UPDATE',[$uid])->fetchAll();
 $key=$_SERVER['HTTP_X_REQUEST_ID']??'';
 if($key!=='' && !preg_match('/^[a-zA-Z0-9-]{10,80}$/',$key)) fail('Mã yêu cầu không hợp lệ.');
 if($key!=='')$key=$uid.':'.$key;
 if($key!=='') { $cached=run('SELECT response,status FROM ct_requests WHERE request_key=? AND user_id=?',[$key,$uid])->fetch(); if($cached) { $db->commit(); out(json_decode($cached['response'],true),(int)$cached['status']); } }
 if($r==='category_order') {
  $type=validType($body['type']??null);$ids=$body['ids']??null;
  if(!is_array($ids)||!count($ids)||count($ids)>1000) fail('Danh sách sắp xếp không hợp lệ.');
  $ids=array_map('positiveID',$ids);if(count(array_unique($ids))!==count($ids)) fail('Danh mục bị trùng trong thứ tự.');
  foreach($ids as $itemID) { $c=record('ct_categories',$itemID);if($c['type']!==$type) fail('Chỉ sắp xếp danh mục cùng loại.'); }
  foreach($ids as $position=>$itemID) run('UPDATE ct_categories SET sort_order=? WHERE id=? AND user_id=?',[($position+1)*10,$itemID,$uid]);
  $result=run('SELECT * FROM ct_categories WHERE user_id=? AND type=? ORDER BY sort_order,id',[$uid,$type])->fetchAll();
  if($key!=='')run('INSERT INTO ct_requests(request_key,response,status,user_id) VALUES(?,?,?,?)',[$key,json_encode($result),200,$uid]);
  $db->commit();out($result);
 }
 if($method!=='POST') $old=record($table,$id);
 if($r==='transactions'&&$method==='PUT'){
  $old=run('SELECT *,UNIX_TIMESTAMP(created_at) created_at_epoch FROM ct_transactions WHERE id=? AND user_id=? FOR UPDATE',[$id,$uid])->fetch();
  if(!$old)fail('Không tìm thấy dữ liệu.',404);
  $freshUser=run('SELECT * FROM ct_users WHERE id=?',[$uid])->fetch();
  assertTransactionEditable($freshUser,$old,$_SERVER['HTTP_X_REQUEST_ID']??'',$body['edit_authorization']??null);
 }
 if($method==='DELETE') {
   if($r==='categories'&&run('SELECT id FROM ct_categories WHERE parent_id=? AND user_id=? LIMIT 1',[$id,$uid])->fetch())fail('Danh mục đang có danh mục con. Hãy chuyển hoặc xóa danh mục con trước.',409);
   if($r==='categories' && run('SELECT id FROM ct_transactions WHERE user_id=? AND (category_id=? OR secondary_category_id=?) LIMIT 1',[$uid,$id,$id])->fetch()) fail('Danh mục đang được dùng trong giao dịch. Không thể xóa.',409);
   run("DELETE FROM $table WHERE id=? AND user_id=?",[$id,$uid]); if($key!=='') run('INSERT INTO ct_requests(request_key,response,status,user_id) VALUES(?,?,?,?)',[$key,json_encode(['deleted'=>true]),200,$uid]); $db->commit(); out(['deleted'=>true]);
 }
 $type=validType($body['type']??null);
 if($r==='categories') {
   $showPrimary=categoryVisibilityValue($body,'show_primary',$old??[]);
   $showSecondary=categoryVisibilityValue($body,'show_secondary',$old??[]);
   $name=textField($body['name']??null,100); if($name==='') fail('Vui lòng nhập tên danh mục.');
   $parentID=validateCategoryParent(array_key_exists('parent_id',$body)?$body['parent_id']:($old['parent_id']??null),(int)$id,$type,run('SELECT id,parent_id,type FROM ct_categories WHERE user_id=?',[$uid])->fetchAll());
   if(array_key_exists('parent_id',$body)){$showPrimary=$parentID===null?1:0;$showSecondary=$parentID===null?0:1;}
   if($id && $old['type']!==$type && run('SELECT id FROM ct_transactions WHERE user_id=? AND (category_id=? OR secondary_category_id=?) LIMIT 1',[$uid,$id,$id])->fetch()) fail('Không thể đổi loại danh mục đã có giao dịch.',409);
   if(run('SELECT id FROM ct_categories WHERE user_id=? AND name=? AND type=? AND id<>?',[$uid,$name,$type,$id])->fetch()) fail('Tên danh mục đã tồn tại.',409);
   $color=$body['color']??($old['color']??'#1765DA');
   if(!is_string($color)||!preg_match('/^#[0-9a-fA-F]{6}$/',$color)) fail('Màu danh mục không hợp lệ.');
   $color=strtoupper($color);
   $categoryIcon=$body['icon']??($old['icon']??'auto');
   $allowedIcons=json_decode(file_get_contents(__DIR__.'/category-icons.json'),true);
   if(!is_string($categoryIcon)||!in_array($categoryIcon,$allowedIcons,true)) fail('Biểu tượng danh mục không hợp lệ.');
   if($id) run('UPDATE ct_categories SET name=?,type=?,color=?,icon=?,parent_id=?,show_primary=?,show_secondary=? WHERE id=? AND user_id=?',[$name,$type,$color,$categoryIcon,$parentID,$showPrimary,$showSecondary,$id,$uid]);
   else { run('INSERT INTO ct_categories(user_id,name,type,color,icon,parent_id,show_primary,show_secondary,sort_order) SELECT ?,?,?,?,?,?,?,?,COALESCE(MAX(sort_order),0)+10 FROM ct_categories WHERE user_id=? AND type=?',[$uid,$name,$type,$color,$categoryIcon,$parentID,$showPrimary,$showSecondary,$uid,$type]); $id=(int)$db->lastInsertId(); }
   $result=record($table,$id);
 } else {
   $amount=$body['amount']??'';
   if(!is_scalar($amount)||!preg_match('/^\d{1,12}(\.\d{1,2})?$/',(string)$amount)||(float)$amount<=0) fail('Số tiền phải lớn hơn 0 và tối đa 999.999.999.999,99.');
   $category=positiveID($body['category_id']??null); $c=record('ct_categories',$category); if($c['type']!==$type) fail('Danh mục không khớp loại thu chi.');
   $secondary=isset($body['secondary_category_id'])?positiveID($body['secondary_category_id']):null;
   if($secondary!==null) { if($secondary===$category) fail('Danh mục phụ phải khác danh mục.'); $sc=record('ct_categories',$secondary); if($sc['type']!==$type) fail('Danh mục phụ không khớp loại thu chi.'); }
   $date=$body['occurred_on']??'';
   if(!is_string($date)||!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/',$date,$parts)||$parts[1]<'1000'||!checkdate((int)$parts[2],(int)$parts[3],(int)$parts[1])) fail('Ngày giao dịch không hợp lệ.');
   $note=textField($body['note']??'',500); $args=[$type,$amount,$category,$secondary,$date,$note];
   if($id) { $args[]=$id;$args[]=$uid;run('UPDATE ct_transactions SET type=?,amount=?,category_id=?,secondary_category_id=?,occurred_on=?,note=? WHERE id=? AND user_id=?',$args); }
   else { $args[]=$uid;run('INSERT INTO ct_transactions(type,amount,category_id,secondary_category_id,occurred_on,note,user_id) VALUES(?,?,?,?,?,?,?)',$args); $id=(int)$db->lastInsertId(); }
   recordCategoryPairUsage($uid,$category,$secondary,$method==='PUT'?$old:null);
   $result=run($select.' WHERE t.id=? AND t.user_id=?',[$id,$uid])->fetch();
 }
 if($key!=='') run('INSERT INTO ct_requests(request_key,response,status,user_id) VALUES(?,?,?,?)',[$key,json_encode($result),$method==='POST'?201:200,$uid]);
 $db->commit(); out($result,$method==='POST'?201:200);
} catch(Throwable $e) {
 if(isset($db)&&$db->inTransaction()) $db->rollBack();
 error_log('ChiTieu API: '.$e->getMessage());
 if(!isset($db))fail('Server chưa kết nối được MySQL. Kiểm tra cấu hình database của server.',503,'DATABASE_CONNECTION');
 if($e instanceof PDOException&&in_array((string)$e->getCode(),['42S02','42S22'],true))fail('Database trên server chưa được nâng cấp. Vui lòng chạy install.php.',503,'DATABASE_SCHEMA');
 if(isset($r)&&strpos($r,'auth_faceid_')===0)fail('Server chưa xử lý được Face ID. Kiểm tra thư mục vendor, PHP 8.0 trở lên và bảng ct_webauthn_credentials.',503,'FACEID_SERVER');
 fail('Máy chủ không thể xử lý yêu cầu. Vui lòng kiểm tra log PHP.',500,'SERVER_ERROR');
}
