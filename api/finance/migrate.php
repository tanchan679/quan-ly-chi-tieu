<?php
require_once __DIR__.'/category-visibility.php';
// Run from install.php; preserve old hierarchy selections as two transaction fields.
function migrateFlatCategories(PDO $p): void {
 migrateCategoryVisibility($p);
 if (!$p->query("SHOW COLUMNS FROM ct_transactions LIKE 'secondary_category_id'")->fetch()) {
  $p->exec('ALTER TABLE ct_transactions ADD secondary_category_id INT UNSIGNED NULL, ADD CONSTRAINT ct_transaction_secondary FOREIGN KEY (secondary_category_id) REFERENCES ct_categories(id) ON DELETE RESTRICT');
 }
 $p->exec('CREATE TABLE IF NOT EXISTS ct_migrations (name VARCHAR(80) PRIMARY KEY) ENGINE=InnoDB');
 $p->exec('CREATE TABLE IF NOT EXISTS ct_legacy_category_links (category_id INT UNSIGNED PRIMARY KEY, parent_id INT UNSIGNED NOT NULL) ENGINE=InnoDB');
 if (!$p->query("SHOW COLUMNS FROM ct_categories LIKE 'color'")->fetch()) $p->exec("ALTER TABLE ct_categories ADD color VARCHAR(7) NOT NULL DEFAULT '#1765DA'");
 if (!$p->query("SHOW COLUMNS FROM ct_categories LIKE 'sort_order'")->fetch()) { $p->exec('ALTER TABLE ct_categories ADD sort_order INT NOT NULL DEFAULT 0'); $p->exec('UPDATE ct_categories SET sort_order=id*10'); }
 if (!$p->query("SHOW COLUMNS FROM ct_categories LIKE 'icon'")->fetch()) $p->exec("ALTER TABLE ct_categories ADD icon VARCHAR(24) NOT NULL DEFAULT 'auto'");
 $p->beginTransaction();
 if (!$p->query("SELECT name FROM ct_migrations WHERE name='flat-categories-v2' FOR UPDATE")->fetch()) {
  $p->exec('INSERT INTO ct_legacy_category_links SELECT id,parent_id FROM ct_categories WHERE parent_id IS NOT NULL');
  $p->exec('UPDATE ct_transactions t JOIN ct_categories c ON c.id=t.category_id SET t.secondary_category_id=t.category_id,t.category_id=c.parent_id WHERE c.parent_id IS NOT NULL AND t.secondary_category_id IS NULL');
  $p->exec('UPDATE ct_categories SET parent_id=NULL WHERE parent_id IS NOT NULL');
  $p->exec("INSERT INTO ct_migrations(name) VALUES('flat-categories-v2')");
 }
 $p->commit();
}
