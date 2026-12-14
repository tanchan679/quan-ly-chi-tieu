<?php
const DEFAULT_MAIL_SENDER_NAME='Sổ Thu Chi';

function mailSenderSettings(): array {
 $saved=run('SELECT `value` FROM ct_options WHERE `key`=?',['mail_sender'])->fetchColumn();
 if($saved!==false){
  $settings=json_decode($saved,true,32,JSON_THROW_ON_ERROR);
  $name=trim($settings['from_name']??'');
  $settings['from_name']=$name===''?DEFAULT_MAIL_SENDER_NAME:$name;
  return $settings;
 }
 $config=require __DIR__.'/config.php';
 return ['from_email'=>getenv('CHI_TIEU_MAIL_FROM')?:($config['mail_from']??''),'from_name'=>DEFAULT_MAIL_SENDER_NAME];
}

function gmailEncryptionKey(bool $create=false): ?string {
 $config=require __DIR__.'/config.php';
 $hex=getenv('CHI_TIEU_MAIL_KEY')?:($config['mail_key']??'');
 if(is_string($hex)&&preg_match('/^[a-f0-9]{64}$/iD',$hex))return hex2bin($hex);

 $path=dirname(__DIR__,2).'/uploads/.mail-key.php';
 $file=@fopen($path,$create?'c+b':'rb');
 if($file===false)return null;
 try{
  if(!flock($file,$create?LOCK_EX:LOCK_SH))return null;
  $prefix="<?php http_response_code(404); exit; __halt_compiler();\n";
  $stored=stream_get_contents($file);
  if($stored===''){
   if(!$create)return null;
   @chmod($path,0600);
   $key=random_bytes(32);
   $content=$prefix.bin2hex($key);
   if(fwrite($file,$content)!==strlen($content)||!fflush($file)){
    ftruncate($file,0);
    return null;
   }
   return $key;
  }
  if(!str_starts_with($stored,$prefix))return null;
  $hex=substr($stored,strlen($prefix));
  return preg_match('/^[a-f0-9]{64}$/D',$hex)?hex2bin($hex):null;
 }finally{
  fclose($file);
 }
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
  'test_recipient'=>$settings['test_recipient']??'',
  'has_app_password'=>gmailAppPassword($settings)!==null
 ];
}
function recoveryEmailContent(string $code,string $language='vi'): array {
 $messages=[
  'vi'=>['Sổ Thu Chi - Mã đặt lại mật khẩu',"Mã OTP của bạn: $code\r\nMã có hiệu lực trong 5 phút. Không chia sẻ mã này với bất kỳ ai.\r\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này."],
  'en'=>['So Thu Chi - Password reset code',"Your OTP: $code\r\nThis code expires in 5 minutes. Do not share it with anyone.\r\nIf you did not request a password reset, ignore this email."],
  'zh'=>['Sổ Thu Chi - 密码重置验证码',"您的验证码：$code\r\n验证码有效期为5分钟，请勿与任何人分享。\r\n如果您未申请重置密码，请忽略此邮件。"]
 ];
 return $messages[$language]??$messages['vi'];
}
function sendRecoveryEmail(string $email,string $code,array $sender,string $password,string $language='vi'): bool {
 [$subject,$body]=recoveryEmailContent($code,$language);
 return sendSystemEmail($email,$sender,$password,'password_reset',$subject,$body);
}
function sendSystemEmail(string $email,array $sender,string $password,string $kind,string $subject,string $body): bool {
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
  $mail->Subject=$subject;
  $mail->Body=$body;
  $sent=$mail->send();
 }catch(Throwable $e){
  error_log('System email transport failed.');
 }
 run('INSERT INTO ct_email_history(recipient,kind,status) VALUES(?,?,?)',[$email,$kind,$sent?'sent':'failed']);
 return $sent;
}

function optionalTestRecipient($value): string {
 return is_string($value)&&trim($value)===''?'':recoveryEmail($value);
}
function handleMailAdmin(string $resource,string $method,array $body,array $account): void {
 if(!upgradeAdmin($account))fail('Bạn không có quyền quản lý email.',403);
 if($resource==='mail_test'){
  if($method!=='POST')fail('Phương thức không hỗ trợ.',405);
  $sender=mailSenderSettings();
  $password=gmailAppPassword($sender);
  if(!$password||!filter_var($sender['from_email'],FILTER_VALIDATE_EMAIL))fail('Vui lòng lưu cấu hình Gmail trước khi gửi thử.',422);
  $recipient=optionalTestRecipient($body['recipient']??($sender['test_recipient']??''));
  $email=$recipient===''?$sender['from_email']:$recipient;
  if(array_key_exists('recipient',$body)){
   run("UPDATE ct_options SET `value`=JSON_SET(`value`,'$.test_recipient',?) WHERE `key`=?",[$recipient,'mail_sender']);
  }
  $language=publicViewSettings($account)['language']??'vi';
  $messages=[
   'vi'=>['Sổ Thu Chi - Email thử nghiệm','Email thử nghiệm từ Sổ Thu Chi. Cấu hình gửi email đang hoạt động.'],
   'en'=>['So Thu Chi - Test email','Test email from So Thu Chi. Email delivery is working.'],
   'zh'=>['Sổ Thu Chi - 测试邮件','这是来自 Sổ Thu Chi 的测试邮件。邮件发送配置正常。']
  ];
  [$subject,$message]=$messages[$language]??$messages['vi'];
  if(!sendSystemEmail($email,$sender,$password,'test',$subject,$message)){
   fail('Gửi email thử thất bại. Vui lòng kiểm tra cấu hình Gmail.',502);
  }
  out(['sent'=>true]);
 }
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
 if($method==='POST'){
  $password=gmailAppPassword(mailSenderSettings());
  if($password===null)fail('Chưa lưu mật khẩu ứng dụng Gmail.',404);
  out(['app_password'=>$password]);
 }
 if($method!=='PUT')fail('Phương thức không hỗ trợ.',405);
 $from_email=recoveryEmail($body['from_email']??null);
 $from_name=textField($body['from_name']??'',80);
 if($from_name==='')$from_name=DEFAULT_MAIL_SENDER_NAME;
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
  $key=gmailEncryptionKey(true);
  if(!$key)fail('Máy chủ không thể lưu mật khẩu ứng dụng Gmail. Vui lòng kiểm tra quyền ghi thư mục uploads.',503);
  $nonce=random_bytes(12);
  $cipher=openssl_encrypt($appPassword,'aes-256-gcm',$key,OPENSSL_RAW_DATA,$nonce,$tag,$from_email);
  if($cipher===false)throw new RuntimeException('Could not encrypt Gmail credential');
  $encrypted=base64_encode($nonce.$tag.$cipher);
 }
 $test_recipient=optionalTestRecipient($body['test_recipient']??($existing['test_recipient']??''));
 $settings=compact('from_email','from_name','test_recipient')+['app_password_encrypted'=>$encrypted];
 $json=json_encode($settings,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
 run('INSERT INTO ct_options (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value`=?',['mail_sender',$json,$json]);
 out(publicMailSenderSettings($settings));
}
