<?php
require_once __DIR__.'/avatar-storage.php';
require_once __DIR__.'/mail-settings.php';
require_once __DIR__.'/transaction-policy.php';
require_once __DIR__.'/persistent-login.php';
require_once __DIR__.'/pin-session.php';
require_once __DIR__.'/category-budget.php';
require_once __DIR__.'/view-settings.php';
function startAuth(): void {
 ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');ini_set('session.gc_maxlifetime','604800');
 session_name('SO_THU_CHI_SESSION');
 $path=rtrim(dirname(dirname(dirname($_SERVER['SCRIPT_NAME']))),'/').'/';
 session_set_cookie_params(['lifetime'=>0,'path'=>$path,'secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Lax']);
 if(!session_start())throw new RuntimeException('Session storage unavailable');
 if(empty($_SESSION['csrf']))$_SESSION['csrf']=bin2hex(random_bytes(32));
}
function csrfCheck(): void {
 $value=$_SERVER['HTTP_X_CSRF_TOKEN']??'';
 if(!is_string($value)||!hash_equals($_SESSION['csrf']??'', $value))fail('Phiên bảo mật đã thay đổi. Vui lòng tải lại trang.',403,'CSRF');
}
function currentUser() {
 if(empty($_SESSION['user_id'])){
  $remembered=rememberedLoginUser();if(!$remembered)return null;
  loginSession($remembered,false);$_SESSION['login_selector']=readLoginCookie()[0];
 }
 $u=run('SELECT * FROM ct_users WHERE id=?',[$_SESSION['user_id']])->fetch();
 if(!$u||(int)$u['session_version']!==(int)($_SESSION['version']??0)){unset($_SESSION['user_id']);revokeRememberedLogin();return null;}
 $_SESSION['last_seen']=time();return $u;
}
function publicUser(array $u): array {return ['upgrade_admin'=>upgradeAdmin($u),'vip_access'=>vipAccountAccess((int)$u['id']),'id'=>(int)$u['id'],'phone'=>$u['phone'],'email'=>$u['email']??null,'display_name'=>$u['display_name'],'avatar'=>$u['avatar_url']??null,'monthly_budget'=>$u['monthly_budget']??null,'category_budgets'=>json_decode($u['category_budgets']??'{}')??(object)[],'app_pin_set'=>!empty($u['app_pin_hash']),'app_pin_requirements'=>appPinRequirements($u),'view_settings'=>publicViewSettings($u),'app_pin_eye'=>!empty($u['app_pin_hash'])&&!empty($u['app_pin_eye']),'legacy_owner'=>(bool)run('SELECT id FROM ct_legacy_owner WHERE claimed_user_id=?',[$u['id']])->fetchColumn()];}
function authResponse(array $u,int $status=200): void {out(['user'=>publicUser($u),'csrf_token'=>$_SESSION['csrf']],$status);}
function loginSession(array $u,bool $remember=true): void {session_regenerate_id(true);$_SESSION=['user_id'=>(int)$u['id'],'version'=>(int)$u['session_version'],'last_seen'=>time(),'csrf'=>bin2hex(random_bytes(32))];if($remember)issueRememberedLogin($u);}
function normalizePhone($input): string {
 if(!is_string($input))fail('Số điện thoại không hợp lệ.');
 $v=$input;
 if(strlen($v)>32||!preg_match('/^\+?[0-9][0-9 ().-]{6,30}[0-9]$/D',$v)||strlen(preg_replace('/\D/','',$v))<8)fail('Số điện thoại không hợp lệ.');
 return $v;
}
function verifyAccountPassword(string $password,string $hash): bool {
 if(preg_match('/^[a-f0-9]{32}$/iD',$hash))return hash_equals(strtolower($hash),md5($password));
 return password_verify($password,$hash);
}
function validatePassword($password): string {
 if(!is_string($password)||strpos($password,"\0")!==false||mb_strlen($password)<8||strlen($password)>72)fail('Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.');
 return $password;
}
function validateMonthlyBudget($value): ?string {
 if($value===null)return null;
 if(!is_string($value)||!preg_match('/^[0-9]{1,12}(\.[0-9]{1,2})?$/D',$value)||(float)$value<=0)fail('Hạn mức phải lớn hơn 0 và tối đa 999.999.999.999,99.');
 return number_format((float)$value,2,'.','');
}
function authLimit(string $action,string $phone=''): void {
 global $db;
 $now=time();$ip=$_SERVER['REMOTE_ADDR']??'local';$limited=false;
 // Commit both counters together instead of waiting for two separate disk flushes.
 $db->beginTransaction();
 foreach([[$action.'|'.$ip.'|'.$phone,5],['all|'.$ip,80],[$action.'|account|'.$phone,40]] as $rule) {
  $key=hash('sha256',$rule[0]);
  run('INSERT INTO ct_auth_attempts(bucket,hits,window_start) VALUES(?,1,?) ON DUPLICATE KEY UPDATE hits=IF(window_start<?,1,hits+1),window_start=IF(window_start<?,?,window_start)',[$key,$now,$now-900,$now-900,$now]);
  if((int)run('SELECT hits FROM ct_auth_attempts WHERE bucket=?',[$key])->fetchColumn()>$rule[1])$limited=true;
 }
 $db->commit();
 if($limited){header('Retry-After: 900');fail('Thử quá nhiều lần. Vui lòng thử lại sau 15 phút.',429);}
}
function authLimitReset(string $action,string $identity=''): void {
 global $db;
 $ip=$_SERVER['REMOTE_ADDR']??'local';$now=time();
 $localKey=hash('sha256',$action.'|'.$ip.'|'.$identity);
 $globalKey=hash('sha256','all|'.$ip);
 $accountKey=hash('sha256',$action.'|account|'.$identity);
 $ownsTransaction=!$db->inTransaction();if($ownsTransaction)$db->beginTransaction();
 try{
  // Remove this identity's contribution without clearing other users' IP limits.
  $local=run('SELECT hits AS attempts,window_start FROM ct_auth_attempts WHERE bucket=? FOR UPDATE',[$localKey])->fetch();
  if($local){
   $global=run('SELECT hits AS attempts,window_start FROM ct_auth_attempts WHERE bucket=? FOR UPDATE',[$globalKey])->fetch();
   if($global&&(int)$local['window_start']>=$now-900&&(int)$global['window_start']>=$now-900){
    $contribution=(int)$local['window_start']>=(int)$global['window_start']?(int)$local['attempts']:0;
    run('UPDATE ct_auth_attempts SET hits=GREATEST(0,hits-?) WHERE bucket=?',[$contribution,$globalKey]);
   }
  }
  run('DELETE FROM ct_auth_attempts WHERE bucket IN (?,?)',[$localKey,$accountKey]);
  if($ownsTransaction)$db->commit();
 }catch(Throwable $error){if($ownsTransaction&&$db->inTransaction())$db->rollBack();throw $error;}
}
function assertAccount(array $u): void {
 $expected=$_SERVER['HTTP_X_ACCOUNT_ID']??null;
 if($expected!==null&&(string)$expected!==(string)$u['id'])fail('Tài khoản đã thay đổi ở tab khác. Vui lòng đăng nhập lại.',409,'ACCOUNT_CHANGED');
}
function defaultAccountCategories(): array {
 try{
  $saved=run('SELECT `value` FROM ct_options WHERE `key`=?',['default_categories'])->fetchColumn();
  if($saved!==false)return json_decode($saved,true,32,JSON_THROW_ON_ERROR);
 }catch(PDOException $e){
  if($e->getCode()!=='42S02')throw $e;
 }
 $presets=['expense'=>[['Ăn uống','food','#EF8B17'],['Đi lại','travel','#1765DA'],['Mua sắm','shop','#9253DE'],['Nhà ở','house','#008F83'],['Quỹ tình yêu','love-fund','#E64B91'],['Khác','grid','#697789']],'income'=>[['Lương','work','#15965B'],['Thưởng','gift','#1765DA'],['Thu khác','wallet','#008F83']]];
 $categories=[];
 foreach($presets as $type=>$items)foreach($items as [$name,$icon,$color]){
  $categories[]=compact('name','type','icon','color');
 }
 return $categories;
}
function seedAccount(int $userID): void {
 global $db;
 $positions=['expense'=>0,'income'=>0];
 $categories=defaultAccountCategories();
 $inserted=[];
 foreach([false,true] as $children)foreach($categories as $category){
  $parent=$category['parent_id']??null;
  if(($parent!==null)!==$children)continue;
  ['name'=>$name,'type'=>$type,'icon'=>$icon,'color'=>$color]=$category;
  run('INSERT INTO ct_categories(user_id,name,type,icon,color,sort_order,parent_id) VALUES(?,?,?,?,?,?,?)',
   [$userID,$name,$type,$icon,$color,++$positions[$type]*10,$parent===null?null:$inserted[$parent]]);
  if(isset($category['id']))$inserted[$category['id']]=(int)$db->lastInsertId();
 }
}
function handleDefaultCategories(string $method,array $body,array $account): void {
 if(!upgradeAdmin($account))fail('Bạn không có quyền quản lý danh mục mặc định.',403);
 if($method==='GET')out(['categories'=>defaultAccountCategories()]);
 if($method!=='PUT')fail('Phương thức không hỗ trợ.',405);
 $rows=$body['categories']??null;
 if(!is_array($rows)||count($rows)>100)fail('Danh sách danh mục mặc định không hợp lệ.');
 $categories=[];$names=[];$byID=[];
 $icons=json_decode(file_get_contents(__DIR__.'/category-icons.json'),true);
 foreach(array_values($rows) as $index=>$row){
  if(!is_array($row))fail('Danh sách danh mục mặc định không hợp lệ.');
  $id=$row['id']??'default-'.$index;
  $parent_id=$row['parent_id']??null;
  if(!is_string($id)||!preg_match('/^default-[a-zA-Z0-9-]{1,60}$/D',$id)||isset($byID[$id])||($parent_id!==null&&!is_string($parent_id)))fail('Danh sách danh mục mặc định không hợp lệ.');
  $name=textField($row['name']??'',100);
  $type=$row['type']??null;
  $color=$row['color']??'';
  $icon=$row['icon']??'auto';
  if($name===''||!in_array($type,['expense','income'],true)||!is_string($color)||!preg_match('/^#[0-9a-f]{6}$/iD',$color)||!in_array($icon,$icons,true))fail('Danh sách danh mục mặc định không hợp lệ.');
  $key=$type.':'.mb_strtolower($name,'UTF-8');
  if(isset($names[$key]))fail('Tên danh mục đã tồn tại.');
  $names[$key]=true;
  $category=compact('id','name','type','icon','color','parent_id');
  $categories[]=$category;
  $byID[$id]=$category;
 }
 foreach($categories as $category){
  $parentID=$category['parent_id'];
  if($parentID===null)continue;
  $parent=$byID[$parentID]??null;
  if(!$parent||$parent['parent_id']!==null||$parent['type']!==$category['type'])fail('Danh mục cha không hợp lệ.');
 }
 $json=json_encode($categories,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
 run('INSERT INTO ct_options (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value`=?',['default_categories',$json,$json]);
 out(['categories'=>$categories]);
}
function claimLegacy(int $userID,string $phone): bool {
 $owner=run('SELECT * FROM ct_legacy_owner WHERE id=1 FOR UPDATE')->fetch();
 if(!$owner||$owner['phone']!==$phone||$owner['claimed_user_id']!==null)return false;
 run('UPDATE ct_categories SET user_id=? WHERE user_id IS NULL',[$userID]);
 run('UPDATE ct_transactions SET user_id=? WHERE user_id IS NULL',[$userID]);
 run("UPDATE ct_requests SET request_key=CONCAT(?,':',request_key),user_id=? WHERE user_id IS NULL",[$userID,$userID]);
 run('UPDATE ct_legacy_owner SET claimed_user_id=? WHERE id=1',[$userID]);return true;
}
function recoveryEmail($value): string {
 if(!is_string($value))fail('Email không hợp lệ.');
 $email=strtolower(trim($value));
 if(strlen($email)>254||!filter_var($email,FILTER_VALIDATE_EMAIL))fail('Email không hợp lệ.');
 return $email;
}
function loginIdentity(array $body): array {
 $value=$body['identifier']??$body['phone']??$body['email']??null;
 if(is_string($value)&&str_contains($value,'@'))return ['email',recoveryEmail($value)];
 return ['phone',normalizePhone(is_string($value)?trim($value):$value)];
}
function assertAccountEmailAvailable(?string $email,int $exceptUserID=0): void {
 if($email!==null&&run('SELECT id FROM ct_users WHERE email=? AND id<>? LIMIT 1',[$email,$exceptUserID])->fetch())fail('Email đã được đăng ký bởi tài khoản khác.',409);
}
function recoveryAccountEmail(array $body): ?string {
 [$column,$identity]=loginIdentity($body);
 authLimit('auth_recovery_email',$identity);
 $accounts=run("SELECT email FROM ct_users WHERE $column=? LIMIT 2",[$identity])->fetchAll();
 if(count($accounts)!==1)return null;
 $email=$accounts[0]['email']??null;
 return is_string($email)&&filter_var($email,FILTER_VALIDATE_EMAIL)?strtolower(trim($email)):null;
}
function handlePasswordRecovery(string $resource,array $body): void {
 global $db;
 $email=recoveryEmail($body['email']??null);
 authLimit($resource,$email);
 if($resource==='auth_reset_request'){
  unset($_SESSION['password_recovery']);
  $accounts=run('SELECT id,email,session_version,view_settings FROM ct_users WHERE email=? LIMIT 2',[$email])->fetchAll();
  if(!$accounts)fail('Email này chưa được đăng ký. Vui lòng kiểm tra lại.',404);
  if(count($accounts)!==1)fail('Email này liên kết với nhiều tài khoản. Vui lòng liên hệ Admin để được hỗ trợ.',409);
  $account=$accounts[0];
  $sender=mailSenderSettings();
  $appPassword=gmailAppPassword($sender);
  if(!$appPassword||!filter_var($sender['from_email'],FILTER_VALIDATE_EMAIL))fail('Gửi OTP qua email chưa được cấu hình. Vui lòng liên hệ Admin.',503);
  $code=(string)random_int(100000,999999);
  if(!sendRecoveryEmail($email,$code,$sender,$appPassword,(publicViewSettings($account)['language']??'vi')))fail('Không thể gửi mã OTP. Vui lòng thử lại sau.',503);
  $_SESSION['password_recovery']=[
   'id'=>(int)$account['id'],'email'=>$email,'version'=>(int)$account['session_version'],
   'hash'=>password_hash($code,PASSWORD_DEFAULT),'expires'=>time()+300,'attempts'=>0
  ];
  out(['accepted'=>true]);
 }
 $password=validatePassword($body['password']??null);
 $code=$body['code']??null;
 $recovery=$_SESSION['password_recovery']??null;
 $invalid='Mã OTP không đúng hoặc đã hết hạn.';
 if(!$recovery||$recovery['expires']<=time()||$recovery['email']!==$email)fail($invalid);
 $_SESSION['password_recovery']['attempts']++;
 if($_SESSION['password_recovery']['attempts']>=5)unset($_SESSION['password_recovery']);
 if(!is_string($code)||!preg_match('/^[0-9]{6}$/D',$code)||!password_verify($code,$recovery['hash']))fail($invalid);
 $db->beginTransaction();
 $changed=run('UPDATE ct_users SET password_hash=?,session_version=session_version+1 WHERE id=? AND session_version=? AND email=?',
  [md5($password),$recovery['id'],$recovery['version'],$email])->rowCount();
 if(!$changed){unset($_SESSION['password_recovery']);fail($invalid);}
 run('DELETE FROM ct_login_tokens WHERE user_id=?',[$recovery['id']]);
 $db->commit();
 unset($_SESSION['password_recovery']);
 out(['reset'=>true]);
}
function handleAdminUsers(string $method,array $admin,array $body): void {
 global $db;
 if(!upgradeAdmin($admin))fail('Bạn không có quyền quản trị.',403);
 if(in_array($method,['PUT','DELETE'],true)){
  $id=positiveID($_GET['id']??null);
  $adminID=(int)$admin['id'];
  if($method==='DELETE'&&$id===$adminID)fail('Không thể xoá tài khoản đang đăng nhập.');
  $db->beginTransaction();
  $users=run('SELECT id, role, session_version, avatar_url FROM ct_users WHERE id IN (?,?) ORDER BY id FOR UPDATE',[$adminID,$id])->fetchAll(PDO::FETCH_UNIQUE|PDO::FETCH_ASSOC);
  $fresh=$users[$adminID]??null;
  if(!$fresh||(int)$fresh['session_version']!==(int)$admin['session_version'])fail('Vui lòng đăng nhập để tiếp tục.',401,'AUTH_REQUIRED');
  if(!upgradeAdmin($fresh))fail('Bạn không có quyền quản trị.',403);
  if(!isset($users[$id]))fail('Không tìm thấy dữ liệu.',404);
  run('DELETE FROM ct_login_tokens WHERE user_id=?',[$id]);
  if($method==='PUT'){
   $password=$body['new_password']??null;
   if(upgradeAdmin($users[$id]))validatePassword($password);
   elseif(!is_string($password)||$password===''||strlen($password)>72||strpos($password,"\0")!==false)fail('Nhập mật khẩu hợp lệ, tối đa 72 byte.');
   $hash=password_hash($password,PASSWORD_DEFAULT);
   run('UPDATE ct_users SET password_hash=?, session_version=session_version+1 WHERE id=?',[$hash,$id]);
  }else{
   run('DELETE FROM ct_category_pair_usage WHERE user_id=?',[$id]);
   run('DELETE FROM ct_requests WHERE user_id=?',[$id]);
   run('DELETE FROM ct_transactions WHERE user_id=?',[$id]);
   run('UPDATE ct_categories SET parent_id=NULL WHERE user_id=?',[$id]);
   run('DELETE FROM ct_categories WHERE user_id=?',[$id]);
   run('DELETE FROM ct_users WHERE id=?',[$id]);
  }
  $db->commit();
  if($method==='DELETE')removeStoredAvatar($users[$id]['avatar_url']);
  out(['success'=>true]);
 }
 if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
 if(!isset($_GET['id'])){
  out(run('SELECT id, display_name, phone, email, avatar_url FROM ct_users ORDER BY id DESC')->fetchAll());
 }
 $id=positiveID($_GET['id']);
 $user=run('SELECT id, display_name, phone, email, avatar_url, role FROM ct_users WHERE id=?',[$id])->fetch();
 if(!$user)fail('Không tìm thấy dữ liệu.',404);
 $user['upgrade_admin']=upgradeAdmin($user);
 unset($user['role']);
 $user['transactions']=run("SELECT COUNT(*) AS total, COUNT(CASE WHEN type='income' THEN 1 END) AS income, COUNT(CASE WHEN type='expense' THEN 1 END) AS expense FROM ct_transactions WHERE user_id=?",[$id])->fetch();
 out($user);
}
function handleAuth(string $resource,string $method,array $body): void {
 global $db;
 $u=in_array($resource,['auth_login','auth_register','auth_recovery_email','auth_reset_request','auth_reset_confirm'],true)?null:currentUser();
 if($resource==='auth_session'&&$method==='GET'){if($u)refreshRememberedLogin($u);$token=$_SESSION['csrf'];session_write_close();out(['user'=>$u?publicUser($u):null,'csrf_token'=>$token]);}
 $methods=['auth_recovery_email'=>'POST','auth_reset_request'=>'POST','auth_reset_confirm'=>'POST','auth_register'=>'POST','auth_login'=>'POST','auth_logout'=>'POST','auth_profile'=>'PUT','auth_password'=>'PUT','auth_avatar'=>'POST','auth_app_pin'=>'PUT','auth_app_pin_verify'=>'POST','auth_app_pin_account'=>'POST','auth_app_pin_delete'=>'POST','auth_budget'=>'PUT','auth_view_settings'=>'PUT','auth_faceid_register_options'=>'POST','auth_faceid_register'=>'POST','auth_faceid_options'=>'POST','auth_faceid_verify'=>'POST','auth_faceid_remove'=>'POST'];
 if(!isset($methods[$resource])||($methods[$resource]!==$method&&!($resource==='auth_avatar'&&$method==='DELETE')))fail('Phương thức không hỗ trợ.',405);
 csrfCheck();
 if($resource==='auth_recovery_email')out(['email'=>recoveryAccountEmail($body)]);
 if(in_array($resource,['auth_reset_request','auth_reset_confirm'],true))handlePasswordRecovery($resource,$body);
 if($resource==='auth_register'||$resource==='auth_login') {
  if($resource==='auth_login') {
   [$column,$identity]=loginIdentity($body);authLimit($resource,$identity);
   $accounts=run("SELECT * FROM ct_users WHERE $column=? LIMIT 2",[$identity])->fetchAll();
   $found=count($accounts)===1?$accounts[0]:null;
   // Password verification must not hold the session lock and block other requests.
   $loginToken=$_SESSION['csrf'];session_write_close();
   $password=$body['password']??'';
   $dummy='$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi';
   $valid=is_string($password)&&strlen($password)<=72&&strpos($password,"\0")===false&&verifyAccountPassword($password,$found?$found['password_hash']:$dummy);
   if(!$found||!$valid)fail('Số điện thoại, email hoặc mật khẩu không đúng.',401,'LOGIN_FAILED');
   $fresh=run('SELECT * FROM ct_users WHERE id=?',[$found['id']])->fetch();
   if(!$fresh||$fresh['password_hash']!==$found['password_hash']||(int)$fresh['session_version']!==(int)$found['session_version'])fail('Số điện thoại, email hoặc mật khẩu không đúng.',401,'LOGIN_FAILED');
   $found=$fresh;
   session_start();
   if(!hash_equals($_SESSION['csrf']??'', $loginToken))fail('Phiên bảo mật đã thay đổi. Vui lòng tải lại trang.',403,'CSRF');
   authLimitReset('auth_login',$identity);loginSession($found);authResponse($found);
  }
  $phone=normalizePhone($body['phone']??null);authLimit($resource,$phone);
  $password=validatePassword($body['password']??null);$name=textField($body['display_name']??'',80);if($name==='')fail('Vui lòng nhập tên người dùng.');
  if(run('SELECT id FROM ct_users WHERE phone=?',[$phone])->fetch())fail('Số điện thoại đã được đăng ký.',409);
  $email=isset($body['email'])?recoveryEmail($body['email']):null;
  assertAccountEmailAvailable($email);
  $db->beginTransaction();
  try {run('INSERT INTO ct_users(phone,display_name,password_hash,email) VALUES(?,?,?,?)',[$phone,$name,md5($password),$email]);}catch(PDOException $e){if($e->getCode()==='23000'){ $db->rollBack();assertAccountEmailAvailable($email);fail('Số điện thoại đã được đăng ký.',409);}throw $e;}
  $id=(int)$db->lastInsertId();$claimed=claimLegacy($id,$phone);if(!$claimed)seedAccount($id);$db->commit();
  $created=run('SELECT * FROM ct_users WHERE id=?',[$id])->fetch();authLimitReset('auth_register',$phone);loginSession($created);authResponse($created,201);
 }
 if(!$u)fail('Vui lòng đăng nhập để tiếp tục.',401,'AUTH_REQUIRED');assertAccount($u);
 if(strpos($resource,'auth_faceid_')===0){require_once __DIR__.'/faceid.php';handleFaceID($resource,$u,$body);}
 if($resource==='auth_app_pin_account') {
  unset($_SESSION['app_pin_authorization']);authLimit('app-pin-account',(string)$u['id']);
  $password=$body['password']??'';
  if(!is_string($password)||strlen($password)>72||strpos($password,"\0")!==false||!verifyAccountPassword($password,$u['password_hash']))fail('Mật khẩu tài khoản không đúng.');
  authLimitReset('app-pin-account',(string)$u['id']);
  $token=bin2hex(random_bytes(32));
  $_SESSION['app_pin_authorization']=['token'=>$token,'user_id'=>(int)$u['id'],'password_hash'=>$u['password_hash'],'expires'=>time()+300];
  out(['authorization'=>$token,'user'=>publicUser($u)]);
 }
 if(in_array($resource,['auth_app_pin','auth_app_pin_verify','auth_app_pin_delete'],true)) {
  if($resource!=='auth_app_pin_verify'||($body['purpose']??null)==='budget-settings'||!validPinSession($u,$body['session_authorization']??null))authLimit('app-pin',(string)$u['id']);
  $db->beginTransaction();$fresh=run('SELECT * FROM ct_users WHERE id=? FOR UPDATE',[$u['id']])->fetch();
  $current=$body['current_pin']??'';
  $freshBudgetAuth=($body['purpose']??null)==='budget-settings';if($freshBudgetAuth)unset($_SESSION['budget_authorization']);
  if($resource==='auth_app_pin_verify'&&($freshBudgetAuth||!validPinSession($fresh,$body['session_authorization']??null))&&!empty($fresh['app_pin_hash'])&&(!is_string($current)||!preg_match('/^[0-9]{6}$/D',$current)||!password_verify($current,$fresh['app_pin_hash']))) {
   if(!$freshBudgetAuth&&isset($body['session_authorization']))fail('Vui lòng nhập lại mật khẩu ứng dụng.',403,'APP_PIN_SESSION_EXPIRED');
   fail('Mật khẩu ứng dụng không đúng.');
  }
  if($resource==='auth_app_pin_verify') {
   if(empty($fresh['app_pin_hash']))fail('Chưa cài đặt mật khẩu ứng dụng.');
   $response=['verified'=>true,'session_authorization'=>validPinSession($fresh,$body['session_authorization']??null)?$body['session_authorization']:issuePinSession($fresh)];
   if($freshBudgetAuth){
    $budgetToken=bin2hex(random_bytes(32));
    $_SESSION['budget_authorization']=['token'=>$budgetToken,'user_id'=>(int)$fresh['id'],'password_hash'=>$fresh['password_hash'],'pin_hash'=>$fresh['app_pin_hash'],'expires'=>time()+300];
    $response['budget_authorization']=$budgetToken;
   }
   if(isset($body['transaction_id'])){
    $id=positiveID($body['transaction_id']);$requestID=$body['request_id']??'';
    if(!is_string($requestID)||!preg_match('/^[a-zA-Z0-9-]{10,80}$/D',$requestID))fail('Mã yêu cầu không hợp lệ.');
    $transaction=run('SELECT *,UNIX_TIMESTAMP(created_at) created_at_epoch FROM ct_transactions WHERE id=? AND user_id=?',[$id,$u['id']])->fetch();
    if(!$transaction)fail('Không tìm thấy dữ liệu.',404);
    if(transactionAge($transaction)>5*86400)fail('Giao dịch đã quá 5 ngày, không thể sửa.',403,'TRANSACTION_EDIT_EXPIRED');
    $response['edit_authorization']=transactionEditToken($fresh,$transaction,$requestID);
   }
   authLimitReset('app-pin',(string)$u['id']);$db->commit();out($response);
  }
  $authorization=$_SESSION['app_pin_authorization']??[];$token=$body['authorization']??'';
  if(!is_string($token)||empty($authorization['token'])||!hash_equals($authorization['token'],$token)||($authorization['user_id']??0)!==(int)$u['id']||($authorization['expires']??0)<=time()||($authorization['password_hash']??'')!==$fresh['password_hash'])fail('Vui lòng xác thực lại mật khẩu tài khoản.',403,'APP_PIN_ACCOUNT_REQUIRED');
  if($resource==='auth_app_pin_delete'){
   run('UPDATE ct_users SET app_pin_hash=NULL,app_pin_eye=0,app_pin_requirements=NULL WHERE id=?',[$u['id']]);$db->commit();
   authLimitReset('app-pin',(string)$u['id']);unset($_SESSION['app_pin_authorization'],$_SESSION['budget_authorization'],$_SESSION['faceid_challenge']);
   authResponse(run('SELECT * FROM ct_users WHERE id=?',[$u['id']])->fetch());
  }
  $pin=$body['new_pin']??'';$eye=$body['require_eye']??null;
  if(!is_string($pin)||($pin!==''&&!preg_match('/^[0-9]{6}$/D',$pin)))fail('Mật khẩu ứng dụng phải gồm đúng 6 chữ số.');
  if(!is_bool($eye))fail('Cài đặt mật khẩu ứng dụng không hợp lệ.');
  if(empty($fresh['app_pin_hash'])&&$pin==='')fail('Vui lòng cài đặt mật khẩu ứng dụng.');
  $hash=$pin!==''?password_hash($pin,PASSWORD_DEFAULT):$fresh['app_pin_hash'];
  $requirements=appPinRequirements(array_replace($fresh,['app_pin_hash'=>$hash]));
  if(array_key_exists('requirements',$body)){
   if(!is_array($body['requirements'])||array_diff(array_keys($body['requirements']),array_keys($requirements)))fail('Cài đặt yêu cầu mật khẩu không hợp lệ.');
   foreach($body['requirements'] as $key=>$value){if(!is_bool($value))fail('Cài đặt yêu cầu mật khẩu không hợp lệ.');$requirements[$key]=$value;}
  }
  run('UPDATE ct_users SET app_pin_hash=?,app_pin_eye=?,app_pin_requirements=? WHERE id=?',[$hash,$eye?1:0,json_encode($requirements),$u['id']]);$db->commit();authLimitReset('app-pin',(string)$u['id']);
  authResponse(run('SELECT * FROM ct_users WHERE id=?',[$u['id']])->fetch());
 }
 if($resource==='auth_logout') {revokeRememberedLogin();$_SESSION=[];session_regenerate_id(true);$_SESSION['csrf']=bin2hex(random_bytes(32));out(['user'=>null,'csrf_token'=>$_SESSION['csrf']]);}
 if($resource==='auth_view_settings') {
  $db->beginTransaction();
  $fresh=run('SELECT * FROM ct_users WHERE id=? FOR UPDATE',[$u['id']])->fetch();
  $settings=mergeViewSettings(publicViewSettings($fresh)??defaultViewSettings(),$body['settings']??null);
  run('UPDATE ct_users SET view_settings=? WHERE id=?',[json_encode($settings,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),$u['id']]);
  $db->commit();authResponse(run('SELECT * FROM ct_users WHERE id=?',[$u['id']])->fetch());
 }
 if($resource==='auth_budget') {
  if(!array_key_exists('monthly_budget',$body))fail('Vui lòng nhập hạn mức chi tiêu.');
  $budget=validateMonthlyBudget($body['monthly_budget']);
  if(appPinRequired($u,'budget')){
   $grant=$_SESSION['budget_authorization']??[];$token=$body['budget_authorization']??null;
   if(!is_string($token)||empty($grant['token'])||!hash_equals($grant['token'],$token)||($grant['user_id']??0)!==(int)$u['id']||($grant['expires']??0)<=time()||($grant['password_hash']??'')!==$u['password_hash']||($grant['pin_hash']??'')!==$u['app_pin_hash'])fail('Vui lòng nhập mật khẩu ứng dụng để cài đặt hạn mức.',403,'APP_PIN_BUDGET_REQUIRED');
  }
  if(array_key_exists('category_budgets',$body)){
   $allocations=validateCategoryBudgets($body['category_budgets'],$budget,(int)$u['id']);
   run('UPDATE ct_users SET monthly_budget=?,category_budgets=? WHERE id=?',[$budget,$allocations,$u['id']]);
  }else run('UPDATE ct_users SET monthly_budget=? WHERE id=?',[$budget,$u['id']]);
 }
 if($resource==='auth_profile'){
  $name=textField($body['display_name']??null,80);
  if($name==='')fail('Vui lòng nhập tên người dùng.');
  $email=$u['email']??null;
  if(array_key_exists('email',$body)){
   $value=$body['email'];
   $email=is_string($value)&&trim($value)===''?null:recoveryEmail($value);
  }
  if($email!==($u['email']??null)){
   authLimit('change-profile-email',(string)$u['id']);
   $current=$body['current_password']??null;
   if(!is_string($current)||strlen($current)>72||strpos($current,"\0")!==false||!verifyAccountPassword($current,$u['password_hash'])){
    fail('Mật khẩu hiện tại không đúng.');
   }
   assertAccountEmailAvailable($email,(int)$u['id']);
   try{
    $changed=run('UPDATE ct_users SET display_name=?,email=? WHERE id=? AND session_version=? AND password_hash=? AND email <=> ?',
     [$name,$email,$u['id'],$u['session_version'],$u['password_hash'],$u['email']??null])->rowCount();
   }catch(PDOException $e){if(($e->errorInfo[1]??null)===1062)fail('Email đã được đăng ký bởi tài khoản khác.',409);throw $e;}
   if(!$changed)fail('Thông tin tài khoản đã thay đổi. Vui lòng mở lại hồ sơ và thử lại.',409);
   authLimitReset('change-profile-email',(string)$u['id']);
  }else{
   run('UPDATE ct_users SET display_name=? WHERE id=?',[$name,$u['id']]);
  }
 }
 if($resource==='auth_password') {
  authLimit('change-password',(string)$u['id']);$password=validatePassword($body['new_password']??null);$current=$body['current_password']??'';
  $db->beginTransaction();$fresh=run('SELECT * FROM ct_users WHERE id=? FOR UPDATE',[$u['id']])->fetch();
  if(!is_string($current)||strlen($current)>72||!verifyAccountPassword($current,$fresh['password_hash'])){$db->rollBack();fail('Mật khẩu hiện tại không đúng.');}
  run('UPDATE ct_users SET password_hash=?,session_version=session_version+1 WHERE id=?',[md5($password),$u['id']]);run('DELETE FROM ct_login_tokens WHERE user_id=?',[$u['id']]);$db->commit();authLimitReset('change-password',(string)$u['id']);
 }
 if($resource==='auth_avatar') {
  if($method==='DELETE'){run('UPDATE ct_users SET avatar_url=NULL WHERE id=?',[$u['id']]);removeStoredAvatar($u['avatar_url']??null);}
  else {
   $image=$body['image']??null;
   if(!is_string($image)||strlen($image)>2100000||!preg_match('#^data:image/(jpeg|png|webp);base64,(.+)$#s',$image,$match))fail('Ảnh không hợp lệ. Chọn ảnh JPG, PNG hoặc WebP dưới 1,5 MB.');
   $binary=base64_decode($match[2],true);if($binary===false||strlen($binary)>1500000)fail('Ảnh không hợp lệ.');
   $info=@getimagesizefromstring($binary);if(!$info||!in_array($info['mime'],['image/jpeg','image/png','image/webp'],true)||$info[0]<1||$info[1]<1||$info[0]>4096||$info[1]>4096)fail('Kích thước ảnh không hợp lệ.');
   $source=@imagecreatefromstring($binary);if(!$source)fail('Không thể đọc ảnh.');
   $size=min($info[0],$info[1]);$target=imagecreatetruecolor(256,256);imagefill($target,0,0,imagecolorallocate($target,255,255,255));
   imagecopyresampled($target,$source,0,0,(int)(($info[0]-$size)/2),(int)(($info[1]-$size)/2),256,256,$size,$size);ob_start();imagejpeg($target,null,85);$jpeg=ob_get_clean();imagedestroy($source);imagedestroy($target);
   $url=storeAvatar($jpeg);
   try{run('UPDATE ct_users SET avatar_url=? WHERE id=?',[$url,$u['id']]);}catch(Throwable $error){removeStoredAvatar($url);throw $error;}
   removeStoredAvatar($u['avatar_url']??null);
  }
 }
 $updated=run('SELECT * FROM ct_users WHERE id=?',[$u['id']])->fetch();if($resource==='auth_password')loginSession($updated);authResponse($updated);
}
