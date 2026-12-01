<?php
require __DIR__.'/../category-pair-usage.php';
$counts=[];
function run(string $sql,array $args=[]){global $counts;$key=implode(':',$args);$counts[$key]=($counts[$key]??0)+1;}
function checkUsage($value,$message){if(!$value)throw new RuntimeException($message);}
recordCategoryPairUsage(1,10,20);recordCategoryPairUsage(1,10,20);
recordCategoryPairUsage(1,11,20);recordCategoryPairUsage(2,10,20);
checkUsage($counts['1:10:20']===2,'Repeated successful uses must increase ranking');
checkUsage($counts['1:11:20']===1&&$counts['2:10:20']===1,'Counts must be isolated by user and primary category');
recordCategoryPairUsage(1,10,20,['category_id'=>10,'secondary_category_id'=>20]);
checkUsage($counts['1:10:20']===2,'Editing notes/amount alone must not count the same pairing again');
recordCategoryPairUsage(1,10,20,['category_id'=>10,'secondary_category_id'=>21]);
checkUsage($counts['1:10:20']===3,'Changing a pair counts the newly chosen pair');
$before=count($counts);recordCategoryPairUsage(1,10,null);recordCategoryPairUsage(1,10,10);
checkUsage(count($counts)===$before,'Empty and self-pairs must not be recorded');
echo "PASS: pair usage records saved selections, isolates user/primary category and ignores unchanged or invalid pairs.\n";
