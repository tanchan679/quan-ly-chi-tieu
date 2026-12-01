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
 ctx.atob=value=>Buffer.from(value,'base64').toString('binary');ctx.btoa=value=>Buffer.from(value,'binary').toString('base64');
 window.isSecureContext=true;window.PublicKeyCredential={isUserVerifyingPlatformAuthenticatorAvailable:async()=>true};
 const credential={rawId:new Uint8Array([1,2,3]).buffer,response:{clientDataJSON:new Uint8Array([4]).buffer,authenticatorData:new Uint8Array([5]).buffer,signature:new Uint8Array([6]).buffer,userHandle:null}};
 let finishGet,failGet=false,calls=[],scope={};
 ctx.navigator.credentials={create:async()=>credential,get:async options=>{assert.equal(options.publicKey.userVerification,'required');if(failGet){const error=new Error('Cancelled');error.name='NotAllowedError';throw error;}return new Promise(resolve=>{finishGet=resolve;});}};
 ctx.faceRequest=async(resource,method,body)=>{calls.push(resource);if(resource==='auth_faceid_options'){scope=body;return {publicKey:{challenge:'AQID',allowCredentials:[{id:'AQID',type:'public-key'}],userVerification:'required'}};}if(resource==='auth_faceid_verify')return {verified:true,session_authorization:'face-session-token',...(scope.purpose==='budget-settings'?{budget_authorization:'fresh-budget-token'}:{}),...(scope.transaction_id?{edit_authorization:'edit-token'}:{})};if(resource==='auth_app_pin_verify')return {verified:true,session_authorization:'face-session-token'};throw new Error('Unexpected '+resource);};
 vm.runInContext("auth.user={id:55,display_name:'Face test',phone:'12345678',app_pin_set:true};auth.ready=true;authFetch=faceRequest;",ctx);values.set('so-thu-chi-faceid-v1-55','AQID');
 vm.runInContext("hideAppLoading()",ctx);await new Promise(r=>setTimeout(r,30));assert.equal(calls.length,0,'opening the app must never request Face ID');
 const pending=vm.runInContext('showAppPasscode()',ctx);await new Promise(r=>setTimeout(r,10));assert.equal(typeof finishGet,'function');assert.equal(document.querySelector('#app-pin-unlock-dialog').hasAttribute('open'),false,'PIN is fallback only');
 finishGet(credential);await pending;assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'face-session-token');assert.equal(vm.runInContext('hideMoney',ctx),false);
 await vm.runInContext('showAppPasscode()',ctx);assert.equal(calls.filter(value=>value==='auth_faceid_options').length,1,'remembered session avoids unnecessary scans');
 let grant;ctx.granted=response=>{grant=response;};const budget=vm.runInContext("showAppPasscode({forceFresh:true,body:{purpose:'budget-settings'},onVerified:granted})",ctx);await new Promise(r=>setTimeout(r,10));finishGet(credential);await budget;assert.equal(grant.budget_authorization,'fresh-budget-token','fresh budget authentication can use a new biometric scan');
 vm.runInContext('clearPinSession()',ctx);failGet=true;await vm.runInContext('showAppPasscode()',ctx);assert(document.querySelector('#app-pin-unlock-dialog').hasAttribute('open'),'cancelled Face ID falls back to PIN');document.querySelector('#app-pin-unlock-dialog').close();
 failGet=false;const stale=vm.runInContext('showAppPasscode()',ctx);await new Promise(r=>setTimeout(r,10));window.dispatchEvent(new window.Event('pagehide'));finishGet(credential);await stale;assert.equal(vm.runInContext('pinSessionAuthorization',ctx),'');assert.equal(document.querySelector('#app-pin-unlock-dialog').hasAttribute('open'),false,'leaving app cancels both scan and stale fallback');
 assert.equal([...values.values()].some(value=>value.includes('face-session-token')),false);
 console.log('PASS: no startup Face ID, on-demand verification, remembered session, fresh budget grant, PIN fallback and stale scan cancellation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
