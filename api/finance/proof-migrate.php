<?php
require_once __DIR__.'/proof-storage.php';

function migrateUpgradeProofFiles(PDO $database): void {
 foreach(['ct_upgrade_requests'=>'id','ct_upgrade_history_proofs'=>'request_id'] as $table=>$key){
  if(!$database->query("SHOW TABLES LIKE '$table'")->fetchColumn())continue;
  if(!$database->query("SHOW COLUMNS FROM $table LIKE 'proof'")->fetch())continue;
  if(!$database->query("SHOW COLUMNS FROM $table LIKE 'proof_url'")->fetch()){
   $database->exec("ALTER TABLE $table ADD COLUMN proof_url VARCHAR(255) NULL");
  }
  $last=0;
  $select=$database->prepare("SELECT $key,proof,proof_mime,proof_url FROM $table WHERE $key>? AND proof IS NOT NULL ORDER BY $key LIMIT 1");
  $update=$database->prepare("UPDATE $table SET proof_url=?,proof_mime=? WHERE $key=?");
  while(true){
   $select->execute([$last]);
   $row=$select->fetch(PDO::FETCH_ASSOC);
   $select->closeCursor();
   if(!$row)break;
   $last=(int)$row[$key];
   $path=proofPath($row['proof_url']??'');
   if($path!==null&&is_file($path)&&hash_file('sha256',$path)===hash('sha256',$row['proof']))continue;
   $mime=$row['proof_mime']??(getimagesizefromstring($row['proof'])['mime']??'');
   $url=storeUpgradeProof($row['proof'],$mime);
   $update->execute([$url,$mime,$last]);
  }
  $archiveConstraint=$table==='ct_upgrade_history_proofs'?', MODIFY proof_url VARCHAR(255) NOT NULL':'';
  $database->exec("ALTER TABLE $table DROP COLUMN proof$archiveConstraint");
 }
}
