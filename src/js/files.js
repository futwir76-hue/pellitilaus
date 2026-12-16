/* Файлы: сохранить или поделиться, экспорт и импорт шаблонов. */
/* имя файла: дата и время до секунды по местному времени — каждый файл со своим именем, телефон не предлагает заменить */
const stamp=()=>{const d=new Date(),z=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`};
const fname=ext=>`${SH[S.sheetLang].file}-${stamp()}.${ext}`;
function saveBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},5000)}
const canShareFiles=()=>{try{return !!(navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.pdf',{type:'application/pdf'})]}))}catch(e){return false}};
async function shareBlob(blob,name,type){const f=new File([blob],name,{type});if(!(navigator.canShare&&navigator.canShare({files:[f]})))return false;try{await navigator.share({files:[f],title:name})}catch(e){if(e&&e.name==='AbortError')return true;throw e}return true}
async function exportFile(kind,share){
  status(t('preparing'));
  try{const blob=await buildFile(kind),name=fname(kind);
    if(share&&await shareBlob(blob,name,kind==='pdf'?'application/pdf':'image/png')){status(t('sentTo',{f:name}));return}
    saveBlob(blob,name);status(t('savedTo',{f:name}))}
  catch(e){status(t('saveFail')+(kind==='pdf'&&!window.jspdf?t('pdfLib'):''))}
}
async function tplExport(){
  if(!S.lib.length){toast(t('tplNone'));return}
  const blob=new Blob([JSON.stringify({app:'pellitilaus',kind:'templates',v:DATA_V,appVersion:APP_VERSION,exportedAt:now(),templates:S.lib},null,1)],{type:'application/json'}),name=`pellitilaus-templates-${stamp()}.json`;
  try{if(await shareBlob(blob,name,'application/json'))return}catch(e){}
  saveBlob(blob,name)
}
$('#tplFile').addEventListener('change',async e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());const list=Array.isArray(d)?d:d&&Array.isArray(d.templates)?d.templates:null;if(!list)throw 0;let n=0;
    for(const raw of list){const p=sanitizeProf(raw);if(!p)continue;
      const nm=pname(p)||t('untitled'),j=S.lib.findIndex(x=>pname(x)===nm);if(j>=0){p.id=p.id||S.lib[j].id;p.updatedAt=now();S.lib[j]=tplIds(p)}else S.lib.push(tplIds(p));n++}
    if(!n)throw 0;renderChips();toast(persist()?t('tplImported',{n}):t('notSaved'))}catch(err){toast(t('tplBad'))}});
