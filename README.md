# Sổ Thu Chi

Ứng dụng PWA quản lý thu chi cá nhân, giao diện HTML/CSS/JavaScript và API PHP/MySQL.

## Cấu trúc

- `index.html`, `app.js`, `style.css`: giao diện và logic PWA.
- `translations.js`, `i18n.js`: tiếng Việt, Anh và Trung.
- `manifest.webmanifest`, `sw.js`, `icons/`: cài đặt PWA và cache giao diện offline.
- `api/finance/`: API, cấu hình MySQL, schema, migration và tài liệu `CONTRACT.md`.
- `uploads/avatars/`: ảnh đại diện trên server; database chỉ lưu URL.
- `tests/`, `api/finance/tests/`: kiểm thử ứng dụng và API.

## Chạy trên MAMP

Bật Apache và MySQL, mở `http://localhost/quan-ly-chi-tieu/`.

Database: `chi_tieu`, cấu hình tại `api/finance/config.php`. Khởi tạo/nâng cấp:

```sh
/Applications/MAMP/bin/php/php8.3.30/bin/php api/finance/install.php
```

API vào tại `api/finance/index.php`. PHP cần PDO MySQL, mbstring và GD. Thư mục `uploads/avatars/` cần cho phép tiến trình PHP ghi ảnh.

## Chức năng

Trang chủ liệt kê thu chi theo ngày, có tìm kiếm, lọc và sắp xếp. Biểu đồ và Báo cáo hỗ trợ ngày/tháng/năm/tất cả, nhóm theo danh mục hoặc phụ. Danh mục ngang cấp, có màu, icon, nhấn giữ kéo thả; không thể xóa danh mục đã có giao dịch.

Đăng ký/đăng nhập bằng số điện thoại và mật khẩu. Số điện thoại lưu đúng như nhập, không tự thêm mã quốc gia. Tôi → khung người dùng mở chi tiết tài khoản để sửa tên, thay ảnh, đổi mật khẩu và đăng xuất. Chưa có OTP hoặc chức năng quên mật khẩu.

Dữ liệu và hàng đợi offline tách theo tài khoản. API dùng session cookie, CSRF, kiểm tra quyền sở hữu và mã yêu cầu chống ghi trùng. Mật khẩu được băm; không lưu mật khẩu hoặc CSRF token trong localStorage. Đăng xuất yêu cầu đồng bộ hết thay đổi đang chờ.

Hỗ trợ giao diện sáng/tối, đơn vị tiền tệ hiển thị và ẩn số tiền. Đơn vị tiền tệ không quy đổi giá trị giao dịch.

## iPhone và offline

iPhone cùng mạng có thể dùng IP LAN của Mac thay `localhost`. Để cài PWA và mở lại khi mất mạng, cần HTTPS hợp lệ, mở online một lần rồi Safari → Chia sẻ → Thêm vào màn hình chính. HTTP qua IP LAN không bảo đảm khởi động lại offline. Các địa chỉ truy cập khác nhau có bộ nhớ trình duyệt riêng; đồng bộ trước khi chuyển địa chỉ.

## Kiểm thử

```sh
node --check app.js
node --check sw.js
node tests/offline.cjs
node tests/category-drag.cjs
node tests/app-pin.cjs
php api/finance/tests/app-pin.php
php api/finance/tests/transaction-policy.php
php api/finance/tests/persistent-login.php
php api/finance/tests/auth-limit-reset.php
php api/finance/tests/monthly-budget.php
python3 -B api/finance/tests/auth_integration.py
python3 -B api/finance/tests/smoke.py
```

Kiểm thử API cần Apache/MySQL đang chạy, tạo tài khoản thử và tự dọn dữ liệu của chúng. Kiểm thử DOM `tests/auth-ui-dom.cjs`, `tests/i18n-dom.cjs`, `tests/passcode-dom.cjs`, `tests/transaction-security-dom.cjs`, `tests/pin-session-dom.cjs`, `tests/monthly-budget-dom.cjs`, `tests/category-budget-dom.cjs`, `tests/budget-autosave-dom.cjs` cần LinkeDOM qua `NODE_PATH`; đây chỉ là phụ thuộc kiểm thử.
# quan-ly-chi-tieu

## Đưa lên server

