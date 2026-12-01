<?php
require __DIR__.'/../auth.php';require __DIR__.'/../faceid.php';
class FaceResponse extends RuntimeException {public $payload;public $status;function __construct($payload,$status){$this->payload=$payload;$this->status=$status;}}
class FaceStatement {private $value;function __construct($value){$this->value=$value;}function fetch(){return $this->value;}function fetchAll(){return $this->value;}}
class FaceDatabase {private $active=false;function beginTransaction(){$this->active=true;}function commit(){$this->active=false;}function rollBack(){$this->active=false;}function inTransaction(){return $this->active;}}
$db=new FaceDatabase();$credentials=[];
$user=['id'=>7,'phone'=>'test','display_name'=>'Face test','password_hash'=>password_hash('password-test',PASSWORD_DEFAULT),'app_pin_hash'=>password_hash('123456',PASSWORD_DEFAULT),'session_version'=>1];
function run(string $sql,array $args=[]): FaceStatement {
 global $credentials,$user;
 if(strpos($sql,'SELECT credential_id FROM ct_webauthn_credentials')===0)return new FaceStatement(array_values(array_map(fn($c)=>['credential_id'=>$c['credential_id']],array_filter($credentials,fn($c)=>$c['user_id']===$args[0]&&$c['rp_id']===$args[1]&&$c['pin_binding']===$args[2]))));
 if(strpos($sql,'SELECT user_id FROM ct_webauthn_credentials')===0)return new FaceStatement(isset($credentials[$args[0]])?['user_id'=>$credentials[$args[0]]['user_id']]:false);
 if(strpos($sql,'INSERT INTO ct_webauthn_credentials')===0){$credentials[$args[0]]=array_combine(['credential_hash','credential_id','user_id','rp_id','origin','public_key','sign_count','pin_binding'],$args);return new FaceStatement(true);}
 if(strpos($sql,'SELECT * FROM ct_webauthn_credentials')===0){$c=$credentials[$args[0]]??null;return new FaceStatement($c&&$c['user_id']===$args[1]?$c:false);}
 if(strpos($sql,'SELECT *,UNIX_TIMESTAMP(created_at) created_at_epoch FROM ct_transactions')===0)return new FaceStatement($args[0]===31&&$args[1]===$user['id']?['id'=>31,'created_at_epoch'=>time()-180]:false);
 if(strpos($sql,'SELECT * FROM ct_users')===0)return new FaceStatement($user);
 if(strpos($sql,'UPDATE ct_webauthn_credentials')===0){$credentials[$args[1]]['sign_count']=$args[0];return new FaceStatement(true);}
 if(strpos($sql,'DELETE FROM ct_webauthn_credentials')===0){if(($credentials[$args[0]]['user_id']??null)===$args[1])unset($credentials[$args[0]]);return new FaceStatement(true);}
 if(strpos($sql,'SELECT hits AS attempts')===0)return new FaceStatement(false);
 if(strpos($sql,'DELETE FROM ct_auth_attempts')===0)return new FaceStatement(true);
 throw new RuntimeException('Unexpected Face ID test query: '.$sql);
}
function out($payload,int $status=200): void {throw new FaceResponse($payload,$status);}
function fail(string $message,int $status=422,string $code=''): void {global $db;if($db->inTransaction())$db->rollBack();throw new FaceResponse(['error'=>$message,'code'=>$code],$status);}
function faceCall($resource,$body=[],$who=null){global $user;try{handleFaceID($resource,$who??$user,$body);}catch(FaceResponse $response){$response->payload=json_decode(json_encode($response->payload),true);return $response;}throw new RuntimeException('Missing response');}
function checkFace($condition,$message){if(!$condition)throw new RuntimeException($message);}
function cborHeader($type,$n){return chr(($type<<5)|($n<24?$n:($n<256?24:25))).($n<24?'':($n<256?chr($n):pack('n',$n)));}
function cborInt($value){return cborHeader($value>=0?0:1,$value>=0?$value:-1-$value);}
function cborBytes($value){return cborHeader(2,strlen($value)).$value;}
function cborText($value){return cborHeader(3,strlen($value)).$value;}
$_SERVER['HTTPS']='on';$_SERVER['HTTP_HOST']='example.test';putenv('CHI_TIEU_WEBAUTHN_ORIGIN');
$_SESSION=['app_pin_authorization'=>['token'=>'account-token','user_id'=>7,'password_hash'=>$user['password_hash'],'expires'=>time()+300]];
checkFace(faceCall('auth_faceid_register_options',[])->status===403,'Account password verification is required to enroll');
$options=faceCall('auth_faceid_register_options',['authorization'=>'account-token']);checkFace($options->status===200,'Enrollment options');
checkFace($options->payload['publicKey']['authenticatorSelection']['authenticatorAttachment']==='platform','Use built-in authenticator');
checkFace($options->payload['publicKey']['authenticatorSelection']['userVerification']==='required','Require user verification');
$challenge=$options->payload['publicKey']['challenge'];$rpHash=hash('sha256','example.test',true);$rawID=random_bytes(32);
$key=openssl_pkey_new(['private_key_type'=>OPENSSL_KEYTYPE_EC,'curve_name'=>'prime256v1']);$details=openssl_pkey_get_details($key);
$cose=cborHeader(5,5).cborInt(1).cborInt(2).cborInt(3).cborInt(-7).cborInt(-1).cborInt(1).cborInt(-2).cborBytes($details['ec']['x']).cborInt(-3).cborBytes($details['ec']['y']);
$authData=$rpHash.chr(0x45).pack('N',0).str_repeat("\0",16).pack('n',strlen($rawID)).$rawID.$cose;
$attestation=cborHeader(5,3).cborText('fmt').cborText('none').cborText('authData').cborBytes($authData).cborText('attStmt').cborHeader(5,0);
$client=json_encode(['type'=>'webauthn.create','challenge'=>$challenge,'origin'=>'https://example.test','crossOrigin'=>false]);
$registration=faceCall('auth_faceid_register',['authorization'=>'account-token','credential_id'=>faceidBase64($rawID),'clientDataJSON'=>faceidBase64($client),'attestationObject'=>faceidBase64($attestation)]);
checkFace($registration->status===200&&count($credentials)===1,'Valid attestation must enroll public key');
$credentialID=$registration->payload['credential_id'];
function signedAssertion($flags=5,$origin='https://example.test',$rp='example.test',$counter=1,$scope=[]){global $key,$credentialID;$options=faceCall('auth_faceid_options',array_merge(['credential_id'=>$credentialID],$scope));checkFace($options->status===200,'Assertion options');$client=json_encode(['type'=>'webauthn.get','challenge'=>$options->payload['publicKey']['challenge'],'origin'=>$origin,'crossOrigin'=>false]);$data=hash('sha256',$rp,true).chr($flags).pack('N',$counter);openssl_sign($data.hash('sha256',$client,true),$signature,$key,OPENSSL_ALGO_SHA256);return ['credential_id'=>$credentialID,'clientDataJSON'=>faceidBase64($client),'authenticatorData'=>faceidBase64($data),'signature'=>faceidBase64($signature)];}
$assertion=signedAssertion();$verified=faceCall('auth_faceid_verify',$assertion);checkFace($verified->status===200&&validPinSession($user,$verified->payload['session_authorization']),'Verified assertion grants exactly an app PIN session');
checkFace(faceCall('auth_faceid_verify',$assertion)->status===403,'Challenge must not be replayable');
$assertion=signedAssertion(1);checkFace(faceCall('auth_faceid_verify',$assertion)->status===422,'No UV flag must fail');
$assertion=signedAssertion(5,'https://evil.example.test');checkFace(faceCall('auth_faceid_verify',$assertion)->status===403,'Exact origin required');
$assertion=signedAssertion(5,'https://example.test','evil.test');checkFace(faceCall('auth_faceid_verify',$assertion)->status===422,'Wrong RP hash must fail');
$assertion=signedAssertion(5,'https://example.test','example.test',2);$assertion['signature']=faceidBase64('invalid-signature');checkFace(faceCall('auth_faceid_verify',$assertion)->status===422,'Forged signature must fail');
$assertion=signedAssertion(5,'https://example.test','example.test',1);checkFace(faceCall('auth_faceid_verify',$assertion)->status===422,'Reused counter must fail');
$assertion=signedAssertion(5,'https://example.test','example.test',2);$_SESSION['faceid_challenge']['expires']=time()-1;checkFace(faceCall('auth_faceid_verify',$assertion)->status===403,'Expired challenge must fail');
$other=$user;$other['id']=8;checkFace(faceCall('auth_faceid_options',['credential_id'=>$credentialID],$other)->status===404,'Other account cannot use enrollment');
$changed=$user;$changed['app_pin_hash']='changed';checkFace(faceCall('auth_faceid_options',['credential_id'=>$credentialID],$changed)->status===404,'Changed PIN invalidates enrollment');
function positiveID($value): int {if(!is_numeric($value)||(int)$value<1)fail('ID không hợp lệ.');return (int)$value;}
$budgetAssertion=signedAssertion(5,'https://example.test','example.test',2,['purpose'=>'budget-settings']);
$budgetGrant=faceCall('auth_faceid_verify',$budgetAssertion);checkFace(!empty($budgetGrant->payload['budget_authorization']),'Fresh biometric assertion must grant scoped budget authorization');
$tampered=signedAssertion(5,'https://example.test','example.test',3);$tampered['purpose']='budget-settings';
checkFace(!isset(faceCall('auth_faceid_verify',$tampered)->payload['budget_authorization']),'Scope cannot be added only at the verification step');
$editAssertion=signedAssertion(5,'https://example.test','example.test',4,['transaction_id'=>31,'request_id'=>'face-edit-request-001']);
checkFace(!empty(faceCall('auth_faceid_verify',$editAssertion)->payload['edit_authorization']),'Biometric transaction verification must grant the matching edit proof');
checkFace(faceCall('auth_faceid_remove',['authorization'=>'account-token','credential_id'=>$credentialID])->status===200&&count($credentials)===0,'Removing enrollment revokes its public key');
$_SERVER['HTTPS']='off';checkFace(faceCall('auth_faceid_options',['credential_id'=>$credentialID])->status===422,'HTTPS required');
function libraryFailure($path,$version=PHP_VERSION_ID){try{faceidLibrary('example.test',$path,$version);}catch(FaceResponse $response){return $response;}throw new RuntimeException('Expected library failure');}
checkFace(libraryFailure('/missing-faceid-autoload.php')->payload['code']==='FACEID_SERVER_LIBRARY','Missing deployment dependency must return structured JSON error');
checkFace(libraryFailure(__DIR__.'/../vendor/autoload.php',70433)->payload['code']==='FACEID_SERVER_PHP','Old PHP must be rejected before Composer can print a warning');
$noisy=tempnam(sys_get_temp_dir(),'faceid-noisy-');file_put_contents($noisy,'<?php echo "Composer platform warning";throw new RuntimeException("test platform mismatch");');
ob_start();try{$failure=libraryFailure($noisy);$output=ob_get_contents();}finally{ob_end_clean();unlink($noisy);}
checkFace($failure->status===503&&$output==='','Third-party loader output must not corrupt JSON');
checkFace(json_decode(json_encode(['error'=>$failure->payload['error'],'code'=>$failure->payload['code']]),true)!==null,'Failure response stays valid JSON');
echo "PASS: real ES256 registration/assertion, app-session grant, replay/origin/RP/UV/signature/counter/expiry/account isolation and revocation.\n";
