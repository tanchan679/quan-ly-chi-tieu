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
 vm.runInContext("auth.user={id:55,display_name:'Test',phone:'12345678',monthly_budget:'100.00',category_budgets:{1:'30',2:'70'}};auth.ready=true;sync=async()=>{};timeMode='month';$('#month').value='2026-11';state={categories:[{id:1,name:'Ăn uống',type:'expense',color:'#1765DA'},{id:2,name:'Đi lại',type:'expense',color:'#008F83'},{id:3,name:'Lương',type:'income'}],months:{'2026-11':[{id:1,type:'expense',category_id:1,secondary_category_id:2,amount:'15',occurred_on:'2026-11-02'},{id:2,type:'expense',category_id:2,amount:'35',occurred_on:'2026-11-03'}]},queue:[]};hideMoney=false;switchView('budget-settings');",ctx);
 const inputs=()=>[...document.querySelectorAll('[data-budget-category]')];
 assert.equal(inputs().length,2);assert.equal(inputs()[0].value,'30');assert.equal(inputs()[1].value,'70');
 const total=document.querySelector('#budget-amount');total.value='200';total.oninput();assert.equal(inputs()[0].value,'60');assert.equal(inputs()[1].value,'140');
 inputs()[0].value='100';document.querySelector('#budget-category-inputs').oninput({target:inputs()[0]});assert.equal(total.value,'240');
 total.value='120';total.oninput();assert.equal(inputs()[0].value,'50');assert.equal(inputs()[1].value,'70');
 ctx.weights={a:1,b:1,c:1};assert.equal(vm.runInContext('Object.values(allocateBudgetCents(100,weights)).reduce((n,value)=>n+value,0)',ctx),100,'rounding must always match total cents');
 vm.runInContext('budgetDraft={1:0,2:0}',ctx);total.value='100';total.oninput();assert.equal(inputs()[0].value,'50');assert.equal(inputs()[1].value,'50');
 total.value='1234567,50';total.oninput();assert.equal(total.value,'1.234.567,50');assert.equal(vm.runInContext("budgetAmountCents($('#budget-amount').value)",ctx),123456750);
 inputs()[0].value='765432,50';document.querySelector('#budget-category-inputs').oninput({target:inputs()[0]});assert.equal(inputs()[0].value,'765.432,50');
 assert.equal(document.querySelector('#budget-input-hint'),null);assert.equal(document.querySelector('#budget-settings .budget-category-heading p'),null);
 total.value='100';total.oninput();vm.runInContext('budgetDraft={1:5000,2:5000};renderBudgetCategoryInputs()',ctx);
 let saved;ctx.saveCategories=async(resource,method,body)=>{saved=body;return {user:{id:55,display_name:'Test',phone:'12345678',monthly_budget:body.monthly_budget,category_budgets:body.category_budgets}};};vm.runInContext('authFetch=saveCategories',ctx);
 await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(saved.category_budgets['1'],'50.00');assert.equal(saved.monthly_budget,'100');
 vm.runInContext("switchView('budget-settings')",ctx);
 document.querySelector('#budget-amount').onclick();assert.equal(document.querySelector('#budget-keypad-dialog').hasAttribute('open'),true);
 assert.equal(document.querySelector('#budget-amount').getAttribute('inputmode'),'none');assert(document.querySelector('#budget-amount').hasAttribute('readonly'));
 assert.equal(document.querySelector('#budget-keypad [data-budget-key="+"]'),null,'budget keypad must not include addition');
 const press=key=>document.querySelector('#budget-keypad').onclick({target:document.querySelector('[data-budget-key="'+key+'"]')});
 press('5');assert.equal(total.value,'1.005','existing amount is preserved when appending');
 press('clear');press('1');press('2');press('.');press('5');press('0');press('9');assert.equal(total.value,'12,50','keep two decimal digits');
 press('back');assert.equal(total.value,'12,5');press('clear');
 assert.equal(vm.runInContext('Object.values(budgetDraft).every(value=>value===0)',ctx),true);
 press('5');press('000');
 assert.equal(vm.runInContext('JSON.stringify(budgetDraft)===JSON.stringify(allocateBudgetCents(500000,budgetKeypadWeights))',ctx),true,'clearing and retyping must preserve proportions captured before opening the total keypad');assert.equal(total.value,'5.000');press('done');assert.equal(document.querySelector('#budget-keypad-dialog').hasAttribute('open'),false);
 const categoryInput=inputs()[0];document.querySelector('#budget-category-inputs').onclick({target:categoryInput});press('clear');press('7');press('5');press('done');assert.equal(categoryInput.value,'75');assert.equal(vm.runInContext("budgetAmountCents($('#budget-amount').value)",ctx),257500,'category keypad updates total');
 vm.runInContext("switchView('profile')",ctx);
 vm.runInContext('render()',ctx);const rows=[...document.querySelectorAll('#transactions .category-budget-row')];assert.equal(rows.length,2);assert.equal(rows[0].querySelector('strong').textContent,'30%');assert.equal(rows[1].querySelector('strong').textContent,'70%','secondary category must not be counted twice');
 vm.runInContext("state.queue=[{resource:'transactions',method:'PUT',id:1,body:{type:'expense',category_id:2,amount:'25',occurred_on:'2026-11-02'}}];render()",ctx);
 assert.equal(document.querySelectorAll('#transactions .category-budget-row')[0].querySelector('strong').textContent,'0%');assert.equal(document.querySelectorAll('#transactions .category-budget-row')[1].querySelector('strong').textContent,'120%');
 vm.runInContext('hideMoney=true;render()',ctx);assert(document.querySelector('#transactions .category-budget-amounts').textContent.includes('******'));assert.equal(document.querySelectorAll('#transactions .category-budget-row')[1].querySelector('strong').textContent,'120%');
 vm.runInContext("state={categories:state.categories,months:{},budgetCategoryTotals:{'2026-11':{1:1500,2:3500}},queue:[]};hideMoney=false;render()",ctx);assert.equal(document.querySelector('#transactions .category-budget-row strong').textContent,'30%');
 vm.runInContext("timeMode='year';$('#year').value='2026';state.months=Object.fromEntries(Array.from({length:12},(_,i)=>['2026-'+String(i+1).padStart(2,'0'),[]]));state.months['2026-01']=[{id:1,type:'expense',category_id:1,amount:'300',occurred_on:'2026-01-01'}];render()",ctx);
 assert.equal(document.querySelector('#transactions .category-budget-row strong').textContent,'50%','annual category budget must multiply monthly allocation by 12');
 const report=document.querySelector('#category-budget-report');let scrollOptions=null;window.scrollTo=options=>{scrollOptions=options;};report.getBoundingClientRect=()=>({top:900});document.querySelector('header').getBoundingClientRect=()=>({height:120});window.scrollY=200;document.querySelector('#transactions [data-budget-report-jump]').dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(scrollOptions.top,968);assert.equal(scrollOptions.behavior,'smooth');scrollOptions=null;document.querySelector('#transactions .budget-inline .budget-progress-track').dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(scrollOptions.top,968,'tapping the progress area must scroll too');
 for(const count of [9,10,11,15]){
  ctx.legendCount=count;
  vm.runInContext("state.categories=Array.from({length:legendCount},(_,i)=>({id:i+1,name:'Category '+(i+1),type:'expense',color:'#1765DA'}));var legendRows=state.categories.map(c=>({id:c.id,type:'expense',category_id:c.id,amount:1,occurred_on:today()}));chartType='expense';renderChart(legendRows)",ctx);
  const legend=[...document.querySelectorAll('#charts .legend>div')];assert.equal(legend.length,Math.min(count,10));
  assert.equal(document.querySelectorAll('#charts .chart-category-button').length,count,'full category list must remain available');
  if(count>10){assert.equal(legend.at(-1).querySelector('span').textContent,'Còn lại');const displayed=legend.at(-1).querySelector('b').textContent;assert.equal(displayed,((count-9)/count*100).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%');}
  else assert.equal(legend.at(-1).querySelector('span').textContent,'Category '+count,'exactly ten must show all ten categories');
 }
 console.log('PASS: category inputs update total, total scales previous ratios exactly, save allocations, primary-only reporting, pending edits, privacy and annual limits.');
})().catch(error=>{console.error(error);process.exitCode=1;});