Tải cả giao diện và thư mục `api/finance/` lên cùng một website có PHP và MySQL. Hosting tĩnh chỉ chạy HTML sẽ không chạy API PHP. Đường dẫn API được lấy theo vị trí file `app.js`, không cố định localhost/IP mạng nội bộ.

Tạo `api/finance/config.local.php` trên server (không ghi đè file này khi cập nhật), ví dụ:

```php
<?php
return [
    'host' => 'localhost',
    'port' => '3306',
    'database' => 'chi_tieu',
    'username' => 'YOUR_DB_USER',
    'password' => 'YOUR_DB_PASSWORD',
];
```

Có thể dùng biến môi trường `CHI_TIEU_DB_HOST`, `CHI_TIEU_DB_PORT`, `CHI_TIEU_DB_NAME`, `CHI_TIEU_DB_USER`, `CHI_TIEU_DB_PASSWORD` thay thế. Import database thu chi hiện tại để giữ dữ liệu và tài khoản, rồi chạy migration bằng CLI PHP trên server nếu cần. Với database tên khác, không chạy nguyên schema chứa `CREATE DATABASE/USE chi_tieu`; hãy import vào database đã được hosting cấp.

Truy cập `api/finance/index.php?resource=health` để kiểm tra PHP/MySQL. Giao diện phân biệt lỗi thiếu API, dữ liệu trả về không hợp lệ, lỗi database và kết nối quá chậm. Trang đăng nhập vẫn mở được khi database gặp lỗi, nhưng cần sửa kết nối database để đăng nhập.

## Rà soát bảo mật 30/11/2026

Đã sửa trong source:

- Chặn tải schema, tài liệu, test, file cấu hình và bản sao lưu qua `.htaccess`; tắt directory listing. Thư mục avatar chỉ phục vụ tên JPEG ngẫu nhiên đúng định dạng.
- Thêm CSP giới hạn script/kết nối cùng website, chặn iframe, nosniff và hạn chế referrer. Inline style vẫn được phép do giao diện đang dùng thuộc tính style cho màu/biểu đồ.
- Chuyển cấu hình MySQL riêng sang `api/finance/config.local.php`, bỏ thông tin server khỏi file cấu hình phân phối; file riêng không được Git theo dõi. Biến môi trường ghi đè cấu hình riêng.
- Chẩn đoán chi tiết `check-db.php` yêu cầu header `Authorization: Bearer TOKEN`, với `CHI_TIEU_DIAGNOSTIC_TOKEN` trên server dài ít nhất 32 ký tự. Không truyền token trên URL. CLI vẫn chạy được. Health thông thường chỉ báo trạng thái.
- Giới hạn thử xác thực theo IP và theo tài khoản trên nhiều IP, không tin header X-Forwarded-For của client.
- Chặn byte NUL trong mật khẩu; kiểm tra phiên bản/hash mới trước khi lập phiên đăng nhập và dùng cập nhật có điều kiện khi băm lại mật khẩu, tránh ghi đè mật khẩu vừa đổi.
- Giới hạn độ sâu JSON và số byte thực đọc; tắt hiển thị lỗi PHP trong API.

Kiểm chứng: 45 kiểm tra auth/cách ly tài khoản, 39 kiểm tra nghiệp vụ API, 23 kiểm tra bảo mật và kiểm tra giới hạn nhiều IP, trên database kiểm thử riêng. Apache tại máy phát triển đã chặn các file nhạy cảm và trả security headers. Không thực hiện dò mật khẩu hoặc thay đổi dữ liệu trên website thật.

Cần áp dụng trên hosting:

- Upload cả `.htaccess` ở gốc và `uploads/avatars/.htaccess`, các file API đã sửa; giữ `config.local.php` đúng thông tin server. Các file ẩn thường bị bỏ sót khi upload.
- Kiểm tra quy tắc Apache/LiteSpeed có hiệu lực; Nginx cần quy tắc tương đương vì không đọc `.htaccess`.
- Website đã trả header PHP 7.4.33 khi rà soát: chuyển sang PHP còn được hỗ trợ, ví dụ PHP 8.4/8.5 với bản vá mới nhất; kiểm thử trước khi chuyển.
- Bật chuyển hướng HTTP sang HTTPS và HSTS ở hosting sau khi kiểm tra HTTPS đầy đủ.
- Đổi mật khẩu MySQL từng ghi trong source, cập nhật file cấu hình riêng. Dùng MySQL user chỉ có quyền cần thiết trên database thu chi, không dùng root cho production.
- Đăng ký chưa xác minh sở hữu số điện thoại qua OTP; không dùng số điện thoại làm bằng chứng định danh. Mật khẩu tài khoản hiện tại không tự thay đổi trong đợt rà soát.
- Cache offline/localStorage chứa dữ liệu thu chi chưa mã hóa: người có quyền truy cập trình duyệt/thiết bị vẫn có thể đọc. Avatar là URL công khai ngẫu nhiên, không phải ảnh riêng tư có kiểm soát đăng nhập.

