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
 vm.runInContext("auth.user={id:55,display_name:'Autosave',phone:'12345678',monthly_budget:'100',category_budgets:{1:'30',2:'70'}};auth.ready=true;sync=async()=>{};state={categories:[{id:1,type:'expense',name:'One'},{id:2,type:'expense',name:'Two'}],months:{},queue:[]};switchView('budget-settings')",ctx);
 const total=document.querySelector('#budget-amount'),calls=[];let finish;
 ctx.autoBudgetRequest=async(resource,method,body)=>{assert.equal(resource,'auth_budget');calls.push(body);if(calls.length===1)await new Promise(resolve=>{finish=resolve;});return {user:{id:55,display_name:'Autosave',phone:'12345678',monthly_budget:body.monthly_budget,category_budgets:body.category_budgets}};};vm.runInContext('authFetch=autoBudgetRequest',ctx);
 assert.equal(document.querySelector('#budget-save'),null,'No save button is needed');
 total.value='200';total.oninput();total.value='300';total.oninput();assert.equal(calls.length,0);
 await new Promise(r=>setTimeout(r,760));assert.equal(calls.length,1);assert.equal(calls[0].monthly_budget,'300');assert.equal(calls[0].category_budgets['1'],'90.00');
 total.value='400';total.oninput();vm.runInContext('saveBudgetSettings()',ctx);assert.equal(calls.length,1,'Changes while saving must wait for current request');
 finish();await new Promise(r=>setTimeout(r,20));assert.equal(calls.length,2);assert.equal(calls[1].monthly_budget,'400');assert.equal(vm.runInContext('auth.user.monthly_budget',ctx),'400');assert.equal(document.querySelector('#budget-save-status').textContent,'Đã lưu');assert.equal(vm.runInContext('view',ctx),'budget-settings');
 total.value='500';total.oninput();vm.runInContext("switchView('profile')",ctx);await new Promise(r=>setTimeout(r,20));assert.equal(calls.at(-1).monthly_budget,'500','Leaving the screen flushes pending changes');
 vm.runInContext("switchView('budget-settings')",ctx);document.querySelector('#budget-enabled').checked=false;document.querySelector('#budget-enabled').onchange();await new Promise(r=>setTimeout(r,760));assert.equal(calls.at(-1).monthly_budget,null,'Toggle off autosaves');
 console.log('PASS: debounced autosave, no save button, sequential concurrent edits, latest value, save status, leaving screen and toggle off.');
})().catch(error=>{console.error(error);process.exitCode=1;});
