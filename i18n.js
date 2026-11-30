/* UI translations only; user-entered content is excluded by data-user-text. */
const I18N=(()=>{
const messages=UI_MESSAGES;
let language='vi';try{const saved=JSON.parse(localStorage.getItem('chi-tieu-preferences')||'{}');if(['vi','en','zh'].includes(saved.language))language=saved.language;}catch{}
const textSources=new WeakMap(),attributeSources=new WeakMap();
const keys=Object.keys(messages).sort((a,b)=>b.length-a.length);
const pattern=new RegExp(keys.map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g');
function t(value){const text=String(value??'');return language==='vi'?text:text.replace(pattern,key=>messages[key][language]||key);}
function excluded(element){return !!element?.closest?.('[data-user-text],script,style,noscript');}
function translateText(node){if(excluded(node.parentElement))return;let saved=textSources.get(node);if(!saved||node.nodeValue!==saved.last)saved={source:node.nodeValue,last:node.nodeValue};const value=t(saved.source);if(node.nodeValue!==value)node.nodeValue=value;saved.last=value;textSources.set(node,saved);}
function translateAttributes(element){if(excluded(element))return;const saved=attributeSources.get(element)||{};for(const attr of ['placeholder','aria-label','title','alt']){if(attr==='aria-label'&&element.hasAttribute?.('data-user-attrs'))continue;if(!element.hasAttribute(attr))continue;const current=element.getAttribute(attr);let record=saved[attr];if(!record||record.last!==current)record={source:current,last:current};const value=t(record.source);if(value!==current)element.setAttribute(attr,value);record.last=value;saved[attr]=record;}attributeSources.set(element,saved);}
function localize(root=document.body){if(!root||!document.createTreeWalker)return;const walker=document.createTreeWalker(root,4);let node;while((node=walker.nextNode()))translateText(node);if(root.nodeType===1)translateAttributes(root);root.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(translateAttributes);document.documentElement.lang=language==='zh'?'zh-CN':language;}
function setLanguage(value){language=['vi','en','zh'].includes(value)?value:'vi';if(document.documentElement)document.documentElement.lang=language==='zh'?'zh-CN':language;localize();}
function locale(){return {vi:'vi-VN',en:'en-US',zh:'zh-CN'}[language];}
if(document.createTreeWalker&&typeof MutationObserver!=='undefined'){localize();new MutationObserver(()=>localize()).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label','title','alt']});}
return {t,setLanguage,locale,localize,get language(){return language;}};
})();