Kiểm thử bổ sung trong môi trường/database riêng: `python3 -B api/finance/tests/security.py`, `php api/finance/tests/rate-limit.php`; đặt `CHI_TIEU_TEST_API` và các biến môi trường DB tương ứng. Bài kiểm tra giới hạn cố ý tạo nhiều lần đăng nhập sai, không chạy trên database production.

## Mật khẩu ứng dụng

Trong **Tôi → Mật khẩu ứng dụng**, đặt mã gồm đúng 6 chữ số và bật/tắt **Mật khẩu ứng dụng**. Trang cài đặt có hai bước: xác thực mật khẩu tài khoản trước, sau đó đặt/đổi mã hoặc bật/tắt yêu cầu. Xác thực có hiệu lực 5 phút, chỉ dùng cho một lần lưu và bị xóa khi rời trang. Khi bật, số tiền được ẩn khi mở ứng dụng; mỗi lần bấm mắt để hiện số tiền cần xác thực trực tuyến. Hộp nhập mã có bảng số riêng, không mở bàn phím điện thoại, hiển thị 6 ô ẩn và tự kiểm tra khi nhập đủ 6 số. Khi ẩn tiền, biểu tượng mắt có dấu gạch. Máy chủ chỉ lưu hash mật khẩu, có giới hạn số lần thử; đây là khóa hiển thị số tiền, không mã hóa dữ liệu ngoại tuyến.

Sau khi cập nhật mã nguồn, chạy lại `api/finance/install.php` bằng PHP CLI như hướng dẫn cài đặt để thêm `ct_users.app_pin_hash` và `ct_users.app_pin_eye`. Cần cấu hình MySQL hợp lệ trước khi chạy.

### Quy tắc sửa giao dịch

Thời hạn tính từ lúc tạo (`created_at`), không theo `occurred_on`: dưới 2 phút sửa tự do; từ 2 phút đến hết 5 ngày cần mật khẩu ứng dụng; quá 5 ngày chỉ xem. API trả thêm `created_at_epoch` theo giờ máy chủ. `auth_app_pin_verify` nhận tùy chọn `transaction_id` và `request_id`, trả `edit_authorization` sau khi xác thực mã. Khi PUT giao dịch từ 2 phút, gửi mã này trong JSON và giữ nguyên `X-Request-ID`. Mã chỉ có hiệu lực cho một giao dịch và một mã yêu cầu, vô hiệu khi đổi mật khẩu tài khoản/mã ứng dụng; máy chủ luôn kiểm tra lại giới hạn 5 ngày. Yêu cầu lặp dùng kết quả idempotency đã lưu. Không cần thêm cột database.

### Giữ đăng nhập và xác thực mã trong phiên app

Import `api/finance/persistent-login.sql` vào database hiện tại (hoặc chạy migration) để tạo `ct_login_tokens`. Token đăng nhập không có hạn hết ở database; cookie HttpOnly/SameSite được gia hạn mỗi lần dùng, thời hạn cookie là 400 ngày theo giới hạn trình duyệt. Token tự khôi phục đăng nhập khi phiên PHP bị dọn. Đăng xuất thu hồi token của thiết bị; đổi mật khẩu tài khoản thu hồi các token cũ. Cookie bị xóa thì không thể tự khôi phục đăng nhập.

