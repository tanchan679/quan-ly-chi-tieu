<?php
function migrateCategoryVisibility(PDO $p): void {
 foreach(['show_primary','show_secondary'] as $column){
  if(!$p->query("SHOW COLUMNS FROM ct_categories LIKE '$column'")->fetch())$p->exec("ALTER TABLE ct_categories ADD $column TINYINT(1) NOT NULL DEFAULT 1");
 }
}
function categoryVisibilityValue(array $body,string $key,array $old=[]): int {
 if(!array_key_exists($key,$body))return (int)($old[$key]??1);
 if(!in_array($body[$key],[true,false,0,1],true))fail('Lựa chọn hiển thị danh mục không hợp lệ.');
 return (int)$body[$key];
}
