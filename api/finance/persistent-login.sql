CREATE TABLE IF NOT EXISTS ct_login_tokens (
 selector CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 validator_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id INT UNSIGNED NOT NULL,
 session_version INT UNSIGNED NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX ct_login_tokens_user (user_id),
 CONSTRAINT ct_login_tokens_owner FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