Sau lần nhập mã ứng dụng đúng, API trả `session_authorization`; frontend giữ duy nhất trong RAM để xác thực các thao tác tiếp theo mà không hỏi lại mã. Không lưu PIN hoặc token này vào localStorage/sessionStorage/cookie. Đóng/mở app, tải lại trang, rời trang, đổi tài khoản hoặc đổi mật khẩu sẽ yêu cầu mã lại. Chuyển nền rồi quay lại khi app còn chạy vẫn giữ trạng thái trong phiên. Token bị vô hiệu phía máy chủ khi đổi mã hoặc mật khẩu tài khoản. Xác thực mật khẩu tài khoản trước khi cài/đổi mã vẫn bắt buộc. Giới hạn sửa quá 5 ngày vẫn giữ nguyên.

Sau khi xác thực mật khẩu/mã thành công, bộ đếm thử của tài khoản và thao tác đó được xóa về 0. Lượt sai tiếp theo bắt đầu từ 1; giới hạn chung theo IP vẫn giữ phần đóng góp của các tài khoản khác.

### Hạn mức chi tiêu hàng tháng

Import `api/finance/monthly-budget.sql` một lần để thêm `ct_users.monthly_budget` (hoặc chạy migration). Trong Tôi → Hạn mức chi tiêu, bật và nhập số tiền áp dụng lặp lại mỗi tháng; tắt để bỏ hạn mức. `auth_budget` PUT nhận `monthly_budget` dạng chuỗi số thập phân dương, tối đa 999999999999.99, hoặc `null` để tắt; trả hồ sơ cập nhật, yêu cầu đăng nhập/CSRF/đúng tài khoản.

Thẻ tiến độ xuất hiện trên Trang chủ, Biểu đồ và Báo cáo; tính tổng chi cả tháng, bao gồm thay đổi đang chờ đồng bộ, bỏ qua bộ lọc tìm kiếm/danh mục/thu nhập. Chế độ ngày/tháng dùng tháng được chọn; chế độ năm dùng tổng chi của năm được chọn và hạn mức tháng × 12; chế độ tất cả dùng tháng hiện tại. Trên Trang chủ, số giao dịch chi trong kỳ hạn mức hiển thị cạnh số tiền đã chi/hạn mức. Chưa đủ dữ liệu thì hiện trạng thái chờ, không tự coi chi tiêu là 0. Vượt mức mới có ví hoạt hình trêu nhẹ; đúng 100% chưa tính là vượt. Khi ẩn tiền, chỉ che số tiền; phần trăm và thanh tiến độ hạn mức vẫn hiển thị. Hoạt hình dừng theo thiết lập giảm chuyển động của thiết bị.

Nếu đã cài mã ứng dụng, mỗi lần vào Hạn mức chi tiêu phải nhập lại mã, kể cả phiên app đã xác thực. `auth_app_pin_verify` với `purpose: "budget-settings"` yêu cầu mã thật, không chấp nhận token ghi nhớ phiên; trả `budget_authorization` dùng trong 5 phút để tự lưu liên tục ở màn cài đặt. `auth_budget` yêu cầu token này khi tài khoản đã có mã. Chưa cài mã thì không bắt buộc. Không thêm cột database.

### Phân bổ hạn mức theo danh mục

Chạy `api/finance/category-budget.sql` một lần (hoặc migration) để thêm `ct_users.category_budgets`. `auth_budget` PUT nhận thêm `category_budgets` là đối tượng `{category_id: "amount"}`. Máy chủ kiểm tra danh mục chi thuộc tài khoản, số tiền không âm và tổng phân bổ bằng hạn mức tổng khi đang bật. Tắt hạn mức vẫn giữ tỷ lệ để dùng lại. Danh mục chưa phân bổ có hạn mức 0; chi phát sinh vẫn được tính vào tổng và đánh dấu vượt ở báo cáo.

Sửa một danh mục tự cộng lại tổng. Sửa tổng chia lại theo tỷ lệ hiện tại, chia đều nếu chưa có tỷ lệ; phần lẻ được chia theo phần dư lớn nhất để khớp từng xu. Báo cáo theo danh mục (không nhân đôi giao dịch có danh mục phụ), độc lập chế độ nhóm biểu đồ. Hạn mức năm từng danh mục bằng mức tháng × 12. Phần trăm luôn hiện khi ẩn tiền; số tiền được che như các thẻ khác.

Trong Báo cáo, bấm tiêu đề Hạn mức chi tiêu để cuộn tới hạn mức theo danh mục. Chú thích biểu đồ tròn hiển thị toàn bộ nếu tối đa 10 danh mục; từ 11 danh mục trở lên hiển thị 9 danh mục đầu và mục Còn lại với tổng tỷ lệ của các mục còn lại. Danh sách chi tiết danh mục vẫn giữ đầy đủ.

