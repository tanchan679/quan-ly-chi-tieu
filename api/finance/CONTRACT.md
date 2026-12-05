# Chi Tiêu API v1
Base: `/quan-ly-chi-tieu/api/finance/index.php?resource=...`
JSON response: `{ "data": ... }`; errors: `{ "error": "Vietnamese message" }`.
Authenticated personal ledgers. Each category, transaction, balance and report belongs to the signed-in account. Legacy unowned data stays inaccessible until assigned by the local CLI.

- GET categories → array `{id,name,type,color,sort_order,in_use}`. type: income/expense; categories include nullable `parent_id`; parent and child must belong to the same account and type.
- POST categories `{name,type}` → 201 category.
- PUT categories&id=N same body → category. Cannot change type while referenced by either transaction category.
- DELETE categories&id=N → `{deleted:true}`; 409 when referenced as a primary or secondary transaction category.
- GET transactions&month=YYYY-MM[&type=income|expense] → array, date descending.
- POST transactions `{type,amount,category_id,secondary_category_id:null|id,occurred_on,note}` → 201 transaction.
- PUT transactions&id=N same body → transaction.
- DELETE transactions&id=N → `{deleted:true}`.
- GET summary&month=YYYY-MM → `{income,expense,balance,breakdown:[{name,total}]}`. Balance is net for selected month.
- GET health → `{status:"ok"}` after database connection.

Transaction fields: id, type, amount (decimal string VND, >0, up to 999999999999.99), category_id, category_name, secondary_category_id, secondary_category_name, occurred_on (YYYY-MM-DD), note (max 500 chars). Category must match transaction type. Empty months return empty arrays and zero totals. Validation 422, missing record 404, conflict 409, unsupported method 405. Database errors 500 without credentials.

Mutations support optional `X-Request-ID` (10–80 alphanumeric/hyphen chars), unique per operation. Replays return the original response; do not reuse a key for another body.

Secondary selection is optional, must match income/expense type and differ from the primary. Existing transaction references remain valid when category hierarchy changes. Summary groups only by primary category; each transaction counts once. Existing hierarchy data is migrated by install.php to primary=old parent and secondary=old child, retaining category IDs and money.

## Dashboard range extension

- GET transactions&year=YYYY returns the full calendar year; optional type works as before. Year is 1000–9998; invalid year returns 422. If year and month coexist, year takes precedence.
- GET summary&year=YYYY aggregates the calendar year.
- GET balance returns `{balance:decimal-string}` for net income minus expenses across all dates (no opening balance).
- Existing month requests and all mutation payloads remain compatible. No schema change needed for these additions.

`in_use` is 1 when a category is referenced by any transaction, as primary or secondary, across all dates. DELETE also enforces this rule and returns 409.

## Category customization

Category POST/PUT accepts optional `color` as #RRGGBB (case normalized); omitted color is preserved on PUT, defaults to #1765DA on POST. Invalid color returns 422. The client offers 20 quick colors. Category GET is ordered by type, sort_order and id.

POST category_order `{type,ids:[id,...]}` atomically sets sort_order in the supplied order, for categories of the same type. IDs must be unique and present (max 1000); invalid/duplicate IDs or mixed types fail without partial writes. Supports X-Request-ID replay. Returns that type's categories in saved order. Unlisted categories retain their position value. The client queues reorder operations offline and remaps newly created category IDs before sending.

Run install.php to add color and sort_order to existing databases; existing records and category references are preserved.

GET transactions&all=1 returns all transactions, with optional type filter. Takes precedence over month/year. all values other than 1 return 422. Analytics All mode aggregates these records once, grouped by primary category; the time trend groups by calendar year.

## Phone accounts and sessions

All ledger endpoints now require login. `health` and `auth_session` are public. Session cookie `SO_THU_CHI_SESSION` is HttpOnly, SameSite=Lax, scoped to the app path and Secure on HTTPS. Passwords use PHP password_hash/password_verify; never returned. Session version revokes old sessions after password change. Login/register/password changes are rate limited.

