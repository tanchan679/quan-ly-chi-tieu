"""Run against an isolated test database; use CHI_TIEU_TEST_API and DB environment variables."""
from auth_http import Client,cleanup
ids=[];checks=0
def check(condition):
 global checks
 assert condition
 checks+=1
try:
 a=Client();phone,password,uid=a.register();ids.append(uid)
 status,result=a.call('auth_session');check(status==200)
 check('password_hash' not in result['data']['user'] and 'session_version' not in result['data']['user'])
 check(a.call('auth_profile','PUT',{'display_name':'TEST-CSRF'},headers={'X-CSRF-Token':'wrong'})[0]==403)
 check(a.call('auth_register','POST',{'phone':phone,'password':'abc\x00defghijk','display_name':'TEST-NUL'})[0]==422)
 check(a.call('auth_password','PUT',{'current_password':password,'new_password':'abc\x00defghijk'})[0]==422)
 guest=Client()
 check(guest.call('auth_login','POST',{'phone':phone,'password':password+'\x00suffix'})[0]==401)
 check(guest.call('auth_login','POST',{'phone':"' OR 1=1 --",'password':'wrong-password'})[0]==422)
 check(guest.call('categories')[0]==401)
 check(guest.call('auth_avatar','POST',{'image':'data:image/jpeg;base64,PD9waHA='})[0]==401)
 other=Client();other_phone,other_password,other_id=other.register();ids.append(other_id)
 for attempt in range(13):
  status,result=guest.call('auth_login','POST',{'phone':other_phone,'password':'wrong-password'})
  check(status==(401 if attempt<12 else 429))
 # A client-supplied forwarding header must not bypass server IP limits.
 check(guest.call('auth_login','POST',{'phone':other_phone,'password':'wrong-password'},headers={'X-Forwarded-For':'192.0.2.200'})[0]==429)
finally:cleanup(ids)
print(f'PASS: {checks} security assertions (CSRF, password NUL, SQL input, guest access, throttling and spoofed forwarding header).')
