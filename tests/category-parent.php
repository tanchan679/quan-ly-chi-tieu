<?php
require __DIR__.'/../api/finance/category-parent.php';
function fail(string $message): void {throw new InvalidArgumentException($message);}
function positiveID($value): int {if(filter_var($value,FILTER_VALIDATE_INT)===false||(int)$value<1)fail('ID không hợp lệ.');return (int)$value;}
$categories=[
 ['id'=>1,'parent_id'=>null,'type'=>'expense'],
 ['id'=>2,'parent_id'=>1,'type'=>'expense'],
 ['id'=>3,'parent_id'=>2,'type'=>'expense'],
 ['id'=>4,'parent_id'=>null,'type'=>'income'],
 ['id'=>5,'parent_id'=>null,'type'=>'expense']
];
$count=0;
function expectValue($value,$id,$type,$expected): void {global $categories,$count;if(validateCategoryParent($value,$id,$type,$categories)!==$expected)throw new RuntimeException('Unexpected parent');$count++;}
function expectRejected($value,$id,$type): void {global $categories,$count;try{validateCategoryParent($value,$id,$type,$categories);}catch(InvalidArgumentException $e){$count++;return;}throw new RuntimeException('Invalid parent accepted');}
expectValue(null,0,'expense',null);
expectValue(1,0,'expense',1);
expectRejected('2',0,'expense');
expectRejected(2,5,'expense');
expectRejected(5,1,'expense');
expectValue(5,3,'expense',5);
expectValue(null,3,'expense',null);
expectValue(1,3,'expense',1);
expectValue(4,0,'income',4);
expectRejected(1,1,'expense');
expectRejected(2,1,'expense');
expectRejected(3,1,'expense');
expectRejected(4,2,'expense');
expectRejected(99,0,'expense');
expectRejected(null,1,'income');
foreach([0,-1,'local-abc','',true,false,[],1.2] as $value)expectRejected($value,0,'expense');
echo "$count parent validation checks passed\n";
