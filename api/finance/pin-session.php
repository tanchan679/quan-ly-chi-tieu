<?php
function pinSessionSignature(array $user,string $nonce): string {
 $key=hash('sha256',$user['password_hash'].'|'.($user['app_pin_hash']??''));
 return hash_hmac('sha256','app-session|'.$user['id'].'|'.$user['session_version'].'|'.$nonce,$key);
}
function validPinSession(array $user,$token): bool {
 if(empty($user['app_pin_hash'])||!is_string($token)||!preg_match('/^([a-f0-9]{32})\.([a-f0-9]{64})$/D',$token,$parts))return false;
 return hash_equals(pinSessionSignature($user,$parts[1]),$parts[2]);
}
function issuePinSession(array $user): string {
 $nonce=bin2hex(random_bytes(16));return $nonce.'.'.pinSessionSignature($user,$nonce);
}
