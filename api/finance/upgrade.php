<?php
function upgradeAdmin(array $user): bool {
 return ($user['phone']??null)==='0347194217';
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
function handleUpgrade(string $resource,string $method,array $body,array $user): void {
 global $db;
 $uid=(int)$user['id'];$admin=upgradeAdmin($user);
 if($resource==='upgrade_proof'){
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  $proof=run('SELECT user_id,proof,proof_mime FROM ct_upgrade_requests WHERE id=?',[positiveID($_GET['id']??null)])->fetch();
  if(!$proof||(!$admin&&(int)$proof['user_id']!==$uid)||$proof['proof']===null)fail('Không tìm thấy bằng chứng.',404);
  header('Content-Type: '.$proof['proof_mime']);header('Content-Disposition: inline; filename="payment-proof"');echo $proof['proof'];exit;
 }
 $fields='id,user_id,status,reason,created_at,reviewed_at';
 if($resource==='upgrade_pending_count'){
  if(!$admin)fail('Bạn không có quyền duyệt nâng cấp.',403);
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  out(['pending'=>(int)run("SELECT COUNT(*) FROM ct_upgrade_requests WHERE status='pending'")->fetchColumn()]);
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
  $changed=run("UPDATE ct_upgrade_requests SET status='cancelled',reason=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=? AND status='approved'",['Lý do thu hồi: '.$reason,$uid,$id])->rowCount();
  if(!$changed)fail('Tài khoản không còn ở trạng thái VIP.',409);
  out(['status'=>'cancelled']);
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
  $db->commit();out(['status'=>$status]);
 }
 if($method==='GET')out(['request'=>run("SELECT $fields FROM ct_upgrade_requests WHERE user_id=?",[$uid])->fetch()?:null,'amount'=>50000]);
 if(!in_array($method,['POST','PUT','DELETE'],true))fail('Phương thức không hỗ trợ.',405);
 if($method!=='DELETE')[$bytes,$mime]=upgradeImage($body['image']??null);
 $db->beginTransaction();run('SELECT id FROM ct_users WHERE id=? FOR UPDATE',[$uid]);
 $old=run('SELECT id,status FROM ct_upgrade_requests WHERE user_id=?',[$uid])->fetch();
 if($method==='DELETE'){
  if(!$old||(int)$old['id']!==positiveID($_GET['id']??null)||!in_array($old['status'],['pending','rejected'],true))fail('Yêu cầu đã thay đổi hoặc không thể huỷ.',409);
  run("UPDATE ct_upgrade_requests SET status='cancelled',proof=NULL,proof_mime=NULL WHERE user_id=?",[$uid]);
 }else{
  if($method==='PUT'){
   if(!$old||(int)$old['id']!==positiveID($_GET['id']??null)||$old['status']!=='pending')fail('Yêu cầu đã thay đổi. Vui lòng tải lại.',409);
  }elseif($old&&$old['status']!=='cancelled')fail('Vui lòng huỷ yêu cầu cũ trước khi gửi lại.',409);
  if($old)run('DELETE FROM ct_upgrade_requests WHERE user_id=?',[$uid]);
  run("INSERT INTO ct_upgrade_requests(user_id,status,proof,proof_mime) VALUES(?,'pending',?,?)",[$uid,$bytes,$mime]);
 }
 $result=run("SELECT $fields FROM ct_upgrade_requests WHERE user_id=?",[$uid])->fetch();$db->commit();out(['request'=>$result,'amount'=>50000],$method==='POST'?201:200);
}
