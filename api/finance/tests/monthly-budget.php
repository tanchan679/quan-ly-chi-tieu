<?php
require __DIR__.'/../auth.php';
class BudgetResponse extends RuntimeException {public $payload;public $status;function __construct($payload,$status){$this->payload=$payload;$this->status=$status;}}
class BudgetStatement {private $value;function __construct($value){$this->value=$value;}function fetch(){return $this->value;}function fetchColumn(){return $this->value;}}
$user=['id'=>44,'session_version'=>1,'phone'=>'test','display_name'=>'TEST Budget','monthly_budget'=>null];$writes=0;
function run(string $sql,array $args=[]): BudgetStatement {
 global $user,$writes;
 if(strpos($sql,'SELECT * FROM ct_users')===0)return new BudgetStatement($user);
 if(strpos($sql,'SELECT id FROM ct_categories')===0)return new BudgetStatement(in_array($args[0],[1,2],true)&&$args[1]===$user['id']&&$args[2]==='expense'?['id'=>$args[0]]:false);
 if(strpos($sql,'UPDATE ct_users SET monthly_budget=?,category_budgets=')===0){if($args[2]!==$user['id'])throw new RuntimeException('Incorrect owner');$writes++;$user['monthly_budget']=$args[0];$user['category_budgets']=$args[1];return new BudgetStatement(true);}
 if(strpos($sql,'SELECT id FROM ct_legacy_owner')===0)return new BudgetStatement(false);
 if(strpos($sql,'UPDATE ct_users SET monthly_budget')===0){if($args[1]!==$user['id'])throw new RuntimeException('Incorrect owner');$writes++;$user['monthly_budget']=$args[0];return new BudgetStatement(true);}
 throw new RuntimeException('Unexpected budget test query');
}
function out($data,int $status=200): void {throw new BudgetResponse($data,$status);}
function fail(string $message,int $status=422,string $code=''): void {throw new BudgetResponse(['error'=>$message,'code'=>$code],$status);}
function budgetCall($method,$body){try{handleAuth('auth_budget',$method,$body);}catch(BudgetResponse $response){return $response;}throw new RuntimeException('Expected response');}
function checkBudget($condition,$message){if(!$condition)throw new RuntimeException($message);}
$_SESSION=['user_id'=>44,'version'=>1,'last_seen'=>time(),'csrf'=>'csrf'];$_SERVER['HTTP_X_CSRF_TOKEN']='csrf';$_SERVER['HTTP_X_ACCOUNT_ID']='44';
foreach(['0','-1','abc','1,000','1000000000000','1.234',true,[],1] as $invalid)checkBudget(budgetCall('PUT',['monthly_budget'=>$invalid])->status===422,'Invalid amount must fail');
checkBudget($writes===0,'Invalid budgets must not be saved');
$response=budgetCall('PUT',['monthly_budget'=>'5000000']);checkBudget($response->status===200&&$response->payload['user']['monthly_budget']==='5000000.00','Positive budget must persist and be returned');
checkBudget(budgetCall('PUT',['monthly_budget'=>'0.01'])->status===200,'Small decimal limit must work');
checkBudget(budgetCall('PUT',['monthly_budget'=>'999999999999.99'])->status===200,'Maximum supported budget must work');
checkBudget(budgetCall('PUT',['monthly_budget'=>null])->payload['user']['monthly_budget']===null,'Disable must clear the budget');
checkBudget(budgetCall('PUT',[])->status===422,'Missing amount must be rejected');
$allocated=budgetCall('PUT',['monthly_budget'=>'100','category_budgets'=>['1'=>'30.00','2'=>'70.00']]);
checkBudget($allocated->status===200&&$allocated->payload['user']['category_budgets']->{'1'}==='30.00','Category allocations must persist');
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','category_budgets'=>['1'=>'30','2'=>'60']])->status===422,'Wrong allocation total must fail');
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','category_budgets'=>['999'=>'100']])->status===422,'Other or income category must fail');
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','category_budgets'=>['1'=>'-1','2'=>'101']])->status===422,'Negative category budget must fail');
checkBudget(budgetCall('PUT',['monthly_budget'=>null,'category_budgets'=>['1'=>'30','2'=>'70']])->status===200,'Disabling must preserve allocation ratios');
$user['app_pin_hash']=password_hash('123456',PASSWORD_DEFAULT);$user['password_hash']='account-hash';
checkBudget(budgetCall('PUT',['monthly_budget'=>'100'])->status===403,'Configured PIN must protect saving a budget');
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','session_authorization'=>issuePinSession($user)])->status===403,'General remembered app session must not authorize budget settings');
$_SESSION['budget_authorization']=['token'=>'fresh-grant','user_id'=>44,'password_hash'=>$user['password_hash'],'pin_hash'=>$user['app_pin_hash'],'expires'=>time()+300];
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','budget_authorization'=>'wrong'])->status===403,'Forged grant must fail');
checkBudget(budgetCall('PUT',['monthly_budget'=>'100','budget_authorization'=>'fresh-grant'])->status===200,'Fresh scoped authorization must permit saving');
checkBudget(budgetCall('PUT',['monthly_budget'=>'200','budget_authorization'=>'fresh-grant'])->status===200,'Budget editor grant supports consecutive autosaves');
$_SESSION['budget_authorization']=['token'=>'expired','user_id'=>44,'password_hash'=>$user['password_hash'],'pin_hash'=>$user['app_pin_hash'],'expires'=>time()-1];
checkBudget(budgetCall('PUT',['monthly_budget'=>'200','budget_authorization'=>'expired'])->status===403,'Expired grant must fail');

checkBudget(budgetCall('POST',['monthly_budget'=>'100'])->status===405,'Unsupported method must fail');
$before=$writes;$_SERVER['HTTP_X_CSRF_TOKEN']='invalid';checkBudget(budgetCall('PUT',['monthly_budget'=>'100'])->status===403,'CSRF must be enforced');
$_SERVER['HTTP_X_CSRF_TOKEN']='csrf';$_SERVER['HTTP_X_ACCOUNT_ID']='45';checkBudget(budgetCall('PUT',['monthly_budget'=>'100'])->status===409,'Cross-account writes must fail');
$_SERVER['HTTP_X_ACCOUNT_ID']='44';$_SESSION['user_id']=null;checkBudget(budgetCall('PUT',['monthly_budget'=>'100'])->status===401,'Anonymous writes must fail');checkBudget($writes===$before,'Rejected requests must not mutate budget');
echo "PASS: budget save/disable, decimal boundaries, invalid inputs, methods, CSRF and account isolation.\n";
