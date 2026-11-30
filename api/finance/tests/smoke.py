"""Run against local MySQL API; creates and removes its own test records."""
import json, urllib.request, urllib.error, uuid
BASE='http://localhost/quan-ly-chi-tieu/api/finance/index.php?resource='
checks=0
created=[]
from auth_http import Client,cleanup
client=Client()
_,_,test_user_id=client.register()
def call(resource,method='GET',body=None,extra='',key=None):
    return client.call(resource,method,body,extra,key)
def check(value):
    global checks
    assert value
    checks+=1
try:
    check(call('health')[1]['data']['status']=='ok')
    parent={'name':'Test-'+uuid.uuid4().hex[:10],'type':'expense','parent_id':None}
    key=str(uuid.uuid4())
    status,data=call('categories','POST',parent,key=key);check(status==201)
    pid=data['data']['id'];created.append(('categories',pid))
    check(call('categories','POST',parent,key=key)[1]['data']['id']==pid)
    status,data=call('categories','POST',{'name':'Secondary-'+uuid.uuid4().hex[:8],'type':'expense'});check(status==201)
    cid=data['data']['id'];created.append(('categories',cid))
    status,data=call('categories','PUT',{**parent,'color':'#E44848'},'&id='+str(pid));check(status==200 and data['data']['color']=='#E44848')
    check(call('categories','POST',{**parent,'name':'Bad color','color':'red;bad'})[0]==422)
    order_key=str(uuid.uuid4());status,data=call('category_order','POST',{'type':'expense','ids':[cid,pid]},key=order_key);check(status==200)
    ordering={r['id']:r['sort_order'] for r in data['data']};check(ordering[cid]<ordering[pid])
    check(call('category_order','POST',{'type':'expense','ids':[cid,pid]},key=order_key)[1]==data)
    check(call('category_order','POST',{'type':'expense','ids':[cid,cid]})[0]==422)
    check(call('category_order','POST',{'type':'income','ids':[cid]})[0]==422)
    saved={r['id']:r for r in call('categories')[1]['data']};check(saved[pid]['color']=='#E44848' and saved[cid]['sort_order']<saved[pid]['sort_order'])
    status,data=call('categories','PUT',{**parent,'icon':'love-fund'},'&id='+str(pid));check(status==200 and data['data']['icon']=='love-fund')
    check(call('categories','PUT',{**parent,'icon':'bad-icon'},'&id='+str(pid))[0]==422)
    status,data=call('categories','PUT',parent,'&id='+str(pid));check(status==200 and data['data']['icon']=='love-fund')
    check(call('categories','POST',{'name':'Third','type':'expense','parent_id':cid})[0]==422)
    check(all(not c.get('parent_id') for c in call('categories')[1]['data']))
    body={'type':'expense','amount':'12345.50','category_id':pid,'secondary_category_id':cid,'occurred_on':'2026-11-30','note':'API test'}
    key=str(uuid.uuid4());status,data=call('transactions','POST',body,key=key);check(status==201)
    tid=data['data']['id'];created.append(('transactions',tid))
    check(call('transactions','POST',body,key=key)[1]['data']['id']==tid)
    flags={c['id']:int(c['in_use']) for c in call('categories')[1]['data']};check(flags[pid]==1 and flags[cid]==1)
    check(call('categories','DELETE',extra='&id='+str(cid))[0]==409)
    check(call('transactions','POST',{**body,'type':'income'})[0]==422)
    check(call('transactions','POST',{**body,'amount':'-1'})[0]==422)
    check(call('transactions','POST',{**body,'occurred_on':'2026-02-30'})[0]==422)
    check(call('transactions','GET',extra='&month=invalid')[0]==422)
    rows=call('transactions',extra='&month=2026-11')[1]['data'];check(any(r['id']==tid and r['category_name']==parent['name'] and r['secondary_category_id']==cid and r['secondary_category_name'].startswith('Secondary-') for r in rows))
    check(any(r['name']==parent['name'] for r in call('summary',extra='&month=2026-11')[1]['data']['breakdown']))
    status,data=call('transactions','PUT',{**body,'amount':'500'},'&id='+str(tid));check(status==200 and float(data['data']['amount'])==500)
    check(call('transactions','POST',{**body,'secondary_category_id':pid})[0]==422)
    check(call('categories','DELETE',extra='&id='+str(pid))[0]==409)
    status,data=call('transactions','PUT',{**body,'secondary_category_id':None},'&id='+str(tid));check(status==200 and data['data']['secondary_category_id'] is None)
    status,data=call('transactions','PUT',body,'&id='+str(tid));check(status==200 and data['data']['secondary_category_id']==cid)
    yearly=call('transactions',extra='&year=2026');check(yearly[0]==200 and any(r['id']==tid for r in yearly[1]['data']))
    check(call('transactions',extra='&year=nope')[0]==422)
    all_rows=call('transactions',extra='&all=1');check(all_rows[0]==200 and any(r['id']==tid for r in all_rows[1]['data']))
    check(call('transactions',extra='&all=wrong')[0]==422)
    check('balance' in call('balance')[1]['data'])
    key=str(uuid.uuid4());check(call('transactions','DELETE',extra='&id='+str(tid),key=key)[0]==200)
    check(call('transactions','DELETE',extra='&id='+str(tid),key=key)[0]==200)
    created.pop()
finally:
    try:
        for resource,id in reversed(created):
            status,_=call(resource,'DELETE',extra='&id='+str(id))
            assert status==200,(resource,id,status)
    finally:
        cleanup([test_user_id])
print(f'PASS: {checks} live API assertions; test data cleaned.')
