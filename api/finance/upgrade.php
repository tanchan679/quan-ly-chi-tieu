<?php
require_once __DIR__.'/proof-storage.php';
function upgradeAdmin(array $user): bool {
 return in_array($user['role']??null,[1,'1'],true);
}
function vipWaitDays(): int {
 try{
  $value=run('SELECT wait_days FROM ct_vip_settings WHERE id=1')->fetchColumn();
 }catch(PDOException $e){
  if((string)$e->getCode()!=='42S02')throw $e;
  return 365;
 }
 return $value===false?365:(int)$value;
}
function vipAccountAccess(int $userID): array {
 $created=run('SELECT UNIX_TIMESTAMP(created_at) FROM ct_users WHERE id=?',[$userID])->fetchColumn();
 $eligibleAt=$created!==false&&$created!==null?(int)$created+vipWaitDays()*86400:null;
 try{
  $approved=run("SELECT reviewed_at FROM ct_upgrade_requests WHERE user_id=? AND status='approved'",[$userID])->fetch();
 }catch(PDOException $e){
  if((string)$e->getCode()!=='42S02')throw $e;
  $approved=false;
 }
 return ['eligible_at'=>$eligibleAt,'approved'=>(bool)$approved,'approved_at'=>$approved['reviewed_at']??null];
}
function vipWaitingPeriodEnded(array $access): bool {
 return $access['eligible_at']!==null&&time()>=$access['eligible_at'];
}
function requireVipForExtendedPeriods(int $userID): void {
 $access=vipAccountAccess($userID);
 if(!$access['approved']&&vipWaitingPeriodEnded($access)){
  fail('Tài khoản Tiêu chuẩn bị hạn chế tính năng.',403,'VIP_FEATURE_LIMIT');
 }
}
function upgradeImage($value): array {
 if(!is_string($value)||!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#D',$value,$match))fail('Vui lòng chọn ảnh JPG, PNG hoặc WebP.');
 $bytes=base64_decode($match[2],true);
 if($bytes===false||strlen($bytes)>1500000)fail('Ảnh bằng chứng phải nhỏ hơn 1,5 MB.');
 $info=@getimagesizefromstring($bytes);
 if(!$info||!in_array($info['mime'],['image/jpeg','image/png','image/webp'],true)||$info[0]>4096||$info[1]>4096)fail('Ảnh không hợp lệ hoặc lớn hơn 4096 pixel.');
 $source=@imagecreatefromstring($bytes);if(!$source)fail('Không thể đọc ảnh bằng chứng.');
 ob_start();imagepng($source);$clean=ob_get_clean();imagedestroy($source);
 if(strlen($clean)>1500000){$source=imagecreatefromstring($bytes);ob_start();imagejpeg($source,null,88);$clean=ob_get_clean();imagedestroy($source);$mime='image/jpeg';}else $mime='image/png';
 if(strlen($clean)>1500000)fail('Ảnh quá lớn. Vui lòng chọn ảnh nhỏ hơn.');
 return [$clean,$mime];
}
function recordUpgradeHistory(int $requestID,string $action,string $reason): void {
 run('INSERT INTO ct_upgrade_history(request_id,user_id,action,reason,event_at) SELECT id,user_id,?,?,reviewed_at FROM ct_upgrade_requests WHERE id=?',[$action,$reason,$requestID]);
 run('INSERT INTO ct_upgrade_history_proofs(request_id,user_id,proof_url,proof_mime)
      SELECT r.id,r.user_id,r.proof_url,r.proof_mime FROM ct_upgrade_requests r
      WHERE r.id=? AND r.proof_url IS NOT NULL AND r.proof_mime IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ct_upgrade_history_proofs p WHERE p.request_id=r.id)',[$requestID]);
}
function handleUpgrade(string $resource,string $method,array $body,array $user): void {
 global $db;
 $uid=(int)$user['id'];$admin=upgradeAdmin($user);
 if(in_array($resource,['upgrade_proof','vip_history_proof'],true)){
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  $historyProof=$resource==='vip_history_proof';
  if($historyProof&&!$admin)fail('Bạn không có quyền quản lý tài khoản VIP.',403);
  $id=positiveID($_GET['id']??null);
  $proof=$historyProof
   ?run('SELECT p.user_id,p.proof_url,p.proof_mime FROM ct_upgrade_history h JOIN ct_upgrade_history_proofs p ON p.request_id=h.request_id AND p.user_id=h.user_id WHERE h.id=?',[$id])->fetch()
   :run('SELECT user_id,proof_url,proof_mime FROM ct_upgrade_requests WHERE id=?',[$id])->fetch();
  if(!$proof||(!$admin&&(int)$proof['user_id']!==$uid)||$proof['proof_url']===null)fail('Không tìm thấy bằng chứng.',404);
  $path=proofPath($proof['proof_url']);
  $stream=$path!==null&&is_file($path)?fopen($path,'rb'):false;
  if($stream===false)fail('Không tìm thấy bằng chứng.',404);
  header('Content-Type: '.$proof['proof_mime']);header('Content-Disposition: inline; filename="payment-proof"');
  fpassthru($stream);fclose($stream);exit;
 }
 $fields='id,user_id,status,reason,created_at,reviewed_at';
 if($resource==='vip_settings'){
  if(!$admin)fail('Bạn không có quyền quản lý tài khoản VIP.',403);
  if($method==='GET')out(['wait_days'=>vipWaitDays()]);
  if($method!=='PUT')fail('Phương thức không hỗ trợ.',405);
  $days=$body['wait_days']??null;
  if(!is_int($days)||$days<0||$days>36500)fail('Số ngày phải là số nguyên từ 0 đến 36.500.');
  run('UPDATE ct_vip_settings SET wait_days=? WHERE id=1',[$days]);
  out(['wait_days'=>$days]);
 }
 if($resource==='upgrade_pending_count'){
  if(!$admin)fail('Bạn không có quyền duyệt nâng cấp.',403);
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  out(['pending'=>(int)run("SELECT COUNT(*) FROM ct_upgrade_requests WHERE status='pending'")->fetchColumn()]);
 }
 if($resource==='vip_history'){
  if(!$admin)fail('Bạn không có quyền quản lý tài khoản VIP.',403);
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  $before=isset($_GET['id'])?positiveID($_GET['id']):null;
  $query=textField($_GET['q']??'',120);
  $conditions=[];
  $params=[];
  if($before!==null){
   $conditions[]='h.id<?';
   $params[]=$before;
  }
  if($query!==''){
   $name="REPLACE(REPLACE(CONVERT(u.display_name USING utf8mb4),'Đ','D'),'đ','d') COLLATE utf8mb4_unicode_ci";
   $nameQuery=str_replace(['Đ','đ'],['D','d'],$query);
   $match="LOCATE(?, $name)>0";
   $params[]=$nameQuery;
   $digits=preg_match('/^[+0-9 ().-]+$/D',$query)?preg_replace('/[^0-9]/','',$query):'';
   if($digits!==''){
    $phone="REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(u.phone,' ',''),'-',''),'.',''),'(',''),')',''),'+','')";
    $match.=" OR LOCATE(?, $phone)>0";
    $params[]=$digits;
   }
   $conditions[]="($match)";
  }
  $where=$conditions?'WHERE '.implode(' AND ',$conditions):'';
  $events=run("SELECT h.id,h.action,h.reason,h.event_at,u.display_name,u.phone,EXISTS(SELECT 1 FROM ct_upgrade_history_proofs p WHERE p.request_id=h.request_id AND p.user_id=h.user_id) AS has_proof FROM ct_upgrade_history h JOIN ct_users u ON u.id=h.user_id $where ORDER BY h.id DESC LIMIT 21",$params)->fetchAll();
  $hasMore=count($events)>20;
  if($hasMore)array_pop($events);
  foreach($events as &$event)$event['has_proof']=(bool)$event['has_proof'];
  unset($event);
  out(['events'=>$events,'next_before'=>$hasMore?(int)end($events)['id']:null]);
 }
 if($resource==='vip_accounts'){
  if(!$admin)fail('Bạn không có quyền quản lý tài khoản VIP.',403);
  if($method==='GET'){
   $lists=['pending'=>[],'approved'=>[]];
   $rows=run("SELECT r.id,r.user_id,r.status,r.created_at,r.reviewed_at,u.display_name,u.phone FROM ct_upgrade_requests r JOIN ct_users u ON u.id=r.user_id WHERE r.status IN ('pending','approved') ORDER BY r.created_at DESC,r.id DESC");
   foreach($rows as $row)$lists[$row['status']][]=$row;
   out($lists);
  }
  if($method!=='DELETE')fail('Phương thức không hỗ trợ.',405);
  $id=positiveID($_GET['id']??null);
  $reason=textField($body['reason']??'',480);
  if($reason==='')fail('Vui lòng nhập lý do thu hồi VIP.');
  $owner=run('SELECT user_id FROM ct_upgrade_requests WHERE id=?',[$id])->fetchColumn();
  if(!$owner)fail('Tài khoản không còn ở trạng thái VIP.',409);
  $db->beginTransaction();run('SELECT id FROM ct_users WHERE id=? FOR UPDATE',[$owner]);
  $changed=run("UPDATE ct_upgrade_requests SET status='cancelled',reason=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=? AND status='approved'",['Lý do thu hồi: '.$reason,$uid,$id])->rowCount();
  if(!$changed)fail('Tài khoản không còn ở trạng thái VIP.',409);
  recordUpgradeHistory($id,'revoked',$reason);
  $db->commit();out(['status'=>'cancelled']);
 }
 if($resource==='upgrade_review'){
  if(!$admin)fail('Bạn không có quyền duyệt nâng cấp.',403);
  if($method==='GET')out(run("SELECT r.id,r.user_id,r.status,r.reason,r.created_at,r.reviewed_at,u.display_name,u.phone FROM ct_upgrade_requests r JOIN ct_users u ON u.id=r.user_id WHERE r.status<>'cancelled' ORDER BY r.created_at DESC LIMIT 100")->fetchAll());
  if($method!=='PUT')fail('Phương thức không hỗ trợ.',405);
  $id=positiveID($body['id']??null);$status=$body['status']??null;$reason=textField($body['reason']??'',500);
  if(!in_array($status,['approved','rejected'],true)||($status==='rejected'&&$reason===''))fail('Vui lòng chọn kết quả và nhập lý do từ chối.');
  $owner=run('SELECT user_id FROM ct_upgrade_requests WHERE id=?',[$id])->fetchColumn();if(!$owner)fail('Không tìm thấy yêu cầu.',404);
  $db->beginTransaction();run('SELECT id FROM ct_users WHERE id=? FOR UPDATE',[$owner]);
  $changed=run("UPDATE ct_upgrade_requests SET status=?,reason=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=? AND status='pending'",[$status,$reason,$uid,$id])->rowCount();
  if(!$changed)fail('Yêu cầu đã thay đổi. Vui lòng tải lại.',409);
  recordUpgradeHistory($id,$status,$reason);
  $db->commit();out(['status'=>$status]);
 }
 if($method==='GET')out(['request'=>run("SELECT $fields FROM ct_upgrade_requests WHERE user_id=?",[$uid])->fetch()?:null,'amount'=>50000,'vip_access'=>vipAccountAccess($uid)]);
 if(!in_array($method,['POST','PUT','DELETE'],true))fail('Phương thức không hỗ trợ.',405);
 if($method==='POST'&&!vipWaitingPeriodEnded(vipAccountAccess($uid)))fail('Tài khoản chưa đủ thời gian để nâng cấp VIP.',403,'VIP_UPGRADE_NOT_AVAILABLE');
 if($method!=='DELETE')[$bytes,$mime]=upgradeImage($body['image']??null);
 $db->beginTransaction();run('SELECT id FROM ct_users WHERE id=? FOR UPDATE',[$uid]);
 $old=run('SELECT id,status,proof_url FROM ct_upgrade_requests WHERE user_id=?',[$uid])->fetch();
 $newURL=null;
 try{
  if($method==='DELETE'){
   if(!$old||(int)$old['id']!==positiveID($_GET['id']??null)||!in_array($old['status'],['pending','rejected'],true))fail('Yêu cầu đã thay đổi hoặc không thể huỷ.',409);
   run("UPDATE ct_upgrade_requests SET status='cancelled',proof_url=NULL,proof_mime=NULL WHERE user_id=?",[$uid]);
  }else{
   if($method==='PUT'){
    if(!$old||(int)$old['id']!==positiveID($_GET['id']??null)||$old['status']!=='pending')fail('Yêu cầu đã thay đổi. Vui lòng tải lại.',409);
   }elseif($old&&$old['status']!=='cancelled')fail('Vui lòng huỷ yêu cầu cũ trước khi gửi lại.',409);
   $newURL=storeUpgradeProof($bytes,$mime);
   if($old)run('DELETE FROM ct_upgrade_requests WHERE user_id=?',[$uid]);
   run("INSERT INTO ct_upgrade_requests(user_id,status,proof_url,proof_mime) VALUES(?,'pending',?,?)",[$uid,$newURL,$mime]);
  }
  $result=run("SELECT $fields FROM ct_upgrade_requests WHERE user_id=?",[$uid])->fetch();
  $archived=$old&&$old['proof_url']!==null&&run('SELECT 1 FROM ct_upgrade_history_proofs WHERE request_id=? AND proof_url=?',[$old['id'],$old['proof_url']])->fetchColumn();
  $db->commit();
 }catch(Throwable $error){
  if($db->inTransaction()){
   $db->rollBack();
   removeUpgradeProof($newURL);
  }
  throw $error;
 }
 if(!$archived)removeUpgradeProof($old['proof_url']??null);
 out(['request'=>$result,'amount'=>50000,'vip_access'=>vipAccountAccess($uid)],$method==='POST'?201:200);
}
