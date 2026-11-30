const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8');
const a=source.indexOf('function reorderedIDs('),b=source.indexOf("document.addEventListener('pointerdown',event=>",a);
let committed=null,renders=0,captured=false,timerID=0,prevented=0;const timers=new Map();
const css=()=>{const values=new Set();return {add(...v){v.forEach(x=>values.add(x))},remove(...v){v.forEach(x=>values.delete(x))},contains:v=>values.has(v)}};
const rows=['a','b','c'].map((id,i)=>({dataset:{categoryId:id},style:{},classList:css(),setAttribute(){},setPointerCapture(){captured=true},hasPointerCapture:()=>captured,releasePointerCapture(){captured=false},getBoundingClientRect:()=>({top:i*50,height:50}),before(){throw Error('Must not reparent captured element')},after(){throw Error('Must not reparent captured element')}}));
const list={dataset:{sortType:'expense'},classList:css(),getBoundingClientRect:()=>({left:0,right:300}),querySelectorAll:s=>s==='[data-category-id]'?rows:[]};rows.forEach(r=>r.parentElement=list);
let selected=rows[0],action=false;
const event=(y,type='touch')=>({target:{closest:s=>s==='button,input,select,textarea'?(action?{}:null):selected},pointerType:type,button:0,isPrimary:true,pointerId:7,clientX:20,clientY:y,preventDefault(){prevented++}});
const ctx={categoryDrag:null,setTimeout(fn){const id=++timerID;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)},window:{scrollY:0,innerHeight:600,scrollBy(){}},reorderCategories:(type,ids)=>committed={type,ids:[...ids]},render:()=>renders++};vm.createContext(ctx);vm.runInContext(source.slice(a,b),ctx);
const hold=()=>{const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn());};
// A tap or scrolling before the hold threshold must not reorder or prevent scrolling.
ctx.startCategoryDrag(event(25));assert.equal(ctx.categoryDrag.active,false);ctx.finishCategoryDrag(event(25));hold();assert.equal(committed,null);assert.equal(renders,0);
ctx.startCategoryDrag(event(25));ctx.moveCategoryDrag(event(45));hold();assert.equal(ctx.categoryDrag,null);assert.equal(prevented,0);
// The hold shows lift feedback without moving a row in the DOM.
ctx.startCategoryDrag(event(25));hold();assert.equal(ctx.categoryDrag.active,true);assert(rows[0].classList.contains('dragging'));assert.equal(rows[0].style.transform,'scale(1.015)');
ctx.moveCategoryDrag(event(145));assert.equal(rows[1].style.transform,'translateY(-50px)');assert.equal(rows[2].style.transform,'translateY(-50px)');assert.equal(committed,null);assert.deepEqual(rows.map(r=>r.dataset.categoryId),['a','b','c']);
ctx.finishCategoryDrag(event(145));assert.deepEqual(committed,{type:'expense',ids:['b','c','a']});assert(rows.every(r=>r.style.transform===''));assert.equal(ctx.categoryDrag,null);
// Upward dragging, mouse capture and cancellation.
selected=rows[2];ctx.startCategoryDrag(event(125,'mouse'));hold();assert(captured);ctx.moveCategoryDrag(event(5,'mouse'));assert.equal(rows[0].style.transform,'translateY(50px)');ctx.finishCategoryDrag(event(5,'mouse'));assert.equal(captured,false);assert.deepEqual(committed,{type:'expense',ids:['c','a','b']});
committed=null;ctx.startCategoryDrag(event(125));hold();ctx.moveCategoryDrag(event(5));ctx.finishCategoryDrag(event(5),true);assert.equal(committed,null);assert(rows.every(r=>r.style.transform===''));
action=true;ctx.startCategoryDrag(event(125));assert.equal(ctx.categoryDrag,null);
console.log('PASS: long press activates lift, quick taps/scrolls and action buttons are ignored; rows animate both ways, commit on release and cancel safely.');
