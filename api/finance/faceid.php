<?php
// WebAuthn verifies a signed, single-use challenge; no biometric data or PIN is stored here.
function faceidBinding(array $user): string {return hash('sha256',$user['id'].'|'.$user['session_version'].'|'.$user['password_hash'].'|'.($user['app_pin_hash']??''));}
function faceidOrigin(): string {
 $configured=getenv('CHI_TIEU_WEBAUTHN_ORIGIN');
 $origin=$configured!==false&&$configured!==''?rtrim($configured,'/'):'https://'.($_SERVER['HTTP_HOST']??'');
 $parts=parse_url($origin);
 if(!$parts||($parts['scheme']??'')!=='https'||empty($parts['host'])||isset($parts['user'])||isset($parts['pass'])||isset($parts['query'])||isset($parts['fragment'])||!empty($parts['path']))fail('Face ID cần kết nối HTTPS.',422,'FACEID_UNAVAILABLE');
 if(!$configured&&(empty($_SERVER['HTTPS'])||$_SERVER['HTTPS']==='off'))fail('Face ID cần kết nối HTTPS.',422,'FACEID_UNAVAILABLE');
 return $origin;
}
function faceidBinary($value,int $max=100000): string {
 if(!is_string($value)||strlen($value)>$max||$value===''||!preg_match('/^[a-zA-Z0-9_-]+$/D',$value))fail('Dữ liệu Face ID không hợp lệ.',422,'FACEID_INVALID');
 $decoded=base64_decode(strtr($value,'-_','+/').str_repeat('=',(4-strlen($value)%4)%4),true);
 if($decoded===false)fail('Dữ liệu Face ID không hợp lệ.',422,'FACEID_INVALID');return $decoded;
}
function faceidBase64(string $value): string {return rtrim(strtr(base64_encode($value),'+/','-_'),'=');}
function faceidAccountGrant(array $user,$token): void {
 $grant=$_SESSION['app_pin_authorization']??[];
 if(!is_string($token)||empty($grant['token'])||!hash_equals($grant['token'],$token)||($grant['user_id']??0)!==(int)$user['id']||($grant['expires']??0)<=time()||($grant['password_hash']??'')!==$user['password_hash'])fail('Vui lòng xác thực lại mật khẩu tài khoản.',403,'APP_PIN_ACCOUNT_REQUIRED');
}
function faceidRememberChallenge($library,array $user,string $action,string $origin,?string $hash=null): void {
 $_SESSION['faceid_challenge']=['challenge'=>faceidBase64($library->getChallenge()->getBinaryString()),'user_id'=>(int)$user['id'],'binding'=>faceidBinding($user),'action'=>$action,'origin'=>$origin,'credential_hash'=>$hash,'expires'=>time()+90];
}
function faceidTakeChallenge(array $user,string $action,string $origin): array {
 $challenge=$_SESSION['faceid_challenge']??[];unset($_SESSION['faceid_challenge']);
 if(($challenge['user_id']??0)!==(int)$user['id']||($challenge['binding']??'')!==faceidBinding($user)||($challenge['action']??'')!==$action||($challenge['origin']??'')!==$origin||($challenge['expires']??0)<=time())fail('Phiên Face ID đã hết hạn. Hãy thử lại.',403,'FACEID_CHALLENGE');
 return $challenge;
}
function faceidCheckClient(string $clientJSON,string $origin): void {
 try{$client=json_decode($clientJSON,true,16,JSON_THROW_ON_ERROR);}catch(Throwable $error){fail('Dữ liệu Face ID không hợp lệ.',422,'FACEID_INVALID');}
 if(!is_array($client)||($client['origin']??'')!==$origin||($client['crossOrigin']??false)!==false)fail('Nguồn xác thực Face ID không hợp lệ.',403,'FACEID_ORIGIN');
}
function faceidLibrary(string $rpID,?string $autoload=null,int $phpVersion=PHP_VERSION_ID) {
 if($phpVersion<80000)fail('Face ID cần PHP 8.0 trở lên. Hãy nâng phiên bản PHP trên server.',503,'FACEID_SERVER_PHP');
 $autoload=$autoload??__DIR__.'/vendor/autoload.php';
 if(!is_file($autoload))fail('Server thiếu thư viện Face ID. Hãy tải thư mục api/finance/vendor lên server.',503,'FACEID_SERVER_LIBRARY');
 if(!extension_loaded('openssl')||!extension_loaded('mbstring'))fail('Face ID cần bật OpenSSL và mbstring trên server.',503,'FACEID_SERVER_EXTENSION');
 // Composer can print a platform warning before throwing; keep it out of the JSON response.
 $level=ob_get_level();ob_start();$error=null;
 try{require_once $autoload;$library=new \lbuchs\WebAuthn\WebAuthn('Sổ Thu Chi',$rpID,['none'],true);}
 catch(Throwable $caught){$error=$caught;}
 finally{while(ob_get_level()>$level)ob_end_clean();}
 if($error){error_log('Face ID library: '.$error->getMessage());fail('Không tải được thư viện Face ID. Kiểm tra thư mục vendor và phiên bản PHP trên server.',503,'FACEID_SERVER_LIBRARY');}
 return $library;
}
function handleFaceID(string $resource,array $user,array $body): void {
 if(empty($user['app_pin_hash']))fail('Cần cài đặt mật khẩu ứng dụng trước khi bật Face ID.',422,'FACEID_PIN_REQUIRED');
 $origin=faceidOrigin();$rpID=parse_url($origin,PHP_URL_HOST);
 $library=faceidLibrary($rpID);
 if(in_array($resource,['auth_faceid_register_options','auth_faceid_register','auth_faceid_remove'],true))faceidAccountGrant($user,$body['authorization']??null);
 if($resource==='auth_faceid_register_options'){
  $records=run('SELECT credential_id FROM ct_webauthn_credentials WHERE user_id=? AND rp_id=? AND pin_binding=?',[$user['id'],$rpID,faceidBinding($user)])->fetchAll();
  if(count($records)>=10)fail('Đã đạt giới hạn thiết bị Face ID.',422,'FACEID_LIMIT');
  $options=$library->getCreateArgs(hash('sha256','ledger-user:'.$rpID.':'.$user['id'],true),$user['phone'],$user['display_name'],60,'preferred',true,false,array_map(fn($row)=>faceidBinary($row['credential_id'],1400),$records));
  $options->publicKey->pubKeyCredParams=[(object)['type'=>'public-key','alg'=>-7]];
  faceidRememberChallenge($library,$user,'register',$origin);out($options);
 }
 if($resource==='auth_faceid_register'){
  $challenge=faceidTakeChallenge($user,'register',$origin);
  $client=faceidBinary($body['clientDataJSON']??null);faceidCheckClient($client,$origin);
  try{$registration=$library->processCreate($client,faceidBinary($body['attestationObject']??null),faceidBinary($challenge['challenge']),true,true);}
  catch(\lbuchs\WebAuthn\WebAuthnException $error){fail('Không thể xác thực đăng ký Face ID.',422,'FACEID_INVALID');}
  $rawID=faceidBinary($body['credential_id']??null,1400);
  if(!hash_equals($registration->credentialId,$rawID))fail('Thiết bị Face ID không hợp lệ.',422,'FACEID_INVALID');
  $hash=hash('sha256',$rawID);$existing=run('SELECT user_id FROM ct_webauthn_credentials WHERE credential_hash=?',[$hash])->fetch();
  if($existing)fail('Thiết bị đã được đăng ký. Hãy dùng thiết bị đã có.',409,'FACEID_DUPLICATE');
  run('INSERT INTO ct_webauthn_credentials(credential_hash,credential_id,user_id,rp_id,origin,public_key,sign_count,pin_binding) VALUES(?,?,?,?,?,?,?,?)',[$hash,faceidBase64($rawID),$user['id'],$rpID,$origin,$registration->credentialPublicKey,$registration->signatureCounter??0,faceidBinding($user)]);
  out(['credential_id'=>faceidBase64($rawID),'enabled'=>true]);
 }
 if($resource==='auth_faceid_remove'){
  $hash=hash('sha256',faceidBinary($body['credential_id']??null,1400));
  run('DELETE FROM ct_webauthn_credentials WHERE credential_hash=? AND user_id=?',[$hash,$user['id']]);out(['enabled'=>false]);
 }
 if($resource==='auth_faceid_options'){
  $hash=hash('sha256',faceidBinary($body['credential_id']??null,1400));
  $credential=run('SELECT * FROM ct_webauthn_credentials WHERE credential_hash=? AND user_id=?',[$hash,$user['id']])->fetch();
  if(!$credential||$credential['pin_binding']!==faceidBinding($user)||$credential['rp_id']!==$rpID||$credential['origin']!==$origin)fail('Face ID chưa được đăng ký hoặc cần bật lại.',404,'FACEID_NOT_REGISTERED');
  $options=$library->getGetArgs([faceidBinary($credential['credential_id'],1400)],20,false,false,false,false,true,true);
  $scope=[];
  if(in_array($body['purpose']??null,['budget-settings','app-pin-settings'],true))$scope['purpose']=$body['purpose'];
  if(isset($body['transaction_id'])){
   $scope['transaction_id']=positiveID($body['transaction_id']);$requestID=$body['request_id']??'';
   if(!is_string($requestID)||!preg_match('/^[a-zA-Z0-9-]{10,80}$/D',$requestID))fail('Mã yêu cầu không hợp lệ.');$scope['request_id']=$requestID;
  }
  faceidRememberChallenge($library,$user,'verify',$origin,$hash);$_SESSION['faceid_challenge']['scope']=$scope;out($options);
 }
 if($resource==='auth_faceid_verify'){
  global $db;
  $challenge=faceidTakeChallenge($user,'verify',$origin);$rawID=faceidBinary($body['credential_id']??null,1400);$hash=hash('sha256',$rawID);
  if(($challenge['credential_hash']??'')!==$hash)fail('Thiết bị Face ID không hợp lệ.',403,'FACEID_INVALID');
  $client=faceidBinary($body['clientDataJSON']??null);faceidCheckClient($client,$origin);
  $db->beginTransaction();
  $fresh=run('SELECT * FROM ct_users WHERE id=? FOR UPDATE',[$user['id']])->fetch();
  $credential=run('SELECT * FROM ct_webauthn_credentials WHERE credential_hash=? AND user_id=? FOR UPDATE',[$hash,$user['id']])->fetch();
  if(!$fresh||!$credential||$credential['pin_binding']!==faceidBinding($fresh)||$challenge['binding']!==faceidBinding($fresh)||$credential['origin']!==$origin)fail('Face ID cần được bật lại.',403,'FACEID_NOT_REGISTERED');
  $handle=$body['userHandle']??null;if($handle!==null&&!hash_equals(hash('sha256','ledger-user:'.$rpID.':'.$user['id'],true),faceidBinary($handle)))fail('Tài khoản Face ID không khớp.',403,'FACEID_INVALID');
  try{$library->processGet($client,faceidBinary($body['authenticatorData']??null),faceidBinary($body['signature']??null),$credential['public_key'],faceidBinary($challenge['challenge']),(int)$credential['sign_count'],true,true);}
  catch(\lbuchs\WebAuthn\WebAuthnException $error){fail('Không thể xác thực Face ID. Bạn vẫn có thể nhập mã 6 số.',422,'FACEID_INVALID');}
  $response=['verified'=>true,'session_authorization'=>issuePinSession($fresh)];$scope=$challenge['scope']??[];
  if(($scope['purpose']??null)==='budget-settings'){
   $token=bin2hex(random_bytes(32));$_SESSION['budget_authorization']=['token'=>$token,'user_id'=>(int)$fresh['id'],'password_hash'=>$fresh['password_hash'],'pin_hash'=>$fresh['app_pin_hash'],'expires'=>time()+300];$response['budget_authorization']=$token;
  }
  if(($scope['purpose']??null)==='app-pin-settings'){
   $token=bin2hex(random_bytes(32));
   $_SESSION['app_pin_authorization']=['token'=>$token,'user_id'=>(int)$fresh['id'],'password_hash'=>$fresh['password_hash'],'expires'=>time()+300];
   $response['authorization']=$token;$response['user']=publicUser($fresh);
  }
  if(isset($scope['transaction_id'])){
   $transaction=run('SELECT *,UNIX_TIMESTAMP(created_at) created_at_epoch FROM ct_transactions WHERE id=? AND user_id=?',[$scope['transaction_id'],$user['id']])->fetch();
   if(!$transaction)fail('Không tìm thấy dữ liệu.',404);
   if(transactionAge($transaction)>5*86400)fail('Giao dịch đã quá 5 ngày, không thể sửa.',403,'TRANSACTION_EDIT_EXPIRED');
   $response['edit_authorization']=transactionEditToken($fresh,$transaction,$scope['request_id']);
  }
  run('UPDATE ct_webauthn_credentials SET sign_count=? WHERE credential_hash=? AND user_id=?',[$library->getSignatureCounter()??0,$hash,$user['id']]);$db->commit();
  authLimitReset('app-pin',(string)$user['id']);out($response);
 }
 fail('Không tìm thấy API.',404);
}
