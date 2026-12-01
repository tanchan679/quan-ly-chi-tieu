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
 let requests=0,complete;
 ctx.passcodeRequest=async()=>{requests++;return await new Promise(resolve=>{complete=resolve;});};
 vm.runInContext('authFetch=passcodeRequest',ctx);
 const input=document.querySelector('#app-pin-unlock'),dialog=document.querySelector('#app-pin-unlock-dialog');
 document.querySelector('#privacy').onclick();
 assert.equal(document.querySelector('#app-pin-unlock-submit'),null,'confirmation button is replaced by automatic verification');
 assert.equal(input.hasAttribute('readonly'),true,'native keyboard is avoided with a readonly entry');
 assert.equal(input.getAttribute('inputmode'),'none');
 vm.runInContext('setMoneyHidden(true)',ctx);
 assert(document.querySelector('#privacy path').getAttribute('d').startsWith('m3 3 18 18'),'hidden amounts show a crossed-out eye');
 const press=key=>document.querySelector('#passcode-keypad').onclick({target:document.querySelector('[data-passcode-key="'+key+'"]')});
 await press('0');await press('9');await press('back');assert.equal(input.value,'0');
 await press('clear');assert.equal(input.value,'');
 for(const digit of '01234')await press(digit);assert.equal(requests,0);
 assert.equal(document.querySelectorAll('#passcode-slots .filled').length,5);
 const pending=press('5');await press('5');
 assert.equal(requests,1,'six digits auto-verify once while request is pending');assert.equal(input.disabled,true);
 assert.equal(document.querySelectorAll('#passcode-slots .filled').length,6);
 dialog.close();document.querySelector('#privacy').onclick();
 complete({verified:true});await pending;
 assert.equal(vm.runInContext('hideMoney',ctx),true,'old request must not reveal amounts after close and reopen');assert.equal(dialog.open??dialog.hasAttribute('open'),true);
 assert.equal(input.value,'');assert.equal(input.disabled,false);
 input.value='012345';const next=input.oninput();complete({verified:true});await next;
 assert.equal(vm.runInContext('hideMoney',ctx),false);assert(document.querySelector('#privacy circle'),'visible amounts show an open eye');assert.equal(dialog.hasAttribute('open'),false);assert.equal(input.value,'');
 assert.equal(document.querySelector('#app-security').tagName,'SECTION');assert.equal(document.querySelectorAll('#app-security .panel').length,3);
 vm.runInContext('auth.user.app_pin_set=false;prepareAppPinFields()',ctx);
 assert.equal(document.querySelector('#app-pin-code-section').hasAttribute('open'),true,'first setup expands by default');
 vm.runInContext('auth.user.app_pin_set=true;prepareAppPinFields()',ctx);
 assert.equal(document.querySelector('#app-pin-code-section').hasAttribute('open'),false,'existing PIN starts collapsed');
 console.log('PASS: built-in keypad, backspace/clear, auto verification, request isolation, crossed-out privacy eye and settings panels.');
})().catch(error=>{console.error(error);process.exitCode=1;});
