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
 vm.runInContext("auth.user={id:55,display_name:'Budget test',phone:'12345678',monthly_budget:'100.00'};auth.ready=true;sync=async()=>{};timeMode='month';$('#month').value='2026-11';hideMoney=false;state={categories:[],queue:[],months:{'2026-11':[{id:1,type:'expense',amount:'30',occurred_on:'2026-11-01'},{id:2,type:'expense',amount:'20',occurred_on:'2026-11-20'},{id:3,type:'income',amount:'999',occurred_on:'2026-11-02'}],'2026-10':[{id:4,type:'expense',amount:'90',occurred_on:'2026-10-01'}]}};render();",ctx);
 assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),50);
 for(const selector of ['#overview-budget','#charts-budget','#transactions'])assert(document.querySelector(selector+' .budget-card'),'card must appear on '+selector);
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'50%');
 vm.runInContext("appliedFilters={search:'no matching note',type:'income',category:'',sort:'newest'};timeMode='day';$('#date').value='2026-11-01';render()",ctx);
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'50%','day and income/search filters must not change monthly spending');
 vm.runInContext("timeMode='month';auth.user.monthly_budget='50';render()",ctx);assert.equal(document.querySelector('#overview-budget .budget-tease'),null,'exact 100% is not overspending');
 vm.runInContext("state.queue=[{resource:'transactions',method:'PUT',id:1,body:{type:'expense',amount:'60',occurred_on:'2026-11-01'}}];render()",ctx);
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'160%');assert(document.querySelector('#overview-budget .budget-wallet'));
 vm.runInContext("state.queue.push({resource:'transactions',method:'DELETE',id:2});render()",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),60);
 vm.runInContext("hideMoney=true;render()",ctx);for(const selector of ['#overview-budget','#charts-budget','#transactions']){assert.equal(document.querySelector(selector+' .budget-progress-label strong').textContent,'120%');assert(document.querySelector(selector+' [role=progressbar]'));assert(document.querySelector(selector+' .budget-amounts').textContent.includes('******'));}
 vm.runInContext("state={months:{},categories:[],queue:[]};hideMoney=false;render()",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().loaded',ctx),false);assert(document.querySelector('#overview-budget .budget-loading'));
 vm.runInContext("state.budgetMonths={'2026-11':'10'};state.queue=[{id:'local-a',resource:'transactions',method:'POST',body:{type:'expense',amount:'15',occurred_on:'2026-11-03'}}]",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),25,'complete server summary plus pending writes must be counted');
 vm.runInContext("state={months:{'2026-10':[{id:4,type:'expense',amount:'30',occurred_on:'2026-10-01'}]},categories:[],budgetMonths:{'2026-11':'100'},queue:[{id:4,resource:'transactions',method:'PUT',body:{type:'expense',amount:'40',occurred_on:'2026-11-03'}}]}",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),140,'moving an expense into the budget month adds it once');
 vm.runInContext("state.queue.push({id:4,resource:'transactions',method:'DELETE'});",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),100,'deleting that pending move must remove its contribution');
 vm.runInContext("timeMode='year';$('#year').value='2020'",ctx);assert.equal(vm.runInContext('budgetMonth()',ctx),vm.runInContext('today().slice(0,7)',ctx),'year mode shows explicitly labelled current-month budget');
 const categoryButton=document.querySelector('#profile [data-view=categories]');assert.equal(categoryButton.nextElementSibling.textContent,'Hạn mức chi tiêu');
 vm.runInContext("switchView('budget-settings')",ctx);assert.equal(document.querySelector('#budget-settings').hidden,false);assert.equal(document.querySelector('.bottom-nav').hidden,true);
 vm.runInContext("state={months:{'2026-11':[{id:1,type:'expense',amount:'5',occurred_on:'2026-11-01'}]},budgetPartialMonths:{'2026-11':true},budgetMonths:{'2026-11':'90'},categories:[],queue:[]};timeMode='month';$('#month').value='2026-11'",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),90,'a partial month cache must use the full server total');
 let saves=0;ctx.saveBudget=async(resource,method,body)=>{saves++;assert.equal(resource,'auth_budget');assert.equal(method,'PUT');return {user:{id:55,display_name:'Budget test',phone:'12345678',monthly_budget:body.monthly_budget},csrf_token:'new-csrf'};};vm.runInContext('authFetch=saveBudget',ctx);
 document.querySelector('#budget-amount').value='0';await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(saves,0);
 document.querySelector('#budget-amount').value='250,50';await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(saves,1);assert.equal(vm.runInContext('auth.user.monthly_budget',ctx),'250.50');assert.equal(vm.runInContext('view',ctx),'profile');
 vm.runInContext("switchView('budget-settings')",ctx);document.querySelector('#budget-enabled').checked=false;document.querySelector('#budget-enabled').onchange();assert.equal(document.querySelector('#budget-amount').disabled,true);
 await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(vm.runInContext('auth.user.monthly_budget',ctx),null);assert.equal(document.querySelector('#overview-budget').innerHTML,'');
 console.log('PASS: monthly percentage on three screens, filter independence, pending/moved/deleted expenses, exact limit, animated warning, privacy, save and disable.');
})().catch(error=>{console.error(error);process.exitCode=1;});
