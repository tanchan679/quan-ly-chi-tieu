# Account upgrade API
All requests use the existing session, X-Account-ID and (for writes) X-CSRF-Token.
- `GET ?resource=upgrade`: {request: null | {id,status,reason,created_at,reviewed_at}, amount:50000}.
- `POST ?resource=upgrade`: {image: JPEG/PNG/WebP data URL}; creates pending request, 201. Only absent/cancelled requests can submit. Maximum decoded image 1.5 MB, 4096 pixels per side.
- `PUT ?resource=upgrade&id=REQUEST_ID`: accepts the same image payload as POST. Replaces the owner's current pending request with a new pending request ID and returns 200 with the updated request. Returns 409 for stale IDs or requests that are no longer pending.
- `DELETE ?resource=upgrade`: {id}; pending/rejected → cancelled. Approved cannot cancel.
- `GET ?resource=upgrade_review`: administrator list, newest 100 requests.
- `GET ?resource=upgrade_pending_count`: administrator only, returns `{"pending": number}` for all pending requests.
- `PUT ?resource=upgrade_review`: {id,status:approved|rejected,reason}; pending only. Rejection requires reason.
- `GET ?resource=upgrade_proof&id=...`: authenticated binary image, owner or administrator only; no cache.
States: absent → pending → approved/rejected; pending/rejected → cancelled → pending.
Concurrent writes serialize by user row; stale review/cancellation returns 409. Approval records upgraded status; no new paid feature restrictions or subscription duration are implied.

## Verification
`/Applications/MAMP/bin/php/php8.3.30/bin/php -d zend.assertions=1 -d assert.exception=1 tests/account-upgrade.php` passed locally. This executes the PHP handlers with an isolated SQLite database and verifies upload validation, ownership restrictions, admin-only review, rejection reasons, cancellation/resubmission, stale request IDs, duplicate submission and approved-state immutability. The SQLite adapter removes `FOR UPDATE`, so MySQL locking/concurrency is not established by this test. PHP syntax and JavaScript syntax checks passed. Current configured MySQL connection rejects credentials (1045); migration and browser end-to-end verification against that database remain outstanding.

- `GET ?resource=vip_accounts`: administrator only. Returns `{pending: [], approved: []}` with request ID, user ID, display name, phone, creation time and review time for each row.
- `DELETE ?resource=vip_accounts&id=REQUEST_ID`: administrator only, requires CSRF and a JSON body `{"reason":"..."}` with a nonblank reason of up to 480 characters. Stores the reason for the account holder and changes an approved request to cancelled and returns `{"status":"cancelled"}`. Returns 409 if the request is no longer approved. The account can apply again.

VIP administration requires `ct_users.role = 1`. Role `2` is the default for new users. The `upgrade_admin` response flag is derived from the stored role. Applicants can still access their own request and proof.

- `GET ?resource=vip_history[&id=BEFORE_EVENT_ID][&q=SEARCH]`: administrator only. Returns `{events: [], next_before: number|null}` with up to 20 events newest first. Events include the account name and phone, action (approved, rejected, or revoked), reason, event time, and a `has_proof` flag. Optional `q` filters by account name or phone number before pagination. Use `next_before` as the next request's `id` with the same search term.
- Review and revocation write one history event in the same transaction as the status change. The migration backfills the last review action still available on legacy requests.

- `GET ?resource=vip_history_proof&id=EVENT_ID`: administrator only. Returns the archived proof image for the specified history event, or 404 if no image is available. Proof remains available after the applicant replaces or cancels their request.

- Authenticated account responses and `GET ?resource=upgrade` include `vip_access: {eligible_at, approved, approved_at}`. `eligible_at` is a Unix timestamp in seconds calculated from registration and the global waiting period. A missing registration date returns null.
- `GET ?resource=vip_settings` and `PUT ?resource=vip_settings` are administrator only. Both return `{wait_days}`. PUT requires CSRF and accepts an integer from 0 to 36,500. The default is 365 days.
- Initial upgrade submissions before the waiting period are rejected with 403 (`VIP_UPGRADE_NOT_AVAILABLE`). Existing pending proofs can still be updated. Once eligible, Standard accounts receive 403 (`VIP_FEATURE_LIMIT`) for year/all transaction or summary reads. Individual months and days remain accessible.

