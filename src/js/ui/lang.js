/* Тема и язык интерфейса: тексты по data-t, переключение языка. */
// тема: '' — как в системе, 'light' / 'dark' — выбрана кнопкой
const darkNow=()=>S.theme?S.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
function applyTheme(){const r=document.documentElement;if(S.theme)r.dataset.theme=S.theme;else delete r.dataset.theme;
  const b=$('#bTheme'),k=darkNow()?'themeLight':'themeDark';b.textContent=darkNow()?'\u2600':'\u263E';b.title=t(k);b.setAttribute('aria-label',t(k))}
function applyLang(){
  applyTheme();
  const r=document.documentElement;r.lang=S.lang;document.title=t('title');
  document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
  document.querySelectorAll('[data-tp]').forEach(e=>e.placeholder=t(e.dataset.tp));
  document.querySelectorAll('[data-ta]').forEach(e=>e.setAttribute('aria-label',t(e.dataset.ta)));
  document.querySelectorAll('.lang button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===S.lang)));
  const th=$('#ithk');['0.5','0.6','0.7','1'].forEach((v,i)=>th.options[i].textContent=`${fmt(num(v),1)} ${t('mm')}`);
  $('#sLang').value=S.sheetLang;
  if(PREV&&!PREV.startsWith('__')){$('#oldWrap').hidden=false;$('#oldVer').href='v/'+PREV+'/';$('#oldVer').textContent=t('oldVer',{v:PREV})}
}
function setLang(l){if(!LANGS.includes(l)||l===S.lang)return;S.lang=l;applyLang();const ib=$('#instBar');if(!ib.hidden&&ib.dataset.k)$('#instTxt').textContent=t(ib.dataset.k);renderChips();renderEditor();renderTarget();renderGForm();renderRead();renderOrder();drawMain();$('#bClear').textContent=t('clear');skMode();if(SK.prof||SK.pts.length)skShow();status('');persist()}
