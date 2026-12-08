<?php
function proofDirectory(): string {
 return defined('VIP_PROOF_DIRECTORY')?VIP_PROOF_DIRECTORY:dirname(__DIR__,2).'/uploads/vip-proofs';
}
function proofPath(string $url): ?string {
 if(!preg_match('#^uploads/vip-proofs/([a-f0-9]{48}\.(?:jpg|png|webp))$#D',$url,$match))return null;
 return proofDirectory().'/'.$match[1];
}
function storeUpgradeProof(string $bytes,string $mime): string {
 $extension=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime]??null;
 if($extension===null)throw new RuntimeException('Invalid proof image type');
 $directory=proofDirectory();
 if(!is_dir($directory)&&!mkdir($directory,0750,true)&&!is_dir($directory))throw new RuntimeException('Cannot create proof directory');
 $url='uploads/vip-proofs/'.bin2hex(random_bytes(24)).'.'.$extension;
 $path=proofPath($url);
 if(file_put_contents($path,$bytes,LOCK_EX)!==strlen($bytes)){
  @unlink($path);
  throw new RuntimeException('Cannot save proof image');
 }
 return $url;
}
function removeUpgradeProof(?string $url): void {
 if($url!==null&&($path=proofPath($url))!==null)@unlink($path);
}
