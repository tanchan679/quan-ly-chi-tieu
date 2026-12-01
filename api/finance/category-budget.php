<?php
function validateCategoryBudgets($values,?string $total,int $userID): string {
 if(!is_array($values)||count($values)>1000)fail('Hạn mức danh mục không hợp lệ.');
 $result=[];$sum=0;
 foreach($values as $id=>$amount){
  if(!ctype_digit((string)$id)||(int)$id<1||!is_string($amount)||!preg_match('/^[0-9]{1,12}(\.[0-9]{1,2})?$/D',$amount))fail('Hạn mức danh mục không hợp lệ.');
  $id=(string)(int)$id;if(array_key_exists($id,$result))fail('Hạn mức danh mục không hợp lệ.');
  $category=run('SELECT id FROM ct_categories WHERE id=? AND user_id=? AND type=?',[(int)$id,$userID,'expense'])->fetch();
  if(!$category)fail('Danh mục hạn mức không tồn tại hoặc không thuộc tài khoản.');
  $cents=(int)round((float)$amount*100);$sum+=$cents;$result[(string)$id]=number_format($cents/100,2,'.','');
 }
 if($total!==null&&count($result)&&$sum!==(int)round((float)$total*100))fail('Tổng hạn mức danh mục phải bằng hạn mức tổng.');
 return json_encode((object)$result,JSON_UNESCAPED_UNICODE);
}
