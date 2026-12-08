<?php
function mailSenderSettings(): array {
 $saved=run('SELECT `value` FROM ct_options WHERE `key`=?',['mail_sender'])->fetchColumn();
 if($saved!==false)return json_decode($saved,true,32,JSON_THROW_ON_ERROR);
 $config=require __DIR__.'/config.php';
 return ['from_email'=>getenv('CHI_TIEU_MAIL_FROM')?:($config['mail_from']??''),'from_name'=>'Sổ Thu Chi'];
}

function gmailEncryptionKey(): ?string {
 $config=require __DIR__.'/config.php';
 $hex=getenv('CHI_TIEU_MAIL_KEY')?:($config['mail_key']??'');
 return is_string($hex)&&preg_match('/^[a-f0-9]{64}$/iD',$hex)?hex2bin($hex):null;
}
function gmailAppPassword(array $settings): ?string {
 $key=gmailEncryptionKey();
 $encoded=$settings['app_password_encrypted']??null;
 if(!$key||!is_string($encoded))return null;
 $payload=base64_decode($encoded,true);
 if($payload===false||strlen($payload)<29)return null;
 $password=openssl_decrypt(substr($payload,28),'aes-256-gcm',$key,OPENSSL_RAW_DATA,substr($payload,0,12),substr($payload,12,16),$settings['from_email']);
 return $password===false?null:$password;
}
function publicMailSenderSettings(array $settings): array {
 return [
  'from_email'=>$settings['from_email'],
  'from_name'=>$settings['from_name'],
  'has_app_password'=>gmailAppPassword($settings)!==null
 ];
}
function sendRecoveryEmail(string $email,string $code,array $sender,string $password): bool {
 $sent=false;
 try{
  require_once __DIR__.'/vendor/autoload.php';
  $mail=new PHPMailer\PHPMailer\PHPMailer(true);
  $mail->isSMTP();
  $mail->Host='smtp.gmail.com';
  $mail->Port=587;
  $mail->SMTPSecure=PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
  $mail->SMTPAuth=true;
  $mail->Username=$sender['from_email'];
  $mail->Password=$password;
  $mail->Timeout=8;
  $mail->CharSet='UTF-8';
  $mail->setFrom($sender['from_email'],$sender['from_name']);
  $mail->addAddress($email);
  $mail->Subject='So Thu Chi - Password reset code';
  $mail->Body="OTP: $code\r\nThis code expires in 10 minutes. Do not share it.";
  $sent=$mail->send();
 }catch(Throwable $e){
  error_log('Password recovery email transport failed.');
 }
 run('INSERT INTO ct_email_history(recipient,kind,status) VALUES(?,?,?)',[$email,'password_reset',$sent?'sent':'failed']);
 return $sent;
}

function handleMailAdmin(string $resource,string $method,array $body,array $account): void {
 if(!upgradeAdmin($account))fail('Bạn không có quyền quản lý email.',403);
 if($resource==='mail_history'){
  if($method!=='GET')fail('Phương thức không hỗ trợ.',405);
  $before=isset($_GET['id'])?positiveID($_GET['id']):null;
  $events=$before===null
   ?run('SELECT * FROM ct_email_history ORDER BY id DESC LIMIT 31')->fetchAll()
   :run('SELECT * FROM ct_email_history WHERE id<? ORDER BY id DESC LIMIT 31',[$before])->fetchAll();
  $hasMore=count($events)>30;
  if($hasMore)array_pop($events);
  out(['events'=>$events,'next_before'=>$hasMore?(int)end($events)['id']:null]);
 }
 if($method==='GET')out(publicMailSenderSettings(mailSenderSettings()));
 if($method!=='PUT')fail('Phương thức không hỗ trợ.',405);
 $from_email=recoveryEmail($body['from_email']??null);
 $from_name=textField($body['from_name']??'',80);
 if(strpbrk($from_name,'(),:;@[]')!==false||preg_match('/[\x00-\x1F\x7F<>"\\\\]/',$from_name))fail('Tên người gửi email không hợp lệ.');
 $existing=mailSenderSettings();
 $rawPassword=$body['app_password']??'';
 if(!is_string($rawPassword))fail('Mật khẩu ứng dụng Gmail không hợp lệ.');
 $appPassword=preg_replace('/\s+/','',$rawPassword);
 if($appPassword===''){
  if(strcasecmp($from_email,$existing['from_email'])!==0||gmailAppPassword($existing)===null)fail('Vui lòng nhập mật khẩu ứng dụng Gmail.');
  $encrypted=$existing['app_password_encrypted'];
 }else{
  if(!preg_match('/^[a-zA-Z0-9]{16}$/D',$appPassword))fail('Mật khẩu ứng dụng Gmail không hợp lệ.');
  $key=gmailEncryptionKey();
  if(!$key)fail('Máy chủ chưa có khóa mã hóa email.',503);
  $nonce=random_bytes(12);
  $cipher=openssl_encrypt($appPassword,'aes-256-gcm',$key,OPENSSL_RAW_DATA,$nonce,$tag,$from_email);
  if($cipher===false)throw new RuntimeException('Could not encrypt Gmail credential');
  $encrypted=base64_encode($nonce.$tag.$cipher);
 }
 $settings=compact('from_email','from_name')+['app_password_encrypted'=>$encrypted];
 $json=json_encode($settings,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
 run('INSERT INTO ct_options (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value`=?',['mail_sender',$json,$json]);
 out(publicMailSenderSettings($settings));
}
