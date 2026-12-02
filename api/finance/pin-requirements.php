<?php
function appPinRequirements(array $user): array {
 $defaults=['edit'=>true,'budget'=>true,'view'=>true,'categories'=>false];
 $saved=json_decode($user['app_pin_requirements']??'null',true);
 $result=[];foreach($defaults as $key=>$default)$result[$key]=!empty($user['app_pin_hash'])&&(is_array($saved)&&array_key_exists($key,$saved)?$saved[$key]===true:$default);
 return $result;
}
function appPinRequired(array $user,string $feature): bool {return appPinRequirements($user)[$feature]??false;}
