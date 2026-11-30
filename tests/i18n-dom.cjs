// Optional DOM regression test: run with linkedom available through NODE_PATH.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const {document}=parseHTML(fs.readFileSync('index.html','utf8'));
document.querySelector('#transaction-list').innerHTML='<div><strong data-user-text>Báo cáo</strong><small data-user-text>Thu nhập</small><span id="ui-status">Đã đồng bộ</span><select><option data-user-text>Quỹ tình yêu</option></select></div>';
document.querySelector('#search').value='Thu nhập của tôi';
const ctx={document,localStorage:{getItem:()=>null},console};vm.createContext(ctx);
for(const file of ['translations.js','i18n.js'])vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
const language=code=>vm.runInContext(`I18N.setLanguage('${code}')`,ctx);
language('en');assert.equal(document.querySelector('#title').textContent,'Home');assert.equal(document.querySelector('#ui-status').textContent,'Synced');assert.equal(document.querySelector('#search').getAttribute('placeholder'),'Search notes or categories…');assert.equal(document.querySelector('[data-user-text]').textContent,'Báo cáo');assert.equal(document.querySelector('#search').value,'Thu nhập của tôi');assert.equal(document.documentElement.lang,'en');
language('zh');assert.equal(document.querySelector('#title').textContent,'首页');assert.equal(document.querySelector('#ui-status').textContent,'已同步');assert.equal(document.querySelector('#language option[value="vi"]').textContent,'Tiếng Việt');assert.equal(document.querySelector('#transaction-list option').textContent,'Quỹ tình yêu');assert.equal(document.documentElement.lang,'zh-CN');
language('vi');assert.equal(document.querySelector('#title').textContent,'Trang chủ');assert.equal(document.querySelector('#ui-status').textContent,'Đã đồng bộ');assert.equal(document.querySelector('#search').getAttribute('placeholder'),'Tìm ghi chú, danh mục…');assert.equal(document.querySelector('#search').value,'Thu nhập của tôi');
console.log('PASS: static/dynamic DOM, placeholders and accessibility labels translate; switching back restores Vietnamese and preserves user content and input values.');
