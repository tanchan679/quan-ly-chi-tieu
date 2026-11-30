"""Live auth test helpers. Disposable +999 test identifiers; no SMS is sent."""
import base64, http.cookiejar, json, os, pathlib, secrets, subprocess, urllib.error, urllib.request
BASE=os.environ.get('CHI_TIEU_TEST_API','http://localhost/quan-ly-chi-tieu/api/finance/index.php?resource=')
class Client:
    def __init__(self):
        self.jar=http.cookiejar.CookieJar();self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar));self.csrf='';self.user=None
        status,_=self.call('auth_session');assert status==200
    def call(self,resource,method='GET',body=None,extra='',key=None,headers=None):
        h={'Content-Type':'application/json'}
        if method!='GET':h['X-CSRF-Token']=self.csrf
        if self.user and resource not in ('auth_session','auth_register','auth_login'):h['X-Account-ID']=str(self.user['id'])
        if key:h['X-Request-ID']=key
        if headers:h.update(headers)
        req=urllib.request.Request(BASE+resource+extra,data=json.dumps(body).encode() if body is not None else None,headers=h,method=method)
        try:
            with self.opener.open(req,timeout=20) as response:status,data=response.status,json.load(response)
        except urllib.error.HTTPError as error:status,data=error.code,json.load(error)
        payload=data.get('data',{})
        if isinstance(payload,dict):
            if 'csrf_token' in payload:self.csrf=payload['csrf_token']
            if 'user' in payload:self.user=payload['user']
        return status,data
    def register(self):
        phone='+999'+str(secrets.randbelow(10**10)).zfill(10);password=secrets.token_urlsafe(18)
        status,data=self.call('auth_register','POST',{'phone':phone,'password':password,'display_name':'TEST-AUTH-'+secrets.token_hex(4)})
        assert status==201,(status,data)
        return phone,password,self.user['id']
def cleanup(user_ids):
    if not user_ids:return
    dbfile=str(pathlib.Path(__file__).resolve().parents[1]/'db.php')
    php='require $argv[2];$p=database();$p->beginTransaction();foreach(explode(",",$argv[1]) as $v){$id=(int)$v;if($id<1)continue;foreach(["ct_transactions","ct_categories","ct_requests"] as $t){$s=$p->prepare("DELETE FROM $t WHERE user_id=?");$s->execute([$id]);}$s=$p->prepare("DELETE FROM ct_users WHERE id=? AND display_name LIKE ?");$s->execute([$id,"TEST-%"]);} $p->commit();'
    subprocess.run(['/Applications/MAMP/bin/php/php8.3.30/bin/php','-r',php,','.join(map(str,user_ids)),dbfile],check=True,capture_output=True)
