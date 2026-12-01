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
 vm.runInContext("auth.user={id:55,display_name:'Test',phone:'12345678'};auth.ready=true;sync=async()=>{};state={categories:[{id:1,type:'expense',name:'Test'}],months:{},queue:[]};hideMoney=true;timeMode='month';$('#month').value=today().slice(0,7);",ctx);
 vm.runInContext("enqueue('transactions','POST',{type:'expense',category_id:1,amount:'123456',occurred_on:today(),note:''})",ctx);
 const item=vm.runInContext('state.queue[0].id',ctx);ctx.newID=item;
 assert.notEqual(document.querySelector('#overview .transaction-amount').textContent,'−******','new row shows money while global privacy remains on');
 assert.equal(vm.runInContext('hideMoney',ctx),true);assert.equal(vm.runInContext('money(123456)',ctx),'******','totals and other rows remain masked');
 vm.runInContext("remap(newID,999)",ctx);assert.equal(vm.runInContext('recentTransactionAmounts.has("999")',ctx),true,'server ID remapping preserves temporary reveal');
 vm.runInContext("recentTransactionAmounts.set('999',Date.now()-1);scheduleRecentTransactionExpiry();render()",ctx);assert.equal(document.querySelector('#overview .transaction-amount').textContent,'−******','row is masked after expiry');
 vm.runInContext("recentTransactionAmounts.set('999',Date.now()+120000);render()",ctx);window.dispatchEvent(new window.Event('pagehide'));
 assert.equal(vm.runInContext('recentTransactionAmounts.size',ctx),0);assert.equal(document.querySelector('#overview .transaction-amount').textContent,'−******','closing app immediately masks the recently added row');
 assert.equal([...values.entries()].some(([key,value])=>key.includes('recentTransaction')||value.includes('recentTransactionAmounts')),false,'temporary reveal is never persisted');
 console.log('PASS: newly added amount visible for 2 minutes only, global privacy stays on, ID remapping and closing app clear reveal.');
})().catch(error=>{console.error(error);process.exitCode=1;});
