// Optional DOM test; LinkeDOM is a test-only dependency supplied via NODE_PATH.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');const {window,document}=parseHTML(fs.readFileSync('index.html','utf8'));
const values=new Map();let serverUser=null,csrf='guest-csrf',sessionCalls=0,loginCalls=0,sessionFailure=false,financialGate=null;
Object.defineProperty(window.HTMLElement.prototype,'elements',{get(){return new Proxy({}, {get:(_,name)=>this.querySelector('[name="'+String(name)+'"]')})},configurable:true});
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
 vm.runInContext("auth.user={id:55,display_name:'Test',phone:'12345678'};auth.ready=true;sync=async()=>{};state={categories:[{id:1,type:'expense',name:'Main'},{id:2,type:'expense',name:'Child A'},{id:3,type:'expense',name:'Child B'},{id:4,type:'expense',name:'Child C'}],months:{},queue:[],categoryPairUsage:[{primary_category_id:1,secondary_category_id:3,usage_count:8},{primary_category_id:1,secondary_category_id:2,usage_count:2},{primary_category_id:2,secondary_category_id:4,usage_count:5}]};openEditor('transaction')",ctx);
 const click=selector=>document.querySelector(selector).dispatchEvent(new window.Event('click',{bubbles:true}));
 click('[data-pick-parent="1"]');assert.equal(vm.runInContext('quickParent',ctx),'1');
 assert.equal(document.querySelector('#entry-children [data-pick-child]').dataset.pickChild,'3','frequent pair comes first for selected primary');
 assert.equal(document.querySelector('#entry-children [data-pick-child=""]'),null,'no separate None option');
 click('[data-pick-child="3"]');assert.equal(vm.runInContext('quickChild',ctx),'3');click('[data-pick-child="3"]');assert.equal(vm.runInContext('quickChild',ctx),'');assert.equal(document.querySelector('#child-select').value,'');
 click('[data-pick-child="2"]');click('[data-pick-parent="1"]');assert.equal(vm.runInContext('quickParent',ctx),'');assert.equal(vm.runInContext('quickChild',ctx),'');assert.equal(document.querySelector('#entry-children').innerHTML,'');
 click('[data-pick-parent="2"]');assert.equal(document.querySelector('#entry-children [data-pick-child]').dataset.pickChild,'4','different primary uses its own ranking');
 click('[data-pick-parent="1"]');
 vm.runInContext("state.queue=[{id:'local-new',resource:'transactions',method:'POST',body:{type:'expense',category_id:1,secondary_category_id:4,amount:'1',occurred_on:today()}}];renderEntry()",ctx);assert.equal(vm.runInContext("categoryPairScores(1).get('4')",ctx),1,'pending saved transaction contributes before sync');
 vm.runInContext("state.categoryPairUsage=[];state.queue=[];auth.user={id:56};renderEntry()",ctx);assert.equal(document.querySelector('#entry-children [data-pick-child]').dataset.pickChild,'2','another account retains its own category order');
 const form=document.querySelector('#edit-form');form.onsubmit({preventDefault(){},currentTarget:form});
 assert(document.querySelector('#editor-error-dialog').open,'error appears in a modal above the transaction editor');assert(document.querySelector('#editor-error-message').textContent.includes('Nhập số tiền lớn hơn 0'));assert(document.querySelector('#editor').open,'transaction stays open under the error');
 click('#editor-error-dismiss');assert.equal(document.querySelector('#editor-error-dialog').open,false);
 console.log('PASS: primary/secondary deselect, no None button, user/primary-specific ranking, pending usage and visible top-layer error dialog.');
})().catch(error=>{console.error(error);process.exitCode=1;});
