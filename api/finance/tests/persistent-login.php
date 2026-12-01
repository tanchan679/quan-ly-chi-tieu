<?php
require __DIR__.'/../auth.php';
class LoginStatement {private $value;function __construct($value){$this->value=$value;}function fetch(){return $this->value;}}
$tokens=[];$user=['id'=>22,'session_version'=>1,'password_hash'=>'test-hash'];
function run(string $sql,array $args=[]): LoginStatement {
 global $tokens,$user;
 if(strpos($sql,'INSERT INTO ct_login_tokens')===0){$tokens[$args[0]]=['selector'=>$args[0],'validator_hash'=>$args[1],'user_id'=>$args[2],'session_version'=>$args[3]];return new LoginStatement(true);}
 if(strpos($sql,'DELETE FROM ct_login_tokens WHERE selector')===0){unset($tokens[$args[0]]);return new LoginStatement(true);}
 if(strpos($sql,'SELECT * FROM ct_login_tokens WHERE selector')===0)return new LoginStatement($tokens[$args[0]]??false);
 if(strpos($sql,'SELECT * FROM ct_users WHERE id')===0)return new LoginStatement($args[0]===$user['id']?$user:false);
 throw new RuntimeException('Unexpected persistent-login test query');
}
function checkLogin($condition,$message){if(!$condition)throw new RuntimeException($message);}
$_SERVER['SCRIPT_NAME']='/quan-ly-chi-tieu/api/finance/index.php';$_SERVER['HTTPS']='on';
startAuth();loginSession($user);$firstCookie=$_COOKIE[LOGIN_COOKIE];$parts=readLoginCookie();
checkLogin(count($tokens)===1,'Successful login must issue a durable token');
checkLogin($tokens[$parts[0]]['validator_hash']!==$parts[1],'Only a hash of the validator is stored');
$_SESSION=[];
checkLogin(currentUser()['id']===22,'Browser restart/PHP session cleanup must restore the user from the persistent cookie');
checkLogin($_SESSION['login_selector']===$parts[0],'Restored PHP session must bind to the remembered token');
$_SESSION['last_seen']=time()-5*365*86400;
checkLogin(currentUser()['id']===22,'Idle duration must not expire the login');
refreshRememberedLogin($user);checkLogin($_COOKIE[LOGIN_COOKIE]===$firstCookie&&count($tokens)===1,'Renew cookie without creating endless tokens');
revokeRememberedLogin();$_SESSION=[];checkLogin(currentUser()===null&&count($tokens)===0,'Logout revokes the durable token');
$_COOKIE[LOGIN_COOKIE]=$firstCookie;checkLogin(rememberedLoginUser()===null,'A replayed token after logout must fail');
loginSession($user);$cookie=$_COOKIE[LOGIN_COOKIE];$_SESSION=[];unset($_COOKIE[LOGIN_COOKIE]);
checkLogin(currentUser()===null,'Clearing all cookies must prevent restoring login');
$_COOKIE[LOGIN_COOKIE]=$cookie;$user['session_version']++;
checkLogin(rememberedLoginUser()===null,'Changing account password invalidates prior devices');
$user['session_version']=1;loginSession($user);$cookie=$_COOKIE[LOGIN_COOKIE];$parts=readLoginCookie();
$_COOKIE[LOGIN_COOKIE]=$parts[0].'.'.str_repeat('0',64);
checkLogin(rememberedLoginUser()===null,'A forged validator cannot restore a user');
checkLogin(loginCookieOptions(time()+100)['httponly']&&loginCookieOptions(time()+100)['secure'],'Cookies must remain HttpOnly and Secure over HTTPS');
session_write_close();echo "PASS: persistent login survives PHP cleanup and idle time; logout, cleared cookies, password changes and forged tokens cannot restore it.\n";