- `GET/PUT ?resource=default_categories` requires Admin. The response and PUT body use `{categories: [{id,name,type,icon,color,parent_id}]}`. PUT replaces the ordered presets for future registrations. IDs are optional for legacy flat entries. A non-null parent_id must identify a root preset of the same type in the submitted list.

Payment proofs are stored on disk in `uploads/vip-proofs`. The request and archive tables store the relative URL and MIME type. The directory is denied for direct HTTP access in Apache. The existing authenticated proof endpoints serve the files. Run `php api/finance/upgrade-migrate.php` before serving traffic with the new code. The migration verifies or writes each old image before dropping its BLOB column. Back up the uploads directory alongside the database.

Default categories are stored as JSON in `ct_options.value` under `key = default_categories`. The migration copies existing presets when that key is absent.

## Password recovery

- Registration accepts an optional `email` for compatibility with older clients. The current registration form requires it. Non-empty emails are normalized to lowercase and must be unique across accounts. Registration and profile email changes return HTTP 409 if the email belongs to another account. Keeping your own email is allowed; clearing it remains supported. Run the account email migration to enforce uniqueness at the database level; existing duplicate emails must be resolved before the unique index can be created.
- `POST ?resource=auth_reset_request` accepts `{email}` with the usual CSRF token. Returns `{accepted:true}` after sending a code to a matching account. An unregistered email returns 404; an email shared by multiple accounts returns 409 with a support instruction. Mail delivery failure returns 503.
- `POST ?resource=auth_reset_confirm` accepts `{email,code,password}` from the same browser session. A valid code expires after 5 minutes, is limited to five attempts, and can be used once. Successful recovery invalidates existing login sessions.

- `GET/PUT ?resource=mail_settings` requires Admin. GET returns `{from_email,from_name,has_app_password}`. PUT accepts those sender fields and a write-only `app_password` for Gmail SMTP. A blank password preserves the existing secret for the same Gmail address. Configuration is stored under the `mail_sender` key in `ct_options`.
- `GET ?resource=mail_history[&id=BEFORE_ID]` requires Admin and returns `{events,next_before}`. Each event records recipient, message type, time and whether the mail transport accepted the message. The history excludes message bodies and OTPs.

- Authenticated profile responses include the account's own `email` (nullable). `PUT ?resource=auth_profile` accepts optional `email` and `current_password`. Changing or clearing the email requires the current account password. Existing name-only requests remain supported.

- `POST ?resource=mail_test` requires Admin and CSRF. Accepts `{recipient: string}`; an empty recipient uses the saved sender address. Sends a test message using the saved SMTP configuration and returns `{sent:true}` or an error. SMTP attempts use the existing history table with kind `test`.

- `POST ?resource=mail_settings` requires Admin and CSRF. Returns `{app_password}` only for an explicit reveal action. The regular settings response still excludes the credential.

Email settings include optional `test_recipient`. PUT preserves it when omitted and clears it when given an empty string. Sending a test with an explicit `recipient` also saves that preference; an empty preference falls back to the Gmail sender address.

Account view settings also persist `language` (`vi`, `en`, `zh`) and `currency` (VND, USD, EUR, GBP, JPY, KRW, CNY, AUD, CAD, SGD, THB) through `PUT auth_view_settings`. They synchronize across devices; older local preferences are queued on first login. Recovery email subject and body use the recipient account's saved language, defaulting to Vietnamese.

`POST auth_login` accepts `{identifier,password}`. The identifier is a phone number or email; emails are trimmed and lowercased. Legacy `{phone,password}` requests remain supported. Missing accounts and incorrect passwords return HTTP 401 with `LOGIN_FAILED`; an ambiguous legacy email is rejected. Registration continues to use `{phone,email,display_name,password}`.

`POST auth_recovery_email` accepts `{identifier}` (phone or email) with CSRF and rate limiting. Returns `{email: string|null}` from the matching account for recovery form prefill. Unknown accounts, ambiguous identifiers and accounts without an email return null. This endpoint does not send an OTP or modify recovery state.
