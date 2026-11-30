<?php
// Read-only deployment diagnostics. Never return credentials, rows or raw SQL errors.
ini_set('display_errors','0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function diagnostic(array $result,int $status=200): void {
 http_response_code($status);
 echo json_encode($result,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);exit;
}
if(($_SERVER['REQUEST_METHOD']??'GET')!=='GET')diagnostic(['ok'=>false,'code'=>'METHOD_NOT_ALLOWED','error'=>'Chỉ hỗ trợ GET.'],405);
// Detailed diagnostics require a server-configured secret, never a query-string token.
if(PHP_SAPI!=='cli'){
 $expected=getenv('CHI_TIEU_DIAGNOSTIC_TOKEN');$provided=$_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'';
 if(!is_string($expected)||strlen($expected)<32||!hash_equals('Bearer '.$expected,$provided))diagnostic(['ok'=>false,'code'=>'DIAGNOSTIC_FORBIDDEN','error'=>'Chẩn đoán chi tiết yêu cầu quyền quản trị.'],403);
}
$stage='php';
try {
 if(!extension_loaded('pdo_mysql'))diagnostic(['ok'=>false,'stage'=>$stage,'code'=>'PHP_EXTENSION','error'=>'PHP chưa bật extension pdo_mysql. Hãy bật PDO MySQL trong cấu hình PHP.'],503);
 $stage='config';$c=require __DIR__.'/config.php';
 foreach(['host','port','database','username','password'] as $key)if(!isset($c[$key])||!is_scalar($c[$key]))throw new RuntimeException('Invalid database configuration');
 if(!ctype_digit((string)$c['port'])||(int)$c['port']<1||(int)$c['port']>65535)throw new RuntimeException('Invalid port');
 $stage='connection';
 $p=new PDO("mysql:host={$c['host']};port={$c['port']};dbname={$c['database']};charset=utf8mb4",$c['username'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_TIMEOUT=>5]);
 $p->query('SELECT 1');$stage='schema';$missingTables=[];$missingColumns=[];
 $required=[
  'ct_users'=>['id','phone','display_name','password_hash','avatar_url','session_version'],
  'ct_categories'=>['id','name','type','icon','color','sort_order','user_id'],
  'ct_transactions'=>['id','type','amount','category_id','secondary_category_id','occurred_on','note','user_id'],
  'ct_requests'=>['request_key','response','status','user_id'],
  'ct_auth_attempts'=>['bucket','hits','window_start'],
  'ct_legacy_owner'=>['id','phone','claimed_user_id'],
 ];
 foreach($required as $table=>$columns){
  try{$rows=$p->query("SHOW COLUMNS FROM `$table`")->fetchAll();}
  catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1146){$missingTables[]=$table;continue;}throw $e;}
  $actual=array_column($rows,'Field');foreach($columns as $column)if(!in_array($column,$actual,true))$missingColumns[]=$table.'.'.$column;
 }
 if($missingTables||$missingColumns)diagnostic(['ok'=>false,'connection'=>'ok','stage'=>$stage,'code'=>'DATABASE_SCHEMA','error'=>'Đã kết nối MySQL nhưng thiếu bảng hoặc cột. Import database thu chi hoặc chạy migration install.php bằng CLI.','missing_tables'=>$missingTables,'missing_columns'=>$missingColumns],503);
 diagnostic(['ok'=>true,'connection'=>'ok','schema'=>'ok','message'=>'Kết nối MySQL thành công. Đầy đủ bảng và cột cần thiết.']);
} catch(Throwable $e){
 error_log('ChiTieu check-db: '.$e->getMessage());
 $number=$e instanceof PDOException?(int)($e->errorInfo[1]??0):0;
 $errors=[
  1045=>['DATABASE_AUTH','Sai username/password MySQL hoặc tài khoản không được phép kết nối từ máy chủ này.'],
  1698=>['DATABASE_AUTH','MySQL từ chối phương thức xác thực của tài khoản. Kiểm tra username/password và cấu hình xác thực.'],
  1044=>['DATABASE_PERMISSION','Tài khoản MySQL không có quyền truy cập database đã cấu hình.'],
  1049=>['DATABASE_NOT_FOUND','Database đã cấu hình không tồn tại. Kiểm tra tên database hoặc tạo/import database trên server.'],
  2002=>['DATABASE_UNREACHABLE','Không kết nối được MySQL. Kiểm tra host, port/socket, dịch vụ MySQL và firewall.'],
  2003=>['DATABASE_UNREACHABLE','MySQL từ chối kết nối. Kiểm tra host, port, dịch vụ MySQL và quyền truy cập mạng.'],
  2005=>['DATABASE_HOST','Không phân giải được hostname MySQL. Kiểm tra giá trị host và DNS.'],
  2006=>['DATABASE_DISCONNECTED','MySQL đã ngắt kết nối. Kiểm tra dịch vụ và log MySQL.'],
  2013=>['DATABASE_DISCONNECTED','Mất kết nối MySQL trong khi kiểm tra. Kiểm tra mạng và log MySQL.'],
  1142=>['DATABASE_PERMISSION','Tài khoản MySQL thiếu quyền đọc hoặc xem cấu trúc bảng.'],
 ];
 $detail=$errors[$number]??($stage==='config'?['DATABASE_CONFIG','Không đọc được cấu hình. Kiểm tra cú pháp và các giá trị trong config.php/config.local.php.']:['DATABASE_ERROR','Kiểm tra thất bại. Xem log PHP để biết chi tiết lỗi máy chủ.']);
 diagnostic(['ok'=>false,'stage'=>$stage,'code'=>$detail[0],'mysql_error'=>$number?:null,'error'=>$detail[1]],503);
}