Hạn mức tự lưu sau 700ms ngừng nhập, đóng bàn phím hoặc rời màn cài đặt sẽ gửi ngay thay đổi còn chờ. Các lần lưu được tuần tự hóa và cập nhật mới nhất được gửi sau yêu cầu đang chạy. Có trạng thái đang lưu/đã lưu/lỗi, không cần nút Lưu. Hết hạn xác thực mã thì yêu cầu nhập lại trước khi tiếp tục tự lưu.

### Gợi ý danh mục phụ theo tần suất

Chạy `api/finance/category-pair-usage.sql` để tạo `ct_category_pair_usage` và khởi tạo từ giao dịch cũ. Migration có thể chạy lại, không cộng đúp. API `category_usage` GET trả cặp danh mục và số lần dùng của riêng tài khoản. Giao dịch lưu thành công mới tăng bộ đếm; PUT chỉ tăng khi đổi cặp, sửa số tiền/ghi chú không tăng. Bộ đếm được cập nhật cùng transaction và mã yêu cầu chống ghi trùng. Danh mục phụ sắp theo tần suất giảm dần trong từng danh mục; bằng nhau giữ thứ tự danh mục. Thay đổi chờ đồng bộ cũng được tính trong bộ nhớ đệm của từng tài khoản.

Bấm lại danh mục đang chọn sẽ bỏ chọn; bỏ danh mục đồng thời xóa danh mục phụ. Không có nút Không chọn ở dãy danh mục phụ. Lỗi lưu/kiểm tra giao dịch hiện bằng modal riêng ở lớp trên cùng, giữ nguyên form bên dưới.

### Face ID / xác thực sinh trắc học khi mở app

Chạy `api/finance/faceid.sql` một lần hoặc migration để tạo `ct_webauthn_credentials`. Khi triển khai cần tải cả `api/finance/vendor/` cùng `composer.json` và `composer.lock` (hoặc chạy `composer install --no-dev --prefer-dist` trong `api/finance`). Thư viện `lbuchs/webauthn` 2.2.0, khóa phiên bản trong lockfile; cần PHP >= 8.0, OpenSSL và mbstring. Không có thư viện JS/CDN hoặc request bên thứ ba lúc mở app.

Trong Tôi → Mật khẩu ứng dụng, xác thực mật khẩu tài khoản rồi chọn Bật trên thiết bị này. Cần có mã ứng dụng đã lưu và HTTPS. Trình duyệt quản lý Face ID/Touch ID/khóa màn hình; không thể bắt buộc chính xác Face ID hay đọc khuôn mặt. Mỗi thiết bị đăng ký một lần qua WebAuthn, attestation none, platform authenticator, bắt buộc user verification. Máy chủ lưu khóa công khai, không lưu dữ liệu sinh trắc học. Đổi mã ứng dụng/mật khẩu tài khoản làm vô hiệu đăng ký cũ và phải bật lại.

Credential ID theo tài khoản được lưu trên thiết bị để biết có nên thử tự động. Sau khi splash đã ẩn và giao diện được vẽ, app mới gửi challenge và thử quét tối đa một lần mỗi phiên mở. Không await WebAuthn trong bootstrap/sync, không thêm truy vấn database vào `auth_session` và không thêm truy vấn WebAuthn vào các API thông thường. Thiết bị chưa đăng ký/không hỗ trợ không phát sinh request tự quét. Hủy, trình duyệt yêu cầu thao tác người dùng, timeout hoặc lỗi mạng đều quay về cách nhập mã 6 số, không chặn app hay báo lỗi lúc khởi động. Thành công chỉ cấp `session_authorization` trong RAM như nhập đúng mã; không tự hiện toàn bộ số tiền và không bỏ qua yêu cầu nhập mã mới riêng cho cài đặt hạn mức.

API POST: `auth_faceid_register_options` và `auth_faceid_register` yêu cầu grant xác thực mật khẩu tài khoản; `auth_faceid_options` nhận credential ID trên thiết bị; `auth_faceid_verify` kiểm tra chữ ký ES256, RP hash, exact origin, UP/UV, counter, challenge dùng một lần hết hạn 90 giây, account/PIN binding; `auth_faceid_remove` thu hồi thiết bị và cần xác thực tài khoản. Mọi endpoint yêu cầu tài khoản hiện tại, X-Account-ID và CSRF. Đóng app/đổi tài khoản hủy tác vụ đang chạy; kết quả cũ không được nhận.

