<?php
function validateCategoryParent($value,int $id,string $type,array $categories): ?int {
 $rows=[];foreach($categories as $category)$rows[(int)$category['id']]=$category;
 foreach($categories as $category){
  if($id>0&&(int)($category['parent_id']??0)===$id&&$category['type']!==$type)fail('Danh mục cha và con phải cùng loại thu chi.');
 }
 if($value===null)return null;
 if(!is_int($value)&&!is_string($value))fail('Danh mục cha không hợp lệ.');
 $parent=positiveID($value);
 if(!empty($rows[$parent]['parent_id']))fail('Danh mục con không thể được chọn làm danh mục cha.');
 foreach($categories as $category){
  if($id>0&&(int)($category['parent_id']??0)===$id)fail('Danh mục đang có danh mục con, không thể chuyển thành danh mục con.');
 }
 $current=$parent;$seen=$id>0?[$id=>true]:[];
 while($current){
  if(isset($seen[$current]))fail('Không thể chọn chính danh mục này hoặc danh mục con làm danh mục cha.');
  $seen[$current]=true;$category=$rows[$current]??null;
  if(!$category||$category['type']!==$type)fail('Danh mục cha không tồn tại hoặc không cùng loại thu chi.');
  $current=(int)($category['parent_id']??0);
 }
 return $parent;
}
