<?php
require __DIR__.'/../api/finance/transaction-policy.php';
function fail(string $message,int $status=422,string $code=''): void {throw new RuntimeException($code);}
$now=2000000;$user=['id'=>1,'password_hash'=>'test','app_pin_hash'=>null,'app_pin_requirements'=>'{"edit":false}'];
function checkRule(array $user,int $age,string $expected,string $token=''): void {
 global $now;$transaction=['id'=>1,'created_at_epoch'=>$now-$age];
 try{assertTransactionEditable($user,$transaction,'request-123456',$token,$now);$actual='free';}catch(RuntimeException $e){$actual=$e->getMessage();}
 if($actual!==$expected)throw new RuntimeException("$age: $actual != $expected");
}
checkRule($user,119,'free');checkRule($user,120,'APP_PIN_NOT_SET');checkRule($user,121,'APP_PIN_NOT_SET');checkRule($user,432001,'TRANSACTION_EDIT_EXPIRED');
$user['app_pin_hash']='configured';checkRule($user,120,'free');
$user['app_pin_requirements']='{"edit":true}';checkRule($user,120,'TRANSACTION_PIN_REQUIRED');
$transaction=['id'=>1,'created_at_epoch'=>$now-120];checkRule($user,120,'free',transactionEditToken($user,$transaction,'request-123456'));
echo "7 transaction editing policy checks passed\n";
