/* Действия A.* по data-act (один обработчик кликов), сообщения toast / status. */
function fieldErr(id){const el=$('#'+id);el.closest('label').classList.add('err');el.focus();el.scrollIntoView({block:'center',behavior:'smooth'})}
let toastT=0;function toast(m){const el=$('#toast');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true;toastT=setTimeout(()=>el.textContent='',400)},2600)}
let clearArm=0,clearT=0,pdfArm=0,pdfT=0;
const emptyHead=()=>({site:'',client:'',contact:'',phone:'',date:'',note:''});
const newOrder=()=>({id:uid(),createdAt:now(),head:emptyHead(),groups:[],items:[]});
// что уже стоит на крайней стороне i (0 — начало, последняя — конец): 'hem' загиб 180°, 'nek' подгиб 165° (полоса ≤ 20 мм)
function edgeKind(p,i){const b=p.segs.length>1?p.bends[i===0?0:i-1]:null;if(!b)return'';if(num(b.a)<1)return'hem';if(num(b.a)===165&&num(p.segs[i])<=20)return'nek';return''}
// почему нельзя поставить загиб / подгиб на край (ключ сообщения) или '' — можно; второй раз на тот же край не ставится
function edgeWhy(p,i,kind){const e=edgeKind(p,i);if(e==='hem')return'edgeHem';if(e==='nek')return'edgeNek';if(kind==='nek'&&!(num(p.segs[i])>20))return'nekShort';return''}
function edgeOk(p,i,kind){const w=edgeWhy(p,i,kind);if(w)toast(t(w));return!w}
// кнопки загиба/подгиба бледнеют, если на этот край ставить нельзя (нажатие покажет почему)
function edgeBtns(){const p=S.prof,n=p.segs.length-1;for(const[a,i,k]of[['hemStart',0,'hem'],['hemEnd',n,'hem'],['nekStart',0,'nek'],['nekEnd',n,'nek']]){const b=document.querySelector(`[data-act=${a}]`);if(b)b.classList.toggle('dim',!!edgeWhy(p,i,k))}}
const A={
  addSide(){push();const p=S.prof,last=p.bends[p.segs.length-2];p.bends.splice(p.segs.length-1,0,{a:90,d:last?last.d:1});p.segs.push(50);profChanged(true)},
  // загиб ложится на изнанку (d = −paint); в начале вид поворачивается на 180°, чтобы профиль остался на месте
  hemStart(){const p=S.prof;if(!edgeOk(p,0,'hem'))return;push();p.segs.unshift(10);p.bends.unshift({a:0,d:-p.paint});p.rot=((p.rot||0)+180)%360;dimShift(p,k=>k+1);profChanged(true)},
  hemEnd(){const p=S.prof;if(!edgeOk(p,p.segs.length-1,'hem'))return;push();p.bends.splice(p.segs.length-1,0,{a:0,d:-p.paint});p.segs.push(10);profChanged(true)},
  // nekkaus: подгиб края 10 мм на 165°, берётся из крайней стороны (развёртка та же); ложится на изнанку, как загиб
  nekStart(){const p=S.prof;if(!edgeOk(p,0,'nek'))return;push();const d=-p.paint;p.segs[0]=num(p.segs[0])-10;p.segs.unshift(10);p.bends.unshift({a:165,d});p.rot=(((p.rot||0)-15*d)%360+360)%360;dimShift(p,k=>k+1);profChanged(true)},
  nekEnd(){const p=S.prof,n=p.segs.length-1;if(!edgeOk(p,n,'nek'))return;push();p.segs[n]=num(p.segs[n])-10;p.bends.splice(n,0,{a:165,d:-p.paint});p.segs.push(10);profChanged(true)},
  del(i){push();const p=S.prof;p.segs.splice(i,1);p.bends.splice(Math.min(i,p.bends.length-1),1);p.bends.length=Math.max(0,p.segs.length-1);dimShift(p,(k,ty)=>ty>=2?(k===i?null:k>i?k-1:k):(k>i?k-1:k));profChanged(true)},
  dir(i){push();S.prof.bends[i].d*=-1;profChanged(true)},
  mirror(){push();S.prof.bends.forEach(b=>b.d*=-1);S.prof.paint*=-1;S.prof.rot=(540-(S.prof.rot||0))%360;profChanged(true)},
  rot(){push();S.prof.rot=((S.prof.rot||0)+45)%360;profChanged(false)},
  level(){push();S.prof.rot=levelRot(S.prof);profChanged(false)},
  paint(){push();S.prof.paint*=-1;profChanged(false)},
  dimAdd(){S.dpick=S.dpick?null:[];renderDims();drawMain()},
  dimAx(i,b){push();S.prof.dims[i].ax=b.dataset.ax;profChanged(true)},
  dimDel(i){push();S.prof.dims.splice(i,1);fixDims(S.prof);S.dhl=-1;profChanged(true)},
  undo(){const s=S.hist.pop();if(s){S.prof=JSON.parse(s);profChanged(true)}},
  newp(){push();S.prof={key:'',name:'',segs:[50,50],bends:[{a:90,d:1}],paint:1,rot:0};S.editIdx=-1;profChanged(true);$('#L0').focus()},
  preset(i){push();S.prof=preset(i);$('#tplBox').open=false;profChanged(true)},
  lib(i){push();S.prof=clone(S.lib[i]);$('#tplBox').open=false;profChanged(true)},
  libDel(i){S.lib.splice(i,1);renderChips();persist()},
  saveLib(){const p=clone(S.prof);delete p.id;if(!pname(p))p.name=t('myProfile');const n=pname(p),j=S.lib.findIndex(x=>pname(x)===n);if(j>=0){p.id=S.lib[j].id;p.createdAt=S.lib[j].createdAt;p.updatedAt=now();S.lib[j]=tplIds(p)}else S.lib.push(tplIds(p));renderChips();persist();toast(t('tplSaved',{n}))},
  add(){const Lv=num(S.item.len),Qv=num(S.item.qty);if(!(Lv>0)){fieldErr('ilen');toast(t('needLen'));return}if(!(Qv>=1)){fieldErr('iqty');toast(t('needQty'));return}
    const it={prof:clone(S.prof),len:num(S.item.len),qty:Math.max(1,num(S.item.qty,1)),color:S.item.color,t:num(S.item.t,.5),note:S.item.note};const mt=matKey(S.item.mat);if(mt)it.mat=mt;const pt=Math.round(num(S.item.parts));if(pt>=2&&pt<=9)it.parts=pt;it.prof.segs=it.prof.segs.map(v=>num(v));it.prof.bends=it.prof.bends.slice(0,it.prof.segs.length-1).map(b=>({a:num(b.a),d:b.d}));
    if(S.order.sample)S.order=newOrder();
    const g=grpById(S.item.g);if(g){it.g=g.id;it.o=Math.max(1,Math.round(num(S.item.o)))||grpNext(g.id);if(g.kind==='open'&&SIDES.includes(S.item.side))it.side=S.item.side}delete S.item.side;
    let msg;if(S.editIdx>=0&&S.order.items[S.editIdx]){const old=S.order.items[S.editIdx];it.id=old.id||uid();it.createdAt=old.createdAt||now();it.updatedAt=now();S.order.items[S.editIdx]=it;msg=t('updated',{n:itemLabel(it)||S.editIdx+1});S.editIdx=-1}else{it.id=uid();it.createdAt=now();S.order.items.push(it);msg=itemLabel(it)?t(sameSide(it).length>1?'addedPart':'addedL',{l:itemLabel(it)}):t('added',{n:S.order.items.length})}
    // такая же форма уже есть в заказе — подсказать метку (поставщик гнёт одну форму)
    const same=sameAs(it.prof,it.id);toast(msg+(same?' · '+t('sameHint',{l:same}):''));
    if(g&&g.kind!=='open')S.item.o=grpNext(g.id);
    S.item.len='';S.item.qty=1;S.item.note='';S.item.parts='';renderItem();renderRead();renderEditor();renderTarget();renderOrder();persist()},
  cancelEdit(){S.editIdx=-1;renderEditor();renderTarget()},
  edit(i){const it=S.order.items[i];S.prof=clone(it.prof);S.item={len:it.len,qty:it.qty,mat:it.mat||'',color:it.color,t:it.t,note:it.note||'',g:it.g||'',o:it.o||'',parts:it.parts||''};S.editIdx=i;S.hist=[];renderEditor();renderItem();renderTarget();drawMain();renderRead();location.hash='profile'},
  dup(i){const c=clone(S.order.items[i]);c.id=uid();c.createdAt=now();delete c.updatedAt;S.order.items.splice(i+1,0,c);renderOrder();persist()},
  rm(i){S.order.items.splice(i,1);if(S.editIdx===i)S.editIdx=-1;else if(S.editIdx>i)S.editIdx--;renderOrder();renderEditor();persist()},
  clear(){const b=$('#bClear');if(Date.now()-clearArm>4000){clearArm=Date.now();b.textContent=t('clearSure');clearTimeout(clearT);clearT=setTimeout(()=>b.textContent=t('clear'),4000);return}
    clearArm=0;S.order=newOrder();S.editIdx=-1;S.item.g='';S.item.o='';renderTarget();b.textContent=t('clear');renderOrder();renderEditor();persist()},
  pdfImport(){const b=$('#bPdfIn');if(S.order.items.length&&!S.order.sample&&Date.now()-pdfArm>4000){pdfArm=Date.now();b.textContent=t('pdfReplace');clearTimeout(pdfT);pdfT=setTimeout(()=>b.textContent=t('pdfOpen'),4000);return}
    pdfArm=0;b.textContent=t('pdfOpen');$('#pdfFile').click()},
  pdf(){exportFile('pdf')},png(){exportFile('png')},sharePdf(){exportFile('pdf',true)},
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
  const b=e.target.closest('[data-act]');if(!b)return;const fn=A[b.dataset.act];if(fn){e.preventDefault();fn(b.dataset.i!=null?+b.dataset.i:undefined,b)}});
function status(m){$('#status').textContent=m}
