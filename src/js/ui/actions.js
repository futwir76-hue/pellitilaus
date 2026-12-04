/* Действия A.* по data-act (один обработчик кликов), сообщения toast / status. */
function fieldErr(id){const el=$('#'+id);el.closest('label').classList.add('err');el.focus();el.scrollIntoView({block:'center',behavior:'smooth'})}
let toastT=0;function toast(m){const el=$('#toast');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true;toastT=setTimeout(()=>el.textContent='',400)},2600)}
let clearArm=0,clearT=0,pdfArm=0,pdfT=0;
/* нижние панели (2.0.0): «В заказ» (#bsOrder) и общая (#bsMenu: «⋯», шаблоны, сетка, группа…). Открыта одна;
   закрывают ✕, «Отмена», тень вокруг и Esc. kind — что сейчас в общей панели (для перерисовки при смене языка) */
const BS={cur:null,el:null,from:null};
function openBs(id,title,body,kind){if(BS.el)closeBs(true);const el=$('#'+id);if(id==='bsMenu'){$('#bsMenuT').textContent=title;$('#bsMenuB').innerHTML=body}
  BS.cur=kind||id;BS.el=el;BS.from=document.activeElement;el.hidden=false;$('#shade').hidden=false;document.body.classList.add('bsopen');el.scrollTop=0}
function closeBs(quiet){if(!BS.el)return;BS.el.hidden=true;$('#shade').hidden=true;document.body.classList.remove('bsopen');const k=BS.cur;BS.el=null;BS.cur=null;
  if(k==='gf'&&S.gf&&S.gf.at==='o')S.gf=null;if(!quiet&&BS.from&&document.contains(BS.from))try{BS.from.focus({preventScroll:true})}catch(e){}}
const menuHtml=items=>`<div class="menu">${items.map(([act,key,x])=>`<button class="btn" data-act="${act}" data-close="1"${x||''}>${esc(t(key))}</button>`).join('')}</div>`;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&BS.el)closeBs()});
const emptyHead=()=>({site:'',client:'',contact:'',phone:'',date:'',note:''});
const newOrder=()=>({id:uid(),createdAt:now(),head:emptyHead(),groups:[],items:[]});
// что уже стоит на крайней стороне i (0 — начало, последняя — конец): 'hem' загиб 180°, 'nek' подгиб 165° (полоса ≤ 20 мм)
function edgeKind(p,i){const b=p.segs.length>1?p.bends[i===0?0:i-1]:null;if(!b)return'';if(num(b.a)<1)return'hem';if(num(b.a)===165&&num(p.segs[i])<=20)return'nek';return''}
// загиб / подгиб на краю: кнопка работает как переключатель — нет → ставит, стоит этот → снимает,
// стоит другой → заменяет. e: 's' начало / 'e' конец; новый ложится на изнанку (d = −paint)
function edgeDel(p,i){const b=p.bends[i===0?0:i-1],nek=num(b.a)>=1;p.segs.splice(i,1);p.bends.splice(i===0?0:i-1,1);
  if(i===0){p.rot=(((p.rot||0)+(nek?15*b.d:180))%360+360)%360}if(nek){const j=i===0?0:p.segs.length-1;p.segs[j]=num(p.segs[j])+10}
  dimShift(p,(k,ty)=>ty>=2?(k===i?null:k>i?k-1:k):(k>i?k-1:k))}
// в начале вид поворачивается (на 180° для загиба, на 15° для подгиба), чтобы профиль остался на месте
function edgeAdd(p,e,kind){const d=-p.paint,n=p.segs.length-1,nek=kind==='nek',a=nek?165:0;
  if(e==='s'){if(nek)p.segs[0]=num(p.segs[0])-10;p.segs.unshift(10);p.bends.unshift({a,d});p.rot=(((p.rot||0)+(nek?-15*d:180))%360+360)%360;dimShift(p,k=>k+1)}
  else{if(nek)p.segs[n]=num(p.segs[n])-10;p.bends.splice(n,0,{a,d});p.segs.push(10)}}
// крайняя сторона, из которой берётся подгиб (если на краю уже загиб/подгиб — сторона за ним)
function edgeBase(p,e){const n=p.segs.length-1,i=e==='s'?0:n;return edgeKind(p,i)?num(p.segs[e==='s'?1:n-1])+(edgeKind(p,i)==='nek'?10:0):num(p.segs[i])}
const nekFits=(p,e)=>edgeBase(p,e)>20;
function edgeToggle(e,kind){const p=S.prof,i=e==='s'?0:p.segs.length-1,cur=edgeKind(p,i);
  if(kind==='nek'&&cur!=='nek'&&!nekFits(p,e)){toast(t('nekShort'));return}
  push();if(cur)edgeDel(p,i);if(kind&&cur!==kind)edgeAdd(p,e,kind);profChanged(true)}
