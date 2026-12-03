-- Run once on the original database before deploying PHP.
ALTER TABLE ct_users ADD COLUMN view_settings TEXT NULL;
