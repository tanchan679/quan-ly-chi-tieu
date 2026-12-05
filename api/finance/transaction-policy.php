<?php
require_once __DIR__.'/pin-requirements.php';
// Use database epoch values to avoid browser/server timezone differences.
function transactionAge(array $transaction,?int $now=null): int {
 $created=$transaction['created_at_epoch']??null;
 if(!is_numeric($created))return PHP_INT_MAX;
 return max(0,($now??time())-(int)$created);
}
function transactionEditToken(array $user,array $transaction,string $requestID): string {
 $message=implode('|',[(int)$user['id'],(int)$transaction['id'],(int)$transaction['created_at_epoch'],$requestID]);
 $secret=hash('sha256',$user['password_hash'].'|'.($user['app_pin_hash']??''));
 return hash_hmac('sha256',$message,$secret);
}
function assertTransactionEditable(array $user,array $transaction,string $requestID,$token,?int $now=null): void {
 $age=transactionAge($transaction,$now);
 if($age>5*86400)fail('Giao dịch đã quá 5 ngày, không thể sửa.',403,'TRANSACTION_EDIT_EXPIRED');
 if($age<120)return;
 if(empty($user['app_pin_hash']))fail('Cần cài đặt mật khẩu ứng dụng để sửa giao dịch sau 2 phút.',403,'APP_PIN_NOT_SET');
 if(!appPinRequired($user,'edit'))return;
 if(!preg_match('/^[a-zA-Z0-9-]{10,80}$/D',$requestID)||!is_string($token)||!hash_equals(transactionEditToken($user,$transaction,$requestID),$token))fail('Cần nhập mật khẩu ứng dụng để sửa giao dịch sau 2 phút.',403,'TRANSACTION_PIN_REQUIRED');
}
