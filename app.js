const apiEndpoint=new URL('./api/finance/index.php',new URL(document.querySelector('script[type="module"][src]')?.getAttribute?.('src')||'./app.js',location.href));
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const currencyChoices=[['VND','Việt Nam đồng'],['USD','Đô la Mỹ'],['EUR','Euro'],['GBP','Bảng Anh'],['JPY','Yên Nhật'],['KRW','Won Hàn Quốc'],['CNY','Nhân dân tệ'],['AUD','Đô la Úc'],['CAD','Đô la Canada'],['SGD','Đô la Singapore'],['THB','Baht Thái']];
const rawMoney = n => new Intl.NumberFormat(I18N.locale(),{style:'currency',currency:prefs.currency,maximumFractionDigits:2}).format(Number(n)||0);
const legacyKey='chi-tieu-ledger-v1';let key='chi-tieu-ledger-guest';
const auth={user:null,ready:false,csrf:'',busy:false,epoch:0};
let pinSessionAuthorization='',pinSessionGeneration=0,budgetAuthorization='';
function clearPinSession(){cancelAutomaticFaceID();pinSessionAuthorization='';pinSessionGeneration++;budgetAuthorization='';}
let initialDataEpoch=null;
const recentTransactionAmounts=new Map();let recentTransactionTimer=null;
function clearRecentTransactionAmounts(){recentTransactionAmounts.clear();clearTimeout(recentTransactionTimer);recentTransactionTimer=null;}
function scheduleRecentTransactionExpiry(){
 clearTimeout(recentTransactionTimer);recentTransactionTimer=null;
 const now=Date.now();for(const [id,expires] of recentTransactionAmounts)if(expires<=now)recentTransactionAmounts.delete(id);
 if(recentTransactionAmounts.size){recentTransactionTimer=setTimeout(()=>{scheduleRecentTransactionExpiry();render();},Math.max(1,Math.min(...recentTransactionAmounts.values())-now));recentTransactionTimer?.unref?.();}
}
function transactionRowMoney(row){
 const expires=recentTransactionAmounts.get(String(row.id))||0;
 return expires>Date.now()&&!moneyPrivacyOptions()[row.type]?rawMoney(row.amount):money(row.amount,row.type);
}
function showAppLoading(message){$('#app-loading-label').textContent=I18N.t(message);$('#app-loading').hidden=false;}
function hideAppLoading(){$('#app-loading').hidden=true;}
let periodPickerActive=false,periodNeedsApply=false;
let state = {categories:[],months:{},queue:[]}, storageOK = true, syncing = false, connected = false, syncError = '', syncFailureCode='', editing = null, view = 'overview';
try { const raw = localStorage.getItem(key); if(raw) state = JSON.parse(raw); localStorage.setItem(key,JSON.stringify(state)); } catch { storageOK = false; }
// Upgrade cached records and pending writes without dropping offline changes.
if(state.modelVersion!==2){
 const legacy=new Map(state.categories.filter(c=>c.parent_id).map(c=>[String(c.id),c.parent_id]));
 for(const q of state.queue)if(q.resource==='categories'&&q.body?.parent_id)legacy.set(String(q.id),q.body.parent_id);
 const upgrade=r=>{if(r&&r.secondary_category_id===undefined&&legacy.has(String(r.category_id))){r.secondary_category_id=r.category_id;r.category_id=legacy.get(String(r.category_id));}return r;};
 Object.values(state.months).flat().forEach(upgrade);
 for(const q of state.queue){if(q.resource==='transactions')upgrade(q.body);else if(q.body)delete q.body.parent_id;}
 state.categories.forEach(c=>delete c.parent_id);state.modelVersion=2;
 try{localStorage.setItem(key,JSON.stringify(state));}catch{storageOK=false;}
}
let categoryManagementType='expense';
const expandedCategoryParents=new Set();
let suppressCategoryRowClick=false;
let timeMode='month',lastPeriodMode='month',analyticsAll=false,hideMoney=false,categoryDrag=null;
let appliedFilters={search:'',type:'',category:'',sort:'newest'};
let prefs={theme:'system',hideMoney:false,currency:'VND',language:'vi',analyticsGrouping:'primary'};
try{prefs={...prefs,...JSON.parse(localStorage.getItem('chi-tieu-preferences')||'{}')};}catch{}
if(!['vi','en','zh'].includes(prefs.language))prefs.language='vi';I18N.setLanguage(prefs.language);$('#language').value=prefs.language;
if(!currencyChoices.some(([code])=>code===prefs.currency))prefs.currency='VND';
$('#currency').innerHTML=currencyChoices.map(([code,name])=>`<option value="${code}">${code} · ${name}</option>`).join('');$('#currency').value=prefs.currency;
if(!['primary','secondary'].includes(prefs.analyticsGrouping))prefs.analyticsGrouping='primary';
hideMoney=!!prefs.hideMoney;
function appPinRequired(feature){
 if(!auth.user?.app_pin_set)return false;
 const defaults={edit:true,budget:true,view:true,categories:true};
 return auth.user.app_pin_requirements?.[feature]??defaults[feature]??false;
}
function moneyPrivacyOptions(){return prefs.moneyPrivacyByUser?.[auth.user?.id||'guest']||{expense:false,income:false};}
function moneyIsHidden(type='expense'){const options=moneyPrivacyOptions();return hideMoney||!!(type==='mixed'?(options.expense||options.income):options[type]);}
const MASKED_MONEY='******';
const money=(n,type='expense')=>moneyIsHidden(type)?MASKED_MONEY:rawMoney(n);
function savePreferences(){try{localStorage.setItem('chi-tieu-preferences',JSON.stringify(prefs));}catch{}}
function applyTheme(){const dark=prefs.theme==='dark'||(prefs.theme==='system'&&window.matchMedia?.('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light';const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#10131a':'#f4f6fa';}
const timeCookieName='so_thu_chi_time_filter';
const viewSettingsRequests=new Map();
function mergeViewSettings(base,patch){
 const result={...base};for(const [section,value] of Object.entries(patch||{}))result[section]=value&&typeof value==='object'?{...(result[section]||{}),...value}:value;return result;
}
function localViewSettings(id){return {language:prefs.localeByUser?.[id]?.language||prefs.language,currency:prefs.localeByUser?.[id]?.currency||prefs.currency,money_privacy:prefs.moneyPrivacyByUser?.[id]||{expense:false,income:false},report_visibility:prefs.reportVisibilityByUser?.[id]||{},hide_money:prefs.moneyVisibilityByUser?.[id]??false};}
function cacheViewSettings(id,settings){
 (prefs.localeByUser??={})[id]={language:settings.language||prefs.language,currency:settings.currency||prefs.currency};
 prefs.language=prefs.localeByUser[id].language;prefs.currency=prefs.localeByUser[id].currency;
 I18N.setLanguage(prefs.language);$('#language').value=prefs.language;$('#currency').value=prefs.currency;
 for(const option of $('#year').options)option.textContent=prefs.language==='zh'?option.value+'年':I18N.t('Năm')+' '+option.value;

 (prefs.moneyPrivacyByUser??={})[id]=settings.money_privacy;(prefs.reportVisibilityByUser??={})[id]=settings.report_visibility;(prefs.moneyVisibilityByUser??={})[id]=settings.hide_money;savePreferences();
}
function hydrateViewSettings(user){
 if(!Object.prototype.hasOwnProperty.call(user,'view_settings'))return;
 const id=user.id,local=localViewSettings(id),pending=prefs.viewSettingsPendingByUser?.[id]||{};
 if(user.view_settings===null)(prefs.viewSettingsPendingByUser??={})[id]=mergeViewSettings(local,pending);
 else for(const key of ['language','currency'])if(!user.view_settings[key]&&pending[key]===undefined){(prefs.viewSettingsPendingByUser??={})[id]??={};prefs.viewSettingsPendingByUser[id][key]=local[key];}
 cacheViewSettings(id,mergeViewSettings({...local,...user.view_settings},prefs.viewSettingsPendingByUser?.[id]||{}));
}
function queueViewSettings(patch){
 if(!auth.user)return;
 const id=auth.user.id;(prefs.viewSettingsPendingByUser??={})[id]=mergeViewSettings(prefs.viewSettingsPendingByUser?.[id]||{},patch);
 cacheViewSettings(id,mergeViewSettings(localViewSettings(id),patch));
}
function flushViewSettings(){
 if(!auth.ready||!auth.user)return Promise.resolve();
 const id=auth.user.id,epoch=auth.epoch;if(viewSettingsRequests.has(id))return viewSettingsRequests.get(id);
 let request;
 request=(async()=>{
  while(auth.user?.id===id&&auth.epoch===epoch){
   const pending=prefs.viewSettingsPendingByUser?.[id];if(!pending||!Object.keys(pending).length)return;
   const patch=JSON.parse(JSON.stringify(pending));
   const response=await authFetch('auth_view_settings','PUT',{settings:patch});
   if(auth.user?.id!==id||auth.epoch!==epoch)return;
   if(!response.user?.view_settings)throw new Error('Máy chủ chưa lưu được cài đặt xem.');
   const remaining=prefs.viewSettingsPendingByUser[id]||{};
   for(const [section,value] of Object.entries(patch)){
    if(value&&typeof value==='object'){
     for(const [key,enabled] of Object.entries(value))if(remaining[section]?.[key]===enabled)delete remaining[section][key];
     if(remaining[section]&&!Object.keys(remaining[section]).length)delete remaining[section];
    }else if(remaining[section]===value)delete remaining[section];
   }
   if(!Object.keys(remaining).length)delete prefs.viewSettingsPendingByUser[id];
   updateAccountProfile(response);
   hideMoney=moneyVisibilityPreference()||!!(auth.user.app_pin_eye&&!pinSessionAuthorization)||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income);
   render();
  }
 })().finally(()=>{if(viewSettingsRequests.get(id)===request)viewSettingsRequests.delete(id);});
 viewSettingsRequests.set(id,request);return request;
}
async function saveViewSettingsPatch(patch){
 const epoch=auth.epoch;queueViewSettings(patch);
 try{await flushViewSettings();if(epoch===auth.epoch&&view==='view-settings')showViewSettingsSaved();}
 catch(error){if(epoch===auth.epoch){const message=navigator.onLine===false?'Đã lưu trên máy. Chờ kết nối mạng để đồng bộ cài đặt.':error.message;if(view==='view-settings')showViewSettingsSaved(message);else toast(message);}}
}
function compactDateLabel(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
 return new Intl.DateTimeFormat(I18N.locale(),{day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(value+'T12:00:00')).filter(part=>['day','month','year'].includes(part.type)).map(part=>part.value).join('/');
}
function compactMonthLabel(value){
 if(!/^\d{4}-\d{2}$/.test(value))return '';
 return new Intl.DateTimeFormat(I18N.locale(),{month:'2-digit',year:'numeric'}).formatToParts(new Date(value+'-01T12:00:00')).filter(part=>['month','year'].includes(part.type)).map(part=>part.value).join('/');
}
function updateCompactDateLabel(){const label=$('#date-compact-label');label.hidden=!['day','month'].includes(timeMode);label.textContent=timeMode==='month'?compactMonthLabel($('#month').value):compactDateLabel($('#date').value);}
function updateTimeControls(){updateCompactDateLabel();updatePeriodNavigation();const canAll=['charts','transactions'].includes(view);for(const id of ['date','month','year'])$('#'+id).hidden=id!==({day:'date',month:'month',year:'year'}[timeMode]);$('.date-control').hidden=false;$('.date-control').setAttribute('aria-hidden',String(timeMode==='all'));document.querySelectorAll('[data-period]').forEach(el=>{el.hidden=el.dataset.period==='all'&&!canAll;const active=el.dataset.period===timeMode;el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));});}
function updatePeriodNavigation(){
 const all=timeMode==='all',unit={day:'Ngày',month:'Tháng',year:'Năm'}[timeMode]||'Tháng';
 $('.period-navigation').hidden=all;
 for(const [id,direction] of [['period-prev',-1],['period-next',1]]){
  const button=$('#'+id);button.setAttribute('aria-label',I18N.t(unit+(direction<0?' trước':' sau')));
  button.disabled=!all&&!adjacentPeriodValue(direction);
 }
}
function adjacentPeriodValue(direction){
 if(timeMode==='all')return null;
 if(timeMode==='year'){
  const value=String(Number($('#year').value)+direction);
  return Array.from($('#year').options).some(option=>option.value===value)?value:null;
 }
 const value=timeMode==='day'?$('#date').value:$('#month').value+'-01';
 const date=new Date(value+'T12:00:00');
 if(timeMode==='day')date.setDate(date.getDate()+direction);else date.setMonth(date.getMonth()+direction);
 const year=date.getFullYear();if(!Number.isFinite(year)||year<1||year>9999)return null;
 const result=String(year).padStart(4,'0')+'-'+String(date.getMonth()+1).padStart(2,'0');
 return timeMode==='day'?result+'-'+String(date.getDate()).padStart(2,'0'):result;
}
function stepPeriod(direction){
 const value=adjacentPeriodValue(direction);if(!value)return;
 $('#'+({day:'date',month:'month',year:'year'}[timeMode])).value=value;
 periodPickerActive=false;updateTimeControls();periodSelectionChanged();
}
function requestedPeriod(){return timeMode==='all'?'all':timeMode==='year'?$('#year').value:timeMode==='day'?$('#date').value.slice(0,7):$('#month').value;}
function persistTimeFilter(){try{const value=encodeURIComponent(JSON.stringify({mode:timeMode==='all'?lastPeriodMode:timeMode}));const url=new URL(location.href);document.cookie=`${timeCookieName}=${value}; Max-Age=31536000; Path=${new URL('./',url).pathname}; SameSite=Lax${url.protocol==='https:'?'; Secure':''}`;}catch{}}
function restoreTimeFilter(){
 const now=today();timeMode='month';$('#date').value=now;$('#month').value=now.slice(0,7);$('#year').value=now.slice(0,4);
 analyticsAll=false;
 lastPeriodMode=timeMode;updateTimeControls();persistTimeFilter();
}
function selectedYear(){return timeMode==='year'?$('#year').value:(timeMode==='day'?$('#date').value:$('#month').value).slice(0,4);}
function inPeriod(date){return timeMode==='all'?true:timeMode==='year'?date.startsWith($('#year').value):timeMode==='day'?date===$('#date').value:date.startsWith($('#month').value);}
function periodName(){if(timeMode==='all')return I18N.t('Tất cả thời gian');if(timeMode==='year')return I18N.language==='zh'?$('#year').value+'年':I18N.t('Năm')+' '+$('#year').value;if(timeMode==='day')return new Date($('#date').value+'T12:00:00').toLocaleDateString(I18N.locale());return new Date($('#month').value+'-01T12:00:00').toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'});}
function periodLoaded(){if(state.allLoaded)return true;if(timeMode==='all')return false;const year=selectedYear();return timeMode==='year'?Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0')).every(m=>Array.isArray(state.months[m])):Array.isArray(state.months[(timeMode==='day'?$('#date').value:$('#month').value).slice(0,7)]);}
function totalBalance(){if(state.totalBalance===undefined)return null;let n=Number(state.totalBalance);const byID=new Map(Object.values(state.months).flat().map(r=>[String(r.id),r]));for(const q of state.queue.filter(q=>q.resource==='transactions')){const old=byID.get(String(q.id));if(old)n-=(old.type==='income'?1:-1)*Number(old.amount);if(q.method!=='DELETE'){n+=(q.body.type==='income'?1:-1)*Number(q.body.amount);byID.set(String(q.id),q.body);}else byID.delete(String(q.id));}return Math.round(n*100)/100;}
const currentYear=Number(today().slice(0,4));$('#year').innerHTML=Array.from({length:Math.max(0,currentYear-2026+1)},(_,i)=>currentYear-i).map(y=>`<option value="${y}">${I18N.language==='zh'?y+'年':I18N.t('Năm')+' '+y}</option>`).join('');
$('#month').value = today().slice(0,7);$('#date').value=today();$('#year').value=today().slice(0,4);$('#theme').value=prefs.theme;applyTheme();window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);restoreTimeFilter();
function save() { try { localStorage.setItem(key,JSON.stringify(state)); return true; } catch { storageOK=false; toast('Bộ nhớ thiết bị không khả dụng. Chưa lưu thay đổi.'); return false; } }
function uid() { return globalThis.crypto?.randomUUID?.() || `req-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function confirmTranslated(message){return confirm(I18N.t(message));}
function toast(message) { $('#toast').textContent=I18N.t(message); $('#toast').hidden=false; clearTimeout(toast.timer); toast.timer=setTimeout(()=>$('#toast').hidden=true,4000); }
function categoryParentID(category){const id=category?.parent_id;return id?String(state.aliases?.[id]??id):'';}
function categoryVisible(category,role){
 if(Object.prototype.hasOwnProperty.call(category,'parent_id'))return role==='primary'?!categoryParentID(category):!!categoryParentID(category);
 return Number(category['show_'+role]??1)!==0;
}
function categoryIsDescendant(category,parentID,categories=categoryData()){
 const byID=new Map(categories.map(c=>[String(c.id),c]));const seen=new Set();let id=categoryParentID(category);
 while(id&&!seen.has(id)){if(id===String(parentID))return true;seen.add(id);id=categoryParentID(byID.get(id));}
 return false;
}
function categoryParentChoices(categories,type,id){
 const currentID=String(state.aliases?.[id]??id);
 if(id&&categories.some(c=>categoryParentID(c)===currentID))return [];
 return categories.filter(c=>c.type===type&&!categoryParentID(c)&&String(c.id)!==currentID);
}
function categorySecondaryVisible(category,parentID){return String(category.id)!==String(parentID);}
function categoryExpansionKey(id){return String(auth.user?.id||'guest')+'|'+id;}
function expandCategoryAncestors(parentID){
 const categories=categoryData(),seen=new Set();let id=String(parentID||'');
 while(id&&!seen.has(id)){seen.add(id);expandedCategoryParents.add(categoryExpansionKey(id));id=categoryParentID(categories.find(c=>String(c.id)===id));}
}
function categoryData() {
 let rows=structuredClone(state.categories);
 for(const q of state.queue){
  if(q.resource==='category_order'){const positions=new Map(q.body.ids.map((id,i)=>[String(id),(i+1)*10]));rows=rows.map(c=>positions.has(String(c.id))?{...c,sort_order:positions.get(String(c.id))}:c);continue;}
  if(q.resource!=='categories')continue;
  const old=rows.find(r=>String(r.id)===String(q.id));rows=rows.filter(r=>String(r.id)!==String(q.id));
  if(q.method!=='DELETE')rows.push({...old,...q.body,id:q.id,sort_order:old?.sort_order??Math.max(0,...rows.map(c=>Number(c.sort_order)||0))+10});
 }
 return rows.sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0)||String(a.id).localeCompare(String(b.id)));
}
function projectedTransactions() {
 let rows=Object.values(state.months).flat();
 for(const q of state.queue.filter(q=>q.resource==='transactions')) {
  const old=rows.find(r=>String(r.id)===String(q.id));rows=rows.filter(r=>String(r.id)!==String(q.id));
  if(q.method!=='DELETE') rows.push({...old,...q.body,created_at_epoch:old?.created_at_epoch??q.created_at_epoch,id:q.id});
 }
 return rows;
}
function compareTransactionNewest(a,b){
 const dateOrder=b.occurred_on.localeCompare(a.occurred_on);if(dateOrder)return dateOrder;
 const createdOrder=(Number(b.created_at_epoch)||0)-(Number(a.created_at_epoch)||0);if(createdOrder)return createdOrder;
 return String(b.id).localeCompare(String(a.id),'en',{numeric:true});
}
function transactionData() {
 const rows=projectedTransactions(),cats=categoryData();
 return rows.filter(r=>inPeriod(r.occurred_on)).map(r=>{
  const c=cats.find(c=>String(c.id)===String(r.category_id)); const p=cats.find(p=>String(p.id)===String(r.secondary_category_id));
  return {...r,category_name:c?.name||r.category_name||'Danh mục',secondary_category_name:p?.name||r.secondary_category_name||null};
 }).sort(compareTransactionNewest);
}
const icons={mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>','vip-sliders':'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',history:'<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',crownMinus:'<path d="m2 8 5 4 5-7 5 7 5-4-3 11H5L2 8Z"/><path d="M10 16h4"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',crown:'<path d="m2 8 5 4 5-7 5 7 5-4-3 11H5L2 8Z"/><path d="M5 16h14"/>',save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',check:'<path d="m5 12 4 4L19 6"/>','system-settings':'<path d="M10.5 3h3l.6 2.4 1.5.9 2.4-.7 1.5 2.6-1.8 1.7v1.8l1.8 1.7-1.5 2.6-2.4-.7-1.5.9-.6 2.4h-3l-.6-2.4-1.5-.9-2.4.7-1.5-2.6 1.8-1.7V9.9L4.5 8.2 6 5.6l2.4.7 1.5-.9z" transform="translate(0 1.2)"/><circle cx="12" cy="12" r="2.6"/>',settings:'<path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 2 3-1 2 2 3-2v-3l3-2-1-3-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>','eye-off':'<path d="m3 3 18 18M10.6 5.1A11 11 0 0 1 12 5c6 0 10 7 10 7a19 19 0 0 1-3.1 3.8M6.1 6.1A22 22 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.9-1.9M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',lock:'<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 6v2"/>',logout:'<path d="M10 3H4v18h6m4-5 5-4-5-4m-6 4h12"/>',group:'<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="15" width="6" height="6" rx="1.5"/><path d="M15 6h3v5M6 15v3h5"/>',     'money-out':'<path d="M3 8V6a2 2 0 0 1 2-2h12v4M3 8h17a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V8Z"/><path d="M21 12h-6v4h6m-3-2h.1"/>', 'money-in':'<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M5 3h14M5 11h1m12 6h1"/><circle cx="12" cy="14" r="3"/>', filter:'<path d="M3 5h18M6 12h12M10 19h4"/>',edit:'<path d="m16 3 5 5M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1z"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',grip:'<path d="M5 7h14M5 12h14M5 17h14"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',home:'<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 8h8M8 12h8M8 16h8"/>',chart:'<path d="M10 3a9 9 0 1 0 11 11H10z"/><path d="M14 2v8h8a9 9 0 0 0-8-8z"/>',report:'<path d="M6 3h12v18H6zM3 3v5h3M9 8h6M9 12h6M9 16h6"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M3 22a9 9 0 0 1 18 0"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',sync:'<path d="M20 7A9 9 0 0 0 4 6L2 9m0-6v6h6M4 17a9 9 0 0 0 16 1l2-3m0 6v-6h-6"/>',food:'<path d="M5 2v7m4-7v7M2 2v5a5 5 0 0 0 10 0V2M7 12v10M20 22V2c-5 3-5 9 0 10"/>',shop:'<path d="M2 3h3l3 13h12l3-10H6"/><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>',house:'<path d="M2 11 12 2l10 9M5 9v13h14V9M10 22v-8h5v8"/>',travel:'<rect x="5" y="2" width="14" height="18" rx="3"/><path d="M5 7h14M5 13h14M8 20v2m8-2v2M8 17h1m6 0h1"/>',work:'<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6V2h8v4M3 12h18M10 12v3h4v-3"/>'};
Object.assign(icons,{
 heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
 coffee:'<path d="M4 8h13v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M7 2v3m4-3v3m4-3v3"/>',
 gift:'<path d="M3 9h18v5H3zM5 14v8h14v-8M12 9v13M12 9C1 9 5-2 12 9c7-11 11 0 0 0Z"/>',
 health:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
 book:'<path d="M12 5C8 2 4 3 2 4v16c3-2 7-1 10 1 3-2 7-3 10-1V4c-2-1-6-2-10 1v16"/>',
 phone:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4M10 5h4"/>',
 game:'<path d="M7 7h10a4 4 0 0 1 4 4l1 7c0 3-3 3-5 0l-1-2H8l-1 2c-2 3-5 3-5 0l1-7a4 4 0 0 1 4-4Z M6 10v5m-2-2h5m7-2h1m1 3h1"/>',
 pet:'<ellipse cx="12" cy="17" rx="6" ry="4"/><ellipse cx="5" cy="9" rx="2" ry="3"/><ellipse cx="19" cy="9" rx="2" ry="3"/><ellipse cx="10" cy="5" rx="2" ry="3"/><ellipse cx="15" cy="5" rx="2" ry="3"/>',
 wallet:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 7V4l14-2v3M21 11h-6v5h6m-3-2.5h.1"/>',
 school:'<path d="m2 8 10-5 10 5-10 5zM6 10v7c4 3 8 3 12 0v-7m4-2v9"/>',
 sport:'<circle cx="12" cy="12" r="10"/><path d="m9 8 6 0 2 6-5 4-5-4zM9 8 6 4m9 4 3-4m-1 10 5 1m-10 3v4m-5-8-5 1"/>',
 plane:'<path d="m22 3-8 18-3-8-8-3zM11 13l7-7"/>'
});
Object.assign(icons,{"love-fund": "<path d=\"M12 20 3 11a5 5 0 0 1 7-7l2 2 2-2a5 5 0 0 1 7 7l-9 9Z\"/><circle cx=\"12\" cy=\"11\" r=\"4\"/><path d=\"M13.5 9.5h-2a1 1 0 0 0 0 2h1a1 1 0 0 1 0 2h-2M12 8v6\"/>", "couple": "<circle cx=\"7\" cy=\"6\" r=\"3\"/><circle cx=\"17\" cy=\"6\" r=\"3\"/><path d=\"M1 20v-3a6 6 0 0 1 9-5m13 8v-3a6 6 0 0 0-9-5m-2 8-4-4a2.5 2.5 0 0 1 4-3 2.5 2.5 0 0 1 4 3z\"/>", "ring": "<circle cx=\"12\" cy=\"15\" r=\"7\"/><path d=\"m8 5 4-4 4 4-4 5zM5 15h2m10 0h2\"/>", "flower": "<circle cx=\"12\" cy=\"9\" r=\"2\"/><path d=\"M12 7c-7-10-12 3-3 3-8 8 7 12 5 2 10 5 10-10 1-6 0-9-10-5-3 1ZM12 14v9m0-3c4 0 6-2 6-4-4 0-6 2-6 4\"/>", "cake": "<path d=\"M3 12h18v10H3zM3 16c3 3 5-3 8 0s5-3 10 0M7 12V8m5 4V8m5 4V8M7 5V3m5 2V2m5 3V3\"/>", "baby": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M10 3c-1 4 4 5 4 1M8 10h.1m8 0h.1m-8 5c2 3 6 3 8 0\"/>", "family": "<circle cx=\"5\" cy=\"6\" r=\"3\"/><circle cx=\"19\" cy=\"6\" r=\"3\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/><path d=\"M1 20v-5a4 4 0 0 1 6-3m16 8v-5a4 4 0 0 0-6-3m-10 10v-1a5 5 0 0 1 10 0v1\"/>", "donate": "<path d=\"m3 16 4-4h5a2 2 0 0 1 0 4h-2m-5 4 3 2 12-7a2 2 0 0 0-2-3l-4 2M1 15l5 7m8-13-4-4a2.5 2.5 0 0 1 4-3 2.5 2.5 0 0 1 4 3z\"/>", "piggy": "<path d=\"M5 8 4 3l6 3c5-1 9 2 10 6h3v5h-3l-2 5h-3l-1-3H9l-1 3H5l-2-6c-4-1-3-6 0-6M10 8h4m4 4h.1\"/>", "bank": "<path d=\"m2 7 10-5 10 5H2zm2 4v7m5-7v7m6-7v7m5-7v7M2 21h20M1 18h22\"/>", "card": "<rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"3\"/><path d=\"M2 9h20M6 16h5\"/>", "cash": "<rect x=\"2\" y=\"5\" width=\"20\" height=\"14\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M5 9h1m12 6h1\"/>", "invest": "<path d=\"M3 21V3m0 18h19M6 15l5-6 4 3 6-8m-5 0h5v5\"/>", "coins": "<ellipse cx=\"8\" cy=\"6\" rx=\"6\" ry=\"3\"/><path d=\"M2 6v5c0 4 12 4 12 0V6M2 11v5c0 4 12 4 12 0m0-7c10-1 10 5 2 6m6-4v6c0 4-6 5-10 3\"/>", "target": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>", "loan": "<path d=\"M4 6h15l-4-4m4 4-4 4M20 18H5l4 4m-4-4 4-4\"/>", "burger": "<path d=\"M3 10a9 9 0 0 1 18 0H3zM2 14h20M3 18h18l-1 4H4zM7 5h.1m5-1h.1m5 1h.1\"/>", "pizza": "<path d=\"M3 3c7-2 15 3 18 10L3 22V3zm0 4c6-2 12 3 14 8M6 11h.1m2 5h.1m4-5h.1\"/>", "noodles": "<path d=\"M2 12h20c-1 7-4 9-10 9S3 19 2 12Zm3 9h14M6 10V2m4 8V2m4 8 6-8m-2 8 4-5\"/>", "fruit": "<path d=\"M12 7c-8-7-13 4-7 12 3 4 5 1 7 1s4 3 7-1c6-8 1-19-7-12Zm0 0V2m0 3c4 0 6-2 6-4-4 0-6 2-6 4\"/>", "drink": "<path d=\"M6 7h12l-2 15H8zM5 7h14M12 7l2-5h6\"/>", "beer": "<path d=\"M5 8v13h11V8m0 2h3c4 0 4 8 0 8h-3M5 8C0 7 3 1 7 4c1-4 7-3 7 0 5-1 7 5 2 5M9 12v5m4-5v5\"/>", "car": "<path d=\"m3 10 3-7h12l3 7v10h-3v-3H6v3H3V10zm0 0h18M6 13h2m8 0h2\"/>", "bike": "<circle cx=\"5\" cy=\"17\" r=\"4\"/><circle cx=\"19\" cy=\"17\" r=\"4\"/><path d=\"m5 17 5-10 5 10m-9-8h7m2-6h3l1 14M8 4h4\"/>", "fuel": "<path d=\"M3 22V3h11v19M5 6h7v5H5zM1 22h15m-2-10h3v6a2 2 0 0 0 4 0V8l-4-4m2 2-2 3 4 3\"/>", "parking": "<rect x=\"3\" y=\"2\" width=\"18\" height=\"20\" rx=\"3\"/><path d=\"M9 18V6h4a4 4 0 0 1 0 8H9\"/>", "boat": "<path d=\"m3 14 9-3 9 3-3 6H6zM6 13V6h12v7M12 6V2M2 22c3-3 5 2 8-1 3-3 5 2 8-1 2-2 3 1 5 0\"/>", "hotel": "<path d=\"M3 22V3h18v19M9 22v-5h6v5M7 7h2m6 0h2M7 12h2m6 0h2\"/>", "beach": "<path d=\"M2 13a11 11 0 0 1 20 0c-2-2-4-2-6 0-2-2-5-2-7 0-3-2-5-2-7 0Zm10-8v14a3 3 0 0 0 6 0M12 1v3\"/>", "suitcase": "<rect x=\"3\" y=\"6\" width=\"18\" height=\"15\" rx=\"3\"/><path d=\"M8 6V2h8v4M8 10v7m8-7v7M6 21v1m12-1v1\"/>", "electricity": "<path d=\"m13 2-10 12h8l-1 8 11-13h-9z\"/>", "water": "<path d=\"M12 2S3 12 3 16a9 9 0 0 0 18 0c0-4-9-14-9-14ZM7 16c0 3 2 4 4 4\"/>", "wifi": "<path d=\"M2 7a17 17 0 0 1 20 0M5 11a12 12 0 0 1 14 0m-11 4a7 7 0 0 1 8 0m-4 4h.1\"/>", "repair": "<path d=\"M21 3a6 6 0 0 1-8 8L5 21a3 3 0 0 1-4-4l10-8a6 6 0 0 1 8-8l-4 4 4 2z\"/>", "furniture": "<path d=\"M4 12V5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7M4 10c-5 0-4 8 0 8h16c4 0 5-8 0-8v5H4v-5Zm0 8v4m16-4v4\"/>", "clean": "<path d=\"m16 2-7 10M5 13l5-3 11 8-9 5-7-10Zm2 3 5-3m-2 6 5-3\"/>", "clothes": "<path d=\"m8 3-6 4 3 5 3-2v12h8V10l3 2 3-5-6-4c-1 4-7 4-8 0Z\"/>", "shoe": "<path d=\"m3 7 5 2 3 6 10 3v4H2V9zm8 8 2-3m1 4 2-3\"/>", "beauty": "<path d=\"M7 22V10h10v12H7Zm2-12V4l6-3v9M7 17h10\"/>", "hair": "<circle cx=\"5\" cy=\"18\" r=\"3\"/><circle cx=\"19\" cy=\"18\" r=\"3\"/><path d=\"m7 16 12-14M17 16 5 2m7 7v3\"/>", "pill": "<path d=\"m4 12 8-8a6 6 0 0 1 8 8l-8 8a6 6 0 0 1-8-8Zm4-4 8 8\"/>", "hospital": "<path d=\"M4 22V7h16v15M9 7V2h6v5M8 11h8m-4-3v6M9 22v-5h6v5\"/>", "fitness": "<path d=\"m6 3 15 15M2 6l4-4 4 4-4 4zm12 12 4-4 4 4-4 4zM1 3l2-2m18 22 2-2\"/>", "cinema": "<rect x=\"2\" y=\"3\" width=\"20\" height=\"18\" rx=\"2\"/><path d=\"M7 3v18m10-18v18M2 8h5m-5 8h5m10-8h5m-5 8h5m-12-8 5 4-5 4z\"/>", "music": "<path d=\"M9 18V4l12-2v14M9 8l12-2\"/><ellipse cx=\"5\" cy=\"19\" rx=\"4\" ry=\"3\"/><ellipse cx=\"17\" cy=\"17\" rx=\"4\" ry=\"3\"/>", "camera": "<path d=\"M2 7h5l2-4h6l2 4h5v14H2z\"/><circle cx=\"12\" cy=\"13\" r=\"4\"/>", "laptop": "<path d=\"M4 17V3h16v14M2 17h20v4H2z\"/>", "cloud": "<path d=\"M7 18h12a4 4 0 0 0 0-8A7 7 0 0 0 5 8a5 5 0 0 0 2 10Z\"/>", "code": "<path d=\"m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18\"/>", "printer": "<path d=\"M6 7V2h12v5M6 18H2V7h20v11h-4M6 13h12v9H6zm12-3h.1\"/>", "shield": "<path d=\"m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6zm-5 10 3 3 7-7\"/>", "calendar": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M7 2v5m10-5v5M3 10h18m-13 4h2m4 0h2m-8 4h2\"/>", "globe": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><ellipse cx=\"12\" cy=\"12\" rx=\"4\" ry=\"10\"/><path d=\"M2 12h20\"/>", "star": "<path d=\"m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z\"/>", "bag": "<path d=\"M3 7h18l-1 15H4zM8 7V5a4 4 0 0 1 8 0v2\"/>", "subscription": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"15\" rx=\"3\"/><path d=\"m10 9 6 4-6 4zM8 2h8\"/>"});
Object.assign(icons,{
 'salary':'<path d="M3 7h18v13H3zM8 7V4h8v3M3 12h18m-11 4h4"/>',
 'bonus':'<path d="M4 3h16l-3 5H7zM9 8v3m6-3v3M12 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3v4m-2-2h4"/>',
 'storefront':'<path d="M3 10l2-6h14l2 6M3 10c0 4 6 4 6 0 0 4 6 4 6 0 0 4 6 4 6 0M5 13v8h14v-8m-9 8v-5h4v5"/>',
 'other-income':'<path d="M3 12h18v9H3zM12 2v7M8 5l4 4 4-4m-6 7h4"/>',
 'invoice':'<path d="M5 2h14v20l-3-2-4 2-4-2-3 2zM8 7h8m-8 5h8m-8 5h4"/>',
 'tax':'<path d="M5 2h14v20H5zM8 6h8m-7 12 6-8m-6 1h.1m5 6h.1"/>',
 'social':'<path d="M3 4h14v10H9l-4 3v-3H3zM9 17h6l4 3v-3h2V8h-2M6 8h8m-8 3h5"/>',
 'ceremony':'<path d="M3 7h18v13H3zM3 8l9 6 9-6m-9-3 2-2m-2 2-2-2M6 17h3m6 0h3"/>',
 'rice':'<path d="M3 12h18c-1 6-4 9-9 9s-8-3-9-9ZM5 12a7 7 0 0 1 14 0M8 8l1 1m5-2 1 1"/>',
 'bread':'<path d="M3 17C3 10 12 3 18 3c3 0 4 2 3 5-2 6-9 13-15 13-2 0-3-2-3-4ZM8 12l3 3m1-7 3 3m1-7 3 3"/>',
 'groceries':'<path d="M2 10h20l-3 10H5zM6 10l4-7m8 7-4-7M9 13v4m6-4v4"/>',
 'motorbike':'<path d="M2 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm14 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM5 17l4-7h7l3 7M16 10l-2-6h-3M7 13h9"/>',
 'taxi':'<path d="M3 11l3-5h12l3 5v8H3zM3 11h18M9 6V3h6v3M6 15h2m8 0h2M5 19v2m14-2v2"/>',
 'ticket':'<path d="M2 6h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4zM15 7v2m0 2v2m0 2v2"/>',
 'rent':'<path d="M2 10l10-8 10 8M5 9v12h14V9M9 21v-7h6v7m-2-3h.1"/>',
 'delivery':'<path d="M2 5h13v13H2zM15 9h4l3 4v5h-7M5 19a2 2 0 1 0 4 0m8 0a2 2 0 1 0 4 0M5 9h6"/>',
 'laundry':'<path d="M4 2h16v20H4zM4 7h16M7 5h1m3 0h1M8 14a4 4 0 1 0 8 0 4 4 0 0 0-8 0Zm0 0c3-2 5 2 8 0"/>',
 'dental':'<path d="M12 5C7 0 2 4 4 10c2 5 2 11 5 11 2 0 1-7 3-7s1 7 3 7c3 0 3-6 5-11 2-6-3-10-8-5Z"/>',
 'tuition':'<path d="M2 7l10-4 10 4-10 4zM6 9v5l6 3 6-3V9M17 19h5m-5 3h5"/>',
 'headphones':'<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2zm14 0h4v5a2 2 0 0 1-2 2h-2z"/>',
 'misc':'<path d="M4 6h16l2 4H2zM4 10v10h16V10M8 15h.1m3.9 0h.1m3.9 0h.1"/>'
});
Object.assign(icons,{
 'wedding':'<path d="M14 12a5 5 0 1 1-4-5m0 5a5 5 0 1 0 4-5M9 4l3-3 3 3-3 3z"/>',
 'housewarming':'<path d="M2 10l10-8 10 8M5 9v12h14V9m-7 9-4-4c-2-3 2-5 4-2 2-3 6-1 4 2z"/>',
 'gift-money':'<path d="M5 3h14v9H5zM9 7h6M2 18l4-4h5a2 2 0 0 1 0 4H8m-4 3 5 1 12-6a2 2 0 0 0-2-3l-5 3"/>',
 'red-envelope':'<path d="M6 2h12v20H6zM6 5l6 5 6-5m-9 9h6m-5 3h4"/>',
 'dining-out':'<path d="M2 18h20M4 15a8 8 0 0 1 16 0zM12 7V4m-2 0h4M5 21h14"/>',
 'pantry':'<path d="M3 9h12l-2 12H5zM5 9V4h8v5m-6 4h4m-4 4h4m6-7h5v11h-5zm0-3h5"/>',
 'party':'<path d="m3 21 4-13 9 9zM9 12l-2 5m6-4 5-7m-2 8 5-2M10 6l2-3m7 1 2-2m-2 7h2"/>',
 'fruit-snacks':'<path d="M10 9c-5-4-10 1-7 7 2 5 5 4 7 3 2 1 4 2 6-1M10 9V4m0 3c4 0 6-2 6-4-4 0-6 2-6 4m5 5h7l-1 9h-5z"/>',
 'fashion':'<path d="m7 3-5 3 2 4 3-1v6h8V9l3 1 2-4-5-3c-2 3-6 3-8 0Zm7 13 4 1 2 3h2v2H11v-4z"/>',
 'personal-care':'<path d="M4 10h8v12H4zM6 10V6h4v4M8 6V3h5m3 6 5 2-1 8h-3zm0 10h4v3h-4z"/>',
 'appliances':'<path d="M5 2h14v20H5zM5 9h14M8 5v2m0 5v4"/>',
 'electronics':'<path d="M2 4h17v12H2zm4 17h7m-3-5v5m5-11h7v12h-7zm3 9h1"/>'
});
const categoryIconGroups=[["Yêu thích & gia đình", [["wedding", "Mừng cưới"], ["housewarming", "Mừng tân gia"], ["gift-money", "Tiền biếu"], ["red-envelope", "Lì xì"], ["social", "Giao lưu"], ["ceremony", "Hiếu hỉ, tiền mừng"], ["auto", "Tự động"], ["love-fund", "Quỹ tình yêu"], ["heart", "Tình yêu"], ["couple", "Hẹn hò"], ["ring", "Cưới hỏi"], ["flower", "Hoa"], ["gift", "Quà tặng"], ["cake", "Sinh nhật"], ["baby", "Em bé"], ["family", "Gia đình"], ["pet", "Thú cưng"], ["donate", "Cho tặng"]]], ["Tiền bạc & công việc", [["salary", "Lương"], ["bonus", "Thưởng"], ["storefront", "Kinh doanh"], ["other-income", "Thu khác"], ["invoice", "Hóa đơn dịch vụ"], ["tax", "Thuế"], ["wallet", "Ví tiền"], ["piggy", "Tiết kiệm"], ["bank", "Ngân hàng"], ["card", "Thẻ"], ["cash", "Tiền mặt"], ["coins", "Tiền lẻ"], ["invest", "Đầu tư"], ["target", "Mục tiêu"], ["loan", "Vay nợ"], ["work", "Công việc"], ["report", "Hóa đơn"], ["shield", "Bảo hiểm"]]], ["Ăn uống", [["dining-out", "Ăn ngoài"], ["pantry", "Thực phẩm, gia vị"], ["party", "Tiệc tùng"], ["fruit-snacks", "Hoa quả, ăn vặt"], ["rice", "Cơm"], ["bread", "Bánh mì"], ["groceries", "Đi chợ, thực phẩm"], ["food", "Ăn uống"], ["coffee", "Cà phê"], ["burger", "Ăn nhanh"], ["pizza", "Pizza"], ["noodles", "Bún phở"], ["fruit", "Trái cây"], ["drink", "Đồ uống"], ["beer", "Ăn nhậu"]]], ["Đi lại & du lịch", [["motorbike", "Xe máy"], ["taxi", "Taxi, xe công nghệ"], ["ticket", "Vé xe, vé tàu"], ["travel", "Xe buýt"], ["car", "Ô tô"], ["bike", "Xe đạp"], ["fuel", "Xăng xe"], ["parking", "Gửi xe"], ["plane", "Máy bay"], ["boat", "Tàu thuyền"], ["hotel", "Khách sạn"], ["beach", "Nghỉ dưỡng"], ["suitcase", "Hành lý"], ["globe", "Du lịch"]]], ["Nhà cửa & mua sắm", [["fashion", "Quần áo, giày dép"], ["personal-care", "Đồ dùng cá nhân"], ["appliances", "Gia dụng, điện máy"], ["rent", "Tiền thuê nhà"], ["delivery", "Giao hàng"], ["laundry", "Giặt ủi"], ["house", "Nhà ở"], ["electricity", "Tiền điện"], ["water", "Tiền nước"], ["wifi", "Internet"], ["repair", "Sửa chữa"], ["furniture", "Nội thất"], ["clean", "Dọn dẹp"], ["shop", "Mua sắm"], ["bag", "Túi xách"], ["clothes", "Quần áo"], ["shoe", "Giày dép"], ["beauty", "Mỹ phẩm"], ["hair", "Cắt tóc"]]], ["Sức khỏe & học tập", [["dental", "Nha khoa"], ["tuition", "Học phí"], ["health", "Sức khỏe"], ["pill", "Thuốc"], ["hospital", "Khám bệnh"], ["fitness", "Tập luyện"], ["sport", "Thể thao"], ["school", "Học tập"], ["book", "Sách"]]], ["Giải trí & công nghệ", [["electronics", "Đồ công nghệ"], ["headphones", "Tai nghe"], ["misc", "Chi phí khác"], ["game", "Trò chơi"], ["cinema", "Xem phim"], ["music", "Âm nhạc"], ["camera", "Chụp ảnh"], ["phone", "Điện thoại"], ["laptop", "Máy tính"], ["cloud", "Lưu trữ"], ["code", "Phần mềm"], ["printer", "In ấn"], ["subscription", "Đăng ký"], ["calendar", "Sự kiện"], ["star", "Sở thích"], ["user", "Cá nhân"], ["grid", "Khác"]]]];
const categoryIconChoices=categoryIconGroups.flatMap(group=>group[1]);
const categoryIconsByName=new Map([
 ["quà tặng", "gift"],
 ["hiếu hỉ, quà", "ceremony"],
 ["mừng cưới", "wedding"],
 ["mừng tân gia", "housewarming"],
 ["tiền biếu", "gift-money"],
 ["lì xì", "red-envelope"],
 ["ăn ngoài", "dining-out"],
 ["thực phẩm, gia vị", "pantry"],
 ["tiệc tùng", "party"],
 ["hoa quả, ăn vặt", "fruit-snacks"],
 ["quần áo, giày dép", "fashion"],
 ["đồ dùng cá nhân", "personal-care"],
 ["gia dụng, điện máy", "appliances"],
 ["đồ công nghệ", "electronics"],
]);
function categorySymbol(c){return c?.icon&&c.icon!=='auto'&&icons[c.icon]?c.icon:categoryIconsByName.get(c?.name?.trim().toLocaleLowerCase('vi'))||catStyle(c?.name||'').icon;}
function iconSearchText(value){return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');}
function iconPickerResults(selected,search=''){const needle=iconSearchText(search.trim());const sections=categoryIconGroups.map(([title,items])=>{const found=items.filter(([value,label])=>!needle||iconSearchText(label+' '+title+' '+I18N.t(label)+' '+I18N.t(title)).includes(needle));return found.length?`<div class="icon-group-title">${esc(title)}</div>${found.map(([value,label])=>`<button type="button" data-category-icon="${value}" class="${value===selected?'selected':''}" title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="${value===selected}">${icon(value==='auto'?'grid':value)}<small>${esc(label)}</small></button>`).join('')}`:'';}).join('');return sections||'<p class="icon-search-empty">Không tìm thấy biểu tượng. Thử từ khác nhé.</p>';}
function categoryIconPicker(selected){const label=categoryIconChoices.find(([value])=>value===selected)?.[1]||'Tự động';return `<div class="field"><span>Biểu tượng · <span id="chosen-icon-label">${esc(label)}</span></span><input type="hidden" id="category-icon" name="icon" value="${esc(selected)}"><input id="icon-search" type="search" placeholder="Tìm icon: tình yêu, ăn uống, xe…" aria-label="Tìm biểu tượng" autocomplete="off"><div id="icon-results" class="category-icon-palette" role="group" aria-label="Chọn biểu tượng">${iconPickerResults(selected)}</div></div>`;}
function moneyVisibilityIcon(hidden){
 return `<svg class="money-visibility-icon" viewBox="0 0 30 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="24" height="17" rx="3"/><path d="M6 7h2M20 7h2M6 16h2"/><circle cx="14" cy="11.5" r="3.2"/><path d="M14 9.7v3.6"/><path class="money-eye-backing" d="M9 21s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><path d="M10 21s3-4.5 8-4.5 8 4.5 8 4.5-3 4.5-8 4.5-8-4.5-8-4.5Z"/><circle cx="18" cy="21" r="2"/>${hidden?'<path class="money-eye-slash" d="m10 14 16 12"/>':''}</svg>`;
}
function icon(name){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.report}</svg>`;}
const colors=['#9986da','#58b6ab','#d1a377','#de8e9e','#819cd4','#72b8cd','#9fb88a'];
function catStyle(name){if(/quỹ.*(tình yêu|ty)|tình yêu/i.test(name))return {icon:'love-fund',color:colors[0]};if(/ăn|uống|phê|đồ ăn/i.test(name))return {icon:'food',color:colors[1]};if(/mua|sắm|áo/i.test(name))return {icon:'shop',color:colors[2]};if(/nhà|điện|hóa|internet/i.test(name))return {icon:'house',color:colors[3]};if(/di chuyển|đi lại|xe|taxi/i.test(name))return {icon:'travel',color:colors[5]};if(/lương|kinh doanh/i.test(name))return {icon:'work',color:colors[6]};return {icon:'report',color:colors[0]};}
const categoryPalette=[['#1765DA','Xanh dương'],['#0091FF','Xanh biển'],['#00A6C8','Xanh ngọc biển'],['#008F83','Xanh cổ vịt'],['#15965B','Xanh lá'],['#4EAB29','Xanh cỏ'],['#9BAD12','Xanh chanh'],['#E2AF00','Vàng'],['#EF8B17','Cam vàng'],['#F56B25','Cam'],['#E44848','Đỏ'],['#CE315B','Đỏ hồng'],['#E64B91','Hồng'],['#BB49B8','Tím hồng'],['#9253DE','Tím'],['#6554D9','Chàm'],['#3A79A0','Xanh thép'],['#9C6B45','Nâu'],['#697789','Xám xanh'],['#354052','Than']];
function categoryColor(c){return /^#[0-9a-f]{6}$/i.test(c?.color||'')?c.color:catStyle(c?.name||'').color;}
function categoryInk(c){const hex=categoryColor(c).slice(1);const rgb=[0,2,4].map(offset=>parseInt(hex.slice(offset,offset+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];return luminance>.179?'#142033':'#FFFFFF';}
function categoryColorByName(name,type,fallback){return categoryColor(categoryData().find(c=>c.name===name&&c.type===type)||{name,color:fallback});}
function colorPicker(selected){return `<div class="field"><span>Màu danh mục</span><input type="hidden" name="color" id="category-color" value="${esc(selected)}"><div class="color-palette" role="group" aria-label="Màu danh mục">${categoryPalette.slice(0,19).map(([color,name])=>`<button type="button" data-color="${color}" class="color-swatch ${color.toUpperCase()===selected.toUpperCase()?'selected':''}" style="--swatch:${color};color:${['#9BAD12','#E2AF00','#EF8B17','#4EAB29'].includes(color)?'#182136':'#FFFFFF'}" aria-label="${name}" title="${name}" aria-pressed="${color.toUpperCase()===selected.toUpperCase()}"><span>✓</span></button>`).join('')}<label class="color-swatch custom-color ${categoryPalette.slice(0,19).some(([color])=>color.toUpperCase()===selected.toUpperCase())?'':'selected'}" style="--swatch:${esc(selected)}" title="Màu tùy chỉnh"><input type="color" id="custom-category-color" value="${esc(selected)}" aria-label="Màu tùy chỉnh"><b aria-hidden="true">+</b></label></div></div>`;}
function transactionSecondaryMarkup(row){
 const categories=categoryData(),id=state.aliases?.[row.secondary_category_id]??row.secondary_category_id;
 const category=categories.find(c=>String(c.id)===String(id)),name=category?.name||row.secondary_category_name||'';
 if(!name)return '';
 const parentID=categoryParentID(category),primaryID=String(state.aliases?.[row.category_id]??row.category_id);
 const parent=parentID&&parentID!==primaryID?categories.find(c=>String(c.id)===parentID):null;
 const tag=value=>`<small class="secondary-tag" data-user-text>${esc(value)}</small>`;
 return `<span class="transaction-category-tags">${parent?tag(parent.name)+'<svg class="category-tag-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>':''}${tag(name)}</span>`;
}
function row(r) {const style={icon:categorySymbol(categoryData().find(c=>String(c.id)===String(r.category_id))||{name:r.category_name,icon:r.category_icon})};return `<div class="transaction-row"><button class="transaction-main" data-edit="transaction" data-id="${esc(r.id)}"><span class="transaction-icon" style="--category-color:${categoryColor(categoryData().find(c=>String(c.id)===String(r.category_id))||{name:r.category_name,color:r.category_color})}">${icon(style.icon)}</span><span class="transaction-info"><strong data-user-text>${esc(r.category_name)}</strong>${transactionSecondaryMarkup(r)}${r.note?`<small data-user-text>${esc(r.note)}</small>`:''}${String(r.id).startsWith('local-')?'<small>Đã lưu trên máy · Chờ mạng để đồng bộ</small>':''}</span><span class="transaction-amount ${r.type}">${moneyIsHidden(r.type)?'':r.type==='income'?'+':'−'}${transactionRowMoney(r)}</span></button></div>`;}
let chartType='expense',chartDetail=null;
function effectiveCategoryID(r,mode=prefs.analyticsGrouping,categories=categoryData()){
 const rawID=mode==='secondary'&&r.secondary_category_id?r.secondary_category_id:r.category_id;
 let id=state.aliases?.[rawID]??rawID;
 if(mode!=='secondary')return id;
 const seen=new Set();
 while(!seen.has(String(id))){
  seen.add(String(id));const category=categories.find(c=>String(c.id)===String(id)),parent=categoryParentID(category);
  if(!parent||!categories.some(c=>String(c.id)===parent&&c.type===r.type)||seen.has(parent))break;
  id=parent;
 }
 return id;
}
function grouping(rows,type,mode=prefs.analyticsGrouping){
 const groups=new Map(),cats=categoryData();
 for(const r of rows.filter(r=>r.type===type)){
  const secondary=mode==='secondary'&&!!r.secondary_category_id;
  const id=effectiveCategoryID(r,mode,cats);
  const category=cats.find(c=>String(c.id)===String(id));
  const name=category?.name||(secondary?r.secondary_category_name:r.category_name)||'Danh mục';
  const key=String(id),group=groups.get(key)||{name,cents:0,id};group.cents+=Math.round(Number(r.amount)*100);groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>b.cents-a.cents).map(g=>[g.name,g.cents/100,g.id]);
}
function groupedCategory(id,name,type,fallback){return categoryData().find(c=>String(c.id)===String(id))||{name,color:fallback};}
function groupingLabel(){return prefs.analyticsGrouping==='secondary'?'Theo danh mục phụ':'Theo danh mục chính';}
function chartMoney(value){
 if(moneyIsHidden(chartType))return MASKED_MONEY;
 const amount=Number(value)||0,absolute=Math.abs(amount);
 const unit=absolute>=1e9?1e9:absolute>=1e6?1e6:0;
 if(!unit)return rawMoney(amount);
 const labels={vi:['triệu','tỷ'],en:['million','billion'],zh:['百万','十亿']};
 const label=(labels[prefs.language]||labels.vi)[unit===1e9?1:0];
 const currencyUnit=prefs.currency;
 const rounded=Math.round(absolute/unit*10)*(unit/10);
 const approximate=Math.abs(absolute-rounded)>0.005;
 return (approximate?'~':'')+new Intl.NumberFormat(I18N.locale(),{maximumFractionDigits:1}).format(amount/unit)+' '+label+' '+currencyUnit;
}
function fitChartAmount(){
 const amount=document.querySelector('.donut strong');
 if(!amount||!amount.parentElement)return;
 amount.style.fontSize='13px';
 const available=amount.clientWidth,needed=amount.scrollWidth;
 if(available>0&&needed>available)amount.style.fontSize=(Math.floor(13*available/needed*100)/100)+'px';
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(fitChartAmount).observe(document.querySelector('#chart-content'));
function chartDonutItems(groups){
 const items=groups.slice(0,5).map(([name,amount,id],index)=>({name,amount,user:true,color:categoryColor(groupedCategory(id,name,chartType,colors[index%colors.length]))}));
 if(groups.length>5){
  const amount=groups.slice(5).reduce((sum,item)=>sum+item[1],0);
  items.push({name:I18N.t('Còn lại'),amount,user:false,color:'var(--muted)'});
 }
 return items;
}
function chartLegendMarkup(items,total){
 return items.map(item=>`<div><i style="background:${item.color}"></i><span ${item.user?'data-user-text':''}>${esc(item.name)}</span><b>${(item.amount/total*100).toLocaleString(I18N.locale(),{maximumFractionDigits:1})}%</b></div>`).join('');
}
function renderChart(rows){
 const groups=grouping(rows,chartType),total=groups.reduce((sum,group)=>sum+group[1],0);
 const items=chartDonutItems(groups);
 let offset=0;
 const stops=total?items.map(({amount,color})=>{
  const start=offset;
  offset+=amount/total*100;
  return `${color} ${start}% ${offset}%`;
 }):[];
 $('#chart-content').innerHTML=total?`<div class="chart-top"><div class="donut" style="background:conic-gradient(${stops.join(',')})"><div><small>${chartType==='expense'?'Tổng chi tiêu':'Tổng thu nhập'}</small><strong>${money(total,chartType)}</strong>${!moneyIsHidden(chartType)&&Math.abs(total)>=1e6?`<span class="donut-compact">${esc(chartMoney(total))}</span>`:''}</div></div><div class="legend">${chartLegendMarkup(items,total)}</div></div><div class="analytics-section-title">${groupingLabel()}</div><div class="chart-rows">${groups.map(([name,n,categoryID],i)=>`<button type="button" class="chart-row chart-category-button" data-chart-category="${esc(categoryID)}" aria-haspopup="dialog"><span class="transaction-icon" style="--category-color:${categoryColor(groupedCategory(categoryID,name,chartType,colors[i%colors.length]))}">${icon(categorySymbol(groupedCategory(categoryID,name,chartType)))}</span><div><div class="bar-label"><span data-user-text>${esc(name)}</span><span>${money(n,chartType)}</span></div><div class="bar"><span style="width:${n/total*100}%;background:${categoryColor(groupedCategory(categoryID,name,chartType,colors[i%colors.length]))}"></span></div><small>${(n/total*100).toLocaleString(I18N.locale(),{maximumFractionDigits:1})}%</small></div><span class="detail-chevron" aria-hidden="true">›</span></button>`).join('')}</div>`:`<div class="empty">Chưa có dữ liệu trong khoảng thời gian này.</div>`;fitChartAmount();}
function chartDetailRows(detail=chartDetail){if(!detail)return [];return (detail.period?projectedTransactions().filter(r=>detail.period==='all'||r.occurred_on.startsWith(detail.period)):transactionData()).filter(r=>r.type===detail.type&&(detail.categoryID===null||String(effectiveCategoryID(detail.budget?{...r,secondary_category_id:null}:r,detail.budget?'secondary':detail.mode))===String(detail.categoryID))&&(!detail.date||r.occurred_on.startsWith(detail.date)));}
function detailBreakdownParentID(row,mode){
 const id=mode==='secondary'&&row.secondary_category_id?row.secondary_category_id:row.category_id;
 return effectiveCategoryID({...row,category_id:id,secondary_category_id:null},'secondary');
}
function detailBreakdownRawID(row,mode){const id=mode==='secondary'&&row.secondary_category_id?row.secondary_category_id:row.category_id;return state.aliases?.[id]??id;}
function detailBreakdownMarkup(base,mode){
 const parents=new Map();
 for(const row of base){const id=String(detailBreakdownParentID(row,mode));if(!parents.has(id))parents.set(id,[]);parents.get(id).push(row);}
 return [...parents].sort((a,b)=>b[1].reduce((n,r)=>n+Number(r.amount),0)-a[1].reduce((n,r)=>n+Number(r.amount),0)).map(([id,rows])=>{
  const category=categoryData().find(c=>String(c.id)===id),children=new Map();
  for(const row of rows){
   const childMode=mode==='primary'?'secondary':mode;
   const raw=String(detailBreakdownRawID(row,childMode));
   if(!children.has(raw))children.set(raw,[]);children.get(raw).push(row);
  }
  const item=(categoryID,items,child=false)=>{
   const c=categoryData().find(c=>String(c.id)===String(categoryID)),label=c?.name||(mode==='secondary'?items[0]?.secondary_category_name:items[0]?.category_name)||'Danh mục';
   return `<button type="button" class="detail-subgroup ${child?'detail-child-subgroup':''} ${String(chartDetail.subcategory)===String(categoryID)&&(chartDetail.subcategoryLevel==='child')===child?'selected':''}" data-detail-subcategory="${esc(categoryID)}" data-detail-level="${child?'child':'parent'}" data-detail-child-mode="${child&&mode==='primary'?'secondary':mode}" data-detail-parent="${esc(id)}"><span class="transaction-icon" style="--category-color:${categoryColor(c)}">${icon(categorySymbol(c))}</span><span class="detail-subgroup-label"><strong data-user-text>${esc(label)}</strong><small>${items.length} giao dịch</small></span><strong class="${chartDetail.type}">${money(items.reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100,chartDetail.type)}</strong></button>`;
  };
  const hasChildren=[...children.keys()].some(key=>key!==id),expanded=!!chartDetail.expandedParents?.includes(id);
  return hasChildren?`<div class="detail-category-tree"><div class="detail-tree-parent">${item(id,rows)}<button type="button" class="detail-tree-toggle" data-detail-expand="${esc(id)}" aria-expanded="${expanded}" aria-controls="detail-children-${esc(id)}" aria-label="${I18N.t('Xem danh mục con')} ${esc(category?.name||'')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div><div id="detail-children-${esc(id)}" class="detail-tree-children" ${expanded?'':'hidden'}>${[...children].sort(([a],[b])=>Number(b===id)-Number(a===id)).map(([key,items])=>item(key,items,true)).join('')}</div></div>`:`<div class="detail-tree-parent">${item(id,rows)}<span class="detail-tree-arrow-space" aria-hidden="true"></span></div>`;
 }).join('');
}
function sortedChartDetailRows(detail=chartDetail){
 if(!detail)return [];
 const breakdownMode=detail.mode==='secondary'?'primary':'secondary';
 const rows=chartDetailRows(detail).filter(r=>detail.subcategory===null||String(detail.subcategoryLevel==='child'?detailBreakdownRawID(r,detail.subcategoryChildMode||breakdownMode):detailBreakdownParentID(r,breakdownMode))===String(detail.subcategory)&&(detail.subcategoryLevel!=='child'||!detail.subcategoryParent||String(detailBreakdownParentID(r,breakdownMode))===String(detail.subcategoryParent)));
 return sortDetailRows(rows,detail.sort);
}
function sortDetailRows(rows,sort){
 const latest=compareTransactionNewest;
 return rows.sort((a,b)=>sort==='oldest'?-latest(a,b):sort==='highest'?Number(b.amount)-Number(a.amount)||latest(a,b):sort==='lowest'?Number(a.amount)-Number(b.amount)||latest(a,b):latest(a,b));
}
function detailTransactionMarkup(rows,detail=chartDetail){
 if(!rows.length)return '<div class="empty compact">Chưa có giao dịch</div>';
 const item=r=>row(r).replace(/<button class="transaction-main" data-edit="transaction" data-id="[^"]*">/,'<div class="transaction-main">').replace('</button>','</div>');
 const dateOptions={day:'numeric',month:'short',year:'numeric'};
 const datedItem=r=>item(r).replace('</strong>','</strong><small class="detail-transaction-date">'+esc(new Date(r.occurred_on+'T12:00:00').toLocaleDateString(I18N.locale(),dateOptions))+'</small>');
 if(['highest','lowest'].includes(detail?.sort))return rows.map(datedItem).join('');
 const grouping=detailPeriodGrouping(detail?.sort);
 const totalsOnly=Boolean(grouping);
 const groupLength=grouping?.length||10;
 const groups=new Map();
 for(const r of rows){
  const key=r.occurred_on.slice(0,groupLength);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
 }
 const groupLabel=key=>groupLength===4?key:new Date(key+(groupLength===7?'-01':'')+'T12:00:00').toLocaleDateString(I18N.locale(),groupLength===7?{month:'long',year:'numeric'}:dateOptions);
 return [...groups].map(([key,items])=>{
  const totals=['income','expense'].filter(type=>items.some(r=>r.type===type)).map(type=>{
   const total=items.filter(r=>r.type===type).reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100;
   const amount=money(totalsOnly&&type==='expense'&&total>0?-total:total,type);
   return totalsOnly?`<span class="${type}">${amount}</span>`:I18N.t(type==='income'?'Tổng thu':'Tổng chi')+': '+amount;
  }).join(' · ');
  return `<div class="day-heading${totalsOnly?' detail-period-total':''}"><span>${esc(groupLabel(key))}</span><span>${totals}</span></div>${totalsOnly?'':items.map(item).join('')}`;
 }).join('');
}
function detailPeriodGrouping(sort){
 return {
  'group-day':{length:10,unit:'day'},
  'group-month':{length:7,unit:'month'},
  'group-year':{length:4,unit:'year'}
 }[sort];
}
function renderDetailTransactions(container,viewport,visible,detail,periodMode,onSort){
 const sortOptions=[['newest','Ngày mới nhất'],['oldest','Ngày cũ nhất'],['highest','Số tiền giảm dần'],['lowest','Số tiền tăng dần']];
 if(['month','year','all'].includes(periodMode))sortOptions.push(['group-day','Tổng tiền theo ngày']);
 if(['year','all'].includes(periodMode))sortOptions.push(['group-month','Tổng tiền theo tháng']);
 if(periodMode==='all')sortOptions.push(['group-year','Tổng tiền theo năm']);
 const [selectedSort,selectedLabel]=sortOptions.find(([value])=>value===detail.sort)||sortOptions[0];
 const sortLabel=I18N.t(selectedLabel);
 const grouping=detailPeriodGrouping(selectedSort);
 const groupCount=grouping?new Set(visible.map(row=>row.occurred_on.slice(0,grouping.length))).size:0;
 const groupCountLabel=grouping?new Intl.NumberFormat(I18N.locale(),{style:'unit',unit:grouping.unit,unitDisplay:'long'}).format(groupCount):'';
 const groupTotal=grouping&&detail.type?visible.reduce((sum,row)=>sum+Math.round(Number(row.amount)*100),0)/100:0;
 const groupedSummary=grouping?`<div class="day-heading detail-grouped-summary">
 <span><span data-user-text>${esc(groupCountLabel)}</span> phát sinh giao dịch</span>
 ${detail.type?`<span>${detail.type==='expense'?'Tổng chi':'Tổng thu'}: ${money(groupTotal,detail.type)}</span>`:''}
 </div>`:'';
 const sortOptionText=(value,label)=>`<span${value.startsWith('group-')?' class="detail-sort-total-label"':''}>${esc(label)}</span>`;
 container.innerHTML=`<div class="detail-section-heading detail-list-heading"><h3>Các giao dịch</h3><div class="detail-list-tools"><span>${visible.length} giao dịch</span><details class="detail-sort">
 <summary data-width-label="${esc(I18N.t('Tổng tiền theo ngày'))}" aria-label="${esc(I18N.t('Sắp xếp giao dịch'))}: ${esc(sortLabel)}">${sortOptionText(selectedSort,sortLabel)}</summary>
 <div class="detail-sort-options" role="group" aria-label="Sắp xếp giao dịch">${sortOptions.map(([value,label])=>`<button type="button" data-chart-sort="${value}" aria-pressed="${(detail.sort||'newest')===value}">${sortOptionText(value,I18N.t(label))}</button>`).join('')}</div>
 </details></div></div>${groupedSummary}<div class="detail-transaction-list">${detailTransactionMarkup(visible,detail)}</div>`;
 const sortMenu=container.querySelector('.detail-sort');
 sortMenu.ontoggle=()=>{
  if(!sortMenu.isConnected)return;
  const results=container.querySelector('.detail-transaction-list');
  results.style.paddingBottom='';
  if(!sortMenu.open)return;
  const options=sortMenu.querySelector('.detail-sort-options');
  const summary=sortMenu.querySelector('summary');
  const clearance=10;
  options.style.maxHeight=Math.max(40,viewport.clientHeight-summary.offsetHeight-4-clearance)+'px';
  const menuBottom=options.getBoundingClientRect().bottom;
  const scrollBy=Math.ceil(menuBottom+clearance-viewport.getBoundingClientRect().bottom);
  if(scrollBy<=0)return;
  const extraSpace=menuBottom+clearance-results.getBoundingClientRect().bottom;
  if(extraSpace>0)results.style.paddingBottom=Math.ceil(extraSpace)+'px';
  viewport.scrollTop+=scrollBy;
 };
 sortMenu.onclick=event=>{
  const option=event.target.closest('[data-chart-sort]');
  if(!option)return;
  onSort(option.dataset.chartSort);
  viewport.querySelector('.detail-sort summary').focus({preventScroll:true});
 };
 sortMenu.onkeydown=event=>{
  if(event.key!=='Escape'||!sortMenu.open)return;
  event.preventDefault();
  sortMenu.open=false;
  sortMenu.querySelector('summary').focus();
 };
}
function renderChartDetail(){
 if(!chartDetail)return;
 const base=chartDetailRows(),cats=categoryData(),category=cats.find(c=>String(c.id)===String(chartDetail.categoryID));
 const name=chartDetail.title||category?.name||(chartDetail.mode==='secondary'&&base[0]?.secondary_category_id?base[0]?.secondary_category_name:base[0]?.category_name)||'Danh mục';
 $('#chart-detail-title').textContent=name;$('#chart-detail-period').textContent=chartDetail.period==='all'?I18N.t('Tất cả thời gian'):chartDetail.period||chartDetail.date||periodName();
 const total=base.reduce((sum,r)=>sum+Math.round(Number(r.amount)*100),0)/100;
 const breakdownMode=chartDetail.mode==='secondary'?'primary':'secondary';
 const showBreakdown=chartDetail.categoryID===null||chartDetail.budget||chartDetail.mode==='secondary'?base.length>0:base.some(r=>r.secondary_category_id);
 const visible=sortedChartDetailRows();
 const periodMode=chartDetail.date?'day':chartDetail.period==='all'?'all':chartDetail.period?({4:'year',7:'month',10:'day'}[chartDetail.period.length]||timeMode):timeMode;
 $('#chart-detail-content').innerHTML=`<div class="chart-detail-summary"><span>${chartDetail.type==='expense'?'Tổng chi':'Tổng thu'}</span><strong class="${chartDetail.type}">${money(total,chartDetail.type)}</strong><small>${base.length} giao dịch</small></div>${showBreakdown?`<section class="detail-secondary"><div class="detail-section-heading"><h3>${chartDetail.mode==='secondary'?'Phát sinh từ danh mục chính':'Chi tiết theo danh mục phụ'}</h3>${chartDetail.subcategory!==null?'<button type="button" class="text-button" data-detail-reset>Tất cả giao dịch</button>':''}</div>${detailBreakdownMarkup(base,breakdownMode)||'<p class="empty compact">Chưa có giao dịch</p>'}</section>`:''}<div class="detail-transactions"></div>`;
 const container=$('#chart-detail-content .detail-transactions');
 renderDetailTransactions(container,$('#chart-detail-content'),visible,chartDetail,periodMode,sort=>{
  chartDetail.sort=sort;
  renderChartDetail();
 });
}

function openChartDetail(categoryID,type=chartType,options={}){chartDetail={categoryID,type,mode:prefs.analyticsGrouping,subcategory:null,sort:'newest',expandedParents:[],...options};renderChartDetail();$('#chart-detail-dialog').showModal();$('#chart-detail-title').focus({preventScroll:true});}
function trendChart(rows){
 const privacy=moneyPrivacyOptions(),series=['income','expense'].filter(type=>!privacy[type]);
 const legend=`<div class="chart-key">${['income','expense'].map(type=>`<span><i class="${type}-dot"></i>${type==='income'?'Thu nhập':'Chi tiêu'}${privacy[type]?'<small class="chart-legend-hidden">(Bị ẩn)</small>':''}</span>`).join('')}</div>`;
 if(!series.length)return legend+'<div class="empty compact">Đang ẩn cả tiền thu và tiền chi.</div>';
 rows=rows.filter(row=>series.includes(row.type));
 if(!rows.length)return legend+'<div class="empty compact">Biểu đồ sẽ xuất hiện khi có giao dịch trong kỳ.</div>';
 const allYears=[...new Set(rows.map(r=>r.occurred_on.slice(0,4)))].sort();
 const labels=timeMode==='all'?allYears:timeMode==='year'?Array.from({length:12},(_,i)=>'T'+(i+1)):timeMode==='month'?Array.from({length:new Date(Number($('#month').value.slice(0,4)),Number($('#month').value.slice(5)),0).getDate()},(_,i)=>String(i+1).padStart(2,'0')):[$('#date').value.slice(8)];
 const buckets=labels.map(()=>({income:0,expense:0}));
 rows.forEach(r=>{const i=timeMode==='all'?allYears.indexOf(r.occurred_on.slice(0,4)):timeMode==='year'?Number(r.occurred_on.slice(5,7))-1:timeMode==='month'?Number(r.occurred_on.slice(8))-1:0;if(buckets[i])buckets[i][r.type]+=Number(r.amount);});
 const max=Math.max(1,...buckets.flatMap(bucket=>series.map(type=>bucket[type])));
 const count=labels.length,w=320,h=108,bar=252/count;
 const bucketDate=i=>timeMode==='all'?allYears[i]:timeMode==='year'?$('#year').value+'-'+String(i+1).padStart(2,'0'):timeMode==='month'?$('#month').value+'-'+labels[i]:$('#date').value;
 const marks=buckets.map((bucket,i)=>{const x=48+i*bar;return `<g><title>${labels[i]}: ${series.map(type=>(type==='income'?'thu ':'chi ')+money(bucket[type],type)).join(', ')}</title>${series.map((type,index)=>{const height=bucket[type]/max*80;return `<rect role="button" tabindex="0" data-trend-type="${type}" data-trend-date="${bucketDate(i)}" data-trend-amount="${bucket[type]}" x="${x+index*bar*.35}" y="${h-height}" width="${Math.max(2,bar*(series.length===1?.6:.3))}" height="${height}" rx="2" class="trend-${type}"/>`;}).join('')}</g>`;}).join('');
 return `${legend}<svg class="trend-chart" viewBox="0 0 ${w} 138" role="img" aria-label="Biến động thu và chi theo ${timeMode==='all'?'năm':timeMode==='year'?'tháng':timeMode==='month'?'ngày':'ngày đã chọn'}"><text x="0" y="27">${new Intl.NumberFormat(I18N.locale(),{notation:'compact',maximumFractionDigits:1}).format(max)}</text><text x="25" y="111">0</text><path d="M45 27H315M45 67H315M45 108H315" class="chart-grid"/>${marks}<text x="48" y="130">${labels[0]}</text>${count>1?`<text x="285" y="130">${labels[count-1]}</text>`:''}</svg><details class="chart-data"><summary>Xem số liệu</summary><div class="chart-table">${buckets.map((bucket,i)=>`<div style="grid-template-columns:1fr repeat(${series.length},1.5fr)"><span>${timeMode==='all'?'Năm ':timeMode==='year'?'Tháng ':timeMode==='month'?'Ngày ':''}${labels[i]}</span>${series.map(type=>`<button type="button" data-trend-type="${type}" data-trend-date="${bucketDate(i)}" data-trend-amount="${bucket[type]}" class="${type}">${moneyIsHidden(type)?'':type==='income'?'+':'−'}${money(bucket[type],type)}</button>`).join('')}</div>`).join('')}</div></details>`;
}

let reportCalendarDate=null,reportCalendarSort='newest';
function reportCalendarRows(month){
 const cats=categoryData();return projectedTransactions().filter(row=>row.occurred_on.startsWith(month)).map(row=>({...row,category_name:cats.find(c=>String(c.id)===String(row.category_id))?.name||row.category_name||'Danh mục',secondary_category_name:cats.find(c=>String(c.id)===String(row.secondary_category_id))?.name||row.secondary_category_name||null}));
}
function reportCalendarLoaded(month){return !!state.allLoaded||(Array.isArray(state.months[month])&&!state.budgetPartialMonths?.[month]);}
function reportCalendarAmountMarkup(totals){
 return ['income','expense'].filter(type=>totals[type]).map(type=>`<small class="${type}">${moneyIsHidden(type)?MASKED_MONEY:(type==='income'?'+':'−')+new Intl.NumberFormat(I18N.locale(),{notation:'compact',maximumFractionDigits:1}).format(totals[type]/100)}</small>`).join('');
}
function reportPeriodCalendarMarkup(){
 const all=timeMode==='all',current=today();
 const year=all?current.slice(0,4):$('#year').value;
 const periods=all?[...new Set([year,...projectedTransactions().map(row=>row.occurred_on.slice(0,4))])].sort().reverse()
  :Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'));
 const cells=periods.map(period=>{
  const loaded=reportCalendarLoaded(period),rows=reportCalendarRows(period);
  const totals={income:0,expense:0};for(const row of rows)totals[row.type]+=Math.round(Number(row.amount)*100);
  const label=all?period:new Date(period+'-01T12:00:00').toLocaleDateString(I18N.locale(),{month:'long'});
  return `<button type="button" class="report-calendar-day report-calendar-month-cell ${current.startsWith(period)?'is-today':''} ${rows.length?'has-transactions':''}" data-report-date="${esc(period)}" aria-haspopup="dialog" aria-label="${esc(all?label:label+' '+year)} · ${rows.length} giao dịch" ${loaded?'':'disabled'}><span class="report-calendar-number">${esc(label)}</span><span class="report-calendar-values">${loaded?reportCalendarAmountMarkup(totals):'<small>Chưa tải</small>'}</span></button>`;
 });
 return `<article id="report-calendar" class="dashboard-panel"><div class="panel-heading"><h2>Thu chi theo lịch</h2><span>${all?I18N.t('Tất cả thời gian'):esc(year)}</span></div><div class="report-calendar-grid report-calendar-year-grid">${cells.join('')}</div></article>`;
}
function reportCalendarMarkup(){
 if(timeMode==='year'||timeMode==='all')return reportPeriodCalendarMarkup();
 const month=(timeMode==='day'?$('#date').value:$('#month').value).slice(0,7);
 const date=new Date(month+'-01T12:00:00');
 const heading=`<div class="panel-heading"><h2>Thu chi theo lịch</h2><span>${esc(compactMonthLabel(month))}</span></div>`;
 if(!reportCalendarLoaded(month))return `<article id="report-calendar" class="dashboard-panel">${heading}<p class="empty compact">Chưa tải dữ liệu của tháng này.</p></article>`;
 const days=new Date(date.getFullYear(),date.getMonth()+1,0).getDate(),offset=(date.getDay()+6)%7,totals=new Map();
 for(const row of reportCalendarRows(month)){const summary=totals.get(row.occurred_on)||{income:0,expense:0,count:0};summary[row.type]+=Math.round(Number(row.amount)*100);summary.count++;totals.set(row.occurred_on,summary);}
 const weekdays=Array.from({length:7},(_,i)=>new Date(2026,10,30+i).toLocaleDateString(I18N.locale(),{weekday:'short'}));
 const cells=Array.from({length:offset},()=>'<span class="report-calendar-blank" aria-hidden="true"></span>');
 for(let day=1;day<=days;day++){const value=month+'-'+String(day).padStart(2,'0'),summary=totals.get(value)||{income:0,expense:0,count:0};cells.push(`<button type="button" class="report-calendar-day ${value===today()?'is-today':''} ${summary.count?'has-transactions':''}" data-report-date="${value}" aria-haspopup="dialog" aria-label="${esc(new Date(value+'T12:00:00').toLocaleDateString(I18N.locale(),{day:'numeric',month:'long',year:'numeric'}))} · ${summary.count} giao dịch"><span class="report-calendar-number">${day}</span><span class="report-calendar-values">${reportCalendarAmountMarkup(summary)}</span></button>`);}
 return `<article id="report-calendar" class="dashboard-panel">${heading}<div class="report-calendar-weekdays">${weekdays.map(day=>`<span>${esc(day)}</span>`).join('')}</div><div class="report-calendar-grid">${cells.join('')}</div></article>`;
}
function reportSummaryMoney(value,type){
 if(moneyIsHidden(type))return MASKED_MONEY;
 return new Intl.NumberFormat(I18N.locale(),{notation:'compact',maximumFractionDigits:1}).format(Number(value)||0);
}
function renderReportDay(){
 if(!reportCalendarDate)return;
 const rows=sortDetailRows(reportCalendarRows(reportCalendarDate),reportCalendarSort);
 const total=type=>rows.filter(row=>row.type===type).reduce((sum,row)=>sum+Math.round(Number(row.amount)*100),0)/100;
 const amountMarkup=(value,type)=>`<strong class="${value<0?'expense':type==='mixed'?'income':type}${Math.abs(value)>1e7?' report-day-large-amount':''}">${money(value,type)}</strong>${!moneyIsHidden(type)&&Math.abs(value)>=1e6?`<small class="report-day-rounded">${reportSummaryMoney(value,type)}</small>`:''}`;
 $('#report-day-title').textContent=reportCalendarDate.length===4?reportCalendarDate:reportCalendarDate.length===7?new Date(reportCalendarDate+'-01T12:00:00').toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'}):new Date(reportCalendarDate+'T12:00:00').toLocaleDateString(I18N.locale(),{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 $('#report-day-content').innerHTML=`<div class="report-day-totals"><div><span>Tổng thu</span>${amountMarkup(total('income'),'income')}</div><div><span>Tổng chi</span>${amountMarkup(total('expense'),'expense')}</div><div class="report-day-net"><span>Chênh lệch</span>${amountMarkup(total('income')-total('expense'),'mixed')}</div></div><div class="detail-transactions"></div>`;
 const viewport=$('#report-day-dialog');
 const periodMode={4:'year',7:'month',10:'day'}[reportCalendarDate.length];
 renderDetailTransactions(viewport.querySelector('.detail-transactions'),viewport,rows,{sort:reportCalendarSort},periodMode,sort=>{
  reportCalendarSort=sort;
  renderReportDay();
 });
}
function openReportDay(date){
 if(!/^\d{4}(-(0[1-9]|1[0-2])(-[0-3]\d)?)?$/.test(date)||!reportCalendarLoaded(date.slice(0,7)))return;
 reportCalendarDate=date;reportCalendarSort='newest';renderReportDay();$('#report-day-dialog').showModal();$('#report-day-title').focus({preventScroll:true});
}
$('#report-day-close').onclick=()=>$('#report-day-dialog').close();
$('#report-day-dialog').addEventListener('close',()=>{reportCalendarDate=null;});
$('#report-day-dialog').addEventListener('click',event=>{
 const menu=event.currentTarget.querySelector('.detail-sort');
 if(menu?.open&&!menu.contains(event.target))menu.open=false;
});
function allocationPreview(rows,type='expense'){const groups=grouping(rows,type),total=groups.reduce((n,g)=>n+g[1],0);if(!total)return `<div class="empty compact">${type==='income'?'Chưa có khoản thu trong kỳ.':'Chưa có khoản chi trong kỳ.'}</div>`;return groups.map(([name,n,categoryID],i)=>{const color=categoryColor(groupedCategory(categoryID,name,type,colors[i%colors.length])),category=groupedCategory(categoryID,name,type);return `<button type="button" class="allocation-row report-detail-link" data-chart-category="${esc(categoryID)}" data-detail-type="${type}" aria-haspopup="dialog"><span class="transaction-icon" style="--category-color:${color}">${icon(categorySymbol(category))}</span><div class="allocation-info"><div class="bar-label"><span data-user-text>${esc(name)}</span><strong>${money(n,type)}</strong></div><div class="bar"><span style="width:${n/total*100}%;background:${color}"></span></div><small>${(n/total*100).toLocaleString(I18N.locale(),{maximumFractionDigits:1})}% ${type==='income'?'tổng thu':'tổng chi'}</small></div></button>`;}).join('');}
function budgetMonth(){return timeMode==='day'?$('#date').value.slice(0,7):timeMode==='month'?$('#month').value:timeMode==='year'?$('#year').value:today().slice(0,7);}
function monthlyBudgetProgress(month=budgetMonth()){
 const monthlyLimit=Number(auth.user?.monthly_budget),annual=month.length===4,limit=monthlyLimit*(annual?12:1);
 if(!Number.isFinite(limit)||limit<=0)return null;
 const rows=projectedTransactions();
 let count=rows.filter(row=>row.type==='expense'&&row.occurred_on.startsWith(month)).length;
 const full=annual?Array.from({length:12},(_,index)=>month+'-'+String(index+1).padStart(2,'0')).every(key=>Array.isArray(state.months[key])&&!state.budgetPartialMonths?.[key]):Array.isArray(state.months[month])&&!state.budgetPartialMonths?.[month];
 let cents;
 if(full)cents=projectedTransactions().filter(row=>row.type==='expense'&&row.occurred_on.startsWith(month)).reduce((sum,row)=>sum+Math.round(Number(row.amount)*100),0);
 else if(state.budgetMonths?.[month]!==undefined){
  cents=Math.round(Number(state.budgetMonths[month])*100);count=Number(state.budgetExpenseCounts?.[month]??Object.values(state.months).flat().filter(row=>row.type==='expense'&&row.occurred_on.startsWith(month)).length);
  const records=new Map(Object.values(state.months).flat().map(row=>[String(row.id),row]));
  for(const pending of state.queue.filter(item=>item.resource==='transactions')){
   const old=records.get(String(pending.id));
   if(old?.type==='expense'&&old.occurred_on.startsWith(month))count--;
   if(old?.type==='expense'&&old.occurred_on.startsWith(month))cents-=Math.round(Number(old.amount)*100);
   if(pending.method!=='DELETE'){
    if(pending.body.type==='expense'&&pending.body.occurred_on.startsWith(month))count++;
    if(pending.body.type==='expense'&&pending.body.occurred_on.startsWith(month))cents+=Math.round(Number(pending.body.amount)*100);
    records.set(String(pending.id),pending.body);
   }else records.delete(String(pending.id));
  }
 }else return {month,limit,annual,loaded:false};
 const limitCents=Math.round(monthlyLimit*100)*(annual?12:1);return {month,limit,annual,count,loaded:true,spent:cents/100,percent:cents/limitCents*100,over:cents>limitCents};
}
function budgetPeriodLabel(progress){return progress.annual?I18N.t('Năm')+' '+progress.month:new Date(progress.month+'-01T12:00:00').toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'});}
function cheekyWallet(){return `<svg class="budget-wallet" viewBox="0 0 100 100" fill="none" aria-hidden="true"><g class="budget-coin"><circle cx="76" cy="18" r="9" fill="#FFD36A" stroke="#B8761B" stroke-width="2"/><path d="M76 13v10m-3-8h5m-5 6h5" stroke="#B8761B" stroke-width="2" stroke-linecap="round"/></g><g class="budget-wallet-body"><path d="m21 61-9 7m65-10 10 7M35 82l-4 9m28-9 6 9" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M24 31h45a7 7 0 0 1 7 7v38a7 7 0 0 1-7 7H27a8 8 0 0 1-8-8V37a9 9 0 0 1 9-9h35" fill="#E9AC75" stroke="currentColor" stroke-width="2.5"/><path d="M22 37h46" stroke="#AB6B47" stroke-width="2"/><rect x="65" y="46" width="15" height="18" rx="5" fill="#FFCFA2" stroke="currentColor" stroke-width="2.5"/><circle cx="72" cy="55" r="2" fill="currentColor"/><g class="budget-wallet-eyes"><path d="m32 51 6 3-6 3m23-6-6 3 6 3" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M38 67q6-7 12 0" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="m29 47-3-5m32 5 3-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></g></svg>`;}
function budgetMilestoneMessage(percent){
 if(percent>=200)return {stage:200,title:'Tiêu cho cả tháng sau luôn à?',text:'Ối giời đất ơi! Tháng này chưa hết mà bạn đã tiêu luôn phần tháng sau rồi! Chốt đơn thì một phút, cày bù thì cả tháng. Vợ con còn trông, tiền nhà còn đợi, mà giỏ hàng thì bạn chăm còn kỹ hơn cả bản thân! Tiền tiết kiệm của bạn đâu, quỹ dự phòng đâu, tiền lo cho tương lai đâu? Đừng để mai này nhìn lại, tài sản lớn nhất chỉ là lịch sử đơn hàng! Kiềm chế cái tay chốt đơn lại, thương cái ví và chừa đường sống cho tháng sau nữa nhé!'};
 if(percent>=175)return {stage:175,title:'Ví chuẩn bị đình công!',text:'Sắp gấp đôi hạn mức. Chi chậm lại, cho ví theo kịp với nhé!'};
 if(percent>=150)return {stage:150,title:'Ví xin thở oxy!',text:'Gấp rưỡi hạn mức. Ví cần nghỉ dưỡng rồi nha!'};
 if(percent>=125)return {stage:125,title:'Ví méo mặt, bạn vẫn mạnh tay!',text:'Tiền ra không ngoảnh lại, tiền vào thì mãi chưa thấy đâu!'};
 if(percent>100)return {stage:100,title:'Ví đã cạn hạn mức!',text:'Chưa cuối tháng đã tiêu cạn hạn mức! Lương chưa tới, ví đã cạn, xin hãy ngừng chi tiêu như một đại gia!'};
 if(percent===100)return {stage:100,title:'Tiêu tiền đạt KPI rồi đó!',text:'Ví đã làm đủ chỉ tiêu. Đừng bắt tăng ca nhé!'};
 if(percent>75)return {stage:75,title:'Ví bật chế độ sinh tồn!',text:'Còn chưa tới một phần tư hạn mức. Ví cần dưỡng sức, bạn tiêu nhẹ tay nhé!'};
 if(percent>50)return {stage:50,title:'Nửa ví đã rời cuộc chơi!',text:'Tiền đi thì dễ, tiền về hơi lâu. Nửa còn lại tiêu từ tốn nhé!'};
 if(percent>25)return {stage:25,title:'Ví vừa hụt một góc!',text:'Ví lên tiếng đây, một phần tư hạn mức đã ra đi rồi nha.'};
 return null;
}
function budgetCardMarkup(){
 const progress=monthlyBudgetProgress();if(!progress)return '';
 const monthLabel=budgetPeriodLabel(progress);
 if(!progress.loaded)return `<article class="budget-card"><div class="budget-card-head"><h2>Hạn mức chi tiêu</h2><span class="budget-month">${esc(monthLabel)}</span></div><p class="budget-loading">Chưa tải dữ liệu chi tiêu của kỳ này.</p></article>`;
 const percent=progress.percent.toLocaleString(I18N.locale(),{maximumFractionDigits:1}),milestone=budgetMilestoneMessage(progress.percent);
 return `<article class="budget-card ${progress.over?'is-over':''}"><div class="budget-card-head budget-progress-label"><div class="budget-title"><h2>Hạn mức chi tiêu</h2><span class="budget-month">${esc(monthLabel)}</span></div><strong>${percent}%</strong></div><div class="budget-progress-track" role="progressbar" aria-label="${I18N.t('Hạn mức đã dùng')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,Math.max(0,progress.percent)).toFixed(1)}" aria-valuetext="${percent}%"><span style="width:${Math.min(100,Math.max(0,progress.percent))}%"></span></div><div class="budget-amounts"><span class="budget-spent-limit">${money(progress.spent)} <small>/ ${money(progress.limit)}</small></span><div class="budget-amount-footer"><span class="budget-remaining">${progress.over?'Vượt':'Còn'} ${money(Math.abs(progress.limit-progress.spent))}</span></div></div>${milestone?`<div class="budget-tease budget-milestone-${milestone.stage}">${cheekyWallet()}<div><h3>${esc(milestone.title)}</h3><p>${esc(milestone.text)}</p></div></div>`:''}</article>`;
}
function budgetInlineMarkup(){
 const progress=monthlyBudgetProgress();if(!progress)return '';
 const monthLabel=budgetPeriodLabel(progress);
 if(!progress.loaded)return `<div class="budget-inline"><div class="budget-inline-heading"><div class="budget-title"><h2><a href="#category-budget-report" data-budget-report-jump>Hạn mức chi tiêu</a></h2><span class="budget-month">${esc(monthLabel)}</span></div><span class="budget-loading">Chưa tải dữ liệu chi tiêu của kỳ này.</span></div></div>`;
 const percent=progress.percent.toLocaleString(I18N.locale(),{maximumFractionDigits:1});
 return `<div class="budget-inline ${progress.over?'is-over':''}"><div class="budget-inline-heading budget-progress-label"><div class="budget-title"><h2><a href="#category-budget-report" data-budget-report-jump>Hạn mức chi tiêu</a></h2><span class="budget-month">${esc(monthLabel)}</span></div><strong>${percent}%</strong></div><div class="budget-progress-track" role="progressbar" aria-label="${I18N.t('Hạn mức đã dùng')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,Math.max(0,progress.percent)).toFixed(1)}" aria-valuetext="${percent}%"><span style="width:${Math.min(100,Math.max(0,progress.percent))}%"></span></div>${progress.over?`<div class="budget-inline-warning">${cheekyWallet()}<span>Đã chi quá hạn mức.</span></div>`:''}</div>`;
}
let budgetDraft={},budgetSaveTimer=null,budgetSavePromise=null,budgetQueuedSave=null,budgetChangeVersion=0,budgetEditorVersion=0;
function roundBudgetCents(cents){return prefs.currency==='VND'?Math.round(cents/100000)*100000:cents;}
function allocateBudgetCents(total,weights){
 const unit=prefs.currency==='VND'?100000:1;total=Math.round(total/unit);
 const entries=Object.entries(weights),sum=entries.reduce((n,[,value])=>n+Math.max(0,Number(value)||0),0);
 if(!entries.length)return {};
 const parts=entries.map(([id,value],index)=>{const exact=total*(sum?Math.max(0,Number(value)||0)/sum:1/entries.length);return {id,index,value:Math.floor(exact),fraction:exact-Math.floor(exact)};});
 const remaining=total-parts.reduce((n,item)=>n+item.value,0);
 [...parts].sort((a,b)=>b.fraction-a.fraction||a.index-b.index).slice(0,remaining).forEach(item=>item.value++);
 return Object.fromEntries(parts.map(item=>[item.id,item.value*unit]));
}
function budgetNumberSeparators(){const parts=new Intl.NumberFormat(I18N.locale()).formatToParts(12345.6);return {group:parts.find(part=>part.type==='group')?.value||'.',decimal:parts.find(part=>part.type==='decimal')?.value||','};}
function parseBudgetAmount(value){
 const {group,decimal}=budgetNumberSeparators(),text=String(value).trim().split(group).join('').replace(decimal,'.');
 return /^[0-9]{1,12}(\.[0-9]{0,2})?$/.test(text)?text:null;
}
function budgetAmountCents(value){const text=parseBudgetAmount(value);return text===null?null:roundBudgetCents(Math.round(Number(text)*100));}
function formatBudgetCents(cents){return new Intl.NumberFormat(I18N.locale(),{maximumFractionDigits:2}).format(cents/100);}
function formatBudgetInput(input){
 const text=parseBudgetAmount(input.value);if(text===null)return;
 const {group,decimal}=budgetNumberSeparators(),selection=input.selectionStart;
 const significant=selection===null||selection===undefined?null:input.value.slice(0,selection).split(group).join('').length;
 const [whole,fraction]=text.split('.');
 input.value=new Intl.NumberFormat(I18N.locale(),{maximumFractionDigits:0}).format(Number(whole))+(fraction!==undefined?decimal+fraction:'');
 if(significant!==null&&input.setSelectionRange){let index=0,count=0;while(index<input.value.length&&count<significant){if(input.value[index]!==group)count++;index++;}input.setSelectionRange(index,index);}
}

function budgetSettingCategories(){return categoryData().filter(category=>category.type==='expense'&&categoryVisible(category,'primary'));}
function renderBudgetCategoryInputs(){
 const categories=budgetSettingCategories();
 $('#budget-category-inputs').innerHTML=categories.map(category=>`<label class="budget-category-input"><span class="transaction-icon" style="--category-color:${categoryColor(category)}">${icon(categorySymbol(category))}</span><span class="budget-category-name" data-user-text>${esc(category.name)}</span><input data-budget-category="${esc(category.id)}" aria-label="${esc(category.name)}" data-user-text inputmode="none" readonly aria-haspopup="dialog" aria-controls="budget-keypad-dialog" autocomplete="off" maxlength="22" value="${formatBudgetCents(budgetDraft[category.id]||0)}"></label>`).join('')||'<p class="security-note">Chưa có danh mục chi. Thêm danh mục để phân bổ hạn mức.</p>';
}
$('#budget-amount').oninput=()=>{
 formatBudgetInput($('#budget-amount'));const total=budgetAmountCents($('#budget-amount').value);if(total===null)return;
 $('#budget-amount').value=formatBudgetCents(total);
 budgetDraft=allocateBudgetCents(total,budgetKeypadTarget?.id==='budget-amount'&&budgetKeypadWeights?budgetKeypadWeights:budgetDraft);
 document.querySelectorAll('[data-budget-category]').forEach(input=>input.value=formatBudgetCents(budgetDraft[input.dataset.budgetCategory]||0));
 scheduleBudgetSave();
};
$('#budget-category-inputs').oninput=event=>{
 const input=event.target.closest('[data-budget-category]');if(!input)return;
 formatBudgetInput(input);const cents=budgetAmountCents(input.value);if(cents===null)return;
 budgetDraft[input.dataset.budgetCategory]=cents;input.value=formatBudgetCents(cents);
 $('#budget-amount').value=formatBudgetCents(Object.values(budgetDraft).reduce((sum,n)=>sum+n,0));
 scheduleBudgetSave();
};
let budgetKeypadTarget=null,budgetKeypadValue='0',budgetKeypadWeights=null;
function renderBudgetKeypad(){
 const [whole,fraction]=budgetKeypadValue.split('.');
 $('#budget-keypad-amount').textContent=new Intl.NumberFormat(I18N.locale(),{maximumFractionDigits:0}).format(Number(whole))+(fraction!==undefined?budgetNumberSeparators().decimal+fraction:'');
}
function openBudgetKeypad(input){
 if(input.disabled||!$('#budget-enabled').checked)return;
 budgetKeypadWeights=input.id==='budget-amount'?{...budgetDraft}:null;
 budgetKeypadTarget=input;budgetKeypadValue=parseBudgetAmount(input.value)||'0';
 const category=input.dataset.budgetCategory?categoryData().find(item=>String(item.id)===input.dataset.budgetCategory):null;
 $('#budget-keypad-title').textContent=category?category.name:'Hạn mức mỗi tháng';$('#budget-keypad-title').toggleAttribute('data-user-text',!!category);
 $('#budget-keypad-currency').textContent=prefs.currency;renderBudgetKeypad();
 $('#budget-keypad-dialog').showModal();$('#budget-keypad-title').focus({preventScroll:true});
}
function budgetKeypad(key){
 if(!budgetKeypadTarget||budgetKeypadTarget.disabled)return;
 if(key==='done'){$('#budget-keypad-dialog').close();return;}
 if(key==='clear')budgetKeypadValue='0';
 else if(key==='back')budgetKeypadValue=budgetKeypadValue.slice(0,-1)||'0';
 else if(key==='.'){if(!budgetKeypadValue.includes('.'))budgetKeypadValue+='.';}
 else if(/^[0-9]+$/.test(key)){
  const next=(budgetKeypadValue==='0'?key:budgetKeypadValue+key).replace(/^0+(?=\d)/,'');
  if(!/^[0-9]{1,12}(\.[0-9]{0,2})?$/.test(next))return;
  budgetKeypadValue=next;
 }else return;
 renderBudgetKeypad();budgetKeypadTarget.value=$('#budget-keypad-amount').textContent;
 if(budgetKeypadTarget.id==='budget-amount')$('#budget-amount').oninput();else $('#budget-category-inputs').oninput({target:budgetKeypadTarget});
}
$('#budget-amount').onclick=()=>openBudgetKeypad($('#budget-amount'));
$('#budget-category-inputs').onclick=event=>{const input=event.target.closest('[data-budget-category]');if(input)openBudgetKeypad(input);};
$('#budget-form').onkeydown=event=>{
 const input=event.target.closest('#budget-amount,[data-budget-category]');if(input&&['Enter',' '].includes(event.key)){event.preventDefault();openBudgetKeypad(input);}
};
$('#budget-keypad').onclick=event=>{const button=event.target.closest('[data-budget-key]');if(button)budgetKeypad(button.dataset.budgetKey);};
$('#budget-keypad-dialog').onkeydown=event=>{
 if(event.ctrlKey||event.metaKey||event.altKey)return;
 const key=/^[0-9]$/.test(event.key)?event.key:['.',','].includes(event.key)?'.':event.key==='Backspace'?'back':event.key==='Delete'?'clear':event.key==='Enter'?'done':null;
 if(key){event.preventDefault();budgetKeypad(key);}
};
$('#budget-keypad-dialog').addEventListener('close',()=>{if(budgetSaveTimer)saveBudgetSettings();const input=budgetKeypadTarget;budgetKeypadTarget=null;budgetKeypadValue='0';budgetKeypadWeights=null;if(input?.isConnected)input.focus({preventScroll:true});});
function groupBudgetCategoryValues(values,categories){
 const grouped={};
 for(const [id,value] of Object.entries(values)){
  const parent=effectiveCategoryID({type:'expense',category_id:id},'secondary',categories);
  grouped[parent]=(grouped[parent]||0)+Number(value||0);
 }
 return grouped;
}
function categoryBudgetReportMarkup(){
 const progress=monthlyBudgetProgress();if(!progress)return '';
 const all=timeMode==='all',period=all?'all':progress.month;
 const multiplier=all?new Set(projectedTransactions().map(row=>row.occurred_on.slice(0,7))).size:progress.annual?12:1,allocations=auth.user?.category_budgets||{};
 const allCategories=categoryData().filter(category=>category.type==='expense');
 const categories=allCategories.filter(category=>!categoryParentID(category));
 const groupedLimits=groupBudgetCategoryValues(Object.fromEntries(Object.entries(allocations).map(([id,value])=>[id,Math.round(Number(value||0)*100)])),allCategories);
 const full=all?!!state.allLoaded:period.length===4?Array.from({length:12},(_,index)=>period+'-'+String(index+1).padStart(2,'0')).every(month=>Array.isArray(state.months[month])&&!state.budgetPartialMonths?.[month]):Array.isArray(state.months[period])&&!state.budgetPartialMonths?.[period];
 let totals={};
 if(full){for(const row of projectedTransactions().filter(row=>row.type==='expense'&&(all||row.occurred_on.startsWith(period))))totals[row.category_id]=(totals[row.category_id]||0)+Math.round(Number(row.amount)*100);}
 else if(state.budgetCategoryTotals?.[period]){
  totals={...state.budgetCategoryTotals[period]};const records=new Map(Object.values(state.months).flat().map(row=>[String(row.id),row]));
  for(const pending of state.queue.filter(item=>item.resource==='transactions')){
   const old=records.get(String(pending.id));if(old?.type==='expense'&&old.occurred_on.startsWith(period))totals[old.category_id]=(totals[old.category_id]||0)-Math.round(Number(old.amount)*100);
   if(pending.method!=='DELETE'){const row=pending.body;if(row.type==='expense'&&row.occurred_on.startsWith(period))totals[row.category_id]=(totals[row.category_id]||0)+Math.round(Number(row.amount)*100);records.set(String(pending.id),row);}else records.delete(String(pending.id));
  }
 }else return `<article id="category-budget-report" class="dashboard-panel category-budget-report" tabindex="-1"><div class="panel-heading"><h2>Hạn mức chi tiêu theo danh mục</h2></div><p class="category-budget-note">Chưa tải dữ liệu chi tiêu của kỳ này.</p></article>`;
 totals=groupBudgetCategoryValues(totals,allCategories);
 return `<article id="category-budget-report" class="dashboard-panel category-budget-report" tabindex="-1"><div class="panel-heading"><h2>Hạn mức chi tiêu theo danh mục</h2><span class="budget-month">${esc(all?I18N.t('Tất cả thời gian'):budgetPeriodLabel(progress))}</span></div><p class="category-budget-note">Gộp danh mục con vào danh mục cha, mỗi giao dịch chỉ tính một lần.</p><div class="category-budget-rows">${categories.sort((a,b)=>{const ratio=c=>{const limit=(groupedLimits[c.id]||0)*multiplier,spent=Math.max(0,totals[c.id]||0);return limit?spent/limit:spent?Infinity:0;};return ratio(b)-ratio(a);}).map(category=>{
  const limit=(groupedLimits[category.id]||0)*multiplier,spent=Math.max(0,totals[category.id]||0),percent=limit?spent/limit*100:0,over=spent>limit;
  return `<button type="button" data-chart-category="${esc(category.id)}" data-detail-type="expense" data-detail-budget="${esc(period)}" aria-haspopup="dialog" class="report-detail-link category-budget-row ${over?'is-over':''}"><span class="transaction-icon" style="--category-color:${categoryColor(category)}">${icon(categorySymbol(category))}</span><div class="category-budget-info"><div class="category-budget-title"><span data-user-text>${esc(category.name)}</span><strong>${limit?percent.toLocaleString(I18N.locale(),{maximumFractionDigits:1})+'%':spent?'Vượt hạn mức':'Chưa phân bổ'}</strong></div><div class="budget-progress-track" ${limit?`role="progressbar" aria-label="${I18N.t('Hạn mức đã dùng')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,percent).toFixed(1)}"`:''}><span style="width:${limit?Math.min(100,percent):spent?100:0}%"></span></div><div class="category-budget-amounts"><span>${money(spent/100)} / ${money(limit/100)}</span><span>${over?'Vượt':'Còn'} ${money(Math.abs(limit-spent)/100)}</span></div></div></button>`;
 }).join('')||'<p class="category-budget-note">Chưa có danh mục chi.</p>'}</div></article>`;
}
function requestBudgetAuthorization(onVerified){
 return showAppPasscode({forceFresh:true,body:{purpose:'budget-settings'},onVerified:response=>{
  if(!response.budget_authorization){toast('Vui lòng nhập mật khẩu ứng dụng để cài đặt hạn mức.');return;}
  budgetAuthorization=response.budget_authorization;onVerified();
 }});
}
function prepareBudgetSettings(){
 clearTimeout(budgetSaveTimer);budgetSaveTimer=null;budgetEditorVersion++;$('#budget-save-status').textContent='';$('#budget-save-status').classList.remove('is-saved');
 const limit=Number(auth.user?.monthly_budget);$('#budget-enabled').checked=Number.isFinite(limit)&&limit>0;
 $('#budget-amount').value=limit>0?formatBudgetCents(Math.round(limit*100)):'';$('#budget-currency').textContent='('+prefs.currency+')';$('#budget-error').textContent='';
 const categories=budgetSettingCategories(),saved=auth.user?.category_budgets||{};
 const weights=Object.fromEntries(categories.map(category=>[category.id,Math.round(Number(saved[category.id]||0)*100)])),draftTotal=limit>0?Math.round(limit*100):Object.values(weights).reduce((sum,value)=>sum+value,0);
 budgetDraft=allocateBudgetCents(draftTotal,weights);if(limit||draftTotal)$('#budget-amount').value=formatBudgetCents(roundBudgetCents(draftTotal));
 renderBudgetCategoryInputs();updateBudgetEnabled();
}
function updateBudgetEnabled(){const enabled=$('#budget-enabled').checked;$('#budget-amount-fields').hidden=!enabled;$('#budget-amount').disabled=!enabled;$('#budget-amount').required=enabled;document.querySelectorAll('[data-budget-category]').forEach(input=>input.disabled=!enabled);}
function scheduleBudgetSave(){
 if(view!=='budget-settings')return;budgetChangeVersion++;clearTimeout(budgetSaveTimer);
 $('#budget-save-status').textContent='Chưa lưu thay đổi…';$('#budget-save-status').classList.remove('is-saved');
 budgetSaveTimer=setTimeout(()=>saveBudgetSettings(),700);
}
$('#budget-enabled').onchange=()=>{updateBudgetEnabled();scheduleBudgetSave();};
$('#budget-form').onsubmit=event=>{event.preventDefault();return saveBudgetSettings();};
function saveBudgetSettings(){
 clearTimeout(budgetSaveTimer);budgetSaveTimer=null;

 const enabled=$('#budget-enabled').checked,parsedAmount=parseBudgetAmount($('#budget-amount').value),amount=parsedAmount===null?null:(roundBudgetCents(Math.round(Number(parsedAmount)*100))/100).toFixed(2);$('#budget-error').textContent='';
 if(enabled&&(!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(amount||'')||Number(amount)<=0)){$('#budget-error').textContent='Hạn mức phải lớn hơn 0 và tối đa 999.999.999.999,99.';return;}
 const categoryInputs=[...document.querySelectorAll('[data-budget-category]')];
 if(enabled){
  for(const input of categoryInputs){const cents=budgetAmountCents(input.value);if(cents===null){$('#budget-error').textContent='Hạn mức danh mục không hợp lệ.';return;}budgetDraft[input.dataset.budgetCategory]=cents;}
  const sum=Object.values(budgetDraft).reduce((n,value)=>n+value,0),total=Math.round(Number(amount)*100);
  if(categoryInputs.length&&sum!==total){budgetDraft=allocateBudgetCents(total,budgetKeypadTarget?.id==='budget-amount'&&budgetKeypadWeights?budgetKeypadWeights:budgetDraft);document.querySelectorAll('[data-budget-category]').forEach(input=>input.value=formatBudgetCents(budgetDraft[input.dataset.budgetCategory]));}
 }
 const categoryBudgets=Object.fromEntries(Object.entries(budgetDraft).map(([id,cents])=>[id,(cents/100).toFixed(2)]));
 const payload={monthly_budget:enabled?amount:null,category_budgets:categoryBudgets,...(budgetAuthorization?{budget_authorization:budgetAuthorization}:{})};
 budgetQueuedSave={payload,epoch:auth.epoch,version:budgetChangeVersion,editorVersion:budgetEditorVersion};
 if(!budgetSavePromise){
  budgetSavePromise=(async()=>{
   while(budgetQueuedSave){
    const job=budgetQueuedSave;budgetQueuedSave=null;
    if(job.epoch!==auth.epoch)continue;
    $('#budget-save-status').textContent='Đang lưu…';$('#budget-save-status').classList.remove('is-saved');
    try{
     const response=await authFetch('auth_budget','PUT',job.payload);if(job.epoch!==auth.epoch)continue;
     updateAccountProfile(response);render();
     if(job.editorVersion===budgetEditorVersion&&job.version===budgetChangeVersion){$('#budget-save-status').textContent='✓ Đã lưu';$('#budget-save-status').classList.add('is-saved');}
    }catch(error){
     if(job.epoch!==auth.epoch)continue;
     if(error.code==='APP_PIN_BUDGET_REQUIRED'&&view==='budget-settings'&&job.editorVersion===budgetEditorVersion){
      budgetAuthorization='';$('#budget-save-status').textContent='Cần xác thực để lưu';$('#budget-save-status').classList.remove('is-saved');
      requestBudgetAuthorization(()=>saveBudgetSettings());
     }else{const message=accountError(error)||error.message;$('#budget-error').textContent=message;$('#budget-save-status').textContent='Chưa lưu được';$('#budget-save-status').classList.remove('is-saved');if(view!=='budget-settings')toast(message);}
    }
   }
  })().finally(()=>{budgetSavePromise=null;});
 }
 return budgetSavePromise;
}

function reportVisibilityOptions(){return prefs.reportVisibilityByUser?.[auth.user?.id||'guest']||{};}
function applyReportVisibility(){
 const options=reportVisibilityOptions();
 for(const id of ['trend','report-calendar','expense-allocation','income-allocation','category-budget-report']){
  const section=$('#'+(id==='trend'?'report-trend':id));if(section)section.hidden=!!options[id];
 }
}
function render() {
 renderVipFeatureGate();
 if(view==='view-settings'){const privacy=moneyPrivacyOptions(),reports=reportVisibilityOptions();for(const type of ['expense','income'])$('#view-privacy-'+type).checked=!!privacy[type];document.querySelectorAll('[data-report-hidden]').forEach(input=>input.checked=!!reports[input.dataset.reportHidden]);}
 updateCompactDateLabel(); renderProfile();
 const cats=categoryData(), rows=transactionData();
 $('#grouping-toggle').classList.toggle('grouping-active',prefs.analyticsGrouping==='secondary');$('#grouping-toggle').setAttribute('aria-label','Nhóm theo · '+groupingLabel());$('#grouping-toggle').title=groupingLabel();
 $('#privacy').setAttribute('aria-pressed',String(hideMoney||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income)));$('#privacy').setAttribute('aria-label',hideMoney?'Hiện số tiền':'Ẩn số tiền');$('#privacy').innerHTML=moneyVisibilityIcon(hideMoney||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income));
 const income=rows.filter(r=>r.type==='income').reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100;
 const expense=rows.filter(r=>r.type==='expense').reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100;
 const balance=totalBalance();
 $('#overview-budget').innerHTML=budgetCardMarkup();const budgetInline=budgetInlineMarkup();
 $('#transactions').innerHTML=`<article class="dashboard-panel"><div class="panel-heading"><h2>Thu chi · ${esc(periodName())}</h2></div><div class="report-totals"><button type="button" class="report-summary-row report-summary-link" data-report-jump="income-allocation"><span class="summary-icon income">${icon('money-in')}</span><div class="report-summary-label"><small>Tổng thu</small><span class="transaction-count">${rows.filter(r=>r.type==='income').length} giao dịch</span></div><strong class="income">${money(income,'income')}</strong></button><button type="button" class="report-summary-row report-summary-link" data-report-jump="expense-allocation"><span class="summary-icon expense">${icon('money-out')}</span><div class="report-summary-label"><small>Tổng chi</small><span class="transaction-count">${rows.filter(r=>r.type==='expense').length} giao dịch</span></div><strong class="expense">${money(expense)}</strong></button><div class="report-summary-row"><span class="summary-icon">${icon('chart')}</span><div class="report-summary-label"><small>Chênh lệch</small><span class="transaction-count">Tổng ${rows.length} giao dịch</span></div><strong class="${income-expense>=0?'income':'expense'}">${money(income-expense,'mixed')}</strong></div></div><div class="report-budget-placement">${budgetInline}</div></article><article id="report-trend" class="dashboard-panel"><div class="panel-heading"><h2>Biến động thu chi</h2></div>${trendChart(rows)}</article>${reportCalendarMarkup()}<article id="expense-allocation" class="dashboard-panel" tabindex="-1"><div class="panel-heading"><h2>Phân bổ chi tiêu</h2><span>${groupingLabel()}</span></div>${allocationPreview(rows)}</article><article class="dashboard-panel" id="income-allocation" tabindex="-1"><div class="panel-heading"><h2>Nguồn thu nhập</h2><span>${groupingLabel()}</span></div>${allocationPreview(rows,'income')}</article>${categoryBudgetReportMarkup()}`;
 if(reportCalendarDate&&$('#report-day-dialog').open)renderReportDay();
 applyReportVisibility();
 const search=appliedFilters.search.trim().toLocaleLowerCase('vi');const type=appliedFilters.type;const categoryFilter=appliedFilters.category;const draftCategory=$('#category-filter').value;
 $('#category-filter').innerHTML='<option value="">Mọi danh mục</option>'+cats.map(c=>`<option value="${esc(c.id)}" data-user-text>${esc(c.name)}</option>`).join('');$('#category-filter').value=draftCategory;
 const filtered=rows.filter(r=>(!type||r.type===type)&&(!categoryFilter||String(r.category_id)===categoryFilter||String(r.secondary_category_id)===categoryFilter)&&`${r.note} ${r.category_name} ${r.secondary_category_name||''}`.toLocaleLowerCase('vi').includes(search));
 const sort=appliedFilters.sort||'newest';filtered.sort((a,b)=>sort==='oldest'?-compareTransactionNewest(a,b):sort==='highest'?Number(b.amount)-Number(a.amount)||compareTransactionNewest(a,b):sort==='lowest'?Number(a.amount)-Number(b.amount)||compareTransactionNewest(a,b):compareTransactionNewest(a,b));
 const filtering=!!(search||type||categoryFilter||sort!=='newest');$('#search-toggle').classList.toggle('filter-active',filtering);$('#search-toggle').setAttribute('aria-label',filtering?'Bộ lọc, đang áp dụng':'Bộ lọc');
 const days=new Map();for(const r of filtered){if(!days.has(r.occurred_on))days.set(r.occurred_on,[]);days.get(r.occurred_on).push(r);}
 $('#transaction-list').innerHTML=filtered.length?[...days].map(([date,items])=>`<div class="day-heading"><span>${esc(new Date(date+'T12:00:00').toLocaleDateString(I18N.locale(),{day:'numeric',month:'short',weekday:'short'}))}</span><span>Chi tiêu: ${money(items.filter(r=>r.type==='expense').reduce((n,r)=>n+Number(r.amount),0))}</span></div>${items.map(row).join('')}`).join(''):'<div class="empty"><b>Chưa có giao dịch</b><p>Chạm nút + để ghi khoản thu chi.</p></div>';
 renderChart(rows);
 renderCategoryManagement(view==='default-categories'?defaultCategoryRows:cats);
 $('#status').textContent=syncing?'Đang đồng bộ…':state.queue.length?`${state.queue.length} thay đổi chờ gửi`:connected?'Đã đồng bộ':'Chưa kết nối';
 $('#sync').disabled=syncing;
 const messages=[];
 if(!storageOK) messages.push('Không thể lưu trên thiết bị. Hãy cho phép lưu trữ trong trình duyệt.');
 if(syncError) messages.push(syncError);
 else if(!connected&&!syncing) messages.push('Đang dùng dữ liệu trên thiết bị. Thay đổi sẽ được gửi khi kết nối lại máy chủ.');
 if(!periodLoaded()) messages.push('Khoảng thời gian này chưa tải đủ dữ liệu; các tổng và biểu đồ hiện chỉ gồm dữ liệu trên thiết bị.');
 if(chartDetail)renderChartDetail();
 $('#notice').hidden=!messages.length; $('#notice').textContent=messages.join(' ');
 if(syncError&&['TRANSACTION_PIN_REQUIRED','APP_PIN_NOT_SET'].includes(syncFailureCode)&&state.queue[0]?.resource==='transactions'){
  const button=document.createElement('button');button.textContent=auth.user?.app_pin_set?'Xác thực để đồng bộ':'Cài đặt mật khẩu ứng dụng';
  button.onclick=()=>{if(!auth.user?.app_pin_set)return showPinSetupRequired();const pending=state.queue[0];showAppPasscode({body:{transaction_id:pending.id,request_id:pending.key},onVerified:response=>{if(state.queue[0]!==pending)return;pending.body.edit_authorization=response.edit_authorization;save();sync();}});};$('#notice').append(button);
 }
 if(syncError&&state.queue.length) { const b=document.createElement('button');b.textContent='Hủy thay đổi chưa đồng bộ';b.style.marginLeft='10px';b.onclick=()=>{if(confirmTranslated('Hủy toàn bộ thay đổi chưa đồng bộ trên thiết bị? Dữ liệu đã lưu trên máy chủ vẫn được giữ.')){state.queue=[];save();syncError='';render();sync();}};$('#notice').append(b); }
}
function categoryInUse(id){
 const same=value=>String(state.aliases?.[value]??value)===String(state.aliases?.[id]??id);
 const c=categoryData().find(c=>same(c.id));
 if(Number(c?.in_use)>0||state.categories.some(c=>same(c.id)&&Number(c.in_use)>0))return true;
 const referenced=r=>r&&(same(r.category_id)||same(r.secondary_category_id));
 return Object.values(state.months).flat().some(referenced)||state.queue.some(q=>q.resource==='transactions'&&q.method!=='DELETE'&&referenced(q.body));
}
function renderCategoryManagement(cats){
 const defaults=view==='default-categories';
 $('#category-management-title').textContent=defaults?'Quản lý danh mục mặc định':'Quản lý danh mục';
 $('#default-category-feedback').hidden=!defaults;
 $('#category-add').disabled=defaults&&!defaultCategoriesReady;
 $('#category-list').hidden=defaults&&!defaultCategoriesReady;
 document.querySelectorAll('[data-category-tab]').forEach(button=>{
  const selected=button.dataset.categoryTab===categoryManagementType;
  button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
 });
 $('#category-add').textContent=I18N.t(categoryManagementType==='income'?'+ Thêm danh mục thu':'+ Thêm danh mục chi');
 $('#category-list').setAttribute('aria-labelledby','category-tab-'+categoryManagementType);
 if(categoryDrag)return;
 const categories=cats.filter(c=>c.type===categoryManagementType);
 $('#category-count').textContent=categories.length+' '+I18N.t('danh mục');
 $('#category-list').innerHTML=`<article class="panel">${categoryManagementMarkup(categories,categoryManagementType)}</article>`;
}
function selectCategoryManagementTab(type){
 if(!['expense','income'].includes(type))return;
 if(categoryDrag)finishCategoryDrag({pointerId:categoryDrag.pointerId},true);
 categoryManagementType=type;renderCategoryManagement(categoryManagementData());
}
function categoryManagementMarkup(categories,type){
 if(!categories.length)return '<p class="empty">Chưa có danh mục. Hãy thêm danh mục đầu tiên.</p>';
 const ids=new Set(categories.map(c=>String(c.id))),children=new Map(),roots=[];
 for(const category of categories){const parent=categoryParentID(category);if(parent&&ids.has(parent)){if(!children.has(parent))children.set(parent,[]);children.get(parent).push(category);}else roots.push(category);}
 const visited=new Set();
 const renderRows=items=>`<div class="category-sort-list" data-sort-type="${type}">${items.map(category=>{
  const id=String(category.id);if(visited.has(id))return '';visited.add(id);
  const descendants=(children.get(id)||[]).filter(c=>!visited.has(String(c.id))),expanded=expandedCategoryParents.has(categoryExpansionKey(id));
  return `<div class="category-parent category-sort-row" data-category-id="${esc(id)}" tabindex="0" data-user-attrs aria-label="${esc(category.name)}. ${I18N.t('Bấm để sửa; nhấn giữ để sắp xếp; dùng Enter để sửa, phím lên hoặc xuống để sắp xếp.')}">${catLine(category,descendants,expanded)}${descendants.length?`<div class="category-children" id="category-children-${esc(id)}" ${expanded?'':'hidden'}>${renderRows(descendants)}</div>`:''}</div>`;
 }).join('')}</div>`;
 const tree=renderRows(roots),orphans=categories.filter(c=>!visited.has(String(c.id)));
 return tree+(orphans.length?renderRows(orphans):'');
}
function catLine(c,children=[],expanded=false){
 return `<div class="category-line"><span class="category-list-icon" style="--category-color:${categoryColor(c)}">${icon(categorySymbol(c))}</span><span class="category-name"><span data-user-text>${esc(c.name)}</span>${children.length?`<small class="category-child-count">${children.length} ${I18N.t('danh mục con')}</small>`:''}</span><div class="row-actions">${children.length?`<button type="button" class="category-children-toggle" id="category-children-toggle-${esc(c.id)}" data-category-expand="${esc(c.id)}" aria-expanded="${expanded}" aria-controls="category-children-${esc(c.id)}" data-user-attrs aria-label="${I18N.t(expanded?'Thu gọn danh mục con của':'Xem danh mục con của')} ${esc(c.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`:''}</div></div>`;
}
function switchView(v,authorized=false){if(v==='vip-upgrade'&&(!vipWaitingPeriodEnded()||auth.user?.vip_access?.approved))return;if(['vip-management','vip-history','vip-settings','default-categories','mail-settings','mail-history','admin-users'].includes(v)&&!auth.user?.upgrade_admin)return;if(v==='categories'&&view!==v&&appPinRequired('categories')&&!authorized){showAppPasscode({onVerified:()=>switchView(v,true)});return;}if(v==='budget-settings'&&view!==v&&appPinRequired('budget')&&!budgetAuthorization){requestBudgetAuthorization(()=>switchView(v));return;}if(view==='budget-settings'&&v!==view){if(budgetSaveTimer)saveBudgetSettings();budgetAuthorization='';}if(view==='mail-settings'&&v!==view)hideMailPassword();const previousMode=timeMode,returningFromGuide=view==='usage-guide'&&v==='profile';if(view==='usage-guide'&&v!==view){$('#guide-search').value='';filterGuideTopics('');}if(view==='app-security'&&v!==view)resetAppPinPage();if(v==='budget-settings'&&view!==v)prepareBudgetSettings();if(v==='view-settings'&&view!==v)prepareViewSettings();view=v;$('header').hidden=['profile','categories','app-security','budget-settings','view-settings','usage-guide','vip-management','vip-upgrade','vip-history','vip-settings','default-categories','mail-settings','mail-history','admin-users'].includes(v);$('.bottom-nav').hidden=['categories','app-security','budget-settings','view-settings','usage-guide','vip-management','vip-upgrade','vip-history','vip-settings','default-categories','mail-settings','mail-history','admin-users'].includes(v);const analytical=['charts','transactions'].includes(v);if(!analytical&&timeMode==='all')timeMode=lastPeriodMode;else if(analytical&&analyticsAll)timeMode='all';updateTimeControls();$('#search-toggle').hidden=v!=='overview';$('#grouping-toggle').hidden=!analytical;$('.period-controls').hidden=['profile','categories','app-security','budget-settings','view-settings','usage-guide','vip-management','vip-upgrade','vip-history','vip-settings','default-categories','mail-settings','mail-history','admin-users'].includes(v);for(const id of ['overview','transactions','categories','charts','profile','app-security','budget-settings','view-settings','usage-guide','vip-management','vip-upgrade','vip-history','vip-settings','mail-settings','mail-history','admin-users'])$('#'+id).hidden=id!==v&&!(id==='categories'&&v==='default-categories');document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===v);if(b.dataset.view)b.setAttribute('aria-current',b.dataset.view===v?'page':'false');});$('#title').textContent={overview:'Trang chủ',transactions:'Báo cáo',categories:'Danh mục',charts:'Biểu đồ',profile:'Tôi','app-security':'Mật khẩu ứng dụng','budget-settings':'Hạn mức chi tiêu','view-settings':'Cài đặt xem','usage-guide':'Hướng dẫn sử dụng','vip-management':'Tài khoản VIP','vip-upgrade':'Nâng cấp tài khoản VIP','vip-history':'Lịch sử nâng cấp VIP','vip-settings':'Cài đặt nâng cấp VIP','default-categories':'Quản lý danh mục mặc định','mail-settings':'Cấu hình email hệ thống','mail-history':'Lịch sử gửi email','admin-users':'Danh sách người dùng'}[v];render();if(v==='usage-guide'){window.scrollTo(0,0);$('#usage-guide-title').focus({preventScroll:true});}if(returningFromGuide)$('#usage-guide-open').focus();if(v==='vip-management')upgradeReviewLoad();if(v==='vip-history')loadVipHistory();if(v==='vip-settings')loadVipSettings();if(v==='mail-settings')loadMailSettings();if(v==='admin-users'){window.scrollTo(0,0);$('#admin-users-title').focus({preventScroll:true});loadAdminUsers();}if(v==='mail-history')loadMailHistory();if(v==='default-categories')loadDefaultCategories();if(v==='vip-upgrade')openVipUpgrade();if(v==='profile'){refreshUpgradePendingCount();refreshProfileVip();}if(previousMode!==timeMode)sync();}
async function api(resource,method='GET',body=null,id=null,requestID=null,month=null,query={}) {
 const accountID=auth.user?.id;if(!accountID){const e=new Error('Vui lòng đăng nhập để tiếp tục.');e.code='AUTH_REQUIRED';throw e;}
 const url=new URL(apiEndpoint.href);url.searchParams.set('resource',resource);if(id&&!String(id).startsWith('local-'))url.searchParams.set('id',id);if(month)url.searchParams.set(month==='all'?'all':/^\d{4}$/.test(month)?'year':'month',month==='all'?'1':month);
 for(const [key,value] of Object.entries(query))url.searchParams.set(key,value);
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
 try {const res=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Account-ID':String(accountID),...(method!=='GET'?{'X-CSRF-Token':auth.csrf}:{}),...(requestID?{'X-Request-ID':requestID}:{})},body:body?JSON.stringify(body):null,signal:controller.signal,cache:'no-store'});let json;try{json=await res.json();}catch{throw new Error('Máy chủ trả về dữ liệu không hợp lệ.');}if(!res.ok){const e=new Error(json.error||'Không thể kết nối máy chủ.');e.status=res.status;e.code=json.code;throw e;}if(auth.user?.id!==accountID){const e=new Error('Tài khoản đã thay đổi.');e.code='ACCOUNT_CHANGED';throw e;}return json.data;}finally{clearTimeout(timeout);}
}
function remap(oldID,newID) {
 if(recentTransactionAmounts.has(String(oldID))){recentTransactionAmounts.set(String(newID),recentTransactionAmounts.get(String(oldID)));recentTransactionAmounts.delete(String(oldID));}
 (state.aliases??={})[oldID]=newID;
 state.categories.forEach(c=>{if(String(c.parent_id)===String(oldID))c.parent_id=newID;});
 if(expandedCategoryParents.delete(categoryExpansionKey(oldID)))expandedCategoryParents.add(categoryExpansionKey(newID));
 for(const q of state.queue){if(q.resource==='category_order')q.body.ids=q.body.ids.map(id=>String(id)===String(oldID)?newID:id);if(String(q.id)===String(oldID))q.id=newID;for(const f of ['category_id','secondary_category_id','parent_id'])if(q.body&&String(q.body[f])===String(oldID))q.body[f]=newID;}
}
async function sync() {
 if(syncing||periodPickerActive||!auth.ready||!auth.user)return;const accountEpoch=auth.epoch;syncing=true;syncError='';syncFailureCode='';let loadedPeriod=null;render();
 try {
  await verifyAccountSession();renderVipFeatureGate();try{await flushViewSettings();}catch{}if(accountEpoch!==auth.epoch)throw Object.assign(new Error('Tài khoản đã thay đổi.'),{code:'ACCOUNT_CHANGED'});
  while(state.queue.length) {
   const q=state.queue[0];const result=await api(q.resource,q.method,q.body,q.id,q.key);if(accountEpoch!==auth.epoch)throw new Error('STALE_REQUEST');
   if(q.resource==='transactions'){
    state.budgetCategoryTotals={};
    const old=Object.values(state.months).flat().find(row=>String(row.id)===String(q.id));
    if(state.budgetMonths){
     if(q.method!=='POST'&&!old){state.budgetMonths={};state.budgetExpenseCounts={};}
     else for(const period of Object.keys(state.budgetMonths)){
      let cents=Math.round(Number(state.budgetMonths[period])*100),count=Number(state.budgetExpenseCounts?.[period]||0);
      if(old?.occurred_on.startsWith(period)){if(old.type==='expense')count--;if(old.type==='expense')cents-=Math.round(Number(old.amount)*100);}
      if(q.method!=='DELETE'&&result.occurred_on.startsWith(period)){if(result.type==='expense')count++;if(result.type==='expense')cents+=Math.round(Number(result.amount)*100);}
      state.budgetMonths[period]=cents/100;if(state.budgetExpenseCounts?.[period]!==undefined)state.budgetExpenseCounts[period]=count;
     }
    }
    if(q.method!=='DELETE'&&!Array.isArray(state.months[result.occurred_on.slice(0,7)]))(state.budgetPartialMonths??={})[result.occurred_on.slice(0,7)]=true;
   }
   if(q.resource==='transactions'&&state.totalBalance!==undefined){const old=Object.values(state.months).flat().find(r=>String(r.id)===String(q.id));state.totalBalance=Number(state.totalBalance)-(old?(old.type==='income'?1:-1)*Number(old.amount):0)+(q.method==='DELETE'?0:(result.type==='income'?1:-1)*Number(result.amount));}
   if(q.resource==='category_order'){const updates=new Map(result.map(c=>[String(c.id),c]));state.categories=state.categories.map(c=>updates.has(String(c.id))?{...c,...updates.get(String(c.id))}:c);}
   else if(q.resource==='categories') {state.categories=state.categories.filter(r=>String(r.id)!==String(q.id));if(q.method!=='DELETE')state.categories.push(result);}
   else {for(const m of Object.keys(state.months))state.months[m]=state.months[m].filter(r=>String(r.id)!==String(q.id));if(q.method!=='DELETE'){const m=result.occurred_on.slice(0,7);(state.months[m]??=[]).push(result);}}
   if(q.method==='POST'&&q.resource!=='category_order')remap(q.id,result.id);
   state.queue.shift();if(!save())throw new Error('Không thể lưu kết quả đồng bộ trên thiết bị.');
  }
  const period=requestedPeriod();
  loadedPeriod=period;
  const budgetPeriod=budgetMonth();
  const [categories,transactions,balance,budgetSummary,categoryUsage]=await Promise.all([api('categories'),api('transactions','GET',null,null,null,period),api('balance'),Number(auth.user?.monthly_budget)>0?api('summary','GET',null,null,null,budgetPeriod):Promise.resolve(null),api('category_usage')]);
  if(accountEpoch!==auth.epoch)throw new Error('STALE_REQUEST');
  state.categoryPairUsage=Array.isArray(categoryUsage)?categoryUsage.filter(item=>item.primary_category_id&&item.secondary_category_id):[];state.categories=categories;state.totalBalance=balance.balance;if(budgetSummary){(state.budgetMonths??={})[budgetPeriod]=budgetSummary.expense;(state.budgetExpenseCounts??={})[budgetPeriod]=Number(budgetSummary.expense_count||0);(state.budgetCategoryTotals??={})[budgetPeriod]=Object.fromEntries((budgetSummary.breakdown||[]).map(row=>[row.category_id,Math.round(Number(row.total)*100)]));}
  const months=period==='all'?[...new Set([...Object.keys(state.months),today().slice(0,7),...transactions.map(r=>r.occurred_on.slice(0,7))])]:period.length===4?Array.from({length:12},(_,i)=>period+'-'+String(i+1).padStart(2,'0')):[period];
  for(const month of months){state.months[month]=transactions.filter(r=>r.occurred_on.startsWith(month));if(state.budgetPartialMonths)delete state.budgetPartialMonths[month];}
  if(period==='all')state.allLoaded=true;
  save();connected=true;
 }catch(e){if(accountEpoch!==auth.epoch)return;if(['AUTH_REQUIRED','ACCOUNT_CHANGED'].includes(e.code))lockAccount(e.message);connected=false;syncFailureCode=e.code||'';syncError=e.status?`Chưa đồng bộ: ${e.message}`:'Không kết nối được máy chủ. Dữ liệu trên thiết bị vẫn được giữ, sẽ thử lại khi có mạng.';if(state.queue.length){if($('#editor').open)showEditorError(syncError);else toast(syncError);}}
 finally{if(initialDataEpoch===accountEpoch){initialDataEpoch=null;hideAppLoading();}syncing=false;render();const currentPeriod=requestedPeriod();if(auth.user&&((accountEpoch!==auth.epoch)||(connected&&(state.queue.length||(loadedPeriod&&loadedPeriod!==currentPeriod)))))Promise.resolve().then(sync);}
}
function enqueue(resource,method,body,id,requestID=null) {
 if(!auth.ready||!auth.user){toast('Vui lòng đăng nhập để tiếp tục.');return false;}
 const resolve=value=>state.aliases?.[value]??value;
 id=resolve(id); if(body){body={...body};for(const field of ['category_id','secondary_category_id','parent_id'])if(body[field])body[field]=resolve(body[field]);}
 const previous=JSON.stringify(state);state.queue.push({key:requestID||uid(),resource,method,body,id:id||'local-'+uid(),created_at_epoch:resource==='transactions'?(transactionData().find(row=>String(row.id)===String(id))?.created_at_epoch??Date.now()/1000):undefined});if(!save()){state=JSON.parse(previous);render();return false;}if(resource==='transactions'&&method==='POST'){recentTransactionAmounts.set(String(state.queue[state.queue.length-1].id),Date.now()+120000);scheduleRecentTransactionExpiry();}render();sync();return true;
}
const field=(label,html)=>`<label class="field">${label}${html}</label>`;
function transactionDateForMonth(month){
 const now=today();
 if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)||month===now.slice(0,7))return now;
 return month+'-01';
}
function newTransactionDate(){
 if(timeMode==='day')return $('#date').value||today();
 if(timeMode==='month')return transactionDateForMonth($('#month').value);
 return today();
}
function originalEditor(kind,id=null) {
 if($('#editor-error-dialog').open)$('#editor-error-dialog').close();
 $('#save').disabled=false;
 $('#fields').after($('#form-error')); // Restore shared validation before rebuilding an editor.
 const defaults=kind==='category'&&view==='default-categories';
 const cats=kind==='category'?categoryManagementData():categoryData();const item=id?(kind==='category'?cats:transactionData()).find(r=>String(r.id)===String(id)):null;
 editing={kind,id,item,defaults};$('#delete-transaction').hidden=kind!=='transaction'||!id;$('#delete-transaction').dataset.id=id||'';$('#editor-title').textContent=`${id?'Sửa':kind==='transaction'?'Ghi':'Thêm'} ${kind==='category'?'danh mục':'giao dịch'}`;
 $('#fields').innerHTML=(kind==='category'?'<input type="hidden" name="type">':field('Loại',`<select name="type" id="edit-type"><option value="expense">Khoản chi</option><option value="income">Khoản thu</option></select>`))+(kind==='category'?field('Tên danh mục','<input name="name" required maxlength="100" placeholder="Ví dụ: Quỹ tình yêu, Ăn uống">'):field(`Số tiền (${prefs.currency})`,'<input name="amount" required inputmode="decimal" autocomplete="off">')+field('Ngày giao dịch',`<input name="occurred_on" type="date" required value="${today()}">`)+field('Danh mục','<select id="parent-select"></select>')+field('Danh mục phụ (không bắt buộc)','<select id="child-select"></select>')+field('Ghi chú','<textarea name="note" maxlength="500"></textarea>'));
 const categoryDelete=$('#delete-category');categoryDelete.hidden=kind!=='category'||!id;categoryDelete.dataset.id=id||'';
 const hasChildren=kind==='category'&&!!id&&cats.some(c=>categoryParentID(c)===String(id));
 const categoryUsed=kind==='category'&&!!id&&!defaults&&categoryInUse(id);
 categoryDelete.disabled=hasChildren||categoryUsed;categoryDelete.title=hasChildren?'Hãy chuyển hoặc xóa danh mục con trước':categoryUsed?'Không thể xóa danh mục đã có giao dịch':'';
 const f=$('#edit-form');f.noValidate=kind==='transaction';f.elements.type.value=item?.type||(kind==='category'?categoryManagementType:'expense');
 if(kind==='category')$('#editor-title').textContent=f.elements.type.value==='income'?(id?'Sửa danh mục thu':'Thêm danh mục thu'):(id?'Sửa danh mục chi':'Thêm danh mục chi');
 if(kind==='category'){
  f.elements.name.value=item?.name||'';
  const parents=categoryParentChoices(cats,f.elements.type.value,id);
  $('#fields').insertAdjacentHTML('beforeend',field('Thuộc danh mục cha',`<select name="parent_id" id="category-parent-select"><option value="">Không có danh mục cha</option>${parents.map(c=>`<option value="${esc(c.id)}" data-user-text>${esc(c.name)}</option>`).join('')}</select>`)+categoryIconPicker(item?.icon||'auto')+colorPicker(categoryColor(item||{name:'',color:'#1765DA'})));
  f.elements.parent_id.value=categoryParentID(item);
  const parentSelect=f.elements.parent_id;
  parentSelect.onchange=()=>parentSelect.classList.toggle('is-empty',!parentSelect.value);
  parentSelect.onchange();
 }
 else{
  f.elements.amount.value=item?.amount||'';f.elements.occurred_on.value=item?.occurred_on||newTransactionDate();f.elements.note.value=item?.note||'';
  const options=()=>categoryData().filter(c=>c.type===f.elements.type.value);
  const mainOptions=()=>options().filter(c=>categoryVisible(c,'primary')||String(c.id)===String(item?.category_id));
  const fillSecondary=selected=>{const choices=options().filter(c=>String(c.id)!==String($('#parent-select').value)&&categorySecondaryVisible(c,$('#parent-select').value));$('#child-select').innerHTML='<option value="">Không chọn</option>'+choices.map(c=>`<option value="${esc(c.id)}" data-user-text>${esc(c.name)}</option>`).join('');$('#child-select').value=selected||'';};
  const fillMain=()=>{$('#parent-select').innerHTML='<option value="">Chọn danh mục</option>'+mainOptions().map(c=>`<option value="${esc(c.id)}" data-user-text>${esc(c.name)}</option>`).join('');$('#parent-select').value=mainOptions()[0]?.id||'';fillSecondary();};
  fillMain();$('#parent-select').value=item?.category_id||mainOptions()[0]?.id||'';fillSecondary(item?.secondary_category_id);
  $('#parent-select').onchange=()=>fillSecondary();$('#edit-type').onchange=fillMain;
 }
 $('#form-error').textContent='';$('#editor').showModal();$('#editor-title').tabIndex=-1;$('#editor-title').focus({preventScroll:true});
}
let quickType='expense',quickParent='',quickChild='',quickAmount='0',quickAddCents=0,quickSecondarySearch='',quickSecondaryParent='';
let quickPinnedSecondary='',quickPinnedChild='',quickOpenChildGroup='';
function transactionEditAge(item,now=Date.now()){
 const stamp=Number(item?.created_at_epoch);
 return Number.isFinite(stamp)&&stamp>0?Math.max(0,now/1000-stamp):Infinity;
}
function transactionEditRule(item,now=Date.now()){const age=transactionEditAge(item,now);return age>5*86400?'expired':age>=120&&(!auth.user?.app_pin_set||appPinRequired('edit'))?'pin':'free';}
function showPinSetupRequired(){
 $('#pin-required-dialog').showModal();$('#pin-required-title').focus({preventScroll:true});
}
function transactionAmountLockedByPrivacy(transaction=editing){
 return transaction?.kind==='transaction'&&!!transaction.id&&!!transaction.locked&&
  !!moneyPrivacyOptions()[transaction.item?.type];
}
function updateTransactionEditorGuard(){
 if(editing?.kind!=='transaction'||!editing.id)return;
 const rule=transactionEditRule(editing.item),locked=rule==='expired'||(rule==='pin'&&!editing.editAuthorization);
 editing.locked=locked;
 const guard=$('#transaction-edit-guard');if(!guard)return;
 guard.hidden=!locked;
 $('#transaction-edit-message').textContent=rule==='expired'?'Giao dịch đã quá 5 ngày, chỉ có thể xem chi tiết.':auth.user?.app_pin_set?'Giao dịch đã qua 2 phút. Nhập mật khẩu ứng dụng để sửa giao dịch.':'Giao dịch đã quá 2 phút. Cần cài đặt mật khẩu ứng dụng trước để có thể sửa giao dịch.';
 $('#transaction-edit-unlock').hidden=rule==='expired';
 $('#transaction-edit-unlock').innerHTML=icon('lock')+'<span>'+I18N.t(auth.user?.app_pin_set?'Nhập mật khẩu ứng dụng':'Cài đặt mật khẩu ứng dụng')+'</span>';
 renderEntry();
 for(const input of $('#quick-entry').querySelectorAll('input,button:not([data-key],#transaction-amount-unlock)'))input.disabled=locked;
 // The edit unlock remains available while transaction fields are read-only.
 $('#transaction-edit-unlock').disabled=false;
 $('#transaction-amount-unlock').innerHTML=icon('eye-off');$('#transaction-amount-unlock').setAttribute('aria-label','Xem số tiền');
 $('#quick-note').readOnly=locked;
 document.querySelectorAll('#fields input,#fields select,#fields textarea').forEach(input=>input.disabled=locked);
 $('#delete-transaction').hidden=locked;$('#save').disabled=locked;
}
function revealTransactionAmount(){
 if(editing?.kind!=='transaction'||!editing.id||transactionAmountLockedByPrivacy())return;
 const target=editing;
 const reveal=()=>{if(editing!==target||!$('#editor').open||transactionAmountLockedByPrivacy(target))return;target.amountRevealed=true;updateTransactionEditorGuard();};
 if(!auth.user?.app_pin_eye){reveal();return;}
 if(!auth.user?.app_pin_set)return showPinSetupRequired();
 return showAppPasscode({onVerified:reveal});
}
async function restoreTransactionEditSession(){
 const target=editing;
 if(target?.kind!=='transaction'||!target.id||transactionEditRule(target.item)!=='pin'||!pinSessionAuthorization)return;
 const epoch=auth.epoch,generation=pinSessionGeneration,token=pinSessionAuthorization;
 const current=()=>editing===target&&$('#editor').open&&epoch===auth.epoch&&generation===pinSessionGeneration;
 if(String(target.id).startsWith('local-')){target.editAuthorization='local';target.amountRevealed=true;updateTransactionEditorGuard();return;}
 try{
  const response=await authFetch('auth_app_pin_verify','POST',{session_authorization:token,transaction_id:target.id,request_id:target.requestID});
  if(!current()||!response.verified||!response.edit_authorization)return;
  target.editAuthorization=response.edit_authorization;target.amountRevealed=true;updateTransactionEditorGuard();
 }catch(error){
  if(!current())return;
  if(error.code==='APP_PIN_SESSION_EXPIRED'&&pinSessionAuthorization===token)clearPinSession();
  // Opening an editor must never launch a fresh authentication prompt.
 }
}
function unlockTransactionEditor(){
 if(editing?.kind!=='transaction'||!editing.id)return;
 if(!auth.user?.app_pin_set)return showPinSetupRequired();
 const target=editing,rule=transactionEditRule(target.item);
 const persisted=!String(target.id).startsWith('local-');
 showAppPasscode({body:rule!=='expired'&&persisted?{transaction_id:target.id,request_id:target.requestID}:{},onVerified:response=>{
  if(editing!==target||!$('#editor').open)return;
  target.amountRevealed=true;
  if(response.edit_authorization)target.editAuthorization=response.edit_authorization;
  // Unsynced local transactions have no server record to grant; their POST is still pending.
  if(!persisted)target.editAuthorization='local';
  updateTransactionEditorGuard();
 }});
}
function openEditor(kind,id=null,parentID=null){
 if(kind==='category'&&view==='default-categories'&&(!defaultCategoriesReady||defaultCategoriesSaving))return;
 originalEditor(kind,id,parentID);$('#close').textContent=kind==='transaction'?'Hủy':'✕';$('#editor').className=kind==='transaction'?'transaction-editor':'category-editor';
 $('#quick-entry')?.remove();
 if(kind!=='transaction')return;
 editing.amountRevealed=!id||transactionEditRule(editing.item)==='free'||!moneyIsHidden(editing.item?.type);editing.requestID=uid();editing.editAuthorization=null;editing.locked=!!id&&transactionEditRule(editing.item)!=='free';
 $('#parent-select').required=false;
 quickType=$('#edit-form').elements.type.value;quickParent=$('#parent-select').value;quickChild=$('#child-select').value;quickAmount=String(Number($('#edit-form').elements.amount.value)||0);quickAddCents=0;quickSecondarySearch='';quickSecondaryParent='';quickPinnedSecondary=quickPinnedChild=quickOpenChildGroup='';
 const quick=document.createElement('div');quick.id='quick-entry';
 quick.innerHTML=`<div id="transaction-edit-guard" class="transaction-edit-guard" hidden><p id="transaction-edit-message"></p><button type="button" id="transaction-edit-unlock"></button></div><div class="entry-tabs segmented"><button type="button" data-entry-type="expense">${icon('money-out')}Chi tiêu</button><button type="button" data-entry-type="income">${icon('money-in')}Thu nhập</button></div><div id="entry-categories" class="entry-categories"></div><div id="entry-children" class="entry-children"><label class="secondary-search-field"><input id="secondary-category-search" type="text" inputmode="search" enterkeyhint="done" aria-label="Danh mục phụ hoặc con" placeholder=" " autocomplete="off" spellcheck="false"><span class="secondary-search-placeholder" aria-hidden="true">D.mục phụ/con</span></label><span id="secondary-category-chips" class="secondary-category-chips"></span></div><div id="secondary-category-children" class="entry-children secondary-category-children" hidden></div><div class="entry-bottom"><div class="amount-line"><span>${esc(prefs.currency)}</span><div class="amount-output"><output id="amount-display" aria-describedby="form-error">${MASKED_MONEY}</output><button type="button" id="transaction-amount-unlock" class="transaction-amount-unlock" hidden></button><small id="quick-calculation" hidden></small></div></div><button type="button" class="entry-date-row" id="quick-date-open" aria-haspopup="dialog" aria-controls="transaction-calendar"><span>${icon('calendar')} Ngày giao dịch</span><span id="quick-date-label"></span></button><input id="quick-date" type="date" required min="1000-01-01" max="9999-12-31" hidden aria-label="Ngày giao dịch"><input id="quick-note" maxlength="500" placeholder="Ghi chú: Nhập ghi chú…" aria-label="Ghi chú"><div class="keypad"><button type="button" data-key="7">7</button><button type="button" data-key="8">8</button><button type="button" data-key="9">9</button><button type="button" data-key="+" aria-label="Cộng số tiền">+</button><button type="button" data-key="4">4</button><button type="button" data-key="5">5</button><button type="button" data-key="6">6</button><button type="button" data-key="clear" class="key-small">Xóa hết</button><button type="button" data-key="1">1</button><button type="button" data-key="2">2</button><button type="button" data-key="3">3</button><button type="button" data-key="." aria-label="Dấu thập phân">,</button><button type="button" data-key="0">0</button><button type="button" data-key="000">000</button><button type="button" data-key="back" aria-label="Xóa chữ số">⌫</button><button type="submit" class="confirm-key" aria-label="Lưu giao dịch">✓</button></div></div>`;
 $('#fields').after(quick);$('.amount-line').after($('#form-error'));$('#quick-note').value=$('#edit-form').elements.note.value;$('#quick-date').value=$('#edit-form').elements.occurred_on.value;
 $('#quick-note').oninput=()=>$('#edit-form').elements.note.value=$('#quick-note').value;
 $('#secondary-category-search').oninput=event=>{if(editing?.locked)return;quickSecondarySearch=event.target.value;renderSecondaryCategoryResults();$('#entry-children').scrollLeft=0;};
 $('#secondary-category-search').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}};
 $('#quick-date').onchange=()=>{$('#edit-form').elements.occurred_on.value=$('#quick-date').value;renderTransactionDateLabel();};
 $('#quick-date-open').onclick=openTransactionCalendar;renderTransactionDateLabel();
 $('#transaction-edit-unlock').onclick=unlockTransactionEditor;$('#transaction-amount-unlock').onclick=revealTransactionAmount;
 renderEntry();if(id){updateTransactionEditorGuard();restoreTransactionEditSession();}

}
let calendarDraft='';
function renderTransactionDateLabel(){
 $('#quick-date-label').textContent=new Date($('#quick-date').value+'T12:00:00').toLocaleDateString(I18N.locale(),{day:'2-digit',month:'2-digit',year:'numeric'});
}
function renderTransactionCalendar(){
 const month=calendarDraft.slice(0,7),year=Number(month.slice(0,4)),index=Number(month.slice(5))-1;
 const start=new Date(year,index,1,12),count=new Date(year,index+1,0,12).getDate(),now=today();
 $('#calendar-period-label').textContent=start.toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'});
 $('#calendar-month').innerHTML=Array.from({length:12},(_,i)=>`<option value="${i+1}">${esc(new Date(2026,i,1,12).toLocaleDateString(I18N.locale(),{month:'long'}))}</option>`).join('');
 const firstYear=Math.min(1900,year),lastYear=Math.max(Number(now.slice(0,4))+100,year);
 $('#calendar-year').innerHTML=Array.from({length:lastYear-firstYear+1},(_,i)=>`<option value="${firstYear+i}">${firstYear+i}</option>`).join('');
 $('#calendar-month').value=String(index+1);$('#calendar-year').value=String(year);
 $('#calendar-weekdays').innerHTML=Array.from({length:7},(_,i)=>`<span>${esc(new Date(2026,10,1+i,12).toLocaleDateString(I18N.locale(),{weekday:'narrow'}))}</span>`).join('');
 $('#calendar-days').innerHTML='<span aria-hidden="true"></span>'.repeat(start.getDay())+Array.from({length:count},(_,i)=>{
  const date=month+'-'+String(i+1).padStart(2,'0'),selected=date===calendarDraft;
  return `<button type="button" data-calendar-day="${date}" class="${selected?'selected ':''}${date===now?'today':''}" aria-pressed="${selected}" aria-label="${esc(new Date(date+'T12:00:00').toLocaleDateString(I18N.locale()))}">${i+1}</button>`;
 }).join('');
 $('#calendar-selected-date').textContent=new Date(calendarDraft+'T12:00:00').toLocaleDateString(I18N.locale());
 $('#calendar-prev').disabled=month==='1000-01';$('#calendar-next').disabled=month==='9999-12';
}
function openTransactionCalendar(){
 calendarDraft=$('#quick-date').value||today();$('#calendar-period-options').hidden=true;$('#calendar-period').setAttribute('aria-expanded','false');renderTransactionCalendar();$('#transaction-calendar').showModal();$('#transaction-calendar').focus({preventScroll:true});
}
function chooseTransactionMonth(month){calendarDraft=transactionDateForMonth(month);renderTransactionCalendar();}
function shiftTransactionMonth(delta){
 const year=Number(calendarDraft.slice(0,4)),index=Number(calendarDraft.slice(5,7))-1,next=new Date(year,index+delta,1,12);
 if(next.getFullYear()<1000||next.getFullYear()>9999)return;
 chooseTransactionMonth(String(next.getFullYear())+'-'+String(next.getMonth()+1).padStart(2,'0'));
}
function applyTransactionCalendar(){
 $('#quick-date').value=calendarDraft;$('#quick-date').onchange();$('#transaction-calendar').close();
}
$('#calendar-prev').onclick=()=>shiftTransactionMonth(-1);$('#calendar-next').onclick=()=>shiftTransactionMonth(1);
$('#calendar-month').onchange=$('#calendar-year').onchange=()=>chooseTransactionMonth($('#calendar-year').value+'-'+$('#calendar-month').value.padStart(2,'0'));
$('#calendar-period').onclick=()=>{const options=$('#calendar-period-options');options.hidden=!options.hidden;$('#calendar-period').setAttribute('aria-expanded',String(!options.hidden));};
$('#calendar-confirm').onclick=applyTransactionCalendar;
$('#calendar-cancel').onclick=()=>$('#transaction-calendar').close();
$('#transaction-calendar').onclick=event=>{if(event.target!==event.currentTarget)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)applyTransactionCalendar();};
function categoryPairScores(primary){
 const scores=new Map();
 for(const usage of state.categoryPairUsage||[])if(String(usage.primary_category_id)===String(primary))scores.set(String(usage.secondary_category_id),Number(usage.usage_count)||0);
 const records=new Map(Object.values(state.months).flat().map(row=>[String(row.id),row]));
 for(const pending of state.queue.filter(item=>item.resource==='transactions')){
  const old=records.get(String(pending.id)),row=pending.body;
  if(pending.method!=='DELETE'){
   if(row.secondary_category_id&&String(row.category_id)===String(primary)&&(!old||String(old.category_id)!==String(row.category_id)||String(old.secondary_category_id)!==String(row.secondary_category_id)))scores.set(String(row.secondary_category_id),(scores.get(String(row.secondary_category_id))||0)+1);
   records.set(String(pending.id),row);
  }else records.delete(String(pending.id));
 }
 return scores;
}
function secondaryCategoryChoices(){
 const scores=categoryPairScores(quickParent);
 return categoryData().filter(c=>c.type===quickType&&categorySecondaryVisible(c,quickParent)).sort((a,b)=>(scores.get(String(b.id))||0)-(scores.get(String(a.id))||0));
}
function searchSecondaryCategories(choices,search){
 const words=value=>String(value).normalize('NFC').toLocaleLowerCase('vi').match(/[\p{L}\p{N}]+/gu)||[];
 const queryWords=words(search);if(!queryWords.length)return choices;
 const query=queryWords.join(' '),foldedQuery=iconSearchText(query),foldedWords=queryWords.map(iconSearchText);
 return choices.map((category,index)=>{
  const nameWords=words(category.name),name=nameWords.join(' '),plainWords=nameWords.map(iconSearchText),plain=plainWords.join(' ');
  if(!foldedWords.every(word=>plainWords.some(part=>part.startsWith(word))))return null;
  const accentMatch=queryWords.every(word=>nameWords.some(part=>part.startsWith(word)));
  const rank=(accentMatch?0:10)+(name===query?0:plain===foldedQuery?1:name.startsWith(query)?2:plain.startsWith(foldedQuery)?3:foldedWords.every(word=>plainWords.includes(word))?4:5);
  return {category,index,rank};
 }).filter(Boolean).sort((a,b)=>a.rank-b.rank||a.index-b.index).map(item=>item.category);
}
function secondaryCategoryChildren(){
 const categories=categoryData(),selected=categories.find(c=>String(c.id)===String(quickChild));
 if(!selected)return [];
 const parent=categoryParentID(selected)||String(selected.id);
 if(parent===String(quickParent))return [];
 return categories.filter(c=>c.type===quickType&&categoryParentID(c)===parent&&String(c.id)!==String(quickParent));
}
function isChildOfQuickParent(category){
 return !!quickParent&&categoryParentID(category)===String(quickParent);
}
function secondaryCategoryLabel(category){
 const isChild=isChildOfQuickParent(category);
 const marker=isChild?'<span class="secondary-child-marker" aria-hidden="true">sub</span>':'';
 const label=isChild?`<span class="sr-only">${esc(I18N.t('Danh mục con'))} </span>`:'';
 return `${marker}${label}<span class="secondary-category-icon" aria-hidden="true">${icon(categorySymbol(category))}</span>${esc(category.name)}`;
}
function renderSecondaryCategoryChildren(){
 const children=secondaryCategoryChildren(),container=$('#secondary-category-children');
 const group=categoryParentID(children[0]),groupChanged=group!==quickOpenChildGroup;
 if(groupChanged){quickOpenChildGroup=group;quickPinnedChild='';}
 const pinChild=!quickPinnedChild&&children.some(c=>String(c.id)===String(quickChild));
 if(pinChild)quickPinnedChild=String(quickChild);
 children.sort((a,b)=>Number(String(b.id)===quickPinnedChild)-Number(String(a.id)===quickPinnedChild));
 container.hidden=!children.length;
 container.innerHTML=children.map(c=>`<button type="button" data-pick-child="${esc(c.id)}" data-user-text aria-pressed="${String(c.id)===String(quickChild)}" class="${String(c.id)===String(quickChild)?'selected':''}">${secondaryCategoryLabel(c)}</button>`).join('');
 if(groupChanged||pinChild)container.scrollLeft=0;
 if(editing?.locked)container.querySelectorAll('button').forEach(button=>button.disabled=true);
}
function renderSecondaryCategoryResults(){
 const choices=secondaryCategoryChoices();
 const childIDs=new Set(secondaryCategoryChildren().map(category=>String(category.id)));
 const selected=categoryData().find(c=>String(c.id)===String(quickChild)),selectedParent=categoryParentID(selected);
 const visibleChoices=choices.filter(category=>!childIDs.has(String(category.id)));
 const matches=searchSecondaryCategories(visibleChoices,quickSecondarySearch);
 const pinnedID=childIDs.has(String(quickChild))?selectedParent:!quickPinnedSecondary&&editing?.id?String(quickChild):'';
 const pinSecondary=!!pinnedID&&pinnedID!==quickPinnedSecondary&&!quickSecondarySearch.trim();
 if(pinSecondary)quickPinnedSecondary=pinnedID;
 if(quickPinnedSecondary&&!quickSecondarySearch.trim())matches.sort((a,b)=>Number(String(b.id)===quickPinnedSecondary)-Number(String(a.id)===quickPinnedSecondary));
 if(!editing?.id)matches.sort((a,b)=>Number(isChildOfQuickParent(b))-Number(isChildOfQuickParent(a)));
 const container=$('#entry-children');
 container.hidden=!quickParent||!choices.length;
 $('#secondary-category-chips').innerHTML=matches.map(c=>`<button type="button" data-pick-child="${esc(c.id)}" data-user-text aria-pressed="${String(c.id)===String(quickChild)}" class="${String(c.id)===String(quickChild)?'selected':selectedParent===String(c.id)?'selected selected-via-child':''}">${secondaryCategoryLabel(c)}</button>`).join('')+(!matches.length?`<span class="secondary-search-empty">${I18N.t('Không tìm thấy danh mục.')}</span>`:'');
 if(pinSecondary)container.scrollLeft=0;
}
function selectSecondaryCategory(value,toggle=false){
 if(editing?.locked)return;
 const id=value?String(state.aliases?.[value]??value):'',choices=secondaryCategoryChoices();
 if(id&&!choices.some(c=>String(c.id)===id))return;
 const current=choices.find(c=>String(c.id)===String(quickChild)),currentParent=categoryParentID(current);
 const chosen=choices.find(c=>String(c.id)===id),chosenParent=categoryParentID(chosen);
 if(!id||(toggle&&currentParent===id)){
  quickChild='';quickSecondaryParent='';
 }else if(toggle&&String(quickChild)===id){
  quickChild=currentParent&&quickSecondaryParent===currentParent?currentParent:'';
  if(!quickChild)quickSecondaryParent='';
 }else{
  if(!chosenParent)quickSecondaryParent=id;
  else if(String(quickChild)===chosenParent)quickSecondaryParent=chosenParent;
  else if(quickSecondaryParent!==chosenParent)quickSecondaryParent='';
  quickChild=id;
 }
 $('#child-select').innerHTML='<option value="">Không chọn</option>'+choices.map(c=>`<option value="${esc(c.id)}" data-user-text>${esc(c.name)}</option>`).join('');
 $('#child-select').value=quickChild;quickSecondarySearch='';renderEntry();
}
function renderEntry(){
 const roots=categoryData().filter(c=>c.type===quickType&&(categoryVisible(c,'primary')||String(c.id)===String(editing?.item?.category_id)));
 $('#entry-categories').innerHTML=roots.map(c=>`<button type="button" data-pick-parent="${esc(c.id)}" aria-pressed="${String(c.id)===String(quickParent)}" class="category-pick ${String(c.id)===String(quickParent)?'selected':''}" data-user-text><span style="--category-color:${categoryColor(c)};--selected-ink:${categoryInk(c)}">${icon(categorySymbol(c))}</span>${esc(c.name)}</button>`).join('')+`<button type="button" data-entry-settings="true" class="category-pick"><span>+</span>Cài đặt</button>`;
 if(quickParent&&String(quickChild)===String(quickParent)){quickChild='';$('#child-select').value='';}
 $('#secondary-category-search').value=quickSecondarySearch;renderSecondaryCategoryResults();renderSecondaryCategoryChildren();
 document.querySelectorAll('[data-entry-type]').forEach(b=>{b.classList.toggle('active',b.dataset.entryType===quickType);b.setAttribute('aria-pressed',String(b.dataset.entryType===quickType));});
 const privacyLocked=transactionAmountLockedByPrivacy();
 if(editing?.id){
  const revealButton=$('#transaction-amount-unlock');
  revealButton.disabled=privacyLocked;
  revealButton.hidden=editing.amountRevealed&&!privacyLocked;
  document.querySelectorAll('#quick-entry [data-key]').forEach(button=>button.disabled=editing.locked);
 }
 const f=$('#edit-form'),totalCents=quickAddCents+Math.round(Number(quickAmount||0)*100);const concealed=privacyLocked||(editing?.kind==='transaction'&&editing.id&&!editing.amountRevealed);f.elements.amount.required=!concealed;f.elements.amount.value=concealed?'':(totalCents/100).toFixed(2); $('#amount-display').textContent=concealed?MASKED_MONEY:(totalCents/100).toLocaleString(I18N.locale(),{maximumFractionDigits:2})+(!quickAddCents&&quickAmount.endsWith('.')?',':'');$('#quick-calculation').hidden=concealed||!quickAddCents;$('#quick-calculation').textContent=!concealed&&quickAddCents?(quickAddCents/100).toLocaleString(I18N.locale())+' + '+(Number(quickAmount)?Number(quickAmount).toLocaleString(I18N.locale()):'…'):'';
}
function keypad(key){
 if(transactionAmountLockedByPrivacy())return;
 if(editing?.kind==='transaction'&&editing.id){if(editing.locked)return unlockTransactionEditor();if(!editing.amountRevealed)return unlockTransactionEditor();}
 if(key==='clear'){quickAmount='0';quickAddCents=0;}
 else if(key==='+'){quickAddCents+=Math.round(Number(quickAmount||0)*100);quickAmount='0';}
 else if(key==='back'){if(quickAmount==='0'&&quickAddCents){quickAmount=String(quickAddCents/100);quickAddCents=0;}else quickAmount=quickAmount.slice(0,-1)||'0';}
 else if(key==='.') {if(!quickAmount.includes('.'))quickAmount+='.';}
 else{const next=quickAmount==='0'?key:quickAmount+key;if(/^\d{1,12}(\.\d{0,2})?$/.test(next)){if(quickAddCents+Math.round(Number(next)*100)>99999999999999)return toast('Tổng số tiền vượt giới hạn.');quickAmount=next.replace(/^0+(?=\d)/,'');}}
 renderEntry();
}
function showEditorError(message){
 const error=$('#form-error');error.textContent=I18N.t(message);
 $('#editor-error-message').textContent=I18N.t(message);
 if(!$('#editor-error-dialog').open)$('#editor-error-dialog').showModal();
 $('#editor-error-title').focus({preventScroll:true});
}
$('#editor-error-dismiss').onclick=()=>$('#editor-error-dialog').close();
$('#edit-form').addEventListener('invalid',event=>{
 event.preventDefault();showEditorError(event.target.validationMessage||'Vui lòng kiểm tra lại thông tin giao dịch.');
},true);
$('#edit-form').onsubmit=async e=>{
 e.preventDefault();
 if(editing?.kind==='transaction'&&editing.id){
  updateTransactionEditorGuard();
  if(editing.locked){if(transactionEditRule(editing.item)!=='expired')unlockTransactionEditor();return;}
  if(!editing.amountRevealed){unlockTransactionEditor();return;}
 }
 const f=e.currentTarget;const type=f.elements.type.value;let body;
 if(editing.kind==='category') {
  const name=f.elements.name.value.trim();if(!name)return showEditorError('Vui lòng nhập tên danh mục.');
  if(categoryManagementData().some(c=>String(c.id)!==String(editing.id)&&c.type===type&&c.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return showEditorError('Tên danh mục đã tồn tại.');
  const selectedParent=f.elements.parent_id.value;const parent_id=selectedParent?(state.aliases?.[selectedParent]??selectedParent):null;
  if(parent_id&&!categoryParentChoices(categoryManagementData(),type,editing.id).some(c=>String(c.id)===String(parent_id)))return showEditorError('Danh mục cha không hợp lệ.');
  body={name,type,color:f.elements.color.value,icon:f.elements.icon.value,parent_id};
  if(editing.defaults){
   const editor=editing;
   const row={...body,id:editor.id||'default-'+uid()};
   const rows=editor.id?defaultCategoryRows.map(c=>c.id===editor.id?row:c):[...defaultCategoryRows,row];
   if(await saveDefaultCategories(rows)&&editing===editor)$('#editor').close();
   return;
  }
  if(parent_id)expandCategoryAncestors(parent_id);
 } else {
  const amount=f.elements.amount.value.trim().replace(',','.');const category_id=$('#parent-select').value;const secondary_category_id=$('#child-select').value||null;const occurred_on=f.elements.occurred_on.value;
  if(!/^\d{1,12}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0)return showEditorError('Nhập số tiền lớn hơn 0.');
  if(!category_id)return showEditorError('Vui lòng chọn danh mục.');
  if(!/^([1-9][0-9]{3})-[0-9]{2}-[0-9]{2}$/.test(occurred_on)||Number.isNaN(Date.parse(occurred_on+'T12:00:00')))return showEditorError('Ngày giao dịch không hợp lệ.');
  body={type,amount,category_id,secondary_category_id,occurred_on,note:f.elements.note.value.trim()};if(editing.editAuthorization&&editing.editAuthorization!=='local')body.edit_authorization=editing.editAuthorization;
 }
 const newlyAddedTransaction=editing.kind==='transaction'&&!editing.id;
 if(enqueue(editing.kind==='category'?'categories':'transactions',editing.id?'PUT':'POST',body,editing.id,editing.kind==='transaction'&&editing.id?editing.requestID:null)){$('#editor').close();if(newlyAddedTransaction)switchView('overview');toast('Đã lưu thay đổi.');}else showEditorError('Chưa lưu được giao dịch. Hãy kiểm tra kết nối và bộ nhớ thiết bị.');
};
document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('.trend-chart [data-trend-type]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
document.addEventListener('click',e=>{
 const budgetJump=e.target.closest('[data-budget-report-jump],.report-budget-placement .budget-inline');
 if(budgetJump){
  const target=$('#category-budget-report');e.preventDefault();if(!target||target.hidden)return;
  // Focus first: focusing after a smooth scroll can cancel it on mobile browsers.
  target.focus({preventScroll:true});
  const scroll=()=>{
   const current=$('#category-budget-report');if(!current)return;
   const headerHeight=$('header').getBoundingClientRect?.().height||0;
   const top=Math.max(0,current.getBoundingClientRect().top+(window.scrollY||0)-headerHeight-12);
   window.scrollTo({top,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  };
  if(window.requestAnimationFrame)window.requestAnimationFrame(scroll);else scroll();
  return;
 }
 const categoryRow=e.target.closest('#category-list .category-sort-row');
 if(categoryRow&&!e.target.closest('button')){
  if(suppressCategoryRowClick)return;
  openEditor('category',categoryRow.dataset.categoryId);return;
 }
 const trend=e.target.closest('[data-trend-type]');if(trend){toast(trend.dataset.trendDate+' · '+I18N.t(trend.dataset.trendType==='income'?'Tổng thu':'Tổng chi')+': '+money(Number(trend.dataset.trendAmount),trend.dataset.trendType));return;}
 const b=e.target.closest('button');if(!b)return;

 if(b.dataset.categoryExpand){const id=b.dataset.categoryExpand,key=categoryExpansionKey(id);if(expandedCategoryParents.has(key))expandedCategoryParents.delete(key);else expandedCategoryParents.add(key);renderCategoryManagement(categoryManagementData());$('#category-children-toggle-'+id)?.focus({preventScroll:true});return;}
 if(b.dataset.reportDate){openReportDay(b.dataset.reportDate);return;}
 if(b.dataset.reportJump){
  const target=document.getElementById(b.dataset.reportJump);if(!target||target.hidden)return;
  target.focus({preventScroll:true});
  const scroll=()=>{const top=Math.max(0,target.getBoundingClientRect().top+(window.scrollY||0)-($('header').getBoundingClientRect?.().height||0)-12);window.scrollTo({top,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
  if(window.requestAnimationFrame)window.requestAnimationFrame(scroll);else scroll();return;
 }
 if(b.dataset.calendarDay){calendarDraft=b.dataset.calendarDay;renderTransactionCalendar();}
 if(b.dataset.chartCategory)openChartDetail(b.dataset.chartCategory,b.dataset.detailType||chartType,b.dataset.detailBudget?{budget:true,period:b.dataset.detailBudget,mode:'primary'}:{});
 if(b.dataset.detailExpand&&chartDetail){const id=b.dataset.detailExpand,children=$('#detail-children-'+id);children.hidden=!children.hidden;b.setAttribute('aria-expanded',String(!children.hidden));const expanded=new Set(chartDetail.expandedParents||[]);if(children.hidden)expanded.delete(id);else expanded.add(id);chartDetail.expandedParents=[...expanded];return;}
 if(b.dataset.detailSubcategory&&chartDetail){chartDetail.subcategory=b.dataset.detailSubcategory;chartDetail.subcategoryLevel=b.dataset.detailLevel||'parent';chartDetail.subcategoryChildMode=b.dataset.detailChildMode;chartDetail.subcategoryParent=b.dataset.detailParent;renderChartDetail();}
 if('detailReset' in b.dataset&&chartDetail){chartDetail.subcategory=null;renderChartDetail();}
 if(b.dataset.categoryIcon){$('#category-icon').value=b.dataset.categoryIcon;$('#chosen-icon-label').textContent=categoryIconChoices.find(([value])=>value===b.dataset.categoryIcon)?.[1]||'';document.querySelectorAll('[data-category-icon]').forEach(el=>{const selected=el===b;el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',String(selected));});}
 if(b.dataset.color){$('#category-color').value=b.dataset.color;$('.custom-color')?.classList.remove('selected');$('#custom-category-color').value=b.dataset.color;document.querySelectorAll('[data-color]').forEach(el=>{const active=el===b;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));});}
 if(b.dataset.period){const active=document.activeElement;if(active?.closest('.date-control'))active.blur();if(b.dataset.period==='all'&&!['charts','transactions'].includes(view))return;if(vipFeaturesRestricted()&&['year','all'].includes(b.dataset.period)){$('#vip-period-limit').showModal();return;}timeMode=b.dataset.period;if(timeMode==='all')analyticsAll=true;else{lastPeriodMode=timeMode;if(['charts','transactions'].includes(view))analyticsAll=false;}updateTimeControls();persistTimeFilter();render();sync();}

 if(b.dataset.chart){chartType=b.dataset.chart;document.querySelectorAll('[data-chart]').forEach(el=>{el.classList.toggle('active',el===b);el.setAttribute('aria-pressed',String(el===b));});render();}
 if(b.dataset.entryType){quickType=b.dataset.entryType;const f=$('#edit-form');f.elements.type.value=quickType;$('#edit-type').onchange();quickParent=$('#parent-select').value;quickChild='';quickSecondarySearch='';quickSecondaryParent='';quickPinnedSecondary=quickPinnedChild=quickOpenChildGroup='';renderEntry();}
 if(b.dataset.pickParent){if(editing?.locked)return;quickParent=String(quickParent)===b.dataset.pickParent?'':b.dataset.pickParent;quickChild='';quickSecondarySearch='';quickSecondaryParent='';quickPinnedSecondary=quickPinnedChild=quickOpenChildGroup='';$('#parent-select').value=quickParent;$('#parent-select').onchange();renderEntry();}
 if('pickChild' in b.dataset)selectSecondaryCategory(b.dataset.pickChild,true);
 if(b.dataset.key)keypad(b.dataset.key);
 if(b.dataset.entrySettings){categoryManagementType=quickType;$('#editor').close();switchView('categories');}

 if(b.dataset.view)switchView(b.dataset.view);
 if(b.dataset.add)openEditor(b.dataset.add);
 if(b.dataset.edit)openEditor(b.dataset.edit,b.dataset.id);
 if(b.dataset.delete){
  const {delete:resource,id}=b.dataset;
  if(resource==='categories'&&id?.startsWith('default-')&&editing?.defaults){
   if(defaultCategoryRows.some(c=>c.parent_id===id))return toast('Hãy chuyển hoặc xóa danh mục con trước.');
   const editor=editing;
   if(confirmTranslated('Xóa danh mục này?')){
    saveDefaultCategories(defaultCategoryRows.filter(c=>c.id!==id)).then(saved=>{
     if(saved&&editing===editor)$('#editor').close();
    });
   }
   return;
  }
  if(resource==='categories'&&categoryData().some(c=>categoryParentID(c)===String(id)))return toast('Hãy chuyển hoặc xóa danh mục con trước.');
  if(resource==='categories'&&categoryInUse(id))return toast('Không thể xóa danh mục đã có giao dịch.');
  if(confirmTranslated(resource==='categories'?'Xóa danh mục này? Danh mục có giao dịch sẽ không thể xóa.':'Xóa giao dịch này?')){if(enqueue(resource,'DELETE',null,id)){$('#editor').close();toast(resource==='transactions'?'Đã xóa giao dịch.':'Đã xóa danh mục.');}}
 }
});
document.querySelector('.category-management-tabs').addEventListener('click',event=>{
 const button=event.target.closest('[data-category-tab]');if(!button)return;
 event.preventDefault();event.stopPropagation();selectCategoryManagementTab(button.dataset.categoryTab);
});
document.querySelector('.category-management-tabs').addEventListener('keydown',event=>{
 const button=event.target.closest('[data-category-tab]');if(!button)return;
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();
 const type=event.key==='Home'?'expense':event.key==='End'?'income':button.dataset.categoryTab==='expense'?'income':'expense';
 selectCategoryManagementTab(type);$('#category-tab-'+type).focus();
});
function reorderCategories(type,ids){const data=categoryManagementData();const previous=data.filter(c=>c.type===type).map(c=>String(c.id));const selected=new Set(ids.map(String));let index=0;const ordered=previous.map(id=>selected.has(id)?ids[index++]:id);if(JSON.stringify(previous)===JSON.stringify(ordered.map(String)))return;if(view==='default-categories'){const byId=new Map(data.map(c=>[c.id,c]));let position=0;saveDefaultCategories(data.map(c=>c.type===type?byId.get(ordered[position++]):c));return;}if(enqueue('category_order','POST',{type,ids:ordered})){toast('Đã lưu thứ tự danh mục.');}}
function reorderedIDs(ids,dragID,beforeID){const result=ids.filter(id=>String(id)!==String(dragID));const at=beforeID===null?result.length:result.findIndex(id=>String(id)===String(beforeID));if(at<0)return ids;result.splice(at,0,dragID);return result;}
function clearDragMarkers(d){d.list.querySelectorAll('.drop-before').forEach(row=>row.classList.remove('drop-before'));d.list.classList.remove('drop-end');}
function startCategoryDrag(event){
 if(event.isPrimary===false||(event.pointerType==='mouse'&&event.button!==0)||event.target.closest('button,input,select,textarea,label'))return;
 const row=event.target.closest('.category-sort-row');if(!row||categoryDrag)return;
 suppressCategoryRowClick=false;
 const list=row.parentElement,handle=row;
 const items=[...list.children].filter(node=>node.matches('[data-category-id]')).map(node=>{const rect=node.getBoundingClientRect();return {node,id:node.dataset.categoryId,top:rect.top+(window.scrollY||0),height:rect.height};});
 const index=items.findIndex(item=>item.node===row);
 const d={handle,row,list,items,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,startScrollY:window.scrollY||0,active:false,beforeID:items[index+1]?.id??null,valid:true};
 categoryDrag=d;row.classList.add('pressing');
 d.pressTimer=setTimeout(()=>{
  if(categoryDrag!==d)return;
  d.active=true;row.classList.remove('pressing');row.classList.add('dragging');row.setAttribute('aria-grabbed','true');row.style.transform='scale(1.015)';
  if(event.pointerType!=='touch')try{handle.setPointerCapture(event.pointerId);}catch{}
 },400);
}
function moveCategoryDrag(event){
 const d=categoryDrag;if(!d||d.pointerId!==event.pointerId)return;
 if(!d.active){if(Math.hypot(event.clientX-d.startX,event.clientY-d.startY)>8)finishCategoryDrag(event,true);return;}
 event.preventDefault();clearDragMarkers(d);
 const bounds=d.list.getBoundingClientRect();d.valid=event.clientX>=bounds.left-30&&event.clientX<=bounds.right+30;
 const dy=event.clientY-d.startY+(window.scrollY||0)-d.startScrollY;
 d.row.style.transform=`translateY(${dy}px) scale(1.015)`;
 if(!d.valid){d.items.forEach(item=>{if(item.node!==d.row)item.node.style.transform='';});return;}
 // Use original positions for hit testing so animated rows do not cause jitter.
 const dragged=d.items.find(item=>item.node===d.row),center=dragged.top+dy+dragged.height/2;
 const before=d.items.find(item=>item.node!==d.row&&center<item.top+item.height/2);
 d.beforeID=before?.id??null;
 const ids=reorderedIDs(d.items.map(item=>item.id),dragged.id,d.beforeID);
 let top=d.items[0].top;
 for(const id of ids){const item=d.items.find(item=>item.id===id);if(item.node!==d.row)item.node.style.transform=`translateY(${top-item.top}px)`;top+=item.height;}
 if(event.clientY<110)window.scrollBy(0,-14);else if(event.clientY>window.innerHeight-95)window.scrollBy(0,14);
}
function finishCategoryDrag(event,cancel=false){
 const d=categoryDrag;if(!d||d.pointerId!==event.pointerId)return;
 if(d.active||cancel)suppressCategoryRowClick=true;
 categoryDrag=null;clearTimeout(d.pressTimer);d.row.classList.remove('pressing','dragging');d.row.setAttribute('aria-grabbed','false');d.items.forEach(item=>item.node.style.transform='');clearDragMarkers(d);
 try{if(d.handle.hasPointerCapture(event.pointerId))d.handle.releasePointerCapture(event.pointerId);}catch{}
 if(d.active&&d.valid&&!cancel){const ids=[...d.list.children].filter(node=>node.matches('[data-category-id]')).map(row=>row.dataset.categoryId);reorderCategories(d.list.dataset.sortType,reorderedIDs(ids,d.row.dataset.categoryId,d.beforeID));}
 if(d.active)render();
}
document.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch')startCategoryDrag(event);},{passive:true});
document.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')moveCategoryDrag(event);},{passive:false});
document.addEventListener('pointerup',event=>{if(event.pointerType!=='touch')finishCategoryDrag(event);});
document.addEventListener('pointercancel',event=>{if(event.pointerType!=='touch')finishCategoryDrag(event,true);});
document.addEventListener('lostpointercapture',event=>{if(event.pointerType!=='touch')finishCategoryDrag(event,true);});
// Touch listeners allow normal scrolling before a hold, then prevent scrolling while reordering.
function categoryTouchEvent(event,touch){return {target:event.target,pointerType:'touch',isPrimary:true,pointerId:'touch-'+touch.identifier,clientX:touch.clientX,clientY:touch.clientY,preventDefault:()=>{if(event.cancelable)event.preventDefault();}};}
document.addEventListener('touchstart',event=>{if(event.touches.length===1)startCategoryDrag(categoryTouchEvent(event,event.touches[0]));else if(categoryDrag)finishCategoryDrag({pointerId:categoryDrag.pointerId},true);},{passive:true});
document.addEventListener('touchmove',event=>{const d=categoryDrag;if(!d)return;const touch=[...event.touches].find(t=>'touch-'+t.identifier===d.pointerId);if(touch)moveCategoryDrag(categoryTouchEvent(event,touch));},{passive:false});
document.addEventListener('touchend',event=>{const d=categoryDrag;if(!d)return;const touch=[...event.changedTouches].find(t=>'touch-'+t.identifier===d.pointerId);if(touch){if(d.active&&event.cancelable)event.preventDefault();finishCategoryDrag(categoryTouchEvent(event,touch));}},{passive:false});
document.addEventListener('touchcancel',event=>{if(categoryDrag)finishCategoryDrag({pointerId:categoryDrag.pointerId},true);});
document.addEventListener('contextmenu',event=>{if(event.target.closest('.category-sort-row')&&!event.target.closest('button'))event.preventDefault();});
document.addEventListener('keydown',event=>{
 const row=event.target.closest('.category-sort-row');
 if(row&&event.target===row&&['Enter',' '].includes(event.key)){event.preventDefault();openEditor('category',row.dataset.categoryId);}
});
document.addEventListener('keydown',event=>{const row=event.target.closest('.category-sort-row');if(!row||event.target.closest('button,input,label')||!['ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const c=categoryManagementData().find(c=>String(c.id)===row.dataset.categoryId);if(!c)return;const ids=[...row.parentElement.children].filter(node=>node.matches('[data-category-id]')).map(item=>item.dataset.categoryId);const from=ids.findIndex(id=>String(id)===String(c.id)),to=from+(event.key==='ArrowUp'?-1:1);if(to<0||to>=ids.length)return;[ids[from],ids[to]]=[ids[to],ids[from]];reorderCategories(c.type,ids);document.querySelector(`[data-category-id="${c.id}"]`)?.focus();});
document.addEventListener('input',event=>{if(event.target.id==='custom-category-color'){const color=event.target.value;$('#category-color').value=color;event.target.closest('.custom-color').style.setProperty('--swatch',color);event.target.closest('.custom-color').classList.add('selected');document.querySelectorAll('[data-color]').forEach(el=>{el.classList.remove('selected');el.setAttribute('aria-pressed','false');});}if(event.target.id==='icon-search')$('#icon-results').innerHTML=iconPickerResults($('#category-icon').value,event.target.value);});
document.addEventListener('keydown',event=>{if(event.target.id==='icon-search'&&event.key==='Enter')event.preventDefault();});
$('#close').onclick=$('#cancel').onclick=()=>$('#editor').close();
function populateFilterForm(){ $('#search').value=appliedFilters.search;$('#filter').value=appliedFilters.type;$('#category-filter').value=appliedFilters.category;$('#sort').value=appliedFilters.sort; }
function filterGuideTopics(query) {
 const terms = iconSearchText(query).trim().split(/\s+/);
 let hasMatches = false;
 for (const topic of document.querySelectorAll('#guide-topics .guide-frame')) {
  const content = iconSearchText(topic.textContent);
  topic.hidden = !terms.every(term => content.includes(term));
  if (!topic.hidden) hasMatches = true;
 }
 $('#guide-search-empty').hidden = hasMatches;
}
$('#guide-search').addEventListener('input', event => filterGuideTopics(event.currentTarget.value));
$('#search-toggle').onclick=()=>{switchView('overview');populateFilterForm();$('#filter-dialog').showModal();$('#search-toggle').setAttribute('aria-expanded','true');$('#filter-title').focus({preventScroll:true});};
$('#chart-detail-close').onclick=()=>$('#chart-detail-dialog').close();
$('#chart-detail-dialog').addEventListener('close',()=>{chartDetail=null;});
$('#chart-detail-dialog').addEventListener('click',event=>{const menu=event.currentTarget.querySelector('.detail-sort');if(menu?.open&&!menu.contains(event.target))menu.open=false;if(event.target===$('#chart-detail-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('#grouping-toggle').onclick=()=>{document.querySelectorAll('input[name="analytics-grouping"]').forEach(input=>input.checked=input.value===prefs.analyticsGrouping);$('#grouping-dialog').showModal();$('#grouping-toggle').setAttribute('aria-expanded','true');$('#grouping-title').focus({preventScroll:true});};
$('#grouping-close').onclick=()=>$('#grouping-dialog').close();
$('#grouping-dialog').addEventListener('close',()=>$('#grouping-toggle').setAttribute('aria-expanded','false'));
$('#grouping-dialog').addEventListener('click',event=>{if(event.target===$('#grouping-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('#grouping-form').onsubmit=event=>{event.preventDefault();const mode=document.querySelector('input[name="analytics-grouping"]:checked')?.value;if(!['primary','secondary'].includes(mode))return;prefs.analyticsGrouping=mode;savePreferences();render();$('#grouping-dialog').close();};
$('#filter-close').onclick=()=>$('#filter-dialog').close();
$('#filter-dialog').addEventListener('close',()=>$('#search-toggle').setAttribute('aria-expanded','false'));
$('#filter-dialog').addEventListener('click',event=>{if(event.target===$('#filter-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('#filter-reset').onclick=()=>{ $('#search').value='';$('#filter').value='';$('#category-filter').value='';$('#sort').value='newest'; };
$('#filter-form').onsubmit=event=>{event.preventDefault();appliedFilters={search:$('#search').value.trim(),type:$('#filter').value,category:$('#category-filter').value,sort:$('#sort').value||'newest'};render();$('#filter-dialog').close();};
$('#sync').onclick=sync;
function moneyVisibilityPreference(){const saved=prefs.moneyVisibilityByUser?.[auth.user?.id];return typeof saved==='boolean'?saved:!!prefs.hideMoney;}
function setMoneyHidden(hidden,remember=true){
 hideMoney=hidden||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income);
 if(remember){prefs.hideMoney=hidden;if(auth.user){(prefs.moneyVisibilityByUser??={})[auth.user.id]=hidden;queueViewSettings({hide_money:hidden});flushViewSettings().catch(()=>{});}savePreferences();}
 render();
}
let privacyHoldTimer=null,privacyIconTimer=null,privacyHeld=false,privacyStart=null;
function openMoneyPrivacySettings(){
 $('#money-privacy-error').textContent='';const options=moneyPrivacyOptions();$('#privacy-expense').checked=options.expense;$('#privacy-income').checked=options.income;
 $('#money-privacy-dialog').showModal();$('#money-privacy-title').focus({preventScroll:true});
}
function cancelPrivacyHold(){clearTimeout(privacyHoldTimer);clearTimeout(privacyIconTimer);$('#privacy').classList.remove('hold-settings');$('#privacy').innerHTML=moneyVisibilityIcon(hideMoney||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income));$('#privacy').classList.remove('is-holding');}
$('#privacy').onpointerdown=event=>{
 if(event.button&&event.button!==0)return;
 privacyHeld=false;privacyStart={x:event.clientX,y:event.clientY};cancelPrivacyHold();$('#privacy').classList.add('is-holding');
 privacyIconTimer=setTimeout(()=>{$('#privacy').innerHTML=icon('settings');$('#privacy').classList.add('hold-settings');},200);
 privacyHoldTimer=setTimeout(()=>{privacyHeld=true;cancelPrivacyHold();openMoneyPrivacySettings();},550);
};
for(const name of ['pointerup','pointercancel','pointerleave'])$('#privacy').addEventListener(name,cancelPrivacyHold);
$('#privacy').onpointermove=event=>{if(privacyStart&&Math.hypot(event.clientX-privacyStart.x,event.clientY-privacyStart.y)>10)cancelPrivacyHold();};
window.addEventListener('pagehide',cancelPrivacyHold);
window.addEventListener('blur',cancelPrivacyHold);
$('#privacy').oncontextmenu=event=>event.preventDefault();
$('#privacy').onkeydown=event=>{if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();openMoneyPrivacySettings();}};
$('#money-privacy-close').onclick=()=>$('#money-privacy-dialog').close();
function requestViewSettings(onVerified){
 if(!appPinRequired('view')){onVerified();return;}
 if(!auth.user?.app_pin_set){toast('Cài mật khẩu ứng dụng trước để mở Cài đặt xem.');$('#app-pin-settings').onclick();return;}
 return showAppPasscode({forceFresh:true,onVerified});
}
$('#view-settings-menu').onclick=()=>requestViewSettings(()=>switchView('view-settings'));
let viewSavedTimer=null;
function prepareViewSettings(){
 const reportOptions=reportVisibilityOptions();document.querySelectorAll('[data-report-hidden]').forEach(input=>input.checked=!!reportOptions[input.dataset.reportHidden]);
 const options=moneyPrivacyOptions();for(const type of ['expense','income'])$('#view-privacy-'+type).checked=!!options[type];
 clearTimeout(viewSavedTimer);$('#view-settings-saved').hidden=true;
}
for(const type of ['expense','income'])$('#view-privacy-'+type).onchange=()=>{
 if(view!=='view-settings')return;
 const options={expense:$('#view-privacy-expense').checked,income:$('#view-privacy-income').checked};
 (prefs.moneyPrivacyByUser??={})[auth.user?.id||'guest']=options;savePreferences();
 if(options.expense&&options.income)setMoneyHidden(true);else render();
 saveViewSettingsPatch({money_privacy:{[type]:options[type]}});
};
function showViewSettingsSaved(message='✓ Lưu thành công'){
 clearTimeout(viewSavedTimer);const notice=$('#view-settings-saved');notice.textContent=message;notice.classList.toggle('is-pending',message!=='✓ Lưu thành công');notice.hidden=false;
 if(notice.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)notice.animate([{opacity:.3,translate:'0 -6px'},{opacity:1,translate:'0 0'}],{duration:220,easing:'ease-out'});
 viewSavedTimer=setTimeout(()=>$('#view-settings-saved').hidden=true,3000);
}
document.querySelectorAll('[data-report-hidden]').forEach(input=>input.onchange=()=>{
 if(view!=='view-settings')return;
 const options={...reportVisibilityOptions(),[input.dataset.reportHidden]:input.checked};
 (prefs.reportVisibilityByUser??={})[auth.user?.id||'guest']=options;savePreferences();render();saveViewSettingsPatch({report_visibility:{[input.dataset.reportHidden]:input.checked}});
});
let moneyPrivacySaving=false,moneyPrivacyPersisting=false;
$('#money-privacy-save').onclick=async()=>{
 if(moneyPrivacySaving)return;
 const error=$('#money-privacy-error');error.textContent='';
 if(navigator.onLine===false){error.textContent='Không có kết nối mạng, không thể lưu cài đặt!';return;}
 const epoch=auth.epoch,userID=auth.user.id,options={expense:$('#privacy-expense').checked,income:$('#privacy-income').checked};
 moneyPrivacySaving=true;$('#money-privacy-save').disabled=true;
 try{
  const commit=async()=>{
   if(epoch!==auth.epoch||!$('#money-privacy-dialog').open)return;
   moneyPrivacyPersisting=true;moneyPrivacySaving=true;$('#money-privacy-save').disabled=true;
   try{
    queueViewSettings({money_privacy:options});await flushViewSettings();
    if(epoch!==auth.epoch||!$('#money-privacy-dialog').open)return;
    if(options.expense&&options.income)setMoneyHidden(true);else render();
    $('#money-privacy-dialog').close();toast('✓ Đã lưu cài đặt');
   }catch(e){if(epoch===auth.epoch)error.textContent=navigator.onLine===false?'Không có kết nối mạng, không thể lưu cài đặt!':e.message;}
   finally{moneyPrivacyPersisting=false;moneyPrivacySaving=false;$('#money-privacy-save').disabled=false;}

  };
  if(appPinRequired('view'))await showAppPasscode({forceFresh:true,onError:e=>{error.textContent=e.message;},onVerified:commit});else await commit();
 }finally{if(!$('#app-pin-unlock-dialog').open&&!moneyPrivacyPersisting){moneyPrivacySaving=false;$('#money-privacy-save').disabled=false;}}
};
$('#app-pin-unlock-dialog').addEventListener('close',()=>{if(!moneyPrivacyPersisting){moneyPrivacySaving=false;$('#money-privacy-save').disabled=false;}});
$('#money-privacy-dialog').addEventListener('close',()=>{if(moneyPrivacySaving)cancelAutomaticFaceID();});
$('#privacy').onclick=()=>{
 if(privacyHeld){privacyHeld=false;return;}
 if(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income){toast('Đang luôn ẩn cả thu và chi. Nhấn giữ nút để tắt tuỳ chọn.');return;}

 if(hideMoney&&auth.user?.app_pin_eye){showAppPasscode();return;}
 setMoneyHidden(!hideMoney);
};
let faceIDController=null,faceIDPromptVersion=0,faceIDSettingsVersion=0;
const faceIDStorageKey=id=>'so-thu-chi-faceid-v1-'+id;
function faceIDCredential(){try{return auth.user?localStorage.getItem(faceIDStorageKey(auth.user.id))||'':'';}catch{return '';}}
function faceIDSupported(){return window.isSecureContext===true&&!!window.PublicKeyCredential&&!!navigator.credentials?.get&&!!navigator.credentials?.create;}
function cancelAutomaticFaceID(){faceIDPromptVersion++;faceIDController?.abort();faceIDController=null;}
function faceIDBuffer(value){const text=value.replace(/-/g,'+').replace(/_/g,'/'),binary=atob(text+'='.repeat((4-text.length%4)%4));return Uint8Array.from(binary,char=>char.charCodeAt(0)).buffer;}
function faceIDBase64(value){let binary='';for(const byte of new Uint8Array(value))binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function faceIDPublicKey(options){
 const key=options.publicKey;key.challenge=faceIDBuffer(key.challenge);
 if(key.user)key.user.id=faceIDBuffer(key.user.id);
 for(const name of ['allowCredentials','excludeCredentials'])if(key[name])key[name]=key[name].map(item=>({...item,id:faceIDBuffer(item.id)}));
 return key;
}
async function refreshFaceIDSettings(){
 const version=++faceIDSettingsVersion;$('#faceid-settings').hidden=true;
 if(!faceIDSupported())return;
 let available=false;try{available=await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();}catch{return;}
 if(!available||version!==faceIDSettingsVersion||!auth.user)return;
 $('#faceid-settings').hidden=false;const enabled=!!faceIDCredential();
 $('#faceid-enable').hidden=enabled;$('#faceid-remove').hidden=!enabled;$('#faceid-enable').disabled=!auth.user.app_pin_set;
 $('#faceid-status').textContent=enabled?'Đã bật cho thiết bị này':auth.user.app_pin_set?'Dùng Face ID hoặc khóa màn hình thay mã 6 số.':'Hãy lưu mật khẩu ứng dụng trước khi bật Face ID.';
}
async function enableFaceID(){
 if(!auth.user?.app_pin_set||!faceIDSupported())return;
 cancelAutomaticFaceID();const epoch=auth.epoch;$('#faceid-enable').disabled=true;$('#faceid-error').textContent='';
 try{
  const options=await authFetch('auth_faceid_register_options','POST',{authorization:appPinAuthorization});if(epoch!==auth.epoch)return;
  const credential=await navigator.credentials.create({publicKey:faceIDPublicKey(options)});if(!credential||epoch!==auth.epoch)return;
  const result=await authFetch('auth_faceid_register','POST',{authorization:appPinAuthorization,credential_id:faceIDBase64(credential.rawId),clientDataJSON:faceIDBase64(credential.response.clientDataJSON),attestationObject:faceIDBase64(credential.response.attestationObject)});
  if(epoch!==auth.epoch)return;localStorage.setItem(faceIDStorageKey(auth.user.id),result.credential_id);await refreshFaceIDSettings();toast('Đã bật Face ID cho thiết bị này.');
 }catch(error){if(epoch!==auth.epoch)return;if(!['NotAllowedError','AbortError'].includes(error.name))$('#faceid-error').textContent=accountError(error)||error.message;}
 finally{if(epoch===auth.epoch)$('#faceid-enable').disabled=false;}
}
$('#faceid-enable').onclick=enableFaceID;
$('#faceid-remove').onclick=async()=>{
 if(!auth.user)return;const epoch=auth.epoch;$('#faceid-remove').disabled=true;$('#faceid-error').textContent='';
 try{await authFetch('auth_faceid_remove','POST',{authorization:appPinAuthorization,credential_id:faceIDCredential()});if(epoch!==auth.epoch)return;localStorage.removeItem(faceIDStorageKey(auth.user.id));clearPinSession();await refreshFaceIDSettings();toast('Đã tắt Face ID trên thiết bị này.');}
 catch(error){if(epoch===auth.epoch)$('#faceid-error').textContent=accountError(error)||error.message;}finally{$('#faceid-remove').disabled=false;}
};
async function tryFaceID(context=null){
 if(!faceIDSupported()||!auth.ready||!auth.user?.app_pin_set||!faceIDCredential())return;
 const epoch=auth.epoch,generation=pinSessionGeneration,userID=auth.user.id,credentialID=faceIDCredential();
 faceIDController?.abort();
 const controller=new AbortController();faceIDController=controller;const prompt=faceIDPromptVersion;
 const timeout=setTimeout(()=>controller.abort(),20000);
 const current=()=>epoch===auth.epoch&&generation===pinSessionGeneration&&prompt===faceIDPromptVersion&&faceIDController===controller&&!controller.signal.aborted;
 try{
  const options=await authFetch('auth_faceid_options','POST',{credential_id:credentialID,...(context?.body||{})},controller.signal);if(!current())return;
  const credential=await navigator.credentials.get({publicKey:faceIDPublicKey(options),signal:controller.signal});if(!credential||!current())return;
  const result=await authFetch('auth_faceid_verify','POST',{credential_id:faceIDBase64(credential.rawId),clientDataJSON:faceIDBase64(credential.response.clientDataJSON),authenticatorData:faceIDBase64(credential.response.authenticatorData),signature:faceIDBase64(credential.response.signature),userHandle:credential.response.userHandle?faceIDBase64(credential.response.userHandle):null},controller.signal);
  if(current()&&result.verified&&result.session_authorization)return result;
 }catch(error){
  if(context?.onError&&['NETWORK','OFFLINE','TIMEOUT'].includes(error.code))throw error;
  // Cancellation and unavailable biometrics retain PIN fallback.
  if(current()&&error.code==='FACEID_NOT_REGISTERED')try{localStorage.removeItem(faceIDStorageKey(userID));}catch{}
 }finally{clearTimeout(timeout);if(faceIDController===controller)faceIDController=null;}
}
let appPinAuthorization='',appPinPageVersion=0;
function resetAppPinPage(){
 cancelAutomaticFaceID();
 appPinAuthorization='';appPinPageVersion++;$('#app-pin-code-status').textContent='';$('#app-pin-save-status').textContent='';
 for(const id of ['app-pin-account-password','app-pin-new','app-pin-confirm'])$('#'+id).value='';
 $('#app-pin-account-form').hidden=false;$('#app-pin-form').hidden=true;
 $('#app-pin-account-error').textContent='';$('#app-pin-error').textContent='';
 $('#app-pin-account-biometric').hidden=!(faceIDSupported()&&faceIDCredential()&&auth.user?.app_pin_set);
}
let appPinDisclosureAnimation=null,appPinDisclosureTarget=null;
$('#app-pin-code-toggle').onclick=event=>{
 const section=$('#app-pin-code-section');
 if(!section.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 event.preventDefault();
 const opening=appPinDisclosureTarget===null?!section.open:!appPinDisclosureTarget;
 const from=section.getBoundingClientRect().height;
 if(appPinDisclosureAnimation){appPinDisclosureAnimation.cancel();appPinDisclosureAnimation=null;}
 appPinDisclosureTarget=opening;section.classList.toggle('is-closing',!opening);
 section.open=true;
 const to=opening?section.getBoundingClientRect().height:$('#app-pin-code-toggle').getBoundingClientRect().height+2;
 const animation=section.animate({height:[from+'px',to+'px']},{duration:280,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});
 appPinDisclosureAnimation=animation;
 animation.onfinish=()=>{
  if(appPinDisclosureAnimation!==animation)return;
  section.open=opening;animation.cancel();section.classList.remove('is-closing');
  appPinDisclosureAnimation=null;appPinDisclosureTarget=null;
 };
};
function prepareAppPinFields(){
 if(appPinDisclosureAnimation){appPinDisclosureAnimation.cancel();appPinDisclosureAnimation=null;}appPinDisclosureTarget=null;$('#app-pin-code-section').classList.remove('is-closing');
 const configured=!!auth.user?.app_pin_set;$('#app-pin-delete').hidden=!configured;
 $('#app-pin-status').textContent=configured?'Đã cài đặt':'Chưa cài đặt';
 $('#app-pin-status').classList.toggle('is-configured',configured);
 $('#app-pin-code-title').textContent=configured?'Đổi mật khẩu ứng dụng':'Cài đặt mật khẩu';
 $('#app-pin-code-section').toggleAttribute('open',!configured);
 $('#app-pin-new').required=!configured;$('#app-pin-confirm').required=!configured;
 $('#app-pin-eye').checked=!!auth.user?.app_pin_eye;document.querySelectorAll('[data-pin-requirement]').forEach(input=>input.checked=appPinRequired(input.dataset.pinRequirement));updateAppPinSaveButton();refreshFaceIDSettings();
}
function openAppPinSettings(focusTitle=true){
 if(!auth.user||view==='app-security')return;resetAppPinPage();prepareAppPinFields();switchView('app-security');if(focusTitle)$('#app-pin-title').focus({preventScroll:true});
 if(faceIDSupported()&&faceIDCredential()&&auth.user.app_pin_set&&navigator.onLine!==false)$('#app-pin-account-biometric').onclick();
}
$('#app-pin-settings').onclick=()=>openAppPinSettings();
let appPinAccountBiometricBusy=false;
$('#app-pin-account-biometric').onclick=async()=>{
 if(appPinAccountBiometricBusy||$('#app-pin-account-submit').disabled)return;
 const error=$('#app-pin-account-error');error.textContent='';
 if(navigator.onLine===false){error.textContent='Không có kết nối mạng, không thể xác thực!';return;}
 if(!faceIDSupported()||!faceIDCredential()){error.textContent='Chưa bật sinh trắc học trên thiết bị này. Vui lòng nhập mật khẩu tài khoản.';return;}
 appPinAccountBiometricBusy=true;$('#app-pin-account-biometric').disabled=true;$('#app-pin-account-submit').disabled=true;
 cancelAutomaticFaceID();const epoch=auth.epoch,version=appPinPageVersion,prompt=faceIDPromptVersion;
 try{
  const response=await tryFaceID({body:{purpose:'app-pin-settings'},onError:()=>{}});
  if(epoch!==auth.epoch||version!==appPinPageVersion||prompt!==faceIDPromptVersion||view!=='app-security')return;
  if(!response?.authorization){error.textContent='Xác thực sinh trắc học chưa thành công. Hãy thử lại hoặc nhập mật khẩu tài khoản.';return;}
  appPinAuthorization=response.authorization;updateAccountProfile(response);prepareAppPinFields();
  $('#app-pin-account-password').value='';$('#app-pin-account-form').hidden=true;$('#app-pin-form').hidden=false;
  if(auth.user?.app_pin_set)$('#app-pin-code-toggle').focus();else $('#app-pin-new').focus();
 }catch(e){if(epoch===auth.epoch&&version===appPinPageVersion&&prompt===faceIDPromptVersion)error.textContent=accountError(e)||e.message;}
 finally{appPinAccountBiometricBusy=false;$('#app-pin-account-biometric').disabled=false;$('#app-pin-account-submit').disabled=false;}
};
$('#app-pin-account-form').onsubmit=async event=>{
 event.preventDefault();if($('#app-pin-account-submit').disabled)return;
 const error=$('#app-pin-account-error');error.textContent='';const password=$('#app-pin-account-password').value;
 if(!password)return;$('#app-pin-account-submit').disabled=true;$('#app-pin-account-biometric').disabled=true;const epoch=auth.epoch,version=appPinPageVersion;
 try{const response=await authFetch('auth_app_pin_account','POST',{password});
  if(epoch!==auth.epoch||version!==appPinPageVersion||view!=='app-security')return;
  if(!response.authorization)throw new Error('Vui lòng xác thực lại mật khẩu tài khoản.');
  appPinAuthorization=response.authorization;updateAccountProfile(response);prepareAppPinFields();
  $('#app-pin-account-password').value='';$('#app-pin-account-form').hidden=true;$('#app-pin-form').hidden=false;
  if(auth.user?.app_pin_set)$('#app-pin-code-toggle').focus();else $('#app-pin-new').focus();
 }catch(e){if(version===appPinPageVersion)error.textContent=accountError(e)||e.message;}finally{$('#app-pin-account-submit').disabled=false;$('#app-pin-account-biometric').disabled=false;}
};
let appPinSaving=false;
$('#app-pin-delete').onclick=async()=>{
 if(appPinSaving||!auth.user?.app_pin_set)return;
 if(!confirmTranslated('Xóa mật khẩu ứng dụng? Yêu cầu mã và Face ID đã đăng ký sẽ bị tắt.'))return;
 const epoch=auth.epoch,version=appPinPageVersion;
 appPinSaving=true;for(const id of ['app-pin-delete','app-pin-save','app-pin-eye'])$('#'+id).disabled=true;$('#app-pin-error').textContent='';
 try{
  const response=await authFetch('auth_app_pin_delete','POST',{authorization:appPinAuthorization});if(epoch!==auth.epoch)return;
  clearPinSession();try{localStorage.removeItem(faceIDStorageKey(auth.user.id));}catch{}
  updateAccountProfile(response);setMoneyHidden(moneyVisibilityPreference(),false);
  if(version===appPinPageVersion){resetAppPinPage();prepareAppPinFields();toast('Đã xóa mật khẩu ứng dụng.');}
 }catch(error){if(version!==appPinPageVersion)return;if(error.code==='APP_PIN_ACCOUNT_REQUIRED'){resetAppPinPage();$('#app-pin-account-error').textContent=error.message;}else $('#app-pin-error').textContent=accountError(error)||error.message;}
 finally{appPinSaving=false;for(const id of ['app-pin-delete','app-pin-save','app-pin-eye'])$('#'+id).disabled=false;updateAppPinSaveButton();}
};
function updateAppPinSaveButton(){
 $('#app-pin-new-label').textContent=auth.user?.app_pin_set?'Mật khẩu ứng dụng mới':'Mật khẩu ứng dụng';
 $('#app-pin-confirm-label').textContent=auth.user?.app_pin_set?'Nhập lại mật khẩu ứng dụng mới':'Nhập lại mật khẩu ứng dụng';
 $('#app-pin-save-label').textContent=auth.user?.app_pin_set?'Thay đổi mật khẩu ứng dụng':'Lưu mật khẩu ứng dụng';
 const pin=$('#app-pin-new').value,confirmation=$('#app-pin-confirm').value;
 $('#app-pin-save').disabled=appPinSaving||!/^[0-9]{6}$/.test(pin)||pin!==confirmation;
 document.querySelectorAll('[data-pin-requirement]').forEach(input=>{input.disabled=appPinSaving||!auth.user?.app_pin_set;if(!auth.user?.app_pin_set)input.checked=true;});
 $('#app-pin-eye').disabled=appPinSaving||!auth.user?.app_pin_set;if(!auth.user?.app_pin_set)$('#app-pin-eye').checked=false;
}
$('#app-pin-new').oninput=$('#app-pin-confirm').oninput=updateAppPinSaveButton;
$('#app-pin-eye').onchange=()=>{
 if(!auth.user?.app_pin_set){updateAppPinSaveButton();return;}
 return saveAppPinSettings('toggle');
};
document.querySelectorAll('[data-pin-requirement]').forEach(input=>input.onchange=()=>{if(!auth.user?.app_pin_set){updateAppPinSaveButton();return;}return saveAppPinSettings('toggle');});
$('#app-pin-form').onsubmit=event=>{event.preventDefault();return saveAppPinSettings('pin');};
async function saveAppPinSettings(mode){
 if(appPinSaving)return;const pin=mode==='toggle'?'':$('#app-pin-new').value;
 if(mode==='pin'&&!pin){updateAppPinSaveButton();return;}
 const error=$('#app-pin-error'),status=$(mode==='toggle'?'#app-pin-save-status':'#app-pin-code-status');error.textContent='';status.textContent='';status.classList.remove('is-saved');
 if(!appPinAuthorization){resetAppPinPage();$('#app-pin-account-error').textContent='Vui lòng xác thực lại mật khẩu tài khoản.';return;}
 if((!auth.user?.app_pin_set||pin)&&!/^[0-9]{6}$/.test(pin)){error.textContent='Mật khẩu ứng dụng phải gồm đúng 6 chữ số.';return;}
 if(mode==='pin'&&pin!==$('#app-pin-confirm').value){error.textContent='Mật khẩu nhập lại không khớp.';return;}
 appPinSaving=true;updateAppPinSaveButton();$('#app-pin-save').disabled=true;$('#app-pin-eye').disabled=true;$('#app-pin-delete').disabled=true;
 const epoch=auth.epoch,version=appPinPageVersion;status.textContent='Đang lưu…';
 try{const response=await authFetch('auth_app_pin','PUT',{authorization:appPinAuthorization,new_pin:pin,require_eye:$('#app-pin-eye').checked,requirements:Object.fromEntries([...document.querySelectorAll('[data-pin-requirement]')].map(input=>[input.dataset.pinRequirement,input.checked]))});
  if(epoch!==auth.epoch)return;
  if(pin){clearPinSession();try{localStorage.removeItem(faceIDStorageKey(auth.user.id));}catch{}}
  updateAccountProfile(response);if(auth.user.app_pin_eye)setMoneyHidden(true,false);
  if(version===appPinPageVersion){
   status.textContent='✓ Đã lưu';status.classList.add('is-saved');
   if(mode==='pin'){ $('#app-pin-new').value='';$('#app-pin-confirm').value='';$('#app-pin-code-title').textContent='Đổi mật khẩu ứng dụng';$('#app-pin-delete').hidden=false;$('#app-pin-status').textContent='Đã cài đặt';$('#app-pin-new').required=false;$('#app-pin-confirm').required=false;refreshFaceIDSettings(); }
  }
 }catch(e){if(version!==appPinPageVersion)return;status.textContent='Chưa lưu được';if(mode==='toggle'){$('#app-pin-eye').checked=!!auth.user?.app_pin_eye;document.querySelectorAll('[data-pin-requirement]').forEach(input=>input.checked=appPinRequired(input.dataset.pinRequirement));}if(e.code==='APP_PIN_ACCOUNT_REQUIRED'){resetAppPinPage();$('#app-pin-account-error').textContent=e.message;$('#app-pin-account-password').focus();}else error.textContent=accountError(e)||e.message;}
 finally{appPinSaving=false;$('#app-pin-save').disabled=false;$('#app-pin-eye').disabled=false;$('#app-pin-delete').disabled=false;updateAppPinSaveButton();}
}
let passcodeVersion=0,passcodeBusy=false,passcodeContext=null;
function completeAppPasscode(response,context){
 if(response.session_authorization)pinSessionAuthorization=response.session_authorization;
 if(context?.onVerified){context.onVerified(response);if(!moneyVisibilityPreference())setMoneyHidden(false,false);}else setMoneyHidden(false);
}
async function showAppPasscode(context=null){
 if(navigator.onLine===false){const error=new Error('Không có kết nối mạng, không thể lưu cài đặt!');if(context?.onError)context.onError(error);else toast('Đang mất mạng. Kết nối lại để xác thực.');return;}
 cancelAutomaticFaceID();
 const requestVersion=faceIDPromptVersion;
 if(pinSessionAuthorization&&!context?.forceFresh){
  const epoch=auth.epoch,generation=pinSessionGeneration;
  try{
   const response=await authFetch('auth_app_pin_verify','POST',{session_authorization:pinSessionAuthorization,...(context?.body||{})});
   if(epoch!==auth.epoch||generation!==pinSessionGeneration||requestVersion!==faceIDPromptVersion)return;
   if(response.verified)completeAppPasscode(response,context);return;
  }catch(error){
   if(epoch!==auth.epoch||generation!==pinSessionGeneration||requestVersion!==faceIDPromptVersion)return;
   if(error.code==='APP_PIN_SESSION_EXPIRED')clearPinSession();
   else{toast(accountError(error)||error.message);return;}
  }
 }
 const epoch=auth.epoch,generation=pinSessionGeneration,prompt=faceIDPromptVersion;
 if(!context?.skipFaceID&&faceIDSupported()&&faceIDCredential()){
  await new Promise(resolve=>setTimeout(resolve,100));
  if(prompt!==faceIDPromptVersion)return;
  let response;try{response=await tryFaceID(context);}catch(error){if(context?.onError)context.onError(error);return;}
  if(epoch!==auth.epoch||generation!==pinSessionGeneration||prompt!==faceIDPromptVersion)return;
  if(response){completeAppPasscode(response,context);return;}
 }
 resetPasscodeEntry();passcodeContext=context;$('#app-pin-unlock-dialog').showModal();$('#app-pin-unlock-title').focus({preventScroll:true});
}
$('#pin-required-settings').onclick=()=>{
 document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());openAppPinSettings(false);
};
function renderPasscodeSlots(){
 const length=$('#app-pin-unlock').value.length;
 $('#passcode-keypad').querySelectorAll('button').forEach(button=>button.disabled=passcodeBusy);
 $('#passcode-slots').querySelectorAll('span').forEach((slot,index)=>{slot.classList.toggle('filled',index<length);slot.classList.toggle('current',index===length);});
}
function resetPasscodeEntry(){
 passcodeVersion++;passcodeBusy=false;$('#app-pin-unlock').disabled=false;$('#app-pin-unlock').value='';
 $('#app-pin-unlock-form').setAttribute('aria-busy','false');$('#app-pin-unlock-error').textContent='';
 $('#app-pin-unlock-status').textContent='Nhập đủ 6 số để tự động xác nhận.';renderPasscodeSlots();
}
async function verifyPasscode(){
 if(passcodeBusy)return;
 const input=$('#app-pin-unlock'),pin=input.value,error=$('#app-pin-unlock-error');
 if(!/^[0-9]{6}$/.test(pin))return;
 passcodeBusy=true;input.disabled=true;error.textContent='';renderPasscodeSlots();
 $('#app-pin-unlock-form').setAttribute('aria-busy','true');$('#app-pin-unlock-status').textContent='Đang xác thực…';
 const epoch=auth.epoch,version=passcodeVersion;
 try{const response=await authFetch('auth_app_pin_verify','POST',{current_pin:pin,...(passcodeContext?.body||{})});if(epoch!==auth.epoch||version!==passcodeVersion||!$('#app-pin-unlock-dialog').open)return;
  if(response.verified){const context=passcodeContext;$('#app-pin-unlock-dialog').close();completeAppPasscode(response,context);}
 }catch(e){
  if(epoch!==auth.epoch||version!==passcodeVersion||!$('#app-pin-unlock-dialog').open)return;
  const message=accountError(e)||e.message;if(version!==passcodeVersion)return;
  error.textContent=message;input.value='';renderPasscodeSlots();
 }finally{if(version===passcodeVersion){passcodeBusy=false;input.disabled=false;renderPasscodeSlots();$('#app-pin-unlock-form').setAttribute('aria-busy','false');$('#app-pin-unlock-status').textContent='Nhập đủ 6 số để tự động xác nhận.';if($('#app-pin-unlock-dialog').open)$('#app-pin-unlock-title').focus({preventScroll:true});}}
}
$('#app-pin-unlock').oninput=()=>{
 const input=$('#app-pin-unlock');input.value=input.value.replace(/[^0-9]/g,'').slice(0,6);
 $('#app-pin-unlock-error').textContent='';renderPasscodeSlots();return verifyPasscode();
};
function enterPasscodeKey(key){
 if(passcodeBusy||!$('#app-pin-unlock-dialog').open)return;
 const input=$('#app-pin-unlock');
 if(key==='back')input.value=input.value.slice(0,-1);
 else if(key==='clear')input.value='';
 else if(/^[0-9]$/.test(key)&&input.value.length<6)input.value+=key;
 else return;
 return input.oninput();
}
$('#passcode-keypad').onclick=event=>{const button=event.target.closest('[data-passcode-key]');if(button)return enterPasscodeKey(button.dataset.passcodeKey);};
$('#app-pin-unlock-dialog').onkeydown=event=>{
 if(event.ctrlKey||event.metaKey||event.altKey)return;
 if(/^[0-9]$/.test(event.key)||['Backspace','Delete'].includes(event.key)){
  event.preventDefault();return enterPasscodeKey(event.key==='Backspace'?'back':event.key==='Delete'?'clear':event.key);
 }
};
$('#app-pin-unlock-dialog').onpaste=event=>{
 event.preventDefault();if(passcodeBusy)return;
 const value=event.clipboardData?.getData('text')||'';
 $('#app-pin-unlock').value=value.replace(/[^0-9]/g,'').slice(0,6);return $('#app-pin-unlock').oninput();
};
$('#app-pin-unlock-form').onsubmit=event=>{event.preventDefault();return verifyPasscode();};
$('#app-pin-unlock-dialog').addEventListener('close',()=>{resetPasscodeEntry();passcodeContext=null;});

$('#currency').onchange=()=>{const code=$('#currency').value;if(!currencyChoices.some(([value])=>value===code))return;prefs.currency=code;savePreferences();saveViewSettingsPatch({currency:code});render();toast('Đã đổi đơn vị hiển thị sang '+code+'.');};
$('#language').onchange=()=>{const language=$('#language').value;if(!['vi','en','zh'].includes(language))return;prefs.language=language;savePreferences();saveViewSettingsPatch({language});I18N.setLanguage(language);const selectedYear=$('#year').value;$('#year').innerHTML=Array.from({length:Math.max(0,currentYear-2026+1)},(_,i)=>currentYear-i).map(y=>`<option value="${y}">${language==='zh'?y+'年':I18N.t('Năm')+' '+y}</option>`).join('');$('#year').value=selectedYear;render();I18N.localize();};
$('#theme').onchange=()=>{prefs.theme=$('#theme').value;savePreferences();applyTheme();};
let periodUpdateTimer=null;
function applyPeriodAfterPickerCloses(){
 clearTimeout(periodUpdateTimer);
 periodUpdateTimer=setTimeout(()=>{
  if(periodPickerActive||!periodNeedsApply)return;
  const apply=()=>{if(periodPickerActive)return;periodNeedsApply=false;periodUpdateTimer=null;render();sync();};
  if(window.requestAnimationFrame)window.requestAnimationFrame(()=>window.requestAnimationFrame(apply));else apply();
 },0);
}
function periodSelectionChanged(){updatePeriodNavigation();periodNeedsApply=true;if(!periodPickerActive)applyPeriodAfterPickerCloses();}
for(const id of ['date','month','year']){
 const input=$('#'+id);
 input.onfocus=()=>{periodPickerActive=true;};
 input.onblur=()=>{periodPickerActive=false;applyPeriodAfterPickerCloses();};
}
$('#period-prev').onclick=()=>stepPeriod(-1);
$('#period-next').onclick=()=>stepPeriod(1);
$('#date').onchange=()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test($('#date').value))$('#date').value=today();updateCompactDateLabel();periodSelectionChanged();};
$('#year').onchange=()=>{if(!/^\d{4}$/.test($('#year').value)||Number($('#year').value)<2026||Number($('#year').value)>Number(today().slice(0,4)))$('#year').value=today().slice(0,4);periodSelectionChanged();};
$('#month').onchange=()=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test($('#month').value))$('#month').value=today().slice(0,7);updateCompactDateLabel();periodSelectionChanged();};
window.addEventListener('online',sync);window.addEventListener('offline',()=>{connected=false;render();});
window.addEventListener('focus',sync);setInterval(()=>{if(navigator.onLine)sync();},60000);
if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Chưa thể lưu app offline. Hãy tải lại khi có mạng.'));
let upgradeRequest=null,upgradeBusy=false,upgradePreviewURL=null;
function vipWaitingPeriodEnded(){
 const eligibleAt=auth.user?.vip_access?.eligible_at;
 return Number.isFinite(eligibleAt)&&Date.now()>=eligibleAt*1000;
}
function vipFeaturesRestricted(){
 return vipWaitingPeriodEnded()&&!auth.user?.vip_access?.approved;
}
function renderVipFeatureGate(){
 const restricted=vipFeaturesRestricted();
 const analytics=['charts','transactions'].includes(view);
 if(restricted&&['year','all'].includes(timeMode)){
  timeMode=lastPeriodMode='month';
  analyticsAll=false;
  updateTimeControls();
  persistTimeFilter();
 }
 $('#vip-feature-limit').hidden=!(restricted&&analytics);
 for(const id of ['charts','transactions'])$('#'+id).hidden=view!==id||restricted;
 $('#grouping-toggle').hidden=!analytics||restricted;
}
$('#vip-period-upgrade').onclick=()=>{
 $('#vip-period-limit').close();
 switchView('vip-upgrade');
};
function renderProfileVip(){
 const isVip=Boolean(auth.user?.vip_access?.approved);
 $('#profile-vip').hidden=!isVip;
 $('#profile-standard').hidden=isVip;
 $('#upgrade-open').hidden=isVip||!vipWaitingPeriodEnded();
 const tier=$('#account-tier');
 tier.textContent=isVip?'VIP':'Tiêu chuẩn';
 tier.classList.toggle('is-vip',isVip);
 $('#account-vip-since-row').hidden=!renderUpgradeTimestamp($('#account-vip-since'),isVip?auth.user.vip_access.approved_at:null);
}
function renderUpgradeTimestamp(element,timestamp){
 const parts=timestamp?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})/);
 element.dateTime=parts?`${parts[1]}-${parts[2]}-${parts[3]}T${parts[4]}`:'';
 element.textContent=parts?`${parts[3]}/${parts[2]}/${parts[1]} ${parts[4]}`:'';
 return Boolean(parts);
}
function applyUpgradeStatus(data){
 if(!auth.user||!data.vip_access)return;
 auth.user.vip_access=data.vip_access;
 cacheProfile(auth.user);
 renderProfileVip();
 renderVipFeatureGate();
}
async function refreshProfileVip(){
 if(!auth.user||upgradeBusy)return;
 const epoch=auth.epoch;
 try{
  const data=await api('upgrade');
  if(epoch===auth.epoch&&!upgradeBusy&&view!=='vip-upgrade')applyUpgradeStatus(data);
 }catch{
  // Keep the upgrade entry available if the status check fails.
 }
}
let upgradeEditingID=null,upgradeLoadVersion=0,savedProofLoad=null;
function clearSavedUpgradeProof(){
 savedProofLoad=null;
 $('#upgrade-proof-loading').hidden=true;
 const image=$('#upgrade-saved-proof');
 const dialog=$('#upgrade-proof-dialog');
 if(dialog.open&&$('#upgrade-proof-full-image').src===image.src)dialog.close();
 if(image.src.startsWith('blob:'))URL.revokeObjectURL(image.src);
 image.removeAttribute('src');
 $('#upgrade-enlarge-proof').hidden=true;
}
$('#upgrade-enlarge-proof').onclick=()=>{
 const source=$('#upgrade-saved-proof').getAttribute('src');
 if(!source)return;
 $('#upgrade-proof-full-image').src=source;
 $('#upgrade-proof-dialog').showModal();
};
let vipReviewProofURL=null;
$('#upgrade-proof-dialog').onclose=()=>{
 if(vipReviewProofURL)URL.revokeObjectURL(vipReviewProofURL);
 vipReviewProofURL=null;
 $('#upgrade-proof-full-image').removeAttribute('src');
};
async function loadUpgradeProof(id,resource='upgrade_proof'){
 const url=new URL(apiEndpoint.href);
 url.search=new URLSearchParams({resource,id});
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{'X-Account-ID':String(auth.user.id)}});
 if(!response.ok)throw new Error('Không thể tải bằng chứng.');
 return response.blob();
}
function upgradeRender(data){
 applyUpgradeStatus(data);
 if(upgradeRequest?.id!==data.request?.id||data.request?.status!=='pending')clearSavedUpgradeProof();
 upgradeRequest=data.request;const status=upgradeRequest?.status||'none';
 if(status!=='pending'||upgradeEditingID!==upgradeRequest.id)upgradeEditingID=null;
 const reason=upgradeRequest?.reason||'';
 const revoked=status==='cancelled'&&(reason.startsWith('Lý do thu hồi: ')||reason==='Đã thu hồi quyền VIP.');
 const notices={
  pending:['Đã nhận bằng chứng thanh toán','Thanh toán nâng cấp của bạn đã được gửi, đang chờ quản trị viên xác nhận.'],
  rejected:['Bằng chứng chưa được chấp nhận','Bạn có thể gửi lại ảnh giao dịch để được xem xét.'],
  approved:['Đã nâng cấp VIP','Tài khoản của bạn đã được nâng cấp thành công.'],
  revoked:['Quyền VIP đã bị thu hồi','Tài khoản đã trở về hạng Tiêu chuẩn. Bạn có thể gửi yêu cầu nâng cấp mới.']
 };
 const unavailable=['none','cancelled'].includes(status)&&!vipWaitingPeriodEnded();
 const [title,detail]=notices[revoked?'revoked':status]||(unavailable?['Tài khoản chưa đủ thời gian để nâng cấp VIP.','']:['','']);
 const card=$('#upgrade-status-card');
 card.hidden=!title;
 card.classList.toggle('upgrade-status-pending',status==='pending');
 card.classList.toggle('upgrade-status-warning',revoked||status==='rejected');
 $('#upgrade-state').textContent=title;
 $('#upgrade-status-detail').textContent=detail;
 $('#upgrade-revoked-at-row').hidden=!renderUpgradeTimestamp($('#upgrade-revoked-at'),revoked?upgradeRequest.reviewed_at:null);
 const revokePrefix='Lý do thu hồi: ';
 const reasonText=status==='rejected'?reason
  :revoked&&reason.startsWith(revokePrefix)?reason.slice(revokePrefix.length):'';
 $('#upgrade-reason-label').textContent=revoked?'Lý do thu hồi':'Lý do từ chối';
 $('#upgrade-reason').textContent=reasonText;
 $('#upgrade-reason-field').hidden=!reasonText;
 const canSubmit=['none','cancelled'].includes(status)&&!unavailable;
 $('#upgrade-payment').hidden=!canSubmit;
 $('#upgrade-proof-actions').hidden=status!=='pending';
 $('#upgrade-saved-proof-panel').hidden=Boolean(upgradeEditingID);
 $('#upgrade-edit-proof').setAttribute('aria-expanded',String(Boolean(upgradeEditingID)));
 $('#upgrade-edit-proof-label').textContent=upgradeEditingID?'Hủy cập nhật':'Cập nhật bằng chứng';
 if(status==='pending'&&!upgradeEditingID)showSavedUpgradeProof();
 $('#upgrade-form').hidden=!canSubmit&&!upgradeEditingID;
 $('#upgrade-proof-title').textContent=upgradeEditingID?'Cập nhật bằng chứng thanh toán':'Gửi bằng chứng thanh toán';
 $('#upgrade-submit').textContent=upgradeEditingID?'Lưu bằng chứng mới':'Gửi bằng chứng';
 $('#upgrade-cancel').hidden=status!=='rejected';
}
async function upgradeLoad(){
 const epoch=auth.epoch,version=++upgradeLoadVersion;
 $('#upgrade-error').textContent='';
 try{
  const data=await api('upgrade');
  if(epoch===auth.epoch&&version===upgradeLoadVersion)upgradeRender(data);
 }catch(e){
  if(epoch===auth.epoch&&version===upgradeLoadVersion)$('#upgrade-error').textContent=accountError(e)||e.message;
 }
}
function openVipUpgrade(){
 $('#vip-upgrade').scrollTop=0;
 upgradeRequest=null;upgradeEditingID=null;clearSavedUpgradeProof();$('#upgrade-proof-actions').hidden=true;$('#upgrade-form').hidden=true;$('#upgrade-cancel').hidden=true;$('#upgrade-status-card').hidden=true;$('#upgrade-payment').hidden=true;$('#upgrade-reason').textContent='';$('#upgrade-reason-field').hidden=true;$('#upgrade-file').value='';renderUpgradeFileName();$('#upgrade-preview').hidden=true;
 if(upgradePreviewURL)URL.revokeObjectURL(upgradePreviewURL);upgradePreviewURL=null;
 $('#upgrade-transfer').textContent=`Nang cap ung dung quan ly chi tieu ${auth.user.phone}`;upgradeLoad();
}
async function showSavedUpgradeProof(){
 const id=upgradeRequest?.id,epoch=auth.epoch;
 const image=$('#upgrade-saved-proof');
 if(!id||view!=='vip-upgrade'||image.hasAttribute('src')||savedProofLoad)return;
 const load={id};
 savedProofLoad=load;
 const loading=$('#upgrade-proof-loading');
 const isCurrent=()=>savedProofLoad===load&&epoch===auth.epoch&&view==='vip-upgrade';
 loading.hidden=false;
 let source;
 try{
  const blob=await loadUpgradeProof(id);
  if(!isCurrent())return;
  source=URL.createObjectURL(blob);
  image.src=source;
  await image.decode();
  if(!isCurrent())return;
  $('#upgrade-enlarge-proof').hidden=false;
 }catch{
  if(isCurrent()){
   image.removeAttribute('src');
   if(source)URL.revokeObjectURL(source);
   $('#upgrade-error').textContent='Không thể tải bằng chứng.';
  }
 }finally{
  if(savedProofLoad===load){
   savedProofLoad=null;
   loading.hidden=true;
  }
 }
}
$('#upgrade-edit-proof').onclick=()=>{
 if(upgradeRequest?.status!=='pending')return;
 upgradeEditingID=upgradeEditingID?null:upgradeRequest.id;
 upgradeRender({request:upgradeRequest});
 if(upgradeEditingID)$('#upgrade-form').scrollIntoView({block:'nearest'});
};
$('#upgrade-payment').addEventListener('click',async event=>{
 const button=event.target.closest('[data-upgrade-copy]');
 if(!button)return;
 const field=document.getElementById(button.dataset.upgradeCopy);
 const value=field?.dataset.copyValue??field?.textContent.trim();
 if(!value)return;
 try{
  if(navigator.clipboard?.writeText){
   await navigator.clipboard.writeText(value);
  }else{
   const selection=document.createElement('textarea');
   selection.value=value;
   selection.readOnly=true;
   selection.style.position='fixed';
   selection.style.opacity='0';
   button.after(selection);
   try{
    selection.select();
    if(!document.execCommand('copy'))throw new Error('Copy failed');
   }finally{
    selection.remove();
    button.focus({preventScroll:true});
   }
  }
  toast('Đã sao chép.');
 }catch{
  toast('Không thể sao chép. Bạn có thể chọn và sao chép thông tin thủ công.');
 }
});
function renderUpgradeFileName(){
 const file=$('#upgrade-file').files?.[0];
 const name=$('#upgrade-file-name');
 name.textContent=file?.name||'';
 name.hidden=!file;
 $('#upgrade-file-empty').hidden=Boolean(file);
}
$('#upgrade-file').onchange=()=>{
 if(upgradePreviewURL)URL.revokeObjectURL(upgradePreviewURL);
 const file=$('#upgrade-file').files?.[0];
 upgradePreviewURL=file?URL.createObjectURL(file):null;
 $('#upgrade-preview').hidden=!file;
 if(file)$('#upgrade-preview').src=upgradePreviewURL;
 renderUpgradeFileName();
};
async function upgradePrepare(file){
 if(!file||file.size>8*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Chọn ảnh JPG, PNG hoặc WebP nhỏ hơn 8 MB.');
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Không thể đọc ảnh.'));img.src=url;});
 const scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const image=canvas.toDataURL('image/jpeg',.86);if(image.length>2000000)throw new Error('Ảnh còn quá lớn. Hãy chọn ảnh nhỏ hơn.');return image;
 }finally{URL.revokeObjectURL(url);}
}
async function upgradeMutate(method){
 if(upgradeBusy)return;
 upgradeBusy=true;
 upgradeLoadVersion++;
 const epoch=auth.epoch,id=upgradeRequest?.id;
 $('#upgrade-submit').disabled=true;
 $('#upgrade-cancel').disabled=true;
 $('#upgrade-error').textContent='';
 try{
  const body=method==='DELETE'?null:{image:await upgradePrepare($('#upgrade-file').files?.[0])};
  if(epoch!==auth.epoch)return;
  const data=await api('upgrade',method,body,id);
  if(epoch!==auth.epoch)return;
  upgradeRender(data);
  $('#upgrade-file').value='';
  renderUpgradeFileName();
  $('#upgrade-preview').hidden=true;
  toast({POST:'Đã gửi bằng chứng. Đang chờ duyệt.',PUT:'Đã cập nhật bằng chứng. Đang chờ duyệt.',DELETE:'Bạn có thể gửi bằng chứng mới.'}[method]);
 }catch(e){
  if(epoch!==auth.epoch)return;
  if(e.status===409)await upgradeLoad();
  if(epoch===auth.epoch)$('#upgrade-error').textContent=accountError(e)||e.message;
 }finally{
  upgradeBusy=false;
  $('#upgrade-submit').disabled=false;
  $('#upgrade-cancel').disabled=false;
 }
}
$('#upgrade-form').onsubmit=e=>{e.preventDefault();upgradeMutate(upgradeEditingID?'PUT':'POST');};
$('#upgrade-cancel').onclick=()=>upgradeMutate('DELETE');
let upgradeCountVersion=0;
async function refreshUpgradePendingCount(){
 if(!auth.user?.upgrade_admin)return;
 const epoch=auth.epoch,version=++upgradeCountVersion;
 const badge=$('#upgrade-pending-count');
 try{
  const {pending}=await api('upgrade_pending_count');
  if(epoch!==auth.epoch||version!==upgradeCountVersion)return;
  badge.textContent=pending>0?`${pending} chờ duyệt`:'';
  badge.hidden=pending===0;
 }catch{
  if(epoch===auth.epoch&&version===upgradeCountVersion){
   badge.textContent='';
   badge.hidden=true;
  }
 }
}
let defaultCategoryRows=[],defaultCategoriesVersion=0,defaultCategoriesReady=false,defaultCategoriesSaving=false;
function categoryManagementData(){
 return view==='default-categories'?defaultCategoryRows:categoryData();
}
async function loadDefaultCategories(){
 const epoch=auth.epoch,version=++defaultCategoriesVersion;
 const loading=$('#default-categories-loading'),status=$('#default-categories-status');
 const current=()=>epoch===auth.epoch&&version===defaultCategoriesVersion&&view==='default-categories';
 defaultCategoriesReady=false;
 defaultCategoryRows=[];
 renderCategoryManagement([]);
 loading.hidden=false;
 status.textContent='';
 try{
  const {categories}=await api('default_categories');
  if(!current())return;
  defaultCategoryRows=categories.map((category,index)=>({...category,id:category.id??'default-'+index}));
  defaultCategoriesReady=true;
  renderCategoryManagement(defaultCategoryRows);
 }catch(e){
  if(current())status.textContent=accountError(e)||e.message;
 }finally{
  if(version===defaultCategoriesVersion)loading.hidden=true;
 }
}
async function saveDefaultCategories(categories){
 if(!auth.user?.upgrade_admin||!defaultCategoriesReady||defaultCategoriesSaving)return false;
 const epoch=auth.epoch,version=defaultCategoriesVersion;
 const status=$('#default-categories-status');
 defaultCategoriesSaving=true;
 status.textContent='';
 $('#save').disabled=true;
 try{
  const data=await api('default_categories','PUT',{categories});
  if(epoch!==auth.epoch||version!==defaultCategoriesVersion)return false;
  defaultCategoryRows=data.categories;
  if(view==='default-categories')renderCategoryManagement(defaultCategoryRows);
  toast('Đã lưu thay đổi.');
  return true;
 }catch(e){
  if(epoch===auth.epoch&&version===defaultCategoriesVersion){
   const message=accountError(e)||e.message;
   if($('#editor').open)showEditorError(message);else status.textContent=message;
  }
  return false;
 }finally{
  defaultCategoriesSaving=false;
  $('#save').disabled=false;
 }
}
let mailSettingsVersion=0,mailHistoryVersion=0,mailHistoryCursor=null;
let usingSavedMailPassword=false;
function setPasswordVisibility(field,button,visible){
 field.type=visible?'text':'password';
 button.innerHTML=icon(visible?'eye-off':'eye');
 button.setAttribute('aria-label',visible?'Ẩn mật khẩu':'Hiện mật khẩu');
 button.setAttribute('aria-pressed',String(visible));
}
function setMailPasswordVisibility(visible){
 setPasswordVisibility($('#mail-app-password'),$('#mail-password-toggle'),visible);
}
function hideMailPassword(){
 $('#mail-app-password').value='';
 usingSavedMailPassword=false;
 setMailPasswordVisibility(false);
}
$('#mail-password-toggle').onclick=()=>{
 setMailPasswordVisibility($('#mail-app-password').type==='password');
};
$('#mail-app-password').addEventListener('input',()=>{
 usingSavedMailPassword=false;
});
function renderGmailPasswordField(form,configured){
 form.elements.app_password.required=!configured;
 $('#mail-password-hint').textContent=configured
  ? 'Để trống nếu muốn giữ mật khẩu ứng dụng đã lưu.'
  : 'Nhập mật khẩu ứng dụng 16 ký tự do Google tạo.';
}
let adminUsersLoadVersion=0;
async function loadAdminUsers(){
 const epoch=auth.epoch,version=++adminUsersLoadVersion;
 const list=$('#admin-users-list'),status=$('#admin-users-status');
 const current=()=>epoch===auth.epoch&&version===adminUsersLoadVersion&&view==='admin-users';
 list.hidden=true;
 list.replaceChildren();
 status.className='proof-loading';
 status.textContent='Đang tải danh sách…';
 try{
  const users=await api('admin_users');
  if(!current())return;
  status.className='';
  status.textContent=users.length?'':'Chưa có người dùng.';
  const rows=document.createDocumentFragment();
  for(const user of users){
   const row=document.createElement('li');
   row.className='admin-user-row';
   row.innerHTML=`<button type="button" aria-haspopup="dialog">${adminUserIdentity(user)}<span class="admin-user-arrow" aria-hidden="true">›</span></button>`;
   const button=row.querySelector('button');
   watchAdminUserAvatar(button);
   button.onclick=()=>openAdminUser(user);
   rows.append(row);
  }
  list.replaceChildren(rows);
  list.hidden=!users.length;
 }catch(error){
  if(!current())return;
  const message=accountError(error);
  if(!current())return;
  status.className='form-message';
  status.textContent=message;
 }
}
function adminUserIdentity(user,preview=false){
 const image=user.avatar_url?`<img src="${esc(user.avatar_url)}" alt=""${preview?'':' loading="lazy"'}>`:'';
 const avatar=preview&&image?`<button type="button" class="admin-user-avatar-preview" aria-label="Xem ảnh đại diện" aria-haspopup="dialog">${image}</button>`:image;
 return `<span class="summary-icon admin-user-avatar">${icon('user')}${avatar}</span>
 <span class="admin-user-details">
  <strong data-user-text>${esc(user.display_name)}</strong>
  <span class="admin-user-contact">${icon('phone')}<span class="sr-only">Số điện thoại</span><span data-user-text>${esc(user.phone||'—')}</span></span>
  <span class="admin-user-contact">${icon('mail')}<span class="sr-only">Email</span>${user.email?`<span data-user-text>${esc(user.email)}</span>`:'<span>Chưa có email</span>'}</span>
 </span>`;
}
function watchAdminUserAvatar(container){
 const image=container.querySelector('img');
 if(!image)return;
 const preview=image.closest('.admin-user-avatar-preview');
 const removeAvatar=()=>(preview||image).remove();
 image.onerror=removeAvatar;
 if(image.complete&&!image.naturalWidth){removeAvatar();return;}
 if(preview)preview.onclick=()=>{
  adminAvatarImage.src=image.src;
  adminAvatarDialog.showModal();
 };
}
let adminUserDetailVersion=0;
const adminUserDialog=$('#admin-user-dialog');
const adminAvatarDialog=$('#admin-user-avatar-dialog'),adminAvatarImage=$('#admin-user-avatar-full');
adminAvatarDialog.addEventListener('click',event=>{
 if(event.target===adminAvatarDialog)adminAvatarDialog.close();
});
adminAvatarDialog.addEventListener('close',()=>{
 if(!adminAvatarDialog.open)adminAvatarImage.removeAttribute('src');
});
async function openAdminUser(user){
 const epoch=auth.epoch,version=++adminUserDetailVersion;
 const identity=$('#admin-user-identity'),status=$('#admin-user-status'),counts=$('#admin-user-counts');
 const current=()=>adminUserDialog.open&&epoch===auth.epoch&&version===adminUserDetailVersion;
 const initialIdentity=adminUserIdentity(user,true);
 identity.innerHTML=initialIdentity;
 watchAdminUserAvatar(identity);
 const actions=$('#admin-user-actions');
 actions.hidden=true;
 counts.hidden=true;
 status.textContent='Đang tải dữ liệu…';
 adminUserDialog.showModal();
 try{
  const details=await api('admin_users','GET',null,user.id);
  if(!current())return;
  const detailIdentity=adminUserIdentity(details,true);
  if(detailIdentity!==initialIdentity){
   identity.innerHTML=detailIdentity;
   watchAdminUserAvatar(identity);
  }
  for(const key of ['total','income','expense']){
   $('#admin-user-'+key).textContent=Number(details.transactions[key]).toLocaleString(I18N.locale());
  }
  status.textContent='';
  counts.hidden=false;
  actions.hidden=false;
  const deleting=$('#admin-user-delete');
  deleting.hidden=String(details.id)===String(auth.user.id);
  deleting.onclick=async()=>{
   if(!confirmTranslated('Xoá vĩnh viễn tài khoản này và toàn bộ giao dịch của họ?'))return;
   deleting.disabled=true;
   try{
    await api('admin_users','DELETE',null,details.id);
    if(epoch!==auth.epoch)return;
    if(current())adminUserDialog.close();
    if(view==='admin-users')loadAdminUsers();
    toast('Đã xoá tài khoản.');
   }catch(error){
    if(current())status.textContent=accountError(error)||error.message;
   }finally{
    deleting.disabled=false;
   }
  };
  $('#admin-user-password').onclick=()=>openAdminUserPassword(details);

 }catch(error){
  if(current())status.textContent=accountError(error)||error.message;
 }
}
adminUserDialog.addEventListener('close',()=>{
 if(!adminUserDialog.open){
  if(adminAvatarDialog.open)adminAvatarDialog.close();
  $('#admin-user-identity').replaceChildren();
 }
});
const adminPasswordDialog=$('#admin-password-dialog'),adminPasswordForm=$('#admin-password-form');
const adminPasswordInput=$('#admin-password-new'),adminPasswordToggle=$('#admin-password-toggle');
adminPasswordToggle.onclick=()=>setPasswordVisibility(adminPasswordInput,adminPasswordToggle,adminPasswordInput.type==='password');
adminPasswordDialog.addEventListener('close',()=>{
 if(!adminPasswordDialog.open){
  adminPasswordForm.reset();
  $('#admin-password-identity').replaceChildren();
  if(adminUserDialog.open)$('#admin-user-title').focus({preventScroll:true});
 }
});
function openAdminUserPassword(user){
 const submit=adminPasswordForm.querySelector('[type="submit"]');
 if(submit.disabled)return;
 const identity=$('#admin-password-identity'),status=$('#admin-password-error');
 const epoch=auth.epoch;
 adminPasswordForm.reset();
 adminPasswordInput.minLength=user.upgrade_admin?8:1;
 $('#admin-password-minimum').hidden=!user.upgrade_admin;
 setPasswordVisibility(adminPasswordInput,adminPasswordToggle,false);
 identity.innerHTML=adminUserIdentity(user);
 watchAdminUserAvatar(identity);
 status.textContent='';
 adminPasswordDialog.showModal();
 adminPasswordForm.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const password=adminPasswordInput.value;
  if(new TextEncoder().encode(password).length>72){
   status.textContent=user.upgrade_admin?'Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.':'Nhập mật khẩu hợp lệ, tối đa 72 byte.';
   return;
  }
  submit.disabled=true;
  status.textContent='';
  try{
   await api('admin_users','PUT',{new_password:password},user.id);
   if(epoch!==auth.epoch)return;
   adminPasswordDialog.close();
   if(String(user.id)===String(auth.user.id))lockAccount();
   toast('Đã đổi mật khẩu.');
  }catch(error){
   if(epoch===auth.epoch&&adminPasswordDialog.open)status.textContent=accountError(error)||error.message;
  }finally{
   submit.disabled=false;
  }
 };
}
async function loadMailSettings(){
 const epoch=auth.epoch,version=++mailSettingsVersion;
 const form=$('#mail-settings-form'),status=$('#mail-settings-status'),loading=$('#mail-settings-loading');
 const button=form.querySelector('[type="submit"]');
 const field=form.elements.app_password,toggle=$('#mail-password-toggle');
 const current=()=>epoch===auth.epoch&&version===mailSettingsVersion&&view==='mail-settings';
 button.disabled=field.disabled=toggle.disabled=true;
 form.reset();
 hideMailPassword();
 renderGmailPasswordField(form,false);
 loading.hidden=false;
 status.classList.remove('is-success');
 status.textContent='';
 try{
  const settings=await api('mail_settings');
  if(!current())return;
  form.elements.from_email.value=settings.from_email;
  form.elements.from_name.value=settings.from_name;
  form.elements.test_recipient.value=settings.test_recipient||'';
  renderGmailPasswordField(form,settings.has_app_password);
  if(settings.has_app_password===true){
   const {app_password}=await api('mail_settings','POST',{reveal:true});
   if(!current())return;
   field.value=app_password;
   usingSavedMailPassword=true;
  }
 }catch(error){
  if(current())status.textContent=accountError(error)||error.message;
 }finally{
  if(version===mailSettingsVersion){
   loading.hidden=true;
   button.disabled=field.disabled=toggle.disabled=false;
  }
 }
}
$('#mail-settings-form').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector('[type="submit"]'),status=$('#mail-settings-status');
 const epoch=auth.epoch,version=mailSettingsVersion;
 if(button.disabled)return;
 const field=form.elements.app_password,password=field.value;
 button.disabled=true;
 status.classList.remove('is-success');
 status.textContent='';
 try{
  const settings=await api('mail_settings','PUT',{
   from_email:form.elements.from_email.value,
   from_name:form.elements.from_name.value,
   test_recipient:form.elements.test_recipient.value.trim(),
   app_password:usingSavedMailPassword?'':password
  });
  if(epoch!==auth.epoch||version!==mailSettingsVersion||view!=='mail-settings')return;
  renderGmailPasswordField(form,settings.has_app_password);
  if(field.value===password){
   field.value=password.replace(/\s+/g,'');
   usingSavedMailPassword=field.value!=='';
   setMailPasswordVisibility(false);
  }
  status.classList.add('is-success');
  status.textContent='✓ Lưu thành công';
 }catch(error){
  if(epoch===auth.epoch&&version===mailSettingsVersion)status.textContent=accountError(error)||error.message;
 }finally{button.disabled=false;}
};
$('#mail-test-button').onclick=async()=>{
 const form=$('#mail-settings-form'),test=$('#mail-test-button'),save=form.querySelector('[type="submit"]'),status=$('#mail-settings-status');
 const recipient=form.elements.test_recipient;
 if(test.disabled||save.disabled||!recipient.reportValidity())return;
 const epoch=auth.epoch,version=mailSettingsVersion;
 test.disabled=true;
 save.disabled=true;
 status.classList.remove('is-success');
 status.textContent='Đang gửi email thử…';
 try{
  await api('mail_test','POST',{recipient:recipient.value.trim()});
  if(epoch!==auth.epoch||version!==mailSettingsVersion)return;
  status.classList.add('is-success');
  status.textContent='Đã gửi email thử.';
 }catch(error){
  if(epoch===auth.epoch&&version===mailSettingsVersion)status.textContent=accountError(error)||error.message;
 }finally{
  test.disabled=false;
  if(version===mailSettingsVersion)save.disabled=false;
 }
};
async function loadMailHistory(before=null){
 const epoch=auth.epoch,version=++mailHistoryVersion;
 const list=$('#mail-history-list'),status=$('#mail-history-status'),more=$('#mail-history-more'),loading=$('#mail-history-loading');
 if(before===null){list.replaceChildren();mailHistoryCursor=null;}
 loading.hidden=false;
 status.textContent='';
 more.hidden=true;
 try{
  const {events,next_before}=await api('mail_history','GET',null,before);
  if(epoch!==auth.epoch||version!==mailHistoryVersion||view!=='mail-history')return;
  for(const entry of events){
   const card=document.createElement('article');
   card.className='panel vip-history-entry';
   const header=document.createElement('div');
   header.className='vip-account-header';
   const recipient=document.createElement('strong');
   recipient.setAttribute('data-user-text','');
   recipient.textContent=entry.recipient;
   const badge=document.createElement('span');
   badge.className=`vip-list-badge ${entry.status==='sent'?'approved':'rejected'}`;
   badge.textContent=entry.status==='sent'?'Đã gửi':'Gửi thất bại';
   header.append(recipient,badge);
   const kind=document.createElement('span');
   kind.className='vip-account-detail';
   kind.textContent={password_reset:'OTP đặt lại mật khẩu',test:'Email thử'}[entry.kind]||'Email hệ thống';
   const timestamp=document.createElement('time');
   timestamp.className='vip-account-detail';
   renderUpgradeTimestamp(timestamp,entry.created_at);
   card.append(header,kind,timestamp);
   list.append(card);
  }
  if(!events.length&&before===null)status.textContent='Chưa có lịch sử gửi email.';
  mailHistoryCursor=next_before;
  more.hidden=next_before===null;
 }catch(error){
  if(epoch!==auth.epoch||version!==mailHistoryVersion)return;
  status.textContent=accountError(error)||error.message;
  more.hidden=before===null;
 }finally{
  if(version===mailHistoryVersion)loading.hidden=true;
 }
}
$('#mail-history-more').onclick=()=>loadMailHistory(mailHistoryCursor);
let vipSettingsLoadVersion=0;
async function loadVipSettings(){
 const epoch=auth.epoch,version=++vipSettingsLoadVersion;
 const loading=$('#vip-settings-loading');
 const save=$('#vip-settings-save'),message=$('#vip-settings-status');
 save.disabled=true;
 message.classList.remove('is-success');
 $('#vip-wait-days').value='';
 message.textContent='';
 loading.hidden=false;
 try{
  const {wait_days}=await api('vip_settings');
  if(epoch!==auth.epoch||version!==vipSettingsLoadVersion||view!=='vip-settings')return;
  $('#vip-wait-days').value=wait_days;
  message.textContent='';
  save.disabled=false;
 }catch(e){
  if(epoch===auth.epoch&&version===vipSettingsLoadVersion&&view==='vip-settings')message.textContent=accountError(e)||e.message;
 }finally{
  if(version===vipSettingsLoadVersion)loading.hidden=true;
 }
}
$('#vip-settings-form').onsubmit=async event=>{
 event.preventDefault();
 const epoch=auth.epoch,save=$('#vip-settings-save'),message=$('#vip-settings-status');
 if(save.disabled)return;
 save.disabled=true;
 message.classList.remove('is-success');
 message.textContent='';
 try{
  const days=$('#vip-wait-days').valueAsNumber;
  const {wait_days}=await api('vip_settings','PUT',{wait_days:days});
  if(epoch!==auth.epoch)return;
  $('#vip-wait-days').value=wait_days;
  message.classList.add('is-success');
  message.textContent='✓ Lưu thành công';
  await refreshProfileVip();
 }catch(e){
  if(epoch===auth.epoch){
   message.classList.remove('is-success');
   message.textContent=accountError(e)||e.message;
  }
 }finally{
  if(epoch===auth.epoch)save.disabled=false;
 }
};
let vipManagementVersion=0,approvedVipRows=[],vipPage=1;
const vipPageSize=10;
function renderApprovedVipAccounts(){
 const query=$('#vip-accounts-search').value.trim();
 const nameQuery=iconSearchText(query).replace(/\s+/g,' ');
 const phoneQuery=/^[+\d\s().-]+$/.test(query)?query.replace(/\D/g,''):'';
 const filtered=approvedVipRows.filter(row=>{
  const name=iconSearchText(row.display_name||'').replace(/\s+/g,' ');
  const phone=String(row.phone||'').replace(/\D/g,'');
  return name.includes(nameQuery)||(phoneQuery&&phone.includes(phoneQuery));
 });
 const pageCount=Math.max(1,Math.ceil(filtered.length/vipPageSize));
 vipPage=Math.min(vipPage,pageCount);
 const count=$('#vip-accounts-count');
 count.textContent=`${approvedVipRows.length} tài khoản VIP`;
 count.hidden=false;
 const results=$('#vip-accounts-results');
 results.textContent=`Kết quả: ${filtered.length} / ${approvedVipRows.length}`;
 results.hidden=!query;

 const list=$('#vip-accounts-list');
 list.replaceChildren();
 const start=(vipPage-1)*vipPageSize;
 const empty=query?'Không tìm thấy tài khoản VIP phù hợp.':'Chưa có tài khoản VIP.';
 renderVipManagementList(list,filtered.slice(start,start+vipPageSize),empty,auth.epoch);

 $('#vip-accounts-pagination').hidden=pageCount<=1;
 const pages=$('#vip-accounts-page');
 pages.replaceChildren();
 for(let page=1;page<=pageCount;page++)pages.add(new Option(String(page),String(page)));
 pages.value=String(vipPage);
}
$('#vip-accounts-search').oninput=()=>{
 vipPage=1;
 renderApprovedVipAccounts();
};
$('#vip-accounts-page').onchange=event=>{
 vipPage=Number(event.target.value);
 renderApprovedVipAccounts();
};
async function upgradeReviewLoad(){
 const epoch=auth.epoch,version=++vipManagementVersion;
 const pendingList=$('#upgrade-review-list'),vipList=$('#vip-accounts-list');
 const message=$('#upgrade-review-error'),loading=$('#vip-management-loading');
 pendingList.replaceChildren();
 $('#vip-pending-section').hidden=true;
 vipList.replaceChildren();
 $('#vip-accounts-tools').hidden=true;
 $('#vip-accounts-count').hidden=true;
 $('#vip-accounts-pagination').hidden=true;
 message.textContent='';
 loading.hidden=false;
 try{
  const {pending,approved}=await api('vip_accounts');
  if(epoch!==auth.epoch||version!==vipManagementVersion)return;
  message.textContent='';
  $('#vip-pending-section').hidden=!pending.length;
  if(pending.length)renderVipManagementList(pendingList,pending,'',epoch);
  approvedVipRows=approved;
  $('#vip-accounts-tools').hidden=false;
  renderApprovedVipAccounts();
  refreshUpgradePendingCount();
 }catch(e){
  if(epoch===auth.epoch&&version===vipManagementVersion)message.textContent=accountError(e)||e.message;
 }finally{
  if(version===vipManagementVersion)loading.hidden=true;
 }
}
let vipHistoryVersion=0,vipHistoryCursor=null,vipHistorySearchTimer=null;
async function loadVipHistory(before=null){
 const epoch=auth.epoch,version=++vipHistoryVersion;
 const query=$('#vip-history-search').value.trim();
 const list=$('#vip-history-list'),message=$('#vip-history-status'),more=$('#vip-history-more');
 if(before===null){
  list.replaceChildren();
  vipHistoryCursor=null;
 }
 more.hidden=true;
 const loading=$('#vip-history-loading');
 message.textContent='';
 loading.hidden=false;
 try{
  const {events,next_before}=await api('vip_history','GET',null,before,null,null,{q:query});
  if(epoch!==auth.epoch||version!==vipHistoryVersion||view!=='vip-history')return;
  message.textContent=events.length||before!==null?'':query?'Không tìm thấy lịch sử VIP phù hợp.':'Chưa có lịch sử VIP.';
  for(const entry of events){
   const card=document.createElement('article');
   card.className='panel vip-history-entry';
   const header=document.createElement('div');
   header.className='vip-account-header';
   const account=document.createElement('strong');
   account.setAttribute('data-user-text','');
   account.textContent=`${entry.display_name} · ${entry.phone}`;
   const badge=document.createElement('span');
   badge.className=`vip-list-badge ${entry.action}`;
   badge.textContent={approved:'Đã duyệt',rejected:'Hủy duyệt',revoked:'Đã thu hồi VIP'}[entry.action];
   header.append(account,badge);
   const timestamp=document.createElement('time');
   timestamp.className='vip-account-detail';
   renderUpgradeTimestamp(timestamp,entry.event_at);
   card.append(header,timestamp);
   if(entry.reason){
    const reason=document.createElement('p');
    reason.className='vip-history-reason';
    reason.setAttribute('data-user-text','');
    reason.textContent=entry.reason;
    card.append(reason);
   }
   if(entry.has_proof)card.append(createVipProofButton(entry.id,epoch,true));
   list.append(card);
  }
  vipHistoryCursor=next_before;
  more.hidden=next_before===null;
 }catch(e){
  if(epoch!==auth.epoch||version!==vipHistoryVersion||view!=='vip-history')return;
  message.textContent=accountError(e)||e.message;
  more.hidden=before===null;
 }finally{
  if(version===vipHistoryVersion)loading.hidden=true;
 }
}
function createVipProofButton(id,epoch,fromHistory=false){
 const button=document.createElement('button');
 button.type='button';
 button.className='vip-proof-button';
 button.setAttribute('aria-haspopup','dialog');
 const showLabel=()=>{
  button.innerHTML=icon('eye');
  button.append(document.createTextNode('Xem bằng chứng thanh toán'));
 };
 showLabel();
 button.onclick=async()=>{
  const dialog=$('#upgrade-proof-dialog');
  if(dialog.open)return;
  const sourceView=fromHistory?'vip-history':'vip-management';
  const status=fromHistory?'#vip-history-status':'#upgrade-review-error';
  const resource=fromHistory?'vip_history_proof':'upgrade_proof';
  const isCurrent=()=>epoch===auth.epoch&&view===sourceView&&button.isConnected;
  button.disabled=true;
  button.classList.add('proof-loading');
  button.textContent='Đang tải ảnh bằng chứng…';
  try{
   const blob=await loadUpgradeProof(id,resource);
   if(!isCurrent()||dialog.open)return;
   vipReviewProofURL=URL.createObjectURL(blob);
   $('#upgrade-proof-full-image').src=vipReviewProofURL;
   dialog.showModal();
  }catch(e){
   if(isCurrent())$(status).textContent=e.message;
  }finally{
   button.disabled=false;
   button.classList.remove('proof-loading');
   showLabel();
  }
 };
 return button;
}
$('#vip-history-more').onclick=()=>loadVipHistory(vipHistoryCursor);
$('#vip-history-search').oninput=()=>{
 vipHistoryVersion++;
 vipHistoryCursor=null;
 $('#vip-history-more').hidden=true;
 $('#vip-history-list').replaceChildren();
 $('#vip-history-status').textContent='';
 $('#vip-history-loading').hidden=false;
 clearTimeout(vipHistorySearchTimer);
 vipHistorySearchTimer=setTimeout(()=>{
  if(view==='vip-history'&&auth.user?.upgrade_admin)loadVipHistory();
 },250);
};
const vipActionDialog=$('#vip-action-dialog');
const vipActionViewport=window.visualViewport;
function positionVipActionDialog(){
 if(!vipActionDialog.open||$('#vip-action-reason').disabled)return;
 const layoutHeight=document.documentElement.clientHeight;
 const keyboardOpen=vipActionViewport&&layoutHeight-vipActionViewport.height>100;
 vipActionDialog.classList.toggle('vip-action-keyboard',Boolean(keyboardOpen));
 if(!keyboardOpen)return;
 const bottom=Math.max(0,layoutHeight-vipActionViewport.offsetTop-vipActionViewport.height);
 vipActionDialog.style.setProperty('--vip-keyboard-bottom',`${bottom}px`);
 vipActionDialog.style.setProperty('--vip-visible-height',`${vipActionViewport.height}px`);
}
vipActionViewport?.addEventListener('resize',positionVipActionDialog);
vipActionViewport?.addEventListener('scroll',positionVipActionDialog);

function confirmVipAction(row,action,onConfirm){
 const dialog=$('#vip-action-dialog');
 const form=$('#vip-action-form');
 const reason=$('#vip-action-reason');
 const rejection=action==='Từ chối';
 const approving=action==='Duyệt nâng cấp';
 $('#vip-action-title').textContent=rejection?'Từ chối nâng cấp tài khoản':approving?'Duyệt nâng cấp tài khoản':action;
 $('#vip-action-account').textContent=`${row.display_name} · ${row.phone}`;
 const actionIcon=icon(approving?'check':'close');
 dialog.classList.toggle('vip-action-danger',!approving);
 $('#vip-action-confirm-icon').innerHTML=actionIcon;
 $('#vip-action-confirm-label').textContent=rejection?'Từ chối nâng cấp':action;
 const reasonLabel=rejection?'Lý do từ chối':'Lý do thu hồi';
 $('#vip-action-reason-label').textContent=reasonLabel;
 $('#vip-action-reason-field').hidden=approving;
 reason.disabled=approving;
 reason.required=!approving;
 reason.maxLength=rejection?500:480;
 reason.value='';
 form.onsubmit=event=>{
  event.preventDefault();
  const text=reason.value.trim();
  if(reason.required&&!text){
   reason.setCustomValidity(I18N.t(rejection?'Vui lòng nhập lý do từ chối.':'Vui lòng nhập lý do thu hồi.'));
   reason.reportValidity();
   return;
  }
  dialog.close();
  onConfirm(text);
 };
 reason.setCustomValidity('');
 dialog.showModal();
 (approving?$('#vip-action-title'):reason).focus({preventScroll:true});
 positionVipActionDialog();
}
$('#vip-action-reason').oninput=event=>event.target.setCustomValidity('');
vipActionDialog.onclose=()=>{
 $('#vip-action-form').onsubmit=null;
 vipActionDialog.classList.remove('vip-action-keyboard');
};

function renderVipManagementList(list,rows,emptyText,epoch){
 if(!rows.length){
  const empty=document.createElement('p');
  empty.className='vip-management-empty';
  empty.textContent=emptyText;
  list.append(empty);
 }
 for(const row of rows){
  const card=document.createElement('article');
  card.className='upgrade-review-card';
  const title=document.createElement('strong');
  title.textContent=row.display_name;
  title.setAttribute('data-user-text','');
  const phone=document.createElement('p');
  phone.className='vip-account-phone';
  phone.textContent=row.phone;
  const detail=document.createElement('p');
  detail.textContent=row.status==='pending'?`50.000đ · ${row.created_at}`:`Đã duyệt · ${row.reviewed_at||row.created_at}`;
  const identity=document.createElement('div');
  identity.className='vip-account-identity';
  identity.append(title,phone);
  const badge=document.createElement('span');
  badge.className=`vip-list-badge ${row.status}`;
  badge.textContent=row.status==='pending'?'Chờ duyệt':'VIP';
  const header=document.createElement('div');
  header.className='vip-account-header';
  header.append(identity,badge);
  detail.className='vip-account-detail';
  card.append(header,detail);
  const actions=document.createElement('div');
  actions.className='vip-card-actions';

  const addAction=(label,handler,iconName)=>{
   const button=document.createElement('button');
   button.type='button';
   if(iconName)button.innerHTML=icon(iconName);
   button.append(document.createTextNode(label));
   button.onclick=handler;
   actions.append(button);
   return button;
  };
  const mutate=async(resource,method,body,id)=>{
   const buttons=card.querySelectorAll('button');
   buttons.forEach(button=>button.disabled=true);
   $('#upgrade-review-error').textContent='';
   try{
    await api(resource,method,body,id);
    if(epoch!==auth.epoch)return;
    refreshProfileVip();
    await upgradeReviewLoad();
   }catch(e){
    if(epoch!==auth.epoch)return;
    if(e.status===409||e.status===404)await upgradeReviewLoad();
    if(epoch===auth.epoch)$('#upgrade-review-error').textContent=accountError(e)||e.message;
   }finally{
    buttons.forEach(button=>button.disabled=false);
   }
  };

  if(row.status==='approved'){
   addAction('Thu hồi VIP',()=>confirmVipAction(row,'Thu hồi VIP',reason=>{
    mutate('vip_accounts','DELETE',{reason},row.id);
   }),'crownMinus').classList.add('vip-revoke','vip-revoke-account');
  }else{
   card.append(createVipProofButton(row.id,epoch));
   for(const [status,label] of [['approved','Duyệt nâng cấp'],['rejected','Từ chối']]){
    const approving=status==='approved';
    addAction(label,()=>confirmVipAction(row,label,reason=>{
     mutate('upgrade_review','PUT',{id:row.id,status,reason});
    }),approving?'check':'close').classList.add(approving?'primary':'vip-revoke');
   }
  }
  card.append(actions);
  list.append(card);
 }
}
setInterval(()=>{
 if(auth.user&&view==='vip-upgrade'&&!document.hidden&&!upgradeBusy)upgradeLoad();
 if(view==='profile'&&!document.hidden){
  refreshUpgradePendingCount();
  refreshProfileVip();
 }
},30000);

let authMode='login';
const activeAccountKey='so-thu-chi-active-account';
function emptyLedger(){return {modelVersion:2,categories:[],months:{},queue:[]};}
function phoneLabel(phone){return String(phone||'');}
function cacheProfile(user){try{localStorage.setItem(activeAccountKey,JSON.stringify(user));}catch{}}
function renderProfile(){
 if(!auth.user)return;
 renderProfileVip();
 $('#vip-admin-group').hidden=!auth.user.upgrade_admin;
 $('#profile-name').textContent=auth.user.display_name||'Người dùng';$('#profile-phone').textContent=phoneLabel(auth.user.phone);
 const avatar=typeof auth.user.avatar==='string'&&/^uploads\/avatars\/[a-f0-9]{48}\.jpg$/.test(auth.user.avatar)?new URL(auth.user.avatar,location.href).href:null;
 $('#profile-avatar-image').hidden=!avatar;$('#profile-avatar-fallback').hidden=!!avatar;
 if(avatar)$('#profile-avatar-image').src=avatar;else $('#profile-avatar-image').removeAttribute('src');
 $('#account-avatar-image').hidden=!avatar;$('#account-avatar-fallback').hidden=!!avatar;
 if(avatar)$('#account-avatar-image').src=avatar;else $('#account-avatar-image').removeAttribute('src');
}
function setAuthMode(mode){
 if(auth.busy)return;
 authMode=mode==='register'?'register':'login';const register=authMode==='register';
 $('#auth-form').dataset.mode=authMode;
 $('#auth-password-help').hidden=!register;
 const identity=$('#auth-phone');identity.type=register?'tel':'text';identity.inputMode=register?'tel':'text';identity.autocomplete=register?'tel':'username';identity.maxLength=register?32:254;renderAuthLanguage();
 for(const id of ['auth-name','auth-email','auth-confirm'])$('#'+id).disabled=!register;

 $('#register-name-field').hidden=!register;$('#register-confirm-field').hidden=!register;$('#auth-name').required=register;$('#auth-confirm').required=register;
 $('#auth-password').minLength=register?8:1;$('#auth-password').autocomplete=register?'new-password':'current-password';
 $('#auth-submit').textContent=register?'Đăng ký':'Đăng nhập';$('#auth-error').textContent='';
 $('#auth-register-prompt').hidden=register;$('#auth-login-prompt').hidden=!register;
 $('#register-email-field').hidden=!register;
 $('#auth-email').required=register;
 $('#auth-forgot').hidden=register;
 $('#auth-recovery-success').hidden=true;
}
function renderAuthLanguage(){
 const register=authMode==='register';
 $('#auth-heading').textContent=I18N.t(register?'Đăng ký tài khoản mới':'Đăng nhập tài khoản');
 $('#auth-identity-label').textContent=I18N.t(register?'Số điện thoại':'Số điện thoại hoặc email');
 $('#auth-phone').placeholder=I18N.t(register?'Nhập số điện thoại':'Nhập số điện thoại hoặc email');
 $('#auth-submit').textContent=I18N.t(auth.busy?(register?'Đang đăng ký…':'Đang đăng nhập…'):(register?'Đăng ký':'Đăng nhập'));
 document.querySelectorAll('[data-preauth-language]').forEach(select=>select.value=prefs.language);
}
function lockAccount(message=''){
 clearSavedUpgradeProof();
 $('#admin-users').hidden=true;
 $('#admin-users-list').hidden=true;
 $('#admin-users-list').replaceChildren();
 $('#admin-users-status').textContent='';
 $('#admin-user-identity').replaceChildren();
 $('#vip-management').hidden=true;
 $('#vip-settings').hidden=true;
 $('#mail-settings').hidden=true;
 $('#mail-history').hidden=true;
 $('#mail-history-list').replaceChildren();
 hideMailPassword();
 $('#mail-settings-form').reset();
 defaultCategoryRows=[];
 defaultCategoriesReady=false;
 $('#vip-feature-limit').hidden=true;
 clearTimeout(vipHistorySearchTimer);
 $('#vip-history-search').value='';
 $('#vip-history').hidden=true;
 $('#vip-history-loading').hidden=true;
 $('#vip-history-list').replaceChildren();
 $('#vip-upgrade').hidden=true;
 $('#upgrade-review-list').replaceChildren();
 $('#vip-accounts-list').replaceChildren();
 approvedVipRows=[];
 vipPage=1;
 $('#vip-accounts-search').value='';
 $('#upgrade-pending-count').hidden=true;
 $('#upgrade-pending-count').textContent='';
 clearRecentTransactionAmounts();
 clearTimeout(budgetSaveTimer);budgetSaveTimer=null;budgetQueuedSave=null;budgetEditorVersion++;
 clearPinSession();
 resetAppPinPage();
 initialDataEpoch=null;hideAppLoading();const lockedID=auth.user?.id;if(auth.user)save();auth.user=null;auth.ready=false;auth.csrf='';auth.epoch++;
 setAuthMode('login');for(const id of ['auth-password','auth-confirm','current-password','new-password','confirm-password'])$('#'+id).value='';
 $('#main-app').hidden=true;$('#auth-screen').hidden=false;$('#auth-loading').hidden=true;$('#auth-form').hidden=false;$('#auth-error').textContent=message;
 document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());chartDetail=null;
 if(categoryDrag)finishCategoryDrag({pointerId:categoryDrag.pointerId},true);
 try{const active=JSON.parse(localStorage.getItem(activeAccountKey)||'null');if(!lockedID||!active||active.id===lockedID)localStorage.removeItem(activeAccountKey);}catch{}
}
function activateAccount(user){
 clearRecentTransactionAmounts();
 clearTimeout(budgetSaveTimer);budgetSaveTimer=null;budgetQueuedSave=null;budgetEditorVersion++;
 clearPinSession();
 auth.user=user;auth.ready=true;auth.epoch++;hydrateViewSettings(user);hideMoney=moneyVisibilityPreference()||!!user.app_pin_eye;key='chi-tieu-ledger-v2-user-'+user.id;state=emptyLedger();
 try{
  let raw=localStorage.getItem(key);
  if(!raw&&user.legacy_owner&&localStorage.getItem('so-thu-chi-legacy-imported-for')!==String(user.id)){const legacy=localStorage.getItem(legacyKey);if(legacy){localStorage.setItem(key,legacy);localStorage.setItem('so-thu-chi-legacy-imported-for',String(user.id));raw=legacy;}}
  if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed.categories)&&Array.isArray(parsed.queue)&&parsed.months&&typeof parsed.months==='object')state=parsed;}
 }catch{toast('Không thể đọc dữ liệu đã lưu trên thiết bị.');}
 const hasCachedData=state.totalBalance!==undefined||Object.keys(state.months).length>0||state.queue.length>0;
 initialDataEpoch=!hasCachedData&&navigator.onLine!==false?auth.epoch:null;
 if(initialDataEpoch!==null)showAppLoading('Đang tải dữ liệu…');else hideAppLoading();
 cacheProfile(user);$('#auth-screen').hidden=true;$('#main-app').hidden=false;$('#auth-password').value='';$('#auth-confirm').value='';$('#auth-error').textContent='';$('#auth-retry').hidden=true;
 appliedFilters={search:'',type:'',category:'',sort:'newest'};chartDetail=null;connected=false;syncError='';renderProfile();switchView('overview');save();sync();
}
let authSessionRequest=null;
function authFetch(resource,method='GET',body=null,signal=null){
 if(resource!=='auth_session'||method!=='GET')return requestAuth(resource,method,body,true,signal);
 if(!authSessionRequest){const pending=requestAuth(resource,method,body);authSessionRequest=pending;pending.then(()=>{if(authSessionRequest===pending)authSessionRequest=null;},()=>{if(authSessionRequest===pending)authSessionRequest=null;});}
 return authSessionRequest;
}
async function requestAuth(resource,method='GET',body=null,retryCSRF=true,signal=null){
 if(navigator.onLine===false){const error=new Error('Đang mất mạng. Vui lòng kết nối lại để tiếp tục.');error.code='OFFLINE';throw error;}
 const protectedRequest=!['auth_session','auth_login','auth_register','auth_reset_request','auth_reset_confirm'].includes(resource),accountID=auth.user?.id;
 if(method!=='GET'&&!auth.csrf){const session=await authFetch('auth_session');if(protectedRequest&&(!session.user||session.user.id!==accountID)){const e=new Error('Vui lòng đăng nhập để tiếp tục.');e.code='AUTH_REQUIRED';throw e;}}
 const url=new URL(apiEndpoint.href);url.searchParams.set('resource',resource);const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),resource==='auth_login'||resource==='auth_session'?5000:12000);
 const abortRequest=()=>controller.abort();if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',abortRequest,{once:true});
 try{
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(method!=='GET'?{'X-CSRF-Token':auth.csrf}:{}),...(protectedRequest&&accountID?{'X-Account-ID':String(accountID)}:{})},body:body===null?null:JSON.stringify(body),signal:controller.signal});
  let result;try{result=await response.json();}catch{const e=new Error(response.status===404?'Không tìm thấy API trên server. Kiểm tra thư mục api/finance.':'API không trả về JSON hợp lệ. Kiểm tra cấu hình PHP trên server.');e.status=response.status;e.code='API_RESPONSE';throw e;}
  if(!response.ok){const e=new Error(result.error||'Không thể kết nối máy chủ.');e.status=response.status;e.code=result.code;if(e.code==='CSRF'){auth.csrf='';if(protectedRequest&&retryCSRF)return requestAuth(resource,method,body,false,signal);}throw e;}
  if(protectedRequest&&accountID!==auth.user?.id){const e=new Error('Tài khoản đã thay đổi.');e.code='ACCOUNT_CHANGED';throw e;}
  if(!result.data||typeof result.data!=='object'){const e=new Error('API không trả về dữ liệu hợp lệ.');e.code='API_RESPONSE';throw e;}if(result.data.csrf_token)auth.csrf=result.data.csrf_token;return result.data;
 }catch(error){if(error.name==='AbortError'){const timeoutError=new Error('Kết nối quá chậm. Vui lòng thử lại.');timeoutError.code='TIMEOUT';throw timeoutError;}if(!error.status&&!error.code){const networkError=new Error('Mất kết nối mạng hoặc không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.');networkError.code='NETWORK';throw networkError;}throw error;}finally{clearTimeout(timeout);signal?.removeEventListener('abort',abortRequest);}
}
function accountError(error){if(['AUTH_REQUIRED','ACCOUNT_CHANGED'].includes(error.code)){lockAccount(error.message);return;}return error.message||'Không thể kết nối máy chủ.';}
async function verifyAccountSession(){
 const expected=auth.user?.id;if(!expected)return false;
 const session=await authFetch('auth_session');
 if(!session.user||session.user.id!==expected){const error=new Error(session.user?'Tài khoản đã thay đổi ở tab khác. Vui lòng đăng nhập lại.':'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');error.code=session.user?'ACCOUNT_CHANGED':'AUTH_REQUIRED';throw error;}
 const newlyProtected=session.user.app_pin_eye&&!auth.user.app_pin_eye;auth.user=session.user;hydrateViewSettings(session.user);cacheProfile(session.user);hideMoney=moneyVisibilityPreference()||!!(auth.user.app_pin_eye&&!pinSessionAuthorization)||(moneyPrivacyOptions().expense&&moneyPrivacyOptions().income);if(newlyProtected)setMoneyHidden(true,false);return true;
}
async function bootstrapAuth(){
 $('#auth-loading').hidden=false;$('#auth-form').hidden=false;
 let cached=null;try{cached=JSON.parse(localStorage.getItem(activeAccountKey)||'null');}catch{}
 try{const session=await authFetch('auth_session');if(session.user)activateAccount(session.user);else{if(auth.user)lockAccount();auth.csrf=session.csrf_token;$('#auth-error').textContent='';$('#auth-retry').hidden=true;}}
 catch(error){if(cached?.id&&localStorage.getItem('chi-tieu-ledger-v2-user-'+cached.id)){activateAccount(cached);connected=false;render();}else{lockAccount(navigator.onLine===false?'Cần kết nối mạng để đăng nhập.':error.message||'Không thể kết nối API trên server.');$('#auth-retry').hidden=false;}}
 finally{$('#auth-loading').hidden=true;if(initialDataEpoch===null)hideAppLoading();}
}
function updateAccountProfile(response){if(!auth.user||response.user.id!==auth.user.id)return;auth.user=response.user;hydrateViewSettings(auth.user);if(response.csrf_token)auth.csrf=response.csrf_token;cacheProfile(auth.user);renderProfile();}
window.addEventListener('storage',event=>{if(event.key!==activeAccountKey||!auth.user)return;let active=null;try{active=JSON.parse(event.newValue||'null');}catch{}if(!active||active.id!==auth.user.id)lockAccount('Tài khoản đã thay đổi ở tab khác. Vui lòng đăng nhập lại.');else if(active.app_pin_eye!==auth.user.app_pin_eye||active.app_pin_set!==auth.user.app_pin_set||active.monthly_budget!==auth.user.monthly_budget||JSON.stringify(active.category_budgets)!==JSON.stringify(auth.user.category_budgets)){const newlyProtected=active.app_pin_eye&&!auth.user.app_pin_eye;auth.user={...auth.user,app_pin_eye:active.app_pin_eye,app_pin_set:active.app_pin_set,monthly_budget:active.monthly_budget,category_budgets:active.category_budgets};if(newlyProtected)setMoneyHidden(true,false);render();}});
$('#auth-retry').onclick=bootstrapAuth;
const recoveryDialog=$('#password-recovery-dialog');
const recoveryForm=$('#password-recovery-form');
let recoveryStep=1,recoveryBusy=false,recoveryExpires=0,recoveryTimer=null,recoveryVersion=0,recoveryEmailVersion=0;
function renderRecoveryStep(){
 const busy=recoveryBusy;
 $('#recovery-support-open').disabled=busy;
 $('#recovery-recipient').hidden=recoveryStep!==2;$('#recovery-recipient').textContent=recoveryForm.elements.email.value.trim();
 $('#recovery-account-fields').hidden=recoveryStep!==1;
 $('#recovery-code-fields').hidden=recoveryStep!==2;
 $('#recovery-password-fields').hidden=recoveryStep!==3;
 recoveryForm.elements.email.disabled=busy||recoveryStep!==1;
 recoveryForm.elements.code.disabled=busy||recoveryStep!==2;
 for(const name of ['password','confirm_password'])recoveryForm.elements[name].disabled=busy||recoveryStep!==3;
 $('#recovery-heading').textContent=I18N.t(['','Khôi phục tài khoản','Kiểm tra email của bạn','Tạo mật khẩu mới'][recoveryStep]);
 $('#recovery-description').textContent=I18N.t(['','Nhập email tài khoản để nhận mã xác nhận.','Nhập mã OTP gồm 6 chữ số được gửi đến email của bạn.','Dùng ít nhất 8 ký tự để bảo vệ tài khoản của bạn.'][recoveryStep]);
 document.querySelectorAll('[data-recovery-step]').forEach(el=>{const step=Number(el.dataset.recoveryStep);el.classList.toggle('active',step===recoveryStep);el.classList.toggle('complete',step<recoveryStep);if(step===recoveryStep)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
 const submit=$('#recovery-submit');submit.disabled=busy;submit.setAttribute('aria-busy',String(busy));
 submit.textContent=I18N.t(busy?(recoveryStep===3?'Đang đặt lại mật khẩu…':'Đang gửi mã…'):['','Gửi mã OTP','Tiếp tục','Đặt lại mật khẩu'][recoveryStep]);
 $('#recovery-resend').disabled=busy;$('#recovery-resend').setAttribute('aria-busy',String(busy));
 $('#recovery-back').hidden=recoveryStep===1;$('#recovery-back').disabled=busy;
 recoveryForm.setAttribute('aria-busy',String(busy));
}
function updateRecoveryCountdown(){
 const seconds=Math.max(0,Math.ceil((recoveryExpires-Date.now())/1000));
 $('#recovery-countdown').textContent=seconds?I18N.t('Mã hết hạn sau')+' '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):I18N.t('Mã đã hết hạn. Vui lòng gửi lại mã.');
 if(!seconds){clearInterval(recoveryTimer);recoveryTimer=null;}
}
recoveryForm.elements.email.addEventListener('input',()=>{recoveryEmailVersion++;$('#recovery-lookup-status').hidden=true;});
$('#auth-forgot').onclick=async()=>{
 recoveryVersion++;recoveryForm.reset();recoveryBusy=false;recoveryStep=1;recoveryExpires=0;clearInterval(recoveryTimer);
 $('#recovery-error').textContent='';
 const status=$('#recovery-lookup-status');status.hidden=true;
 renderRecoveryStep();recoveryDialog.showModal();document.activeElement?.blur();
 const identifier=$('#auth-phone').value.trim();if(!identifier)return;
 const version=recoveryVersion,emailVersion=recoveryEmailVersion;
 status.textContent=I18N.t('Đang tìm email tài khoản…');status.hidden=false;status.setAttribute('aria-busy','true');
 const current=()=>version===recoveryVersion&&recoveryDialog.open&&recoveryStep===1&&!recoveryBusy&&emailVersion===recoveryEmailVersion;
 try{
  const response=await authFetch('auth_recovery_email','POST',{identifier});
  if(!current())return;
  if(response.email){recoveryForm.elements.email.value=response.email;status.textContent=I18N.t('Đã tìm thấy email tài khoản.');}
  else status.textContent=I18N.t('Không tìm thấy email tài khoản. Vui lòng nhập email đã đăng ký.');
 }catch(error){if(current())status.textContent=I18N.t('Không thể tra cứu email. Bạn có thể nhập email đã đăng ký để tiếp tục.');}
 finally{if(version===recoveryVersion)status.removeAttribute('aria-busy');}
};
$('#recovery-back').onclick=()=>{if(recoveryBusy)return;recoveryStep--;$('#recovery-error').textContent='';renderRecoveryStep();};
async function recoverPassword(confirmCode){
 if(recoveryBusy)return;
 const version=recoveryVersion,data={email:recoveryForm.elements.email.value};
 if(confirmCode&&recoveryForm.elements.password.value!==recoveryForm.elements.confirm_password.value){$('#recovery-error').textContent=I18N.t('Mật khẩu nhập lại không khớp.');return;}
 recoveryBusy=true;$('#recovery-error').textContent='';renderRecoveryStep();
 try{
  if(confirmCode){
   await authFetch('auth_reset_confirm','POST',{...data,code:recoveryForm.elements.code.value,password:recoveryForm.elements.password.value});
   if(version!==recoveryVersion||!recoveryDialog.open)return;
   recoveryDialog.close();$('#auth-password').value='';
   $('#auth-recovery-success').textContent=I18N.t('Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.');$('#auth-recovery-success').hidden=false;
  }else{
   await authFetch('auth_reset_request','POST',data);
   if(version!==recoveryVersion||!recoveryDialog.open)return;
   recoveryStep=2;recoveryForm.elements.code.value='';recoveryForm.elements.password.value='';recoveryForm.elements.confirm_password.value='';
   recoveryExpires=Date.now()+300000;clearInterval(recoveryTimer);updateRecoveryCountdown();recoveryTimer=setInterval(updateRecoveryCountdown,1000);
  }
 }catch(error){if(version===recoveryVersion&&recoveryDialog.open)$('#recovery-error').textContent=I18N.t(error.message||'Không thể kết nối máy chủ.');}
 finally{if(version===recoveryVersion){recoveryBusy=false;renderRecoveryStep();if(recoveryDialog.open&&recoveryStep===2)recoveryForm.elements.code.focus();}}
}
recoveryForm.onsubmit=event=>{
 event.preventDefault();if(recoveryBusy)return;
 if(recoveryStep===2){if(Date.now()>=recoveryExpires){$('#recovery-error').textContent=I18N.t('Mã đã hết hạn. Vui lòng gửi lại mã.');return;}recoveryStep=3;$('#recovery-error').textContent='';renderRecoveryStep();recoveryForm.elements.password.focus();return;}
 recoverPassword(recoveryStep===3);
};
$('#recovery-resend').onclick=()=>recoverPassword(false);
recoveryDialog.addEventListener('close',()=>{recoveryVersion++;clearInterval(recoveryTimer);recoveryForm.reset();});
$('#recovery-support-open').onclick=()=>{if(recoveryBusy)return;$('#recovery-support-dialog').showModal();document.activeElement?.blur();};
document.querySelectorAll('[data-preauth-language]').forEach(select=>{
 select.value=prefs.language;
 select.onchange=()=>{
  const language=select.value;if(!['vi','en','zh'].includes(language))return;
  prefs.language=language;savePreferences();I18N.setLanguage(language);$('#language').value=language;
  renderAuthLanguage();if(recoveryDialog.open)renderRecoveryStep();I18N.localize();
 };
});
$('#auth-form').onsubmit=async event=>{
 event.preventDefault();if(auth.busy)return;const password=$('#auth-password').value;
 if(authMode==='register'&&password!==$('#auth-confirm').value){$('#auth-error').textContent='Mật khẩu nhập lại không khớp.';return;}
 if(authMode==='register'&&(password.length<8||new TextEncoder().encode(password).length>72)){$('#auth-error').textContent='Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.';return;}
 auth.busy=true;const submit=$('#auth-submit');submit.disabled=true;submit.setAttribute('aria-busy','true');submit.textContent=I18N.t(authMode==='register'?'Đang đăng ký…':'Đang đăng nhập…');$('#auth-error').textContent='';
 try{const data=await authFetch(authMode==='register'?'auth_register':'auth_login','POST',{...(authMode==='register'?{phone:$('#auth-phone').value}:{identifier:$('#auth-phone').value}),password,display_name:$('#auth-name').value.trim(),...(authMode==='register'?{email:$('#auth-email').value.trim()}:{})});activateAccount(data.user);}
 catch(error){$('#auth-error').textContent=error.message||'Không thể kết nối máy chủ.';}
 finally{auth.busy=false;submit.disabled=false;submit.removeAttribute('aria-busy');renderAuthLanguage();}
};
$('#profile .profile-heading').addEventListener('click',event=>{
 if(!event.target.closest('button'))$('#profile-edit').click();
});
function profileEmailChanged(){
 return $('#profile-email').value.trim().toLowerCase()!==(auth.user?.email||'').toLowerCase();
}
function updateProfileEmailConfirmation(){
 const changed=profileEmailChanged();
 const password=$('#profile-email-password');
 $('#profile-email-password-field').hidden=!changed;
 password.required=changed;
 password.disabled=!changed;
 if(!changed)password.value='';
}
$('#profile-email').oninput=updateProfileEmailConfirmation;
$('#profile-dialog').addEventListener('close',()=>{$('#profile-email-password').value='';});
$('#profile-edit').onclick=()=>{
 if(!auth.user)return;
 $('#profile-display-name').value=auth.user.display_name;
 $('#profile-phone-readonly').value=phoneLabel(auth.user.phone);
 $('#profile-email').value=auth.user.email||'';
 $('#profile-email-password').value='';
 updateProfileEmailConfirmation();
 $('#profile-error').textContent='';
 $('#profile-saved').textContent='';
 $('#profile-dialog').showModal();
 refreshProfileVip();
 $('#profile-dialog-title').focus({preventScroll:true});
};
$('#profile-form').onsubmit=async event=>{
 event.preventDefault();
 const save=$('#profile-save'),password=$('#profile-email-password');
 if(save.disabled)return;
 save.disabled=true;
 $('#profile-error').textContent='';
 $('#profile-saved').textContent='';
 const body={display_name:$('#profile-display-name').value.trim()};
 if(profileEmailChanged()){
  body.email=$('#profile-email').value.trim();
  body.current_password=password.value;
 }
 try{
  const response=await authFetch('auth_profile','PUT',body);
  updateAccountProfile(response);
  $('#profile-email').value=response.user.email||'';
  updateProfileEmailConfirmation();
  $('#profile-saved').textContent='✓ Lưu thành công';
 }catch(error){
  $('#profile-error').textContent=accountError(error)||error.message;
 }finally{
  password.value='';
  save.disabled=false;
 }
};
$('#change-password').onclick=()=>{for(const id of ['current-password','new-password','confirm-password'])$('#'+id).value='';$('#password-error').textContent='';$('#password-dialog').showModal();$('#password-title').focus({preventScroll:true});};
$('#password-form').onsubmit=async event=>{event.preventDefault();const password=$('#new-password').value;if(password!==$('#confirm-password').value){$('#password-error').textContent='Mật khẩu nhập lại không khớp.';return;}if(new TextEncoder().encode(password).length>72){$('#password-error').textContent='Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.';return;}$('#password-save').disabled=true;$('#password-error').textContent='';try{const response=await authFetch('auth_password','PUT',{current_password:$('#current-password').value,new_password:password});clearPinSession();updateAccountProfile(response);$('#password-dialog').close();for(const id of ['current-password','new-password','confirm-password'])$('#'+id).value='';toast('Đã đổi mật khẩu.');}catch(error){$('#password-error').textContent=accountError(error)||error.message;}finally{$('#password-save').disabled=false;}};
$('#logout').onclick=async()=>{
 if(auth.busy)return;if(syncing){toast('Đang đồng bộ. Vui lòng thử lại sau giây lát.');return;}auth.busy=true;$('#logout').disabled=true;
 try{if(state.queue.length){await sync();if(state.queue.length){toast('Hãy đồng bộ thay đổi trước khi đăng xuất.');return;}}if(Object.keys(prefs.viewSettingsPendingByUser?.[auth.user.id]||{}).length){try{await flushViewSettings();}catch{toast('Chưa đồng bộ được cài đặt xem. Kiểm tra mạng trước khi đăng xuất.');return;}}const oldKey=key;const response=await authFetch('auth_logout','POST',{});lockAccount();auth.csrf=response.csrf_token;state=emptyLedger();try{localStorage.removeItem(oldKey);}catch{}setAuthMode('login');}
 catch(error){toast(accountError(error)||error.message);}finally{auth.busy=false;$('#logout').disabled=false;}
};
async function prepareAvatar(file){
 if(!file||file.size>8*1024*1024)throw new Error('Chọn ảnh nhỏ hơn 8 MB.');
 if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type))throw new Error('Ảnh không hợp lệ.');
 const url=URL.createObjectURL(file);
 try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Không thể đọc ảnh.'));image.src=url;});
  const size=Math.min(image.naturalWidth,image.naturalHeight);if(!size)throw new Error('Không thể đọc ảnh.');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const context=canvas.getContext('2d');context.fillStyle='#FFFFFF';context.fillRect(0,0,256,256);context.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,256,256);return canvas.toDataURL('image/jpeg',.88);
 }finally{URL.revokeObjectURL(url);}
}
$('#profile-avatar-button').onclick=$('#change-avatar').onclick=()=>$('#avatar-file').click();
$('#avatar-file').onchange=async()=>{const file=$('#avatar-file').files?.[0];if(!file)return;$('#profile-avatar-button').disabled=true;try{const image=await prepareAvatar(file);const response=await authFetch('auth_avatar','POST',{image});updateAccountProfile(response);toast('Đã cập nhật ảnh đại diện.');}catch(error){toast(accountError(error)||error.message);}finally{$('#profile-avatar-button').disabled=false;$('#avatar-file').value='';}};
document.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.authMode)setAuthMode(button.dataset.authMode);if(button.dataset.closeAccount)$('#'+button.dataset.closeAccount).close();});

document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
render();bootstrapAuth();

// Keep the app viewport fixed while allowing normal scrolling.
for(const name of ['gesturestart','gesturechange','gestureend']) {
 document.addEventListener(name,event=>event.preventDefault(),{passive:false});
}
document.addEventListener('touchmove',event=>{
 if(event.touches.length>1)event.preventDefault();
},{passive:false});
document.addEventListener('wheel',event=>{
 if(event.ctrlKey||event.metaKey)event.preventDefault();
},{passive:false});
document.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&['+','-','=','0'].includes(event.key))event.preventDefault();
});

// Never persist an app-passcode grant. Navigation or process restart requires a new PIN.
window.addEventListener('pagehide',()=>{
 clearRecentTransactionAmounts();render();
 clearPinSession();document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
 if(auth.user?.app_pin_eye)setMoneyHidden(true,false);
});
window.addEventListener('pageshow',event=>{if(event.persisted){clearRecentTransactionAmounts();clearPinSession();restoreTimeFilter();render();if(auth.user?.app_pin_eye)setMoneyHidden(true,false);if(auth.ready)sync();}});

window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){scheduleRecentTransactionExpiry();render();}});
