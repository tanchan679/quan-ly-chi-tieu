<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$c = require __DIR__.'/config.php';
$p = new PDO("mysql:host={$c['host']};port={$c['port']};charset=utf8mb4", $c['username'], $c['password'], [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$p->exec(file_get_contents(__DIR__.'/schema.sql'));
require __DIR__.'/db.php';
$p = database();
require __DIR__.'/migrate.php';
migrateFlatCategories($p);
require __DIR__.'/auth-migrate.php';
migrateAccounts($p);
require_once __DIR__.'/proof-migrate.php';
migrateUpgradeProofFiles($p);
$p->exec(file_get_contents(__DIR__.'/upgrade.sql'));
migrateDefaultCategoryOption($p);
if ((int)$p->query('SELECT COUNT(*) FROM ct_categories')->fetchColumn() === 0) {
    $p->beginTransaction();
    $s=$p->prepare('INSERT INTO ct_categories(name,type,parent_id) VALUES (?,?,?)');
    foreach (['expense'=>['Ăn uống'=>['Ăn sáng','Ăn trưa','Cà phê'],'Di chuyển'=>['Xăng xe','Taxi'],'Mua sắm'=>['Quần áo','Đồ gia dụng'],'Hóa đơn'=>['Điện nước','Internet'],'Sức khỏe'=>[]], 'income'=>['Lương'=>['Lương chính','Thưởng'],'Kinh doanh'=>[],'Thu khác'=>[]]] as $type=>$groups) {
        foreach($groups as $name=>$children) {
            $s->execute([$name,$type,null]); $id=$p->lastInsertId();
            foreach($children as $child) $s->execute([$child,$type,null]);
        }
    }
    $p->commit();
}
echo "Đã khởi tạo database chi_tieu và danh mục mẫu.\n";
