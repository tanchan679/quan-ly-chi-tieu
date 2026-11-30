CREATE DATABASE IF NOT EXISTS chi_tieu CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE chi_tieu;
CREATE TABLE IF NOT EXISTS ct_categories (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 icon VARCHAR(24) NOT NULL DEFAULT 'auto',
 color VARCHAR(7) NOT NULL DEFAULT '#1765DA',
 sort_order INT NOT NULL DEFAULT 0,
 type ENUM('income','expense') NOT NULL,
 parent_id INT UNSIGNED NULL,
 CONSTRAINT ct_category_parent FOREIGN KEY (parent_id) REFERENCES ct_categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ct_transactions (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 type ENUM('income','expense') NOT NULL,
 amount DECIMAL(14,2) NOT NULL,
 category_id INT UNSIGNED NOT NULL,
 secondary_category_id INT UNSIGNED NULL,
 occurred_on DATE NOT NULL,
 note VARCHAR(500) NOT NULL DEFAULT '',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX ct_date_type (occurred_on,type),
 CONSTRAINT ct_transaction_category FOREIGN KEY (category_id) REFERENCES ct_categories(id) ON DELETE RESTRICT,
 CONSTRAINT ct_transaction_secondary FOREIGN KEY (secondary_category_id) REFERENCES ct_categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ct_requests (
 request_key VARCHAR(80) PRIMARY KEY,
 response JSON NOT NULL,
 status SMALLINT NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
