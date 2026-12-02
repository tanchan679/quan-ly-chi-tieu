-- Run once on the original database before deploying the updated PHP files.
ALTER TABLE ct_users ADD COLUMN app_pin_requirements TEXT NULL;
-- NULL preserves current defaults for accounts with an existing app passcode.
