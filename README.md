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

Trang chủ liệt kê thu chi theo ngày, có tìm kiếm, lọc và sắp xếp. Biểu đồ và Báo cáo hỗ trợ ngày/tháng/năm/tất cả, nhóm theo danh mục chính hoặc phụ. Danh mục ngang cấp, có màu, icon, nhấn giữ kéo thả; không thể xóa danh mục đã có giao dịch.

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
python3 -B api/finance/tests/auth_integration.py
python3 -B api/finance/tests/smoke.py
```

Kiểm thử API cần Apache/MySQL đang chạy, tạo tài khoản thử và tự dọn dữ liệu của chúng. Kiểm thử DOM `tests/auth-ui-dom.cjs`, `tests/i18n-dom.cjs` cần LinkeDOM qua `NODE_PATH`; đây chỉ là phụ thuộc kiểm thử.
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
