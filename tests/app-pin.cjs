const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',hidden:false,textContent:'',innerHTML:'',disabled:false,append(){},toggleAttribute(){},querySelectorAll(){return []},addEventListener(){},showModal(){},close(){},focus(){},removeAttribute(){},setAttribute(){},classList:{toggle(){},add(){},remove(){}}});return nodes.get(id);};
let stored='',failNetwork=true;const storage=new Map();
const context={console,URL,Intl,Date,Math,JSON,Number,String,Object,Array,Promise,Error,AbortController,structuredClone,setTimeout,clearTimeout,setInterval(){},confirm:()=>true,location:{href:'http://localhost/quan-ly-chi-tieu/'},navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>{stored=v;storage.set(k,v)},removeItem:k=>storage.delete(k)},document:{documentElement:{dataset:{}},querySelector:node,querySelectorAll:()=>[],addEventListener(){},createElement:()=>({style:{}})},window:{isSecureContext:false,addEventListener(){}},fetch:async(url,opts)=>{
 if(failNetwork)throw new Error('offline');
 const resource=url.searchParams.get('resource');if(resource==='auth_session')return {ok:true,json:async()=>({data:{user:{id:42,display_name:'Test',phone:'+99912345678',avatar:null},csrf_token:'test-csrf'}})};
 if(opts.method==='POST') {const body=JSON.parse(opts.body);if(resource==='categories')return {ok:true,json:async()=>({data:{...body,id:801}})};assert.equal(body.category_id,1);assert.equal(body.secondary_category_id,801);return {ok:true,json:async()=>({data:{...body,id:901,category_name:'Offline category'}})};}
 return {ok:true,json:async()=>({data:resource==='balance'?{balance:'-12500'}:resource==='categories'?[{id:801,name:'Offline category',type:'expense',parent_id:null}]:[{id:901,type:'expense',category_id:1,secondary_category_id:801,amount:'12500',occurred_on:'2026-11-30',note:''}]})};
}};
vm.createContext(context);
let source=fs.readFileSync('app.js','utf8').replace('\nrender();bootstrapAuth();\n','\nrender();\n');
vm.runInContext(fs.readFileSync('translations.js','utf8'),context);
vm.runInContext(fs.readFileSync('i18n.js','utf8'),context);
vm.runInContext(source,context);vm.runInContext("auth.user={id:42,display_name:'Test',phone:'+99912345678',avatar:null};auth.ready=true;auth.csrf='test-csrf';key='chi-tieu-ledger-v2-user-42';",context);

let calls=[],rejectPIN=false,rejectAccount=false;
vm.runInContext("auth.user.app_pin_set=true;auth.user.app_pin_eye=true;hideMoney=true",context);
context.pinRequest=async(resource,method,body)=>{
 calls.push({resource,method,body});
 if(resource==='auth_app_pin_account'){
  if(rejectAccount)throw new Error('Mật khẩu tài khoản không đúng.');
  return {authorization:'verified-account-token',user:{id:42,app_pin_set:true,app_pin_eye:true}};
 }
 if(rejectPIN)throw new Error('Mật khẩu ứng dụng không đúng.');
 return resource==='auth_app_pin_verify'?{verified:true}:{user:{id:42,app_pin_set:true,app_pin_eye:body.require_eye},csrf_token:'test-csrf'};
};
vm.runInContext('authFetch=pinRequest',context);
(async()=>{
 node('#privacy').onclick();assert.equal(vm.runInContext('hideMoney',context),true);assert.equal(calls.length,0);
 node('#app-pin-unlock-dialog').open=true;node('#app-pin-unlock').value='12345';
 await node('#app-pin-unlock').oninput();assert.equal(calls.length,0);
 node('#app-pin-unlock').value='012345';rejectPIN=true;
 await node('#app-pin-unlock').oninput();assert.equal(vm.runInContext('hideMoney',context),true);
 rejectPIN=false;node('#app-pin-unlock').value='012345';await node('#app-pin-unlock').oninput();assert.equal(vm.runInContext('hideMoney',context),false);assert.equal(calls.at(-1).body.current_pin,'012345');
 node('#privacy').onclick();assert.equal(vm.runInContext('hideMoney',context),true);
 node('#app-pin-unlock-dialog').open=false;await node('#app-pin-unlock').oninput();assert.equal(vm.runInContext('hideMoney',context),true,'cancelled verification cannot reveal amounts');
 node('#app-pin-settings').onclick();assert.equal(vm.runInContext('view',context),'app-security');
 assert.equal(node('#app-pin-account-form').hidden,false);assert.equal(node('#app-pin-form').hidden,true);
 const unverifiedCalls=calls.length;await node('#app-pin-form').onsubmit({preventDefault(){}});assert.equal(calls.length,unverifiedCalls,'cannot save before account verification');
 node('#app-pin-account-password').value='account-password';rejectAccount=true;
 await node('#app-pin-account-form').onsubmit({preventDefault(){}});assert.equal(node('#app-pin-form').hidden,true,'wrong account password keeps settings locked');
 rejectAccount=false;await node('#app-pin-account-form').onsubmit({preventDefault(){}});
 assert.equal(node('#app-pin-form').hidden,false);assert.equal(node('#app-pin-account-password').value,'','account password is cleared after verification');
 assert.equal(node('#app-pin-eye').checked,true);
 node('#app-pin-new').value='999999';node('#app-pin-confirm').value='999998';
 const before=calls.length;await node('#app-pin-form').onsubmit({preventDefault(){}});assert.equal(calls.length,before,'confirmation mismatch must not save');
 node('#app-pin-new').value='';node('#app-pin-confirm').value='';node('#app-pin-eye').checked=false;
 rejectPIN=true;await vm.runInContext("saveAppPinSettings('toggle')",context);assert.equal(vm.runInContext('auth.user.app_pin_eye',context),true);
 rejectPIN=false;node('#app-pin-eye').checked=false;await vm.runInContext("saveAppPinSettings('toggle')",context);assert.equal(vm.runInContext('auth.user.app_pin_eye',context),false);
 assert.equal(calls.at(-1).body.authorization,'verified-account-token');assert.equal(vm.runInContext('view',context),'app-security');
 vm.runInContext("switchView('profile')",context);assert.equal(vm.runInContext('appPinAuthorization',context),'','leaving page clears authorization');
 node('#privacy').onclick();assert.equal(vm.runInContext('hideMoney',context),false,'disabled protection preserves eye toggle');
 console.log('PASS: six digits including leading zero, incorrect PIN, cancellation, confirmation, account verification, page navigation and protected settings.');
})().catch(error=>{console.error(error);process.exitCode=1;});
