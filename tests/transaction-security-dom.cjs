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
 vm.runInContext("auth.user={id:55,app_pin_eye:true,app_pin_set:true};auth.ready=true;auth.csrf='csrf';sync=async()=>{};state={categories:[{id:1,type:'expense',name:'Test',color:'#1765DA'}],months:{},queue:[]};",ctx);
 ctx.makeRow=(age)=>({id:100,type:'expense',amount:'123456.00',category_id:1,note:'note',occurred_on:new Date().toLocaleDateString('en-CA'),created_at_epoch:Date.now()/1000-age});
 // Set selected-period data using the app's local date to avoid host locale differences.
 function load(age,hidden,pinSet=true){ctx.testTransaction=ctx.makeRow(age);vm.runInContext("testTransaction.occurred_on=today();state.months={[today().slice(0,7)]:[testTransaction]};state.queue=[];setMoneyHidden("+hidden+");auth.user.app_pin_set="+pinSet+";openEditor('transaction',100)",ctx);}
 let calls=[];ctx.pinRequest=async(resource,method,body)=>{calls.push(body);return {verified:true,edit_authorization:body.transaction_id?'proof-'+body.request_id:undefined};};vm.runInContext('authFetch=pinRequest',ctx);
 load(121,true);const form=document.querySelector('#edit-form');
 assert.equal(document.querySelector('#amount-display').textContent,'******');assert.equal(form.elements.amount.value,'');
 vm.runInContext("keypad('1')",ctx);assert(document.querySelector('#app-pin-unlock-dialog').open);
 document.querySelector('#app-pin-unlock').value='012345';await document.querySelector('#app-pin-unlock').oninput();
 assert.equal(vm.runInContext('hideMoney',ctx),true,'detail verification must not reveal global money');
 assert.notEqual(document.querySelector('#amount-display').textContent,'******');assert.equal(form.elements.amount.value,'123456.00');
 document.querySelector('#editor').close();load(121,false);
 assert.equal(document.querySelector('#quick-note').disabled,true);assert(document.querySelector('#app-pin-unlock-dialog').open);
 document.querySelector('#app-pin-unlock').value='012345';await document.querySelector('#app-pin-unlock').oninput();
 assert.equal(calls.at(-1).transaction_id,100);assert.equal(document.querySelector('#quick-note').disabled,false);
 assert.equal(document.querySelector('[data-pick-parent]').disabled,false);
 document.querySelector('[data-key="8"]').dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(form.elements.amount.value,'1234568.00','amount keypad appends after PIN authorization');
 document.querySelector('[data-key="0"]').dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(form.elements.amount.value,'12345680.00');

 document.querySelector('#editor').close();load(121,false,false);
 assert.equal(document.querySelector('#transaction-edit-unlock').textContent,'Cài đặt mật khẩu ứng dụng');assert.equal(document.querySelector('#transaction-edit-unlock').disabled,false);
 document.querySelector('#transaction-edit-unlock').onclick();assert(document.querySelector('#pin-required-dialog').open);
 document.querySelector('#pin-required-settings').onclick();assert.equal(vm.runInContext('view',ctx),'app-security');assert.equal(document.querySelector('#editor').open,false);
 load(5*86400+5,true,true);assert.equal(document.querySelector('#transaction-edit-unlock').hidden,true);
 assert.equal(document.querySelector('#quick-note').disabled,true);assert.equal(document.querySelector('[data-pick-parent]').disabled,true);
 assert.equal(document.querySelector('#amount-display').textContent,'******');
 document.querySelector('#transaction-amount-unlock').onclick();document.querySelector('#app-pin-unlock').value='012345';await document.querySelector('#app-pin-unlock').oninput();
 assert.equal(calls.at(-1).transaction_id,undefined,'expired detail can reveal money without an edit grant');assert.equal(document.querySelector('#quick-note').disabled,true);
 assert.equal(document.querySelector('#transaction-amount-unlock').hidden,true);
 document.querySelector('#editor').close();load(100,true);assert.notEqual(document.querySelector('#amount-display').textContent,'******','transactions under two minutes show amount even when global money is hidden');assert.equal(document.querySelector('#transaction-amount-unlock').hidden,true);assert.equal(document.querySelector('#quick-note').disabled,false);
 document.querySelector('#editor').close();load(100,false);
 assert.equal(document.querySelector('#quick-note').disabled,false);assert.equal(document.querySelector('#app-pin-unlock-dialog').open,false);
 const pressAmount=key=>document.querySelector('[data-key="'+key+'"]').dispatchEvent(new window.Event('click',{bubbles:true}));
 pressAmount('9');assert.equal(form.elements.amount.value,'1234569.00','first digit appends to the stored amount');
 pressAmount('5');assert.equal(form.elements.amount.value,'12345695.00');
 pressAmount('.');pressAmount('2');pressAmount('5');assert.equal(form.elements.amount.value,'12345695.25');
 pressAmount('back');assert.equal(form.elements.amount.value,'12345695.20');
 pressAmount('clear');pressAmount('1');pressAmount('000');assert.equal(form.elements.amount.value,'1000.00');
 document.querySelector('#editor').close();vm.runInContext("openEditor('transaction')",ctx);
 assert.equal(form.noValidate,true,'custom editor reports hidden field failures itself');
 const submit=()=>form.onsubmit({preventDefault(){},currentTarget:form});
 submit();assert(document.querySelector('#form-error').textContent.includes('Nhập số tiền lớn hơn 0'));
 vm.runInContext("keypad('1')",ctx);submit();assert(document.querySelector('#form-error').textContent.includes('Vui lòng chọn danh mục'));
 document.querySelector('#parent-select').value='1';form.elements.occurred_on.value='';submit();assert.equal(document.querySelector('#form-error').textContent,'Ngày giao dịch không hợp lệ.');
 form.elements.occurred_on.value='2026-12-01';vm.runInContext('enqueue=()=>false',ctx);submit();assert(document.querySelector('#form-error').textContent.includes('Chưa lưu được giao dịch'));assert.equal(document.querySelector('#editor').open,true,'save failure keeps the editor open');
 console.log('PASS: edit-age gates, setup navigation, masked amount field, detail-only reveal, read-only expired detail and editable recent transaction.');
})().catch(error=>{console.error(error);process.exitCode=1;});
