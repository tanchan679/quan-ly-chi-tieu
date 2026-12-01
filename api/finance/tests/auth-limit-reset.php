<?php
require __DIR__.'/../auth.php';
class CounterDatabase {
 private $active=false;
 function beginTransaction(){if($this->active)throw new RuntimeException('Nested transaction');$this->active=true;}
 function commit(){$this->active=false;}
 function rollBack(){$this->active=false;}
 function inTransaction(){return $this->active;}
}
class CounterStatement {
 private $value;
 function __construct($value){$this->value=$value;}
 function fetch(){return $this->value;}
 function fetchColumn(){return $this->value;}
}
$db=new CounterDatabase();$rows=[];
function run(string $sql,array $args=[]): CounterStatement {
 global $rows;
 if(strpos($sql,'INSERT INTO ct_auth_attempts')===0){$old=$rows[$args[0]]??null;$rows[$args[0]]=['hits'=>$old&&$old['window_start']>=$args[2]?$old['hits']+1:1,'window_start'=>$old&&$old['window_start']>=$args[2]?$old['window_start']:$args[1]];return new CounterStatement(true);}
 if(strpos($sql,'SELECT hits AS attempts')===0){$row=$rows[$args[0]]??null;return new CounterStatement($row?['attempts'=>$row['hits'],'window_start'=>$row['window_start']]:false);}
 if(strpos($sql,'SELECT hits')===0)return new CounterStatement($rows[$args[0]]['hits']??0);
 if(strpos($sql,'UPDATE ct_auth_attempts SET hits=GREATEST')===0){$rows[$args[1]]['hits']=max(0,$rows[$args[1]]['hits']-$args[0]);return new CounterStatement(true);}
 if(strpos($sql,'DELETE FROM ct_auth_attempts WHERE bucket IN')===0){foreach($args as $key)unset($rows[$key]);return new CounterStatement(true);}
 throw new RuntimeException('Unexpected counter query');
}
function fail(string $message,int $status=422,string $code=''): void {throw new RuntimeException($message,$status);}
function checkCounter($condition,$message){if(!$condition)throw new RuntimeException($message);}
$_SERVER['REMOTE_ADDR']='192.0.2.10';
for($i=0;$i<4;$i++)authLimit('app-pin','17');
authLimit('app-pin','17');authLimitReset('app-pin','17'); // Correct PIN on the next attempt.
authLimit('app-pin','17');
checkCounter($rows[hash('sha256','app-pin|192.0.2.10|17')]['hits']===1,'Wrong after correct must start at one');
authLimitReset('app-pin','17');
for($i=0;$i<100;$i++){authLimit('app-pin','17');authLimitReset('app-pin','17');}
checkCounter($rows[hash('sha256','all|192.0.2.10')]['hits']===0,'Successful attempts must not accumulate to a false global lock');
for($i=0;$i<3;$i++)authLimit('app-pin','another-user');
for($i=0;$i<4;$i++)authLimit('app-pin','17');
authLimit('app-pin','17');authLimitReset('app-pin','17');
checkCounter($rows[hash('sha256','all|192.0.2.10')]['hits']===3,'Reset must preserve other users IP attempts');
checkCounter($rows[hash('sha256','app-pin|account|another-user')]['hits']===3,'Reset must preserve other accounts failures');
$limited=false;for($i=0;$i<6;$i++){try{authLimit('app-pin','17');}catch(RuntimeException $error){checkCounter($error->getCode()===429&&$i===5,'Consecutive failures must still be limited');$limited=true;}}
checkCounter($limited,'Rate protection must remain enabled');
// A reset inside a PIN verification transaction must not commit the caller's work.
$db->beginTransaction();authLimitReset('app-pin','17');checkCounter($db->inTransaction(),'Reset must preserve an outer transaction');$db->commit();
echo "PASS: correct PIN clears previous attempts, subsequent wrong PIN starts at one, repeated successes never lock, other accounts remain protected.\n";
