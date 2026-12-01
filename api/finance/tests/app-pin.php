<?php
// Isolated contract tests for the PIN handlers, without a live MySQL connection.
require_once __DIR__.'/../auth.php';
class TestResponse extends RuntimeException {
 public $payload; public $status;
 function __construct($payload,$status){$this->payload=$payload;$this->status=$status;}
}
class TestDatabase {
 public $transaction=false;
 function beginTransaction(){$this->transaction=true;}
 function commit(){$this->transaction=false;}
 function rollBack(){$this->transaction=false;}
 function inTransaction(){return $this->transaction;}
}
class TestStatement {
 private $value;
 function __construct($value){$this->value=$value;}
 function fetch(){return $this->value;}
 function fetchColumn(){return $this->value;}
}
$db=new TestDatabase();
$user=['id'=>17,'phone'=>'test-only','display_name'=>'PIN test','password_hash'=>password_hash('Account-password-123',PASSWORD_DEFAULT),'session_version'=>1,'app_pin_hash'=>null,'app_pin_eye'=>0];
function run(string $sql,array $args=[]): TestStatement {
 global $user,$testTransaction;
 if(strpos($sql,'SELECT *,UNIX_TIMESTAMP(created_at) created_at_epoch FROM ct_transactions')===0)return new TestStatement(($testTransaction['id']??0)===$args[0]&&$args[1]===$user['id']?$testTransaction:false);
 if(strpos($sql,'SELECT * FROM ct_users')===0)return new TestStatement($user);
 if(strpos($sql,'SELECT hits AS attempts')===0)return new TestStatement(false);
 if(strpos($sql,'DELETE FROM ct_auth_attempts WHERE bucket IN')===0)return new TestStatement(true);
 if(strpos($sql,'SELECT hits')===0)return new TestStatement(1);
 if(strpos($sql,'SELECT id FROM ct_legacy_owner')===0)return new TestStatement(false);
 if(strpos($sql,'INSERT INTO ct_auth_attempts')===0)return new TestStatement(true);
 if(strpos($sql,'UPDATE ct_users SET app_pin_hash=NULL')===0){$user['app_pin_hash']=null;$user['app_pin_eye']=0;return new TestStatement(true);}
 if(strpos($sql,'UPDATE ct_users SET app_pin_hash')===0){$user['app_pin_hash']=$args[0];$user['app_pin_eye']=$args[1];return new TestStatement(true);}
 throw new RuntimeException('Unexpected query in PIN test');
}
function out($data,int $status=200): void {throw new TestResponse($data,$status);}
function fail(string $message,int $status=422,string $code=''): void {global $db;if($db->inTransaction())$db->rollBack();throw new TestResponse(['error'=>$message,'code'=>$code],$status);}
function callPIN($resource,$method,$body=[]){try{handleAuth($resource,$method,$body);}catch(TestResponse $response){return $response;}throw new RuntimeException('No response');}
function checkPIN($condition,$message){if(!$condition)throw new RuntimeException($message);}
$_SESSION=['user_id'=>17,'version'=>1,'last_seen'=>time(),'csrf'=>'test-csrf'];
$_SERVER['HTTP_X_CSRF_TOKEN']='test-csrf';$_SERVER['HTTP_X_ACCOUNT_ID']='17';
$save=['new_pin'=>'012345','require_eye'=>true];
checkPIN(callPIN('auth_app_pin','PUT',$save)->status===403,'Direct write must require account verification');
checkPIN(callPIN('auth_app_pin_account','POST',['password'=>'wrong'])->status===422,'Wrong account password must fail');
function authorizePIN(){return callPIN('auth_app_pin_account','POST',['password'=>'Account-password-123'])->payload['authorization'];}
$token=authorizePIN();$save['authorization']=$token;
$invalid=$save;$invalid['new_pin']='12345';checkPIN(callPIN('auth_app_pin','PUT',$invalid)->status===422,'Five digits must fail');
$invalid['new_pin']='12345a';checkPIN(callPIN('auth_app_pin','PUT',$invalid)->status===422,'Non-digits must fail');
$invalid=$save;$invalid['authorization']='forged';checkPIN(callPIN('auth_app_pin','PUT',$invalid)->status===403,'Forged authorization must fail');
$response=callPIN('auth_app_pin','PUT',$save);checkPIN($response->status===200&&$response->payload['user']['app_pin_eye'],'Initial setup must save');
checkPIN(password_verify('012345',$user['app_pin_hash']),'Leading zero must be preserved in hashed PIN');
checkPIN(!isset($response->payload['user']['app_pin_hash']),'Public response must not expose hash');
checkPIN(callPIN('auth_app_pin','PUT',$save)->status===200,'Account grant permits subsequent settings changes until expiry');
checkPIN(callPIN('auth_app_pin_verify','POST',['current_pin'=>'999999'])->status===422,'Wrong reveal PIN must fail');
checkPIN(callPIN('auth_app_pin_verify','POST',['current_pin'=>'012345'])->payload['verified'],'Correct reveal PIN must pass');
$save['authorization']=authorizePIN();$_SESSION['app_pin_authorization']['expires']=time()-1;
checkPIN(callPIN('auth_app_pin','PUT',$save)->status===403,'Expired authorization must fail');
$save['authorization']=authorizePIN();$save['new_pin']='654321';$save['require_eye']=false;
checkPIN(callPIN('auth_app_pin','PUT',$save)->status===200,'Account verification must permit resetting a forgotten PIN');
checkPIN(password_verify('654321',$user['app_pin_hash'])&&!$user['app_pin_eye'],'PIN and toggle must update together');
$save['authorization']=authorizePIN();$user['password_hash']=password_hash('Changed-password-123',PASSWORD_DEFAULT);
checkPIN(callPIN('auth_app_pin','PUT',$save)->status===403,'Account password change must invalidate authorization');
echo "PASS: account password verification, single-use/expired/forged authorization, PIN reset, six-digit validation and reveal verification.\n";

