/* Запуск: загрузка сохранённого, первая отрисовка, service worker, подсказка установки. */
function renderAll(){angList();applyLang();renderChips();renderEditor();edgeBtns();renderItem();renderTarget();renderGForm();renderRead();renderOrder();drawMain()}
function start(){
  const d=Store.load();if(d)apply(d);else withIds(S.order);$('#ver').textContent=APP_VERSION;renderAll();route();
  $('#bShare').hidden=!canShareFiles();
  try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(!S.theme)applyTheme()})}catch(e){}
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});
  /* install hints */
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  let dismissed=false;try{dismissed=localStorage.getItem(KEY+'.inst')==='1'}catch(e){}
  const bar=$('#instBar'),showBar=(k,btn)=>{if(standalone||dismissed)return;bar.dataset.k=k;$('#instTxt').textContent=t(k);$('#bInstall').hidden=!btn;bar.hidden=false};
  let deferred=null;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;showBar('installTxt',true)});
  window.addEventListener('appinstalled',()=>{bar.hidden=true});
  $('#bInstall').addEventListener('click',async()=>{if(!deferred)return;deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null;bar.hidden=true});
  $('#bInstX').addEventListener('click',()=>{bar.hidden=true;try{localStorage.setItem(KEY+'.inst','1')}catch(e){}});
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&/^https?:$/.test(location.protocol))showBar('iosHint',false);
}
start();
