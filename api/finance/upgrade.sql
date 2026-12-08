CREATE TABLE IF NOT EXISTS ct_upgrade_requests (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL UNIQUE,
 status ENUM('pending','approved','rejected','cancelled') NOT NULL,
 proof_url VARCHAR(255) NULL,
 proof_mime VARCHAR(30) NULL,
 reason VARCHAR(500) NOT NULL DEFAULT '',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TIMESTAMP NULL DEFAULT NULL,
 reviewed_by INT UNSIGNED NULL,
 FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ct_upgrade_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 user_id INT UNSIGNED NOT NULL,
 action ENUM('approved','rejected','revoked') NOT NULL,
 reason VARCHAR(500) NOT NULL DEFAULT '',
 event_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY upgrade_history_action (request_id, action),
 FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO ct_upgrade_history(request_id,user_id,action,reason,event_at)
SELECT id,user_id,
 CASE
  WHEN status='cancelled' AND (reason LIKE 'Lý do thu hồi: %' OR reason='Đã thu hồi quyền VIP.') THEN 'revoked'
  WHEN status='cancelled' THEN 'rejected'
  ELSE status
 END,
 CASE
  WHEN reason LIKE 'Lý do thu hồi: %' THEN SUBSTRING(reason,CHAR_LENGTH('Lý do thu hồi: ')+1)
  WHEN status='cancelled' AND reason='Đã thu hồi quyền VIP.' THEN ''
  ELSE reason
 END,
 reviewed_at
FROM ct_upgrade_requests
WHERE reviewed_at IS NOT NULL AND status IN ('approved','rejected','cancelled')
ORDER BY reviewed_at,id;

CREATE TABLE IF NOT EXISTS ct_upgrade_history_proofs (
 request_id INT UNSIGNED PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL,
 proof_url VARCHAR(255) NOT NULL,
 proof_mime VARCHAR(30) NOT NULL,
 FOREIGN KEY (user_id) REFERENCES ct_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO ct_upgrade_history_proofs(request_id,user_id,proof_url,proof_mime)
SELECT r.id,r.user_id,r.proof_url,r.proof_mime
FROM ct_upgrade_requests r
WHERE r.proof_url IS NOT NULL AND r.proof_mime IS NOT NULL
  AND EXISTS (SELECT 1 FROM ct_upgrade_history h WHERE h.request_id=r.id AND h.user_id=r.user_id);

CREATE TABLE IF NOT EXISTS ct_vip_settings (
 id TINYINT UNSIGNED PRIMARY KEY,
 wait_days SMALLINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO ct_vip_settings (id,wait_days) VALUES (1,365);

CREATE TABLE IF NOT EXISTS ct_options (
 id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 `key` VARCHAR(191) NOT NULL,
 `value` TEXT NOT NULL,
 UNIQUE KEY ct_options_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ct_email_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 recipient VARCHAR(254) NOT NULL,
 kind VARCHAR(40) NOT NULL,
 status ENUM('sent','failed') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