function positiveID($value): int {if(!is_numeric($value)||(int)$value<1)fail('ID không hợp lệ.');return (int)$value;}
$testTransaction=['id'=>31,'created_at_epoch'=>time()-3700];
$response=callPIN('auth_app_pin_verify','POST',['current_pin'=>'654321','transaction_id'=>31,'request_id'=>'edit-request-000001']);
checkPIN($response->status===200&&!empty($response->payload['edit_authorization']),'Verification must issue a transaction-scoped edit grant');
assertTransactionEditable($user,$testTransaction,'edit-request-000001',$response->payload['edit_authorization']);
$pinSession=$response->payload['session_authorization'];
checkPIN(callPIN('auth_app_pin_verify','POST',['session_authorization'=>$pinSession,'purpose'=>'budget-settings'])->status===422,'Budget verification must require the actual PIN even with a remembered session');
$budgetVerified=callPIN('auth_app_pin_verify','POST',['current_pin'=>'654321','purpose'=>'budget-settings']);
checkPIN($budgetVerified->status===200&&!empty($budgetVerified->payload['budget_authorization']),'Entering PIN must issue a fresh budget grant');

$cached=callPIN('auth_app_pin_verify','POST',['session_authorization'=>$pinSession,'transaction_id'=>31,'request_id'=>'edit-request-cached']);
checkPIN($cached->status===200&&!empty($cached->payload['edit_authorization']),'A remembered app PIN session must issue edit grants without reentering PIN');
$oldHash=$user['app_pin_hash'];$user['app_pin_hash']=password_hash('111111',PASSWORD_DEFAULT);
$invalidSession=callPIN('auth_app_pin_verify','POST',['session_authorization'=>$pinSession]);
checkPIN($invalidSession->status===403&&$invalidSession->payload['code']==='APP_PIN_SESSION_EXPIRED','Changing the PIN must invalidate remembered app unlock');
$user['app_pin_hash']=$oldHash;

$testTransaction['created_at_epoch']=time()-5*86400-1;
checkPIN(callPIN('auth_app_pin_verify','POST',['current_pin'=>'654321','transaction_id'=>31,'request_id'=>'edit-request-000002'])->status===403,'Expired transaction must not receive an edit grant');
checkPIN(callPIN('auth_app_pin_verify','POST',['current_pin'=>'654321','transaction_id'=>32,'request_id'=>'edit-request-000003'])->status===404,'Other or missing transaction must not receive an edit grant');
echo "PASS: PIN handler issues scoped edit authorization and denies expired/missing transactions.\n";

$previousSession=issuePinSession($user);unset($_SESSION['app_pin_authorization']);
checkPIN(callPIN('auth_app_pin_delete','POST',['authorization'=>'fake'])->status===403,'Deleting PIN requires verified account password');
$_SESSION['app_pin_authorization']=['token'=>'delete-grant','user_id'=>(int)$user['id'],'password_hash'=>$user['password_hash'],'expires'=>time()+300];
$deleted=callPIN('auth_app_pin_delete','POST',['authorization'=>'delete-grant']);
checkPIN($deleted->status===200&&!$deleted->payload['user']['app_pin_set']&&!$deleted->payload['user']['app_pin_eye'],'Delete clears PIN and eye protection');
checkPIN(!validPinSession($user,$previousSession),'Previously issued PIN/Face ID grants must fail after deletion');
checkPIN(!isset($_SESSION['app_pin_authorization'])&&!isset($_SESSION['budget_authorization']),'Deleting PIN clears sensitive authorizations');
echo "PASS: PIN deletion requires account verification and revokes PIN protection and old session grants.\n";
