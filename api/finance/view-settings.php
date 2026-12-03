<?php
function defaultViewSettings(): array {
 return ['money_privacy'=>['expense'=>false,'income'=>false],'report_visibility'=>['trend'=>false,'report-calendar'=>false,'expense-allocation'=>false,'income-allocation'=>false,'category-budget-report'=>false],'hide_money'=>false];
}
function normalizeViewSettings($value): array {
 $result=defaultViewSettings();if(!is_array($value))return $result;
 foreach($result as $section=>$defaults){
  if(is_array($defaults)){foreach($defaults as $key=>$default)if(isset($value[$section][$key])&&is_bool($value[$section][$key]))$result[$section][$key]=$value[$section][$key];}
  elseif(isset($value[$section])&&is_bool($value[$section]))$result[$section]=$value[$section];
 }
 return $result;
}
function mergeViewSettings(array $current,$patch): array {
 $schema=defaultViewSettings();if(!is_array($patch)||!$patch)fail('Cài đặt xem không hợp lệ.');
 foreach($patch as $section=>$value){
  if(!array_key_exists($section,$schema))fail('Cài đặt xem không hợp lệ.');
  if(is_array($schema[$section])){
   if(!is_array($value))fail('Cài đặt xem không hợp lệ.');
   foreach($value as $key=>$enabled){if(!array_key_exists($key,$schema[$section])||!is_bool($enabled))fail('Cài đặt xem không hợp lệ.');$current[$section][$key]=$enabled;}
  }else{if(!is_bool($value))fail('Cài đặt xem không hợp lệ.');$current[$section]=$value;}
 }
 return $current;
}
function publicViewSettings(array $user): ?array {
 if(!isset($user['view_settings']))return null;
 return normalizeViewSettings(json_decode($user['view_settings'],true));
}
