/* Утилиты и константы: короткие помощники, id, время, числа и форматирование. Без DOM, кроме $. */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// пределы чисел (dev/SECURITY.md, раздел 0): защита от зависания на огромных числах из PDF или с клавиатуры
const LIM={len:30000,qty:999,seg:3000,t0:.3,t1:5};
const num=(v,d=0)=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:d};
const clone=o=>JSON.parse(JSON.stringify(o));
const PREV='__PREV__',OLD1='__OLD1__';// OLD1 — последняя 1.x («Старый вид»), пока 2.x обкатывается
const RAD=Math.PI/180,KEY='pellitilaus.v1',ALV=0.255,LANGS=['fi','en','ru'],APP_VERSION='__VERSION__',DATA_V=2;
const uid=()=>{try{return crypto.randomUUID()}catch(e){return Date.now().toString(36)+Math.random().toString(36).slice(2,10)}};
const now=()=>new Date().toISOString();
const LOCALE={ru:'ru-RU',en:'en-GB',fi:'fi-FI'};
const fill=(s,v)=>s.replace(/\{(\w+)\}/g,(m,k)=>v&&v[k]!=null?v[k]:m);
const fmt=(n,dec=0,lang=S.lang)=>Number(n||0).toLocaleString(LOCALE[lang]||'fi-FI',{minimumFractionDigits:dec,maximumFractionDigits:dec});
const fmtD=(n,lang)=>fmt(n,n%1?1:0,lang);
// длина в мм без разделителя тысяч: «2100», а не «2 100» — чтобы не читалось как «2 шт по 100»
const mmL=v=>String(Math.round(num(v)));
