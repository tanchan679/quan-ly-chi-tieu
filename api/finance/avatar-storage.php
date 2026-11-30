<?php
function avatarDirectory(): string {return dirname(__DIR__,2).'/uploads/avatars';}
function storeAvatar(string $jpeg): string {
 $dir=avatarDirectory();
 if(!is_dir($dir)&&!mkdir($dir,0755,true)&&!is_dir($dir))throw new RuntimeException('Không thể tạo thư mục ảnh.');
 $name=bin2hex(random_bytes(24)).'.jpg';
 if(file_put_contents($dir.'/'.$name,$jpeg,LOCK_EX)!==strlen($jpeg)){@unlink($dir.'/'.$name);throw new RuntimeException('Không thể lưu ảnh.');}
 return 'uploads/avatars/'.$name;
}
function removeStoredAvatar(?string $url): void {
 if($url&&preg_match('#^uploads/avatars/([a-f0-9]{48}\.jpg)$#D',$url,$match))@unlink(avatarDirectory().'/'.$match[1]);
}
