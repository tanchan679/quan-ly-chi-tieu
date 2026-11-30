const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8'),nodes=new Map();
const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',hidden:false,textContent:'',innerHTML:'',disabled:false,setAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
let saved='2026-11-19';$('#quick-date').value=saved;$('#quick-date').onchange=()=>{saved=$('#quick-date').value};
const ctx={$ ,today:()=> '2026-11-30',I18N:{locale:()=> 'vi-VN'},esc:String,Date,Number,String,Array};vm.createContext(ctx);
vm.runInContext(source.slice(source.indexOf('function transactionDateForMonth('),source.indexOf('function newTransactionDate(')),ctx);
vm.runInContext(source.slice(source.indexOf("let calendarDraft='';"),source.indexOf('function renderEntry(){')),ctx);
ctx.openTransactionCalendar();assert.equal(vm.runInContext('calendarDraft',ctx),'2026-11-19','editing retains its saved date');
ctx.shiftTransactionMonth(-1);assert.equal(vm.runInContext('calendarDraft',ctx),'2026-10-01');assert.equal(saved,'2026-11-19','browsing does not save');
ctx.shiftTransactionMonth(1);assert.equal(vm.runInContext('calendarDraft',ctx),'2026-11-30');
ctx.shiftTransactionMonth(1);assert.equal(vm.runInContext('calendarDraft',ctx),'2026-12-01');
vm.runInContext("calendarDraft='2026-12-24';renderTransactionCalendar()",ctx);$('#calendar-confirm').onclick();assert.equal(saved,'2026-12-24');assert.equal($('#transaction-calendar').open,false);
ctx.openTransactionCalendar();ctx.chooseTransactionMonth('2028-02');assert.equal(($('#calendar-days').innerHTML.match(/data-calendar-day=/g)||[]).length,29,'leap year');
ctx.chooseTransactionMonth('2027-02');assert.equal(($('#calendar-days').innerHTML.match(/data-calendar-day=/g)||[]).length,28);
$('#calendar-cancel').onclick();assert.equal(saved,'2026-12-24','cancel keeps the previous date');
ctx.openTransactionCalendar();$('#calendar-year').value='2026';$('#calendar-month').value='11';$('#calendar-month').onchange();assert.equal(vm.runInContext('calendarDraft',ctx),'2026-11-30');
$('#calendar-month').value='10';$('#calendar-month').onchange();assert.equal(vm.runInContext('calendarDraft',ctx),'2026-10-01');

console.log('PASS: calendar month defaults, explicit day confirmation, saved-date preservation, cancel, leap years and month/year controls.');
