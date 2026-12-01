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
 assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),50);assert(document.querySelector('#overview-budget .budget-spent-limit').textContent.includes('/'));assert(document.querySelector('#overview-budget .budget-spent-limit').textContent.includes('100'));
 assert.equal(document.querySelector('#overview .home-summary-line'),null);assert.equal(document.querySelector('#overview-budget .budget-transaction-count'),null);
 assert(document.querySelector('#overview-budget .budget-card'));for(const selector of ['#transactions']){assert(document.querySelector(selector+' .budget-inline'));assert.equal(document.querySelector(selector+' .budget-card'),null);}
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'50%');
 assert.equal(document.querySelector('#charts .budget-inline'),null);assert.equal(document.querySelector('#charts .budget-card'),null);
 assert(document.querySelector('#transactions .report-totals + .report-budget-placement .budget-inline'),'report budget follows totals inside the summary');assert.equal(document.querySelector('#transactions').firstElementChild.className,'dashboard-panel');

 vm.runInContext("appliedFilters={search:'no matching note',type:'income',category:'',sort:'newest'};timeMode='day';$('#date').value='2026-11-01';render()",ctx);
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'50%','day and income/search filters must not change monthly spending');
 vm.runInContext("timeMode='month';auth.user.monthly_budget='50';render()",ctx);assert.equal(document.querySelector('#overview-budget .budget-tease'),null,'exact 100% is not overspending');
 vm.runInContext("state.queue=[{resource:'transactions',method:'PUT',id:1,body:{type:'expense',amount:'60',occurred_on:'2026-11-01'}}];render()",ctx);
 assert.equal(document.querySelector('#overview-budget .budget-progress-label strong').textContent,'160%');assert(document.querySelector('#overview-budget .budget-wallet'));assert.equal(document.querySelector('#transactions .budget-inline-warning span').textContent,'Đã chi quá hạn mức.');
 vm.runInContext("state.queue.push({resource:'transactions',method:'DELETE',id:2});render()",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),60);
 vm.runInContext("hideMoney=true;render()",ctx);for(const selector of ['#overview-budget','#transactions']){assert.equal(document.querySelector(selector+' .budget-progress-label strong').textContent,'120%');assert(document.querySelector(selector+' [role=progressbar]'));if(selector==='#overview-budget')assert(document.querySelector(selector+' .budget-amounts').textContent.includes('******'));else assert.equal(document.querySelector(selector+' .budget-amounts'),null);}
 vm.runInContext("state={months:{},categories:[],queue:[]};hideMoney=false;render()",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().loaded',ctx),false);assert(document.querySelector('#overview-budget .budget-loading'));
 vm.runInContext("state.budgetMonths={'2026-11':'10'};state.queue=[{id:'local-a',resource:'transactions',method:'POST',body:{type:'expense',amount:'15',occurred_on:'2026-11-03'}}]",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),25,'complete server summary plus pending writes must be counted');
 vm.runInContext("state={months:{'2026-10':[{id:4,type:'expense',amount:'30',occurred_on:'2026-10-01'}]},categories:[],budgetMonths:{'2026-11':'100'},queue:[{id:4,resource:'transactions',method:'PUT',body:{type:'expense',amount:'40',occurred_on:'2026-11-03'}}]}",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),140,'moving an expense into the budget month adds it once');
 vm.runInContext("state.queue.push({id:4,resource:'transactions',method:'DELETE'});",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),100,'deleting that pending move must remove its contribution');
 vm.runInContext("timeMode='year';$('#year').value='2026'",ctx);assert.equal(vm.runInContext('budgetMonth()',ctx),'2026','year mode uses selected year');
 vm.runInContext("state={months:Object.fromEntries(Array.from({length:12},(_,index)=>['2026-'+String(index+1).padStart(2,'0'),[]])),categories:[],queue:[]};state.months['2026-01']=[{id:1,type:'expense',amount:'300',occurred_on:'2026-01-02'}];state.months['2026-12']=[{id:2,type:'expense',amount:'150',occurred_on:'2026-12-02'},{id:3,type:'income',amount:'1000',occurred_on:'2026-12-03'}];auth.user.monthly_budget='50';render()",ctx);
 assert.equal(vm.runInContext('monthlyBudgetProgress().limit',ctx),600);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),450);assert.equal(vm.runInContext('monthlyBudgetProgress().count',ctx),2);
 for(const selector of ['#overview-budget','#transactions'])assert.equal(document.querySelector(selector+' .budget-progress-label strong').textContent,'75%');
 assert.equal(document.querySelector('#overview-budget h2').textContent,'Hạn mức chi tiêu');assert.equal(document.querySelector('#overview-budget .budget-month').textContent,'Năm 2026');
 vm.runInContext("state={months:{},budgetMonths:{'2026':'450'},budgetExpenseCounts:{'2026':2},categories:[],queue:[{id:'local-year',resource:'transactions',method:'POST',body:{type:'expense',amount:'150',occurred_on:'2026-10-01'}}]}",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().percent',ctx),100);assert.equal(vm.runInContext('monthlyBudgetProgress().count',ctx),3);assert.equal(vm.runInContext('monthlyBudgetProgress().over',ctx),false);
 const categoryButton=document.querySelector('#profile [data-view=categories]');assert.equal(categoryButton.nextElementSibling.textContent,'Hạn mức chi tiêu');
 vm.runInContext("switchView('budget-settings')",ctx);assert.equal(document.querySelector('#budget-settings').hidden,false);assert.equal(document.querySelector('.bottom-nav').hidden,true);
 vm.runInContext("state={months:{'2026-11':[{id:1,type:'expense',amount:'5',occurred_on:'2026-11-01'}]},budgetPartialMonths:{'2026-11':true},budgetMonths:{'2026-11':'90'},categories:[],queue:[]};timeMode='month';$('#month').value='2026-11'",ctx);assert.equal(vm.runInContext('monthlyBudgetProgress().spent',ctx),90,'a partial month cache must use the full server total');
 let saves=0;ctx.saveBudget=async(resource,method,body)=>{saves++;assert.equal(resource,'auth_budget');assert.equal(method,'PUT');return {user:{id:55,display_name:'Budget test',phone:'12345678',monthly_budget:body.monthly_budget},csrf_token:'new-csrf'};};vm.runInContext('authFetch=saveBudget',ctx);
 document.querySelector('#budget-amount').value='0';await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(saves,0);
 document.querySelector('#budget-amount').value='250,50';await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(saves,1);assert.equal(vm.runInContext('auth.user.monthly_budget',ctx),'250.50');assert.equal(vm.runInContext('view',ctx),'budget-settings');
 vm.runInContext("switchView('budget-settings')",ctx);document.querySelector('#budget-enabled').checked=false;document.querySelector('#budget-enabled').onchange();assert.equal(document.querySelector('#budget-amount').disabled,true);
 await document.querySelector('#budget-form').onsubmit({preventDefault(){}});assert.equal(vm.runInContext('auth.user.monthly_budget',ctx),null);assert.equal(document.querySelector('#overview-budget').innerHTML,'');
 vm.runInContext("timeMode='month';$('#month').value='2026-11';hideMoney=false;prefs.analyticsGrouping='primary';state={categories:[{id:1,name:'Lương',type:'income'},{id:2,name:'Thưởng',type:'income'},{id:3,name:'Ăn uống',type:'expense'}],months:{'2026-11':[{id:1,type:'income',category_id:1,amount:'750',occurred_on:'2026-11-01'},{id:2,type:'income',category_id:2,amount:'250',occurred_on:'2026-11-02'},{id:3,type:'expense',category_id:3,amount:'500',occurred_on:'2026-11-03'}]},queue:[]};render()",ctx);
 const income=document.querySelector('#income-allocation');assert.equal(income.querySelector('h2').textContent,'Nguồn thu nhập');assert.equal(income.querySelectorAll('.allocation-row').length,2);assert.equal(income.querySelector('small').textContent,'75% tổng thu');assert.equal(income.textContent.includes('Ăn uống'),false);
 vm.runInContext('hideMoney=true;render()',ctx);assert.equal(document.querySelector('#income-allocation .allocation-row strong').textContent,'******');
 vm.runInContext("$('#month').value='2026-12';render()",ctx);assert(document.querySelector('#income-allocation').textContent.includes('Chưa có khoản thu trong kỳ.'));
 console.log('PASS: monthly percentage on three screens, filter independence, pending/moved/deleted expenses, exact limit, animated warning, privacy, save and disable.');
})().catch(error=>{console.error(error);process.exitCode=1;});
