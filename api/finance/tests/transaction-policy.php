<?php
require_once __DIR__.'/../transaction-policy.php';
class PolicyFailure extends RuntimeException {public $kind;function __construct($kind){$this->kind=$kind;}}
function fail(string $message,int $status=422,string $code=''): void {throw new PolicyFailure($code);}
function check($condition,$message){if(!$condition)throw new RuntimeException($message);}
function rejects($code,$callback){try{$callback();}catch(PolicyFailure $error){check($error->kind===$code,'Unexpected failure code');return;}throw new RuntimeException('Expected rejection: '.$code);}
$now=1800000000;$row=['id'=>3,'created_at_epoch'=>$now-3599];$u=['id'=>17,'password_hash'=>'account-hash','app_pin_hash'=>null];$request='test-request-000001';
assertTransactionEditable($u,$row,'',null,$now);
$row['created_at_epoch']=$now-3600;
rejects('APP_PIN_NOT_SET',function()use($u,$row,$request,$now){assertTransactionEditable($u,$row,$request,null,$now);});
$u['app_pin_hash']='pin-hash';
rejects('TRANSACTION_PIN_REQUIRED',function()use($u,$row,$request,$now){assertTransactionEditable($u,$row,$request,null,$now);});
$token=transactionEditToken($u,$row,$request);assertTransactionEditable($u,$row,$request,$token,$now);
rejects('TRANSACTION_PIN_REQUIRED',function()use($u,$row,$request,$token,$now){assertTransactionEditable($u,$row,$request.'x',$token,$now);});
$other=$row;$other['id']=4;
rejects('TRANSACTION_PIN_REQUIRED',function()use($u,$other,$request,$token,$now){assertTransactionEditable($u,$other,$request,$token,$now);});
$changed=$u;$changed['app_pin_hash']='new-pin-hash';
rejects('TRANSACTION_PIN_REQUIRED',function()use($changed,$row,$request,$token,$now){assertTransactionEditable($changed,$row,$request,$token,$now);});
$changed=$u;$changed['id']=18;
rejects('TRANSACTION_PIN_REQUIRED',function()use($changed,$row,$request,$token,$now){assertTransactionEditable($changed,$row,$request,$token,$now);});
$row['created_at_epoch']=$now-15*86400;$token=transactionEditToken($u,$row,$request);
assertTransactionEditable($u,$row,$request,$token,$now);
rejects('TRANSACTION_EDIT_EXPIRED',function()use($u,$row,$request,$token,$now){assertTransactionEditable($u,$row,$request,$token,$now+1);});
$row['created_at_epoch']=null;
rejects('TRANSACTION_EDIT_EXPIRED',function()use($u,$row,$request,$now){assertTransactionEditable($u,$row,$request,null,$now);});
echo "PASS: under 1h, exact 1h/15d, expired transactions, missing PIN, operation-bound proof and invalidated credentials.\n";
