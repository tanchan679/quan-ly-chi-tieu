<?php
function migrateAccountRoles(PDO $p): void {
 if($p->query("SHOW COLUMNS FROM ct_users LIKE 'role'")->fetch())return;
 $p->exec('ALTER TABLE ct_users ADD COLUMN `role` TINYINT UNSIGNED NOT NULL DEFAULT 2');
 // Preserve the existing administrator only during the initial migration.
 $statement=$p->prepare('UPDATE ct_users SET `role`=1 WHERE phone=?');
 $statement->execute(['0347194217']);
}

function migrateDefaultCategoryOption(PDO $p): void {
 if(!$p->query("SHOW COLUMNS FROM ct_options LIKE 'id'")->fetch()){
  $p->exec('ALTER TABLE ct_options DROP PRIMARY KEY,
   ADD COLUMN id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST,
   ADD UNIQUE KEY ct_options_key (`key`)');
 }
 $table=$p->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?');
 $table->execute(['ct_default_category_settings']);
 if(!$table->fetchColumn())return;
 $p->exec("INSERT IGNORE INTO ct_options (`key`,`value`)
  SELECT 'default_categories',categories FROM ct_default_category_settings WHERE id=1");
}

function migrateAccountEmail(PDO $p): void {
 if(!$p->query("SHOW COLUMNS FROM ct_users LIKE 'email'")->fetch()){
  $p->exec('ALTER TABLE ct_users ADD COLUMN email VARCHAR(254) NULL');
 }
 if(!$p->query("SHOW INDEX FROM ct_users WHERE Key_name='ct_users_email_unique'")->fetch()){
  if($p->query('SELECT 1 FROM ct_users WHERE email IS NOT NULL GROUP BY email HAVING COUNT(*)>1 LIMIT 1')->fetchColumn()){
   throw new RuntimeException('Không thể tạo ràng buộc email duy nhất: có email đang được nhiều tài khoản sử dụng. Vui lòng xử lý email trùng trước khi chạy lại nâng cấp.');
  }
  $p->exec('ALTER TABLE ct_users ADD UNIQUE KEY ct_users_email_unique (email)');
 }
}

function migrateAccounts(PDO $p): void {
 $p->exec("CREATE TABLE IF NOT EXISTS ct_users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, phone VARCHAR(32) NOT NULL UNIQUE,
  display_name VARCHAR(80) NOT NULL, password_hash VARCHAR(255) NOT NULL,
  avatar_url VARCHAR(255) NULL, session_version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
 foreach(['app_pin_hash'=>'VARCHAR(255) NULL','app_pin_eye'=>'TINYINT(1) NOT NULL DEFAULT 0','app_pin_requirements'=>'TEXT NULL','view_settings'=>'TEXT NULL','monthly_budget'=>'DECIMAL(14,2) NULL','category_budgets'=>'TEXT NULL'] as $column=>$definition)if(!$p->query("SHOW COLUMNS FROM ct_users LIKE '$column'")->fetch())$p->exec("ALTER TABLE ct_users ADD $column $definition");
 $p->exec(file_get_contents(__DIR__.'/persistent-login.sql'));
 $p->exec('CREATE TABLE IF NOT EXISTS ct_auth_attempts (bucket CHAR(64) PRIMARY KEY, hits INT NOT NULL, window_start BIGINT NOT NULL) ENGINE=InnoDB');
 $p->exec('CREATE TABLE IF NOT EXISTS ct_legacy_owner (id INT PRIMARY KEY, phone VARCHAR(32) NOT NULL, claimed_user_id INT UNSIGNED NULL) ENGINE=InnoDB');
 foreach(['ct_categories','ct_transactions'] as $table) {
  if(!$p->query("SHOW COLUMNS FROM $table LIKE 'user_id'")->fetch()) $p->exec("ALTER TABLE $table ADD user_id INT UNSIGNED NULL, ADD INDEX ct_{$table}_user(user_id), ADD CONSTRAINT ct_{$table}_owner FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE RESTRICT");
 }
 $p->exec(file_get_contents(__DIR__.'/category-pair-usage.sql'));
 $p->exec(file_get_contents(__DIR__.'/faceid.sql'));
 if(!$p->query("SHOW COLUMNS FROM ct_requests LIKE 'user_id'")->fetch()) $p->exec('ALTER TABLE ct_requests MODIFY request_key VARCHAR(128) NOT NULL, ADD user_id INT UNSIGNED NULL, ADD INDEX ct_request_user(user_id)');
 require_once __DIR__.'/avatar-storage.php';
 if(!$p->query("SHOW COLUMNS FROM ct_users LIKE 'avatar_url'")->fetch())$p->exec('ALTER TABLE ct_users ADD avatar_url VARCHAR(255) NULL');
 if($p->query("SHOW COLUMNS FROM ct_users LIKE 'avatar'")->fetch()){
  foreach($p->query('SELECT id,avatar FROM ct_users WHERE avatar IS NOT NULL AND avatar_url IS NULL')->fetchAll(PDO::FETCH_ASSOC) as $row){
   $url=storeAvatar($row['avatar']);
   try{$s=$p->prepare('UPDATE ct_users SET avatar_url=? WHERE id=?');$s->execute([$url,$row['id']]);}catch(Throwable $e){removeStoredAvatar($url);throw $e;}
  }
  $p->exec('ALTER TABLE ct_users DROP COLUMN avatar');
 }
 $p->exec('ALTER TABLE ct_users MODIFY phone VARCHAR(32) NOT NULL');
 $p->exec('ALTER TABLE ct_legacy_owner MODIFY phone VARCHAR(32) NOT NULL');
 // The owner explicitly supplied this local number before normalization was introduced.
 $p->beginTransaction();
 try{
  $owner=$p->query("SELECT * FROM ct_legacy_owner WHERE id=1 FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
  if($owner&&$owner['phone']==='+84347194217'){
   if($owner['claimed_user_id']){$s=$p->prepare('UPDATE ct_users SET phone=? WHERE id=? AND phone=?');$s->execute(['0347194217',$owner['claimed_user_id'],'+84347194217']);}
   $p->exec("UPDATE ct_legacy_owner SET phone='0347194217' WHERE id=1");
  }
  $p->commit();
 }catch(Throwable $e){$p->rollBack();throw $e;}

 migrateAccountEmail($p);
 migrateAccountRoles($p);
}
