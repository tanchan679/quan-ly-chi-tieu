<?php
function recordCategoryPairUsage(int $userID,int $primary,?int $secondary,?array $previous=null): void {
 if(!$secondary||$primary===$secondary)return;
 if($previous&&(int)$previous['category_id']===$primary&&(int)($previous['secondary_category_id']??0)===$secondary)return;
 run('INSERT INTO ct_category_pair_usage(user_id,primary_category_id,secondary_category_id,usage_count) VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE usage_count=usage_count+1',[$userID,$primary,$secondary]);
}
