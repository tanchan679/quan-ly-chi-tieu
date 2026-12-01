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
 await new Promise(r=>setTimeout(r,20));
 vm.runInContext("sync=async()=>{};activateAccount({id:55,display_name:'Test',phone:'12345678',app_pin_set:true,app_pin_eye:true});setMoneyHidden(false)",ctx);
 assert.equal(vm.runInContext('moneyVisibilityPreference()',ctx),false);window.dispatchEvent(new window.Event('pagehide'));
 assert.equal(vm.runInContext('hideMoney',ctx),true,'close app temporarily masks money');assert.equal(vm.runInContext('moneyVisibilityPreference()',ctx),false,'temporary lock must preserve the open-eye preference');
 vm.runInContext("activateAccount({id:55,display_name:'Test',phone:'12345678',app_pin_set:true,app_pin_eye:true})",ctx);assert.equal(vm.runInContext('hideMoney',ctx),true,'reopening still waits for fresh authentication');
 vm.runInContext("completeAppPasscode({verified:true,session_authorization:'verified-face-or-pin'},{onVerified(){}})",ctx);assert.equal(vm.runInContext('hideMoney',ctx),false,'successful scoped PIN/Face ID restores remembered visible preference');
 vm.runInContext("setMoneyHidden(true);activateAccount({id:55,display_name:'Test',phone:'12345678',app_pin_set:true,app_pin_eye:true});completeAppPasscode({verified:true,session_authorization:'verified-token'},{onVerified(){}})",ctx);assert.equal(vm.runInContext('hideMoney',ctx),true,'explicit closed eye remains closed after authenticating another operation');
 vm.runInContext("setMoneyHidden(false);activateAccount({id:56,display_name:'Other',phone:'12345678',app_pin_set:true,app_pin_eye:true});setMoneyHidden(true);activateAccount({id:55,display_name:'Test',phone:'12345678',app_pin_set:true,app_pin_eye:true});completeAppPasscode({verified:true,session_authorization:'verified-token'},{onVerified(){}})",ctx);assert.equal(vm.runInContext('hideMoney',ctx),false,'each account retains its own preference');
 const prefs=JSON.parse(values.get('chi-tieu-preferences'));assert.equal(prefs.moneyVisibilityByUser['55'],false);assert.equal(prefs.moneyVisibilityByUser['56'],true);assert.equal(JSON.stringify(prefs).includes('verified-token'),false,'only display preference is persisted, not authentication');
 console.log('PASS: per-account eye preference survives temporary locks; fresh PIN/Face ID restores visible mode and preserves explicit hidden mode.');
})().catch(error=>{console.error(error);process.exitCode=1;});
