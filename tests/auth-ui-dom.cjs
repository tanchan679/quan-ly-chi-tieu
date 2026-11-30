// Optional DOM test; LinkeDOM is a test-only dependency supplied via NODE_PATH.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');const {window,document}=parseHTML(fs.readFileSync('index.html','utf8'));
const values=new Map();let serverUser=null,csrf='guest-csrf',sessionCalls=0,loginCalls=0,sessionFailure=false,financialGate=null;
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
 await new Promise(r=>setTimeout(r,30));assert.equal(document.querySelector('#app-loading').hidden,true,'guest bootstrap dismisses splash');assert.equal(document.querySelector('#main-app').hidden,true);assert.equal(document.querySelector('#auth-form').hidden,false);
 document.querySelector('#auth-phone').value='+9991234567890';document.querySelector('#auth-password').value='wrong-password';
 await document.querySelector('#auth-form').onsubmit({preventDefault(){}});
 assert.equal(loginCalls,1);assert.equal(sessionCalls,1,'wrong login must reuse bootstrap CSRF without an extra session request');assert.equal(document.querySelector('#auth-error').textContent,'Số điện thoại hoặc mật khẩu không đúng.');assert.equal(document.querySelector('#auth-submit').disabled,false);assert.equal(document.querySelector('#auth-submit').hasAttribute('aria-busy'),false);
 vm.runInContext("setAuthMode('register')",ctx);assert.equal(document.querySelector('#register-name-field').hidden,false);
 for(const [id,value]of [['auth-name','TEST DOM'],['auth-phone','+9991234567890'],['auth-password','Example-Password-123'],['auth-confirm','Example-Password-123']])document.querySelector('#'+id).value=value;
 let finishData;financialGate=new Promise(resolve=>{finishData=resolve;});
 await document.querySelector('#auth-form').onsubmit({preventDefault(){}});await new Promise(r=>setTimeout(r,0));
 assert.equal(document.querySelector('#app-loading').hidden,false,'uncached ledger stays behind loading screen');
 finishData();financialGate=null;await new Promise(r=>setTimeout(r,30));assert.equal(document.querySelector('#app-loading').hidden,true,'loading ends after initial data arrives');
 assert.equal(document.querySelector('#main-app').hidden,false);assert.equal(document.querySelector('#auth-screen').hidden,true);assert.equal(document.querySelector('#profile-name').textContent,'TEST DOM');assert.equal(document.querySelector('#auth-password').value,'');assert(values.has('chi-tieu-ledger-v2-user-55'));
 document.querySelector('#profile-edit').onclick();
 assert(document.querySelector('#profile-dialog').hasAttribute('open'));
 for(const id of ['profile-form','profile-avatar-button','change-password','logout'])assert(document.querySelector('#profile-dialog').contains(document.querySelector('#'+id)),id+' belongs in account details');
 assert.equal(document.querySelector('#profile').contains(document.querySelector('#logout')),false);
 assert.equal(document.querySelector('.avatar-edit-badge'),null);
 document.querySelector('#change-password').onclick();assert(document.querySelector('#password-dialog').hasAttribute('open'));
 vm.runInContext('lockAccount()',ctx);sessionFailure=true;
 const retry=vm.runInContext('bootstrapAuth()',ctx);assert.equal(document.querySelector('#auth-form').hidden,false,'session check must not hide login form');await retry;
 assert.equal(document.querySelector('#auth-error').textContent,'Server chưa kết nối được MySQL. Kiểm tra cấu hình database của server.');
 assert.equal(document.querySelector('#auth-form').hidden,false);assert.equal(document.querySelector('#auth-retry').hidden,false);
 sessionFailure=false;serverUser=null;
 const [first,second]=vm.runInContext("[authFetch('auth_session'),authFetch('auth_session')]",ctx);assert.equal(first,second,'concurrent session checks share one HTTP request');await first;await new Promise(r=>setTimeout(r,0));
 document.querySelector('#auth-password').value='typing-during-session-check';await vm.runInContext('bootstrapAuth()',ctx);assert.equal(document.querySelector('#auth-password').value,'typing-during-session-check');
 console.log('PASS: actual auth UI DOM bootstraps into login, registers via CSRF, opens isolated ledger and renders profile without retaining the password.');
})().catch(e=>{console.error(e);process.exitCode=1});
