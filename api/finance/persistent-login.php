<?php
const LOGIN_COOKIE='SO_THU_CHI_LOGIN';
function loginCookieOptions(int $expires): array {
 $path=rtrim(dirname(dirname(dirname($_SERVER['SCRIPT_NAME']??'/api/finance/index.php'))),'/').'/';
 return ['expires'=>$expires,'path'=>$path,'secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Lax'];
}
function readLoginCookie(): ?array {
 $cookie=$_COOKIE[LOGIN_COOKIE]??'';
 if(!is_string($cookie)||!preg_match('/^([a-f0-9]{32})\.([a-f0-9]{64})$/D',$cookie,$parts))return null;
 return [$parts[1],$parts[2]];
}
function setLoginCookie(string $selector,string $validator): void {
 // Browsers cap persistent cookies. Renew on use; the database token has no expiry.
 setcookie(LOGIN_COOKIE,$selector.'.'.$validator,loginCookieOptions(time()+400*86400));
 $_COOKIE[LOGIN_COOKIE]=$selector.'.'.$validator;
}
function revokeRememberedLogin(): void {
 $cookie=readLoginCookie();
 if($cookie)run('DELETE FROM ct_login_tokens WHERE selector=?',[$cookie[0]]);
 $sessionSelector=$_SESSION['login_selector']??null;
 if(is_string($sessionSelector)&&preg_match('/^[a-f0-9]{32}$/D',$sessionSelector)&&(!$cookie||$sessionSelector!==$cookie[0]))run('DELETE FROM ct_login_tokens WHERE selector=?',[$sessionSelector]);
 unset($_SESSION['login_selector']);
 setcookie(LOGIN_COOKIE,'',loginCookieOptions(time()-3600));unset($_COOKIE[LOGIN_COOKIE]);
}
function issueRememberedLogin(array $user): void {
 revokeRememberedLogin();$selector=bin2hex(random_bytes(16));$validator=bin2hex(random_bytes(32));
 run('INSERT INTO ct_login_tokens(selector,validator_hash,user_id,session_version) VALUES(?,?,?,?)',[$selector,hash('sha256',$validator),$user['id'],$user['session_version']]);
 setLoginCookie($selector,$validator);
 $_SESSION['login_selector']=$selector;
}
function rememberedLoginUser(): ?array {
 $cookie=readLoginCookie();if(!$cookie)return null;
 $token=run('SELECT * FROM ct_login_tokens WHERE selector=?',[$cookie[0]])->fetch();
 if(!$token||!hash_equals($token['validator_hash'],hash('sha256',$cookie[1]))){setcookie(LOGIN_COOKIE,'',loginCookieOptions(time()-3600));unset($_COOKIE[LOGIN_COOKIE]);return null;}
 $user=run('SELECT * FROM ct_users WHERE id=?',[$token['user_id']])->fetch();
 if(!$user||(int)$token['session_version']!==(int)$user['session_version']){revokeRememberedLogin();return null;}
 return $user;
}
function refreshRememberedLogin(array $user): void {
 $cookie=readLoginCookie();
 if($cookie&&($_SESSION['login_selector']??'')===$cookie[0]){setLoginCookie($cookie[0],$cookie[1]);return;}
 // Upgrade an existing PHP login once, preserving the signed-in account.
 issueRememberedLogin($user);
}