const A={
  // новая сторона — после последней основной (перед загибом / подгибом на конце), сразу выбрана
  addSide(){push();const p=S.prof,[,b]=mainRange(p),m=b+1,last=p.bends[Math.max(0,b-1)];p.segs.splice(m,0,50);p.bends.splice(b,0,{a:90,d:last?last.d:1});
    dimShift(p,(k,ty)=>ty<2?(k>m?k+1:k):ty===2?(k>=m?k+1:k):(k>=b?k+1:k));PS.edge=null;PS.sel=m;if(PS.panel!=='sides'){PS.panel='sides';showPanel()}profChanged(true)},
  hemStart(){edgeToggle('s','hem')},hemEnd(){edgeToggle('e','hem')},
  // nekkaus: подгиб края 10 мм на 165°, берётся из крайней стороны (развёртка та же)
  nekStart(){edgeToggle('s','nek')},nekEnd(){edgeToggle('e','nek')},
  del(i){push();const p=S.prof;p.segs.splice(i,1);p.bends.splice(Math.min(i,p.bends.length-1),1);p.bends.length=Math.max(0,p.segs.length-1);dimShift(p,(k,ty)=>ty>=2?(k===i?null:k>i?k-1:k):(k>i?k-1:k));PS.sel=Math.max(0,i-1);profChanged(true)},
  dir(i){push();keepLong(S.prof,()=>S.prof.bends[i].d*=-1);profChanged(true)},
  // карточка стороны / края и панели под чертежом
  pPanel(_,b){PS.panel=b.dataset.p;showPanel()},
  selSide(i){selSide(i)},selEdge(_,b){selEdge(b.dataset.e)},
  cPrev(){selSide(PS.sel-1)},cNext(){selSide(PS.sel+1)},cardX(){PS.edge=null;renderChain();renderCard();drawMain()},
  cAng(_,b){const i=PS.sel,a=+b.dataset.a;if(!S.prof.bends[i])return;push();keepLong(S.prof,()=>S.prof.bends[i].a=a);angUse(a);profChanged(true)},
  cDir(_,b){const i=PS.sel,d=+b.dataset.d;if(!S.prof.bends[i]||S.prof.bends[i].d===d)return;push();keepLong(S.prof,()=>S.prof.bends[i].d=d);profChanged(true)},
  edgeSet(_,b){const e=PS.edge;if(!e||edgeAt(S.prof,e).k===b.dataset.k)return;edgeToggle(e,b.dataset.k)},
  // край на другую сторону: основная часть профиля не поворачивается
  edgeFlip(){const p=S.prof,e=PS.edge,E=e&&edgeAt(p,e);if(!E||!E.k)return;const bi=e==='s'?0:p.segs.length-2;push();keepLong(p,()=>p.bends[bi].d*=-1);profChanged(true)},
  pMore(){openBs('bsMenu',t('more'),menuHtml([['mirror','mirror'],['rot','rot'],['paint','flipPaint'],['saveLib','saveLib'],['newp','newp']]),'pmore')},
  tplOpen(){openBs('bsMenu',t('templates'),tplHtml(),'tpl')},
  orderOpen(){renderItem();renderTarget();renderRead();$('#bsOrderT').textContent=t('toOrderT',{n:pname(S.prof)||t('untitled')});openBs('bsOrder');
    if(!(num(S.item.len)>0))setTimeout(()=>{if(BS.cur==='bsOrder')$('#ilen').focus()},80)},
  bsClose(){closeBs()},
  mirror(){push();S.prof.bends.forEach(b=>b.d*=-1);S.prof.paint*=-1;S.prof.rot=(540-(S.prof.rot||0))%360;profChanged(true)},
  rot(){push();S.prof.rot=((S.prof.rot||0)+45)%360;profChanged(false)},
  level(){push();S.prof.rot=levelRot(S.prof);profChanged(false)},
  paint(){push();S.prof.paint*=-1;profChanged(false)},
  dimAdd(){S.dpick=S.dpick?null:[];renderDims();drawMain()},
  dimAx(i,b){push();S.prof.dims[i].ax=b.dataset.ax;profChanged(true)},
  dimDel(i){push();S.prof.dims.splice(i,1);fixDims(S.prof);S.dhl=-1;profChanged(true)},
  undo(){const s=S.hist.pop();if(s){S.prof=JSON.parse(s);profChanged(true)}},
  newp(){push();S.prof={key:'',name:'',segs:[50,50],bends:[{a:90,d:1}],paint:1,rot:0};S.editIdx=-1;PS.edge=null;PS.sel=0;if(PS.panel!=='sides'){PS.panel='sides';showPanel()}profChanged(true);const l=$('#L0');if(l)l.focus()},
  preset(i){push();S.prof=preset(i);PS.edge=null;PS.sel=0;closeBs();profChanged(true)},
  lib(i){push();S.prof=clone(S.lib[i]);PS.edge=null;PS.sel=0;closeBs();profChanged(true)},
  libDel(i){S.lib.splice(i,1);renderChips();persist()},
  saveLib(){const p=clone(S.prof);delete p.id;if(!pname(p))p.name=t('myProfile');const n=pname(p),j=S.lib.findIndex(x=>pname(x)===n);if(j>=0){p.id=S.lib[j].id;p.createdAt=S.lib[j].createdAt;p.updatedAt=now();S.lib[j]=tplIds(p)}else S.lib.push(tplIds(p));renderChips();persist();toast(t('tplSaved',{n}))},
  add(){const Lv=num(S.item.len),Qv=num(S.item.qty);if(!(Lv>0)){fieldErr('ilen');toast(t('needLen'));return}if(!(Qv>=1)){fieldErr('iqty');toast(t('needQty'));return}
    const it={prof:clone(S.prof),len:num(S.item.len),qty:Math.max(1,num(S.item.qty,1)),color:S.item.color,t:num(S.item.t,.5),note:S.item.note};const mt=matKey(S.item.mat);if(mt)it.mat=mt;const pt=Math.round(num(S.item.parts));if(pt>=2&&pt<=9)it.parts=pt;it.prof.segs=it.prof.segs.map(v=>num(v));it.prof.bends=it.prof.bends.slice(0,it.prof.segs.length-1).map(b=>({a:num(b.a),d:b.d}));
    if(S.order.sample)S.order=newOrder();
    const g=grpById(S.item.g),open=!!g&&g.kind==='open';if(g){it.g=g.id;it.o=Math.max(1,Math.round(num(S.item.o)))||grpNext(g.id);if(open&&SIDES.includes(S.item.side))it.side=S.item.side}const wasEdit=S.editIdx>=0;
    let msg;if(S.editIdx>=0&&S.order.items[S.editIdx]){const old=S.order.items[S.editIdx];it.id=old.id||uid();it.createdAt=old.createdAt||now();it.updatedAt=now();S.order.items[S.editIdx]=it;msg=t('updated',{n:itemLabel(it)||S.editIdx+1});S.editIdx=-1}else{it.id=uid();it.createdAt=now();S.order.items.push(it);msg=itemLabel(it)?t(sameSide(it).length>1?'addedPart':'addedL',{l:itemLabel(it)}):t('added',{n:S.order.items.length})}
    // такая же форма уже есть в заказе — подсказать метку (поставщик гнёт одну форму)
    const same=sameAs(it.prof,it.id);toast(msg+(same?' · '+t('sameHint',{l:same}):''));
    if(g&&!open)S.item.o=grpNext(g.id);if(open&&it.side)S.item.side=SIDES[(SIDES.indexOf(it.side)+1)%SIDES.length];
    S.item.len='';S.item.qty=1;S.item.note='';S.item.parts='';renderItem();renderRead();renderEditor();renderTarget();renderOrder();persist();
    if(wasEdit){closeBs();location.hash='order'}else if(open&&BS.cur==='bsOrder')$('#ilen').focus();else closeBs()},
  pickSide(_,b){S.item.side=b.dataset.s;renderTarget();persist()},
  cancelEdit(){S.editIdx=-1;renderEditor();renderTarget();renderBar()},
  edit(i){const it=S.order.items[i];S.prof=clone(it.prof);S.item={len:it.len,qty:it.qty,mat:it.mat||'',color:it.color,t:it.t,note:it.note||'',g:it.g||'',o:it.o||'',side:it.side||'',parts:it.parts||''};S.editIdx=i;S.hist=[];PS.edge=null;PS.sel=0;renderEditor();renderItem();renderTarget();drawMain();renderRead();location.hash='profile'},
  dup(i){const c=clone(S.order.items[i]);c.id=uid();c.createdAt=now();delete c.updatedAt;S.order.items.splice(i+1,0,c);renderOrder();persist()},
  rm(i){S.order.items.splice(i,1);if(S.editIdx===i)S.editIdx=-1;else if(S.editIdx>i)S.editIdx--;renderOrder();renderEditor();persist()},
  clear(){const b=$('#bClear');if(Date.now()-clearArm>4000){clearArm=Date.now();b.textContent=t('clearSure');clearTimeout(clearT);clearT=setTimeout(()=>{if(document.contains(b))b.textContent=t('clear')},4000);return}
    clearArm=0;closeBs(true);S.order=newOrder();S.editIdx=-1;S.item.g='';S.item.o='';renderTarget();renderOrder();renderEditor();persist()},
  pdfImport(){const b=$('#bPdfIn');if(S.order.items.length&&!S.order.sample&&Date.now()-pdfArm>4000){pdfArm=Date.now();b.textContent=t('pdfReplace');clearTimeout(pdfT);pdfT=setTimeout(()=>{if(document.contains(b))b.textContent=t('pdfOpen')},4000);return}
    pdfArm=0;closeBs(true);$('#pdfFile').click()},
  // «Заказ»: строка позиции, ± шт, «⋯», выбор проёма для копии
  oRow(i){const x=S.order.items[i];OS.open=OS.open===x.id?null:x.id;renderOrder()},
  qStep(i,b){const x=S.order.items[i];x.qty=Math.max(1,Math.round(num(x.qty,1))+num(b.dataset.d));renderOrder();persist()},
  oMore(){openBs('bsMenu',t('more'),oMoreHtml(),'omore')},
  opPick(){openBs('bsMenu',t('copyOpT'),opPickHtml(),'oppick')},
  lsLang(){const i=LANGS.indexOf(S.sheetLang);S.sheetLang=LANGS[(i+1)%LANGS.length];persist();renderSheet()},
  lsHelp(i,b){const h=$('#lsHelp');h.hidden=!h.hidden;b.setAttribute('aria-expanded',String(!h.hidden))},
  lsMore(){openBs('bsMenu',t('more'),`<div class="menu"><button class="btn" data-act="pdf" id="bPdf" data-close="1">${esc(t('dlPdf'))}</button><button class="btn" data-act="png" data-close="1">${esc(t('dlPng'))}</button><button class="btn" data-act="copy" data-close="1">${esc(t('copy'))}</button></div>`,'lsmore')},
  sendPdf(){exportFile('pdf',canShareFiles())},
  pdf(){exportFile('pdf')},png(){exportFile('png')},
  tplExport(){tplExport()},tplImport(){$('#tplFile').click()},
  theme(){S.theme=darkNow()?'light':'dark';applyTheme();persist();skPaint()},
  skClear(){SK.z=20/(S.skGrid||10);SK.o=[0,0];SK.pts=[];SK.prof=null;SK.base=null;SK.v=[];SK.hs=SK.he=SK.ns=SK.ne=0;SK.ed={s:{},a:{}};skBuild()},
  skFree(){skSetMode('free')},skGrid(_,b){skSetGrid(+b.dataset.n)},skZin(){const r=skc.getBoundingClientRect();skView(1.4,r.width/2,r.height/2,0,0)},skZout(){const r=skc.getBoundingClientRect();skView(1/1.4,r.width/2,r.height/2,0,0)},skPanT(){SK.pan=!SK.pan;SK.pin=null;skMode()},skVFit(){skViewFit()},skPts(){skSetMode('pts')},
  skBack(){SK.v.pop();skBuild()},
  // загиб по кругу: нет → ↶ → ↷ → нет
  // загиб: кнопка включает/выключает, «⇅» переворачивает на другую сторону
  // на краю либо загиб 180°, либо подгиб 165° (nekkaus): включение одного выключает другое; «⇅» переворачивает тот, что стоит
  skHemS(){skEdge('s','h')},skHemE(){skEdge('e','h')},skNekS(){skEdge('s','n')},skNekE(){skEdge('e','n')},
  skFlipS(){if(SK.hs||SK.ns){SK.hs*=-1;SK.ns*=-1;skBuild()}},skFlipE(){if(SK.he||SK.ne){SK.he*=-1;SK.ne*=-1;skBuild()}},
  skUse(){if(!SK.prof)return;push();const{_pts,...p}=SK.prof;p.segs=p.segs.map(v=>Math.max(0,num(v)));p.bends=p.bends.map(b=>({a:Math.min(180,Math.max(0,num(b.a,90))),d:b.d}));S.prof=clone(p);S.editIdx=-1;profChanged(true);location.hash='profile';dimFlash()},
  copy(){navigator.clipboard.writeText(orderText()).then(()=>status(t('copied'))).catch(()=>status(t('copyFail')))}
};
document.addEventListener('click',e=>{
  const lb=e.target.closest('.lang button');if(lb){setLang(lb.dataset.lang);return}
  const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const fn=A[b.dataset.act];if(fn){e.preventDefault();if(b.dataset.close)closeBs(true);fn(b.dataset.i!=null?+b.dataset.i:undefined,b)}});
$('#shade').addEventListener('click',()=>closeBs());
function status(m){$('#status').textContent=m}
