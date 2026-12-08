const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
let click,opened=[],closed=0,queued=[],categories=[{id:1,name:'Ăn uống',parent_id:null}],used=false;
const nodes=new Map();const $=selector=>{if(!nodes.has(selector))nodes.set(selector,{open:false,addEventListener(name,fn){this[name+'Event']=fn;},showModal(){this.open=true;},close(){this.open=false;closed++;this.closeEvent?.();},focus(){}});return nodes.get(selector);};
const context={document:{addEventListener:(name,handler)=>{if(name==='click')click=handler;}},suppressCategoryRowClick:false,
 openEditor:(...args)=>opened.push(args),categoryData:()=>categories,categoryManagementData:()=>categories,categoryParentID:c=>String(c.parent_id||''),categoryInUse:()=>used,
 state:{aliases:{}},auth:{user:{id:1}},I18N:{t:x=>x},confirmTranslated:()=>true,enqueue:(...args)=>{queued.push(args);return true;},toast:()=>{},$,
 expandedCategoryParents:new Set(),categoryExpansionKey:id=>id,renderCategoryManagement:()=>{}};
vm.createContext(context);
const start=source.indexOf("document.addEventListener('click',e=>{");
vm.runInContext(source.slice(start,source.indexOf("document.querySelector('.category-management-tabs').addEventListener('click'",start)),context);
const line={dataset:{categoryId:'1'}};
const rowTarget={closest:selector=>selector==='#category-list .category-sort-row'?line:null};
click({target:rowTarget});assert.deepEqual(opened,[['category','1']]);
context.suppressCategoryRowClick=true;click({target:rowTarget});assert.equal(opened.length,1);
const arrow={dataset:{categoryExpand:'1'}};
click({target:{closest:selector=>selector==='button'?arrow:null}});assert.equal(opened.length,1);assert(context.expandedCategoryParents.has('1'));
const del={dataset:{delete:'categories',id:'1'}};
click({target:{closest:selector=>selector==='button'?del:null}});assert.equal(queued.length,1);assert.equal(closed,1);
used=true;click({target:{closest:selector=>selector==='button'?del:null}});assert.equal(queued.length,1);
used=false;categories=[{id:2,parent_id:1}];click({target:{closest:selector=>selector==='button'?del:null}});assert.equal(queued.length,1);
const finish=source.slice(source.indexOf('function finishCategoryDrag('),source.indexOf("document.addEventListener('pointerdown'"));
context.clearTimeout=()=>{};context.clearDragMarkers=()=>{};context.render=()=>{};
vm.runInContext(finish,context);
for(const active of [false,true]){
 context.suppressCategoryRowClick=false;
 context.categoryDrag={pointerId:1,active,valid:false,pressTimer:null,row:{classList:{remove(){}},setAttribute(){}},items:[],handle:{hasPointerCapture:()=>false}};
 vm.runInContext('finishCategoryDrag({pointerId:1})',context);assert.equal(context.suppressCategoryRowClick,active);
}
console.log('Tap opens editor; hold suppresses tap; arrow stays separate; dialog deletion and deletion guards passed');