Nếu HTTPS kết thúc tại reverse proxy, cấu hình `CHI_TIEU_WEBAUTHN_ORIGIN=https://ten-mien-cua-ban` ở server; không nhận origin/RP từ request body hay tự tin header forwarded. Đổi domain cần đăng ký lại. Kiểm thử: `php api/finance/tests/faceid.php` dùng khóa ES256 và attestation none sinh cục bộ; `NODE_PATH=... node tests/faceid-dom.cjs` kiểm tra không chặn mở app, chỉ cấp quyền sau xác thực, timeout/hủy/offline và đóng app. Chưa thay thế kiểm thử Face ID thật trên iPhone.

Cập nhật: không tự yêu cầu Face ID lúc mở app. Chỉ thử Face ID khi một thao tác cần mật khẩu ứng dụng, sau đó mới mở bàn phím 6 số nếu hủy/lỗi/không hỗ trợ. Cài đặt hạn mức yêu cầu một lần quét mới mỗi lần vào, không dùng lại grant phiên. Scope budget/transaction được gắn vào challenge phía server, không nhận scope tự khai ở bước xác nhận chữ ký.


### Yêu cầu mật khẩu theo chức năng

Chạy `api/finance/app-pin-requirements.sql` trên DB gốc trước khi cập nhật PHP. Cột `ct_users.app_pin_requirements` lưu JSON gồm `edit`, `budget`, `view`, `categories` (boolean). `auth_session` và các phản hồi tài khoản trả các cờ này trong `user.app_pin_requirements`; `PUT auth_app_pin` nhận thêm `requirements` với cùng cấu trúc, xác thực bằng `authorization` tài khoản như trước. Cài đặt yêu cầu mật khẩu tự lưu độc lập với việc đổi mã.

Khi chưa có mã, các chức năng mặc định tắt và thanh gạt bị vô hiệu hoá. Tài khoản đã có mã và chưa lưu cờ mới giữ yêu cầu cũ cho sửa giao dịch, hạn mức, cài đặt xem; quản lý danh mục mặc định tắt. Tắt `edit` bỏ bước xác thực cho giao dịch sau 2 phút, nhưng giới hạn 5 ngày vẫn áp dụng phía máy chủ. Tắt `budget` bỏ yêu cầu grant hạn mức ở giao diện và API. `view` và `categories` điều khiển xác thực khi mở các màn tương ứng; lưu dialog ẩn tiền tuân theo cờ `view`.


### Đồng bộ Cài đặt xem

Chạy `api/finance/view-settings.sql` trên DB gốc trước khi triển khai PHP. `ct_users.view_settings` lưu JSON theo tài khoản; `NULL` cho biết chưa chuyển cài đặt cũ lên server. `user.view_settings` được trả trong `auth_session` và các phản hồi tài khoản.

`PUT auth_view_settings` nhận `settings` dạng bản vá: `money_privacy` (`expense`, `income`), `report_visibility` (`trend`, `report-calendar`, `expense-allocation`, `income-allocation`, `category-budget-report`) và `hide_money`. Mọi giá trị là boolean. API kiểm tra đăng nhập, tài khoản và CSRF; khoá hàng người dùng rồi chỉ ghép các trường gửi lên, tránh ghi đè các mục khác khi hai thiết bị thay đổi đồng thời.

Client vẫn cache local để dùng offline và giữ bản vá chưa gửi theo từng tài khoản. Đồng bộ thường kỳ lấy cài đặt server, ghép các thay đổi local chưa gửi rồi thử lưu lại. Thiết bị mới lấy cài đặt của tài khoản; cài đặt local cũ được chuyển lên một lần khi server chưa có dữ liệu. Thông báo Lưu thành công chỉ hiện sau khi server xác nhận; thất bại giữ thay đổi chờ gửi. PIN và quyền xác thực phiên vẫn chỉ ở RAM, không nằm trong dữ liệu đồng bộ. Theme, ngôn ngữ và đơn vị tiền tệ chưa thuộc phạm vi endpoint này.

