// Optional DOM test; LinkeDOM is a test-only dependency supplied via NODE_PATH.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');const {window,document}=parseHTML(fs.readFileSync('index.html','utf8'));
const values=new Map();let serverUser=null,csrf='guest-csrf',sessionCalls=0,loginCalls=0,sessionFailure=false,financialGate=null;
Object.defineProperty(window.HTMLElement.prototype,'open',{get(){return this.hasAttribute('open')},configurable:true});
window.HTMLElement.prototype.focus=function(){};
window.HTMLElement.prototype.showModal=function(){this.setAttribute('open','')};
window.HTMLElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new window.Event('close'))};
// Match native select value setters, which LinkeDOM does not provide.
Object.defineProperty(window.HTMLSelectElement.prototype,'value',{get(){return this.querySelector('option[selected]')?.getAttribute('value')??this.querySelector('option')?.getAttribute('value')??''},set(value){this.querySelectorAll('option').forEach(o=>o.toggleAttribute('selected',o.getAttribute('value')===String(value)))},configurable:true});
window.matchMedia=()=>({matches:false,addEventListener(){}});
const ctx={window,document,console,URL,Intl,Date,Math,JSON,Number,String,Object,Array,Promise,Error,AbortController,TextEncoder,structuredClone,setTimeout,clearTimeout,setInterval(){},MutationObserver:window.MutationObserver,navigator:{onLine:true},location:{href:'http://localhost/quan-ly-chi-tieu/'},confirm:()=>true,localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},fetch:async(url,options)=>{
 const r=url.searchParams.get('resource');let data;
 if(r==='auth_session'&&sessionFailure)return {ok:false,status:503,json:async()=>({error:'Server chưa kết nối được MySQL. Kiểm tra cấu hình database của server.',code:'DATABASE_CONNECTION'})};
 if(r==='auth_session'){sessionCalls++;data={user:serverUser,csrf_token:csrf};}
 else if(r==='auth_login'){loginCalls++;assert.equal(options.headers['X-CSRF-Token'],csrf);assert.equal(document.querySelector('#auth-submit').getAttribute('aria-busy'),'true');return {ok:false,status:401,json:async()=>({error:'Số điện thoại hoặc mật khẩu không đúng.',code:'LOGIN_FAILED'})};}
 else if(r==='auth_register'){const input=JSON.parse(options.body);assert.equal(options.headers['X-CSRF-Token'],csrf);assert.equal(input.phone,'+9991234567890');serverUser={id:55,phone:input.phone,display_name:input.display_name,avatar:null,legacy_owner:false};csrf='account-csrf';data={user:serverUser,csrf_token:csrf};}
 else{if(financialGate)await financialGate;assert.equal(options.headers['X-Account-ID'],'55');data=r==='balance'?{balance:'0'}:[];}
 return {ok:true,status:r==='auth_register'?201:200,json:async()=>({data})};
}};
vm.createContext(ctx);for(const file of ['translations.js','i18n.js','app.js'])vm.runInContext(fs.readFileSync(file,'utf8'),ctx);


(async()=>{
 await new Promise(r=>setTimeout(r,20));
 vm.runInContext("auth.user={id:55,app_pin_eye:true,app_pin_set:true};auth.ready=true;hideMoney=true;",ctx);
 const calls=[];let expired=false;
 ctx.sessionRequest=async(resource,method,body)=>{
  calls.push(body);
  if(expired&&body.session_authorization){const error=new Error('Reenter PIN');error.code='APP_PIN_SESSION_EXPIRED';throw error;}
  return {verified:true,session_authorization:'opaque-memory-only-grant',edit_authorization:body.transaction_id?'transaction-proof':undefined,budget_authorization:body.purpose==='budget-settings'&&body.current_pin?'fresh-budget-grant':undefined};
 };
 vm.runInContext('authFetch=sessionRequest',ctx);
 const dialog=document.querySelector('#app-pin-unlock-dialog'),input=document.querySelector('#app-pin-unlock');
 document.querySelector('#privacy').onclick();assert.equal(dialog.open,true);
 input.value='012345';await input.oninput();assert.equal(dialog.open,false);
 assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'opaque-memory-only-grant');
 vm.runInContext('setMoneyHidden(true)',ctx);await vm.runInContext('showAppPasscode()',ctx);
 assert.equal(dialog.open,false,'A verified app session must not ask for PIN again');
 assert.equal(calls.at(-1).current_pin,undefined);assert.equal(calls.at(-1).session_authorization,'opaque-memory-only-grant');
 assert.equal(vm.runInContext('hideMoney',ctx),false);
 let granted=false;ctx.receiveGrant=response=>{granted=response.edit_authorization==='transaction-proof';};
 await vm.runInContext("showAppPasscode({body:{transaction_id:100,request_id:'request-example-001'},onVerified:receiveGrant})",ctx);
 assert(granted,'The same app session must authorize transaction edits without prompting');
 assert.equal(dialog.open,false);
 assert.equal([...values.values()].some(value=>value.includes('opaque-memory-only-grant')||value.includes('012345')),false,'Neither PIN nor app unlock grant is persisted');
 const beforeBudget=calls.length;vm.runInContext("switchView('budget-settings')",ctx);
 assert.equal(dialog.open,true,'Budget settings always prompt even when this app session was unlocked');assert.equal(calls.length,beforeBudget,'Cached authorization must not be submitted for mandatory budget PIN');
 assert.notEqual(vm.runInContext('view',ctx),'budget-settings');input.value='012345';await input.oninput();
 assert.equal(calls.at(-1).purpose,'budget-settings');assert.equal(calls.at(-1).current_pin,'012345');assert.equal(vm.runInContext('view',ctx),'budget-settings');
 vm.runInContext("switchView('profile');switchView('budget-settings')",ctx);assert.equal(dialog.open,true,'Reentering budget settings requires PIN again');dialog.close();assert.equal(vm.runInContext('view',ctx),'profile');
 window.dispatchEvent(new window.Event('visibilitychange'));
 assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'opaque-memory-only-grant','Simply backgrounding an open app does not clear the app session');
 window.dispatchEvent(new window.Event('pagehide'));
 assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'');assert.equal(vm.runInContext('hideMoney',ctx),true);
 await vm.runInContext('showAppPasscode()',ctx);assert.equal(dialog.open,true,'Leaving/reopening the app must require PIN');
 input.value='012345';await input.oninput();expired=true;
 await vm.runInContext('showAppPasscode()',ctx);
 assert.equal(dialog.open,true);assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'','Revoked server grant is cleared and asks for PIN again');
 dialog.close();vm.runInContext("pinSessionAuthorization='old';lockAccount()",ctx);assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'');
 console.log('PASS: one PIN prompt per open app session, shared view/edit authorization, RAM-only storage, navigation reset and revoked grant recovery.');
})().catch(error=>{console.error(error);process.exitCode=1;});
