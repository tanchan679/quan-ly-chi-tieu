CREATE TABLE IF NOT EXISTS ct_webauthn_credentials (
 credential_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 credential_id VARCHAR(1400) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id INT UNSIGNED NOT NULL,
 rp_id VARCHAR(255) NOT NULL,
 origin VARCHAR(255) NOT NULL,
 public_key TEXT NOT NULL,
 sign_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
 pin_binding CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX ct_webauthn_user(user_id),
 CONSTRAINT ct_webauthn_owner FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