## Danh mục cha và con

Trong form Thêm/Sửa danh mục, chọn “Thuộc danh mục” trước phần chọn biểu tượng. “Không có (danh mục độc lập)” tạo danh mục gốc; chọn một danh mục cùng loại thu/chi để tạo danh mục con. Chỉ có một cấp cha/con: chỉ danh mục độc lập được chọn làm cha. Danh mục đang có con không thể chuyển thành danh mục con. Không thể chọn chính danh mục đó làm cha.

Trong quản lý danh mục, bấm nhanh vào hàng để mở form sửa; nút xóa nằm trong form sửa. Nút mũi tên trên hàng mở/thu danh mục con; nhấn giữ hàng để sắp xếp. Chỉ sắp xếp giữa các danh mục cùng cha. Danh mục có con không thể xóa cho đến khi chuyển hoặc xóa các danh mục con. Khi thêm giao dịch, danh mục gốc hiện ở phần chính; phần phụ cho chọn mọi danh mục cùng loại thu/chi, trừ danh mục đang chọn. Gõ trực tiếp vào ô “Danh mục phụ” để lọc danh mục ngay trên hàng; hàng danh mục phụ giữ nguyên diện tích. Giao dịch cũ giữ nguyên danh mục đã lưu.

Quan hệ cha/con sử dụng cột `ct_categories.parent_id` đã có; không cần thêm cột mới. Hai cột `show_primary`/`show_secondary` của phiên bản trước vẫn được giữ để tương thích các yêu cầu cũ, nhưng không còn ô tích trong giao diện.

### Nâng cấp tài khoản (50.000đ)

Trong Tôi, nút **Nâng cấp tài khoản** hiển thị QR `uploads/qr_vietcombank.png`, hướng dẫn chuyển 50.000đ và gửi ảnh bằng chứng. Không tự động xác nhận thanh toán. Yêu cầu chờ quản trị viên duyệt; bị từ chối có lý do. Người dùng có thể huỷ yêu cầu đang chờ hoặc bị từ chối để gửi ảnh lại. Huỷ yêu cầu không hoàn tiền giao dịch ngân hàng.

Database hiện có: chạy `php api/finance/upgrade-migrate.php` với cấu hình kết nối hợp lệ. Nhóm **Admin** có mục **Cài đặt nâng cấp VIP** để đổi thời gian chờ từ mặc định 365 ngày. Khi đủ thời gian, tài khoản Tiêu chuẩn có thể nâng cấp VIP và bị giới hạn Biểu đồ, Báo cáo, Năm và Tất cả. Cài mới bằng `install.php` tự tạo bảng. Quyền quản lý lấy từ `ct_users.role` (`1` là Admin, `2` là người dùng). Khi thêm cột lần đầu, migration giữ quyền cho tài khoản quản trị hiện có `0347194217`. Màn **Lịch sử nâng cấp VIP** ghi các lần duyệt, hủy duyệt và thu hồi. Cơ sở dữ liệu đã cài trước đó cần chạy lại `php api/finance/upgrade-migrate.php` để tạo bảng lịch sử và bảng ảnh bằng chứng, sau đó nhập quyết định và ảnh còn lưu trên các yêu cầu cũ. Trạng thái nâng cấp được lưu bằng yêu cầu approved; chưa quy định thời hạn hay tính năng trả phí vì chưa có yêu cầu.

Bằng chứng lưu trong database, không có URL công khai; API kiểm tra chủ tài khoản hoặc quyền quản trị. Hợp đồng API và trạng thái: `docs/account-upgrade-api.md`.

### Khôi phục mật khẩu

Chạy `php api/finance/upgrade-migrate.php` để thêm cột email cho database hiện có. Vào **Tôi → Admin → Cấu hình email hệ thống** để lưu địa chỉ và tên người gửi. Khi chưa lưu, ứng dụng dùng `CHI_TIEU_MAIL_FROM` hoặc `mail_from` trong `api/finance/config.local.php`. **Lịch sử gửi email** cho biết PHP đã chấp nhận hay từ chối mỗi lần gửi. Máy chủ PHP phải gửi được thư qua `mail()`. Tài khoản cũ chưa có email có thể dùng mục liên hệ Admin. Mã OTP được xác nhận trong cùng trình duyệt đã yêu cầu mã.
