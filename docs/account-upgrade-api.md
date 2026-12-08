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

Access to VIP administration is reserved for the authenticated account with phone `0347194217`. Applicants can still access their own request and proof.
