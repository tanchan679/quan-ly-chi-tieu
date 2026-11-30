from auth_http import Client,cleanup
import base64,json,pathlib,secrets,urllib.request
ids=[];checks=0
def check(ok):
    global checks
    assert ok
    checks+=1
try:
    a,b,guest=Client(),Client(),Client()
    check(guest.call('categories')[0]==401)
    check(guest.call('transactions','POST',{'type':'expense'})[0]==401)
    phone,password,uid=a.register();ids.append(uid)
    phone_b,password_b,uid_b=b.register();ids.append(uid_b)
    check(uid!=uid_b)
    check(a.call('auth_register','POST',{'phone':phone,'password':password,'display_name':'TEST-DUPLICATE'})[0]==409)
    check(a.call('auth_profile','PUT',{'display_name':'TEST-Updated'},headers={'X-CSRF-Token':''})[0]==403)
    check(a.call('categories',headers={'X-Account-ID':str(uid_b)})[0]==409)
    cat={'name':'Same name','type':'expense','color':'#E64B91','icon':'love-fund'}
    key='auth-test-'+secrets.token_hex(12)
    status,ca=a.call('categories','POST',cat,key=key);check(status==201);aid=ca['data']['id']
    status,cb=b.call('categories','POST',cat,key=key);check(status==201);bid=cb['data']['id'];check(aid!=bid)
    check(a.call('categories','POST',cat,key=key)[1]['data']['id']==aid)
    check(not any(c['id']==aid for c in b.call('categories')[1]['data']))
    check(b.call('categories','PUT',{**cat,'name':'Stolen'},extra='&id='+str(aid))[0]==404)
    check(b.call('categories','DELETE',extra='&id='+str(aid))[0]==404)
    check(b.call('category_order','POST',{'type':'expense','ids':[bid,aid]})[0]==404)
    tx={'type':'expense','category_id':aid,'amount':'123.45','occurred_on':'2026-11-30','note':'test'}
    status,record=a.call('transactions','POST',tx);check(status==201);tid=record['data']['id']
    check(b.call('transactions','POST',{**tx,'category_id':bid,'secondary_category_id':aid})[0]==404)
    check(b.call('transactions','PUT',{**tx,'category_id':bid},extra='&id='+str(tid))[0]==404)
    check(b.call('transactions','DELETE',extra='&id='+str(tid))[0]==404)
    check(b.call('transactions',extra='&all=1')[1]['data']==[])
    check(float(b.call('balance')[1]['data']['balance'])==0)
    check(float(a.call('balance')[1]['data']['balance'])==-123.45)
    check(a.call('categories','DELETE',extra='&id='+str(aid))[0]==409)
    check(a.call('auth_profile','PUT',{'display_name':'TEST-Updated','id':uid_b})[0]==200)
    check(b.call('auth_session')[1]['data']['user']['display_name']!='TEST-Updated')
    png=(pathlib.Path(__file__).resolve().parents[3]/'icons'/'app-192-v3.png').read_bytes()
    status,avatar=a.call('auth_avatar','POST',{'image':'data:image/png;base64,'+base64.b64encode(png).decode()});check(status==200)
    avatar_url=avatar['data']['user']['avatar'];check(avatar_url.startswith('uploads/avatars/'))
    avatar_path=pathlib.Path(__file__).resolve().parents[3]/avatar_url
    check(avatar_path.read_bytes().startswith(b'\xff\xd8'))
    with urllib.request.urlopen('http://localhost/quan-ly-chi-tieu/'+avatar_url) as image_response:check(image_response.status==200 and image_response.headers.get_content_type()=='image/jpeg')
    check(b.call('auth_session')[1]['data']['user']['avatar'] is None)
    check(a.call('auth_avatar','POST',{'image':'data:image/svg+xml;base64,'+base64.b64encode(b'<svg/>').decode()})[0]==422)
    check(a.call('auth_avatar','DELETE')[1]['data']['user']['avatar'] is None)
    check(not avatar_path.exists())
    second=Client();check(second.call('auth_login','POST',{'phone':phone,'password':password})[0]==200)
    check(a.call('auth_password','PUT',{'current_password':'wrong','new_password':'Updated-Password-123'})[0]==422)
    old_cookie=[c.value for c in a.jar if c.name=='SO_THU_CHI_SESSION'][0]
    check(a.call('auth_password','PUT',{'current_password':password,'new_password':'Updated-Password-123'})[0]==200)
    check(old_cookie!=[c.value for c in a.jar if c.name=='SO_THU_CHI_SESSION'][0])
    check(second.call('categories')[0]==401)
    check(guest.call('auth_login','POST',{'phone':phone,'password':password})[0]==401)
    check(guest.call('auth_login','POST',{'phone':phone,'password':'Updated-Password-123'})[0]==200)
    check(guest.call('auth_logout','POST',{})[0]==200)
    check(guest.call('categories')[0]==401)
    check(a.call('categories')[0]==200)
    local=Client();local_phone='09'+str(secrets.randbelow(10**8)).zfill(8)
    status,data=local.call('auth_register','POST',{'phone':local_phone,'password':'Test-Local-Password-123','display_name':'TEST-Local-Phone'})
    check(status==201);ids.append(data['data']['user']['id']);check(data['data']['user']['phone']==local_phone)
    local.call('auth_logout','POST',{});check(local.call('auth_login','POST',{'phone':local_phone,'password':'Test-Local-Password-123'})[0]==200)
finally:cleanup(ids)
print(f'PASS: {checks} live authentication, CSRF, account isolation, avatar and password/session assertions; disposable data cleaned.')