- GET auth_session → `{user:null|{id,phone,display_name,avatar,legacy_owner},csrf_token}`. avatar is a relative `uploads/avatars/<random>.jpg` URL or null; the database stores only the URL. No password/hash is exposed.
- POST auth_register `{phone,password,display_name}` → 201 auth response; logs in. Phone numbers are saved and matched exactly as entered (8–15+ digits, optional + and common separators, maximum 32 characters); no country prefix is added. Password >=8 characters and <=72 bytes; display_name 1–80 characters. No SMS/OTP verification is implemented.
- POST auth_login `{phone,password}` → auth response; bad credentials 401.
- POST auth_logout `{}` → `{user:null,csrf_token}`.
- PUT auth_profile `{display_name}` → updated auth response.
- PUT auth_password `{current_password,new_password}` → updated auth response with rotated CSRF/session. Current password required; revokes other sessions.
- POST auth_avatar `{image:"data:image/jpeg|png|webp;base64,..."}` → updated auth response. Server validates bytes/dimensions, center-crops and re-encodes JPEG 256×256, strips metadata. Max decoded payload 1.5 MB, dimensions <=4096. The JPEG is written to `uploads/avatars/`, and only its relative URL is saved in `ct_users.avatar_url`. Replacing or deleting an avatar removes the previous file. No uploaded executable files.
- DELETE auth_avatar → updated auth response with avatar:null.

Every non-GET request, including login/register, needs `X-CSRF-Token` from auth_session. The client sends `X-Account-ID` on account/ledger requests; mismatches return 409 `ACCOUNT_CHANGED` to prevent pending writes being submitted after another tab switches accounts. Missing auth returns 401 `AUTH_REQUIRED`; CSRF mismatch 403 `CSRF`.

Idempotency keys are now namespaced by account; request replay cannot expose another user's response. Foreign category/transaction IDs behave as 404. All category checks, sorting, aggregates and dates are scoped by session user_id.

Upgrade: run install.php. Legacy ownership is assigned with CLI-only `assign-legacy.php PHONE`; data is claimed when that number registers, or immediately if its account already exists. No first-registrant auto-claim. Existing IDs and amounts are preserved.

Security: detailed `check-db.php` diagnostics require a server-configured `CHI_TIEU_DIAGNOSTIC_TOKEN` (32+ characters) through the Authorization Bearer header, or CLI. Authentication throttling also limits one account across IPs. Deploy both root and avatar `.htaccess` files; Nginx needs equivalent configuration. Configuration environment variables override `config.local.php`.

## Category picker visibility

GET categories and category_order responses include `show_primary` and `show_secondary` (0/1). Category POST/PUT accept these optional fields as JSON booleans or integers 0/1; other values return 422. POST defaults both to 1; PUT preserves omitted values. Both may be disabled independently. These are picker preferences: categories remain in reports and existing transactions, and transaction API validation is unchanged. Run install.php to migrate existing databases; existing categories default to visible in both pickers.

## Category parent selection

Category GET, POST/PUT and category_order responses include nullable `parent_id`. Category POST/PUT accepts `parent_id: null|positive-id`: POST defaults to null; PUT preserves the existing parent if omitted. The parent must belong to the same account and income/expense type. Self-parenting and cycles return 422; changing type while children have another type returns 422. Deleting a category with children returns 409, even if no transactions reference it. Existing transaction references are not rewritten.

The client replaces visibility checkboxes with “Thuộc danh mục”. Root categories are primary choices; every category of the same income/expense type except the selected primary is available as a secondary choice. The inline “Danh mục phụ” search field filters the existing row; hierarchy does not restrict secondary selection. Existing transaction category selections remain available during editing. Parent relationships use the existing ct_categories.parent_id column; no new column is needed. Legacy show_primary/show_secondary fields remain accepted for older clients; requests with an explicit parent_id derive them from the selected parent.

Hierarchy is limited to one parent/child level: only a category with no parent may be selected as a parent. A category that already has children cannot be assigned a parent. Both constraints return 422. The picker omits child categories and offers only the independent option when editing a category that has children. Existing deeper data is not automatically rewritten.

Transaction editing: from 120 seconds after creation, accounts without an application PIN must set one before editing (403 APP_PIN_NOT_SET), regardless of saved edit preferences. Before 120 seconds editing stays free. With a PIN configured, the edit protection preference still applies. Transactions older than five days remain uneditable.
