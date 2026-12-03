/* Вкладка «Профиль»: чертёж, стороны и гибы, габаритные размеры, шаблоны, поля позиции и листа. */
const fig=$('#fig');
function drawMain(){const lb=$('[data-act=level]');if(lb)lb.classList.toggle('warn',needLevel(S.prof));const W=fig.clientWidth,H=fig.clientHeight;if(!W||!H)return;const d=S.prof.dims&&S.prof.dims[S.dhl];fig.classList.toggle('pick',!!S.dpick);figOut={};
  fig.innerHTML=svgProfile(S.prof,W,H,{...pageSvg,fs:W<520?13:15,hl:S.hl,dhl:S.dhl,pnum:S.dpick?true:d?[d.a,d.b]:false,psel:S.dpick,out:figOut});dimVals()}
let figOut={};
const figRO=new ResizeObserver(drawMain);figRO.observe(fig);
function renderRead(){
  const b=blank(S.prof),W=shW(),Lg=shL(),L=num(S.item.len),q=Math.max(1,num(S.item.qty,1)),m2=b*L/1e6,n=b>0?Math.max(Math.floor(W/b),Math.floor(Lg/b)):0,per=perSheet(b,L);
  $('#rBlank').textContent=fmtD(b);$('#rCoil').textContent=t('fromSheet',{w:W,l:Lg});
  const st=$('#rStrips'),wt=$('#rWaste');
  if(!(b>0)){st.className='';st.textContent='—';wt.textContent=''}
  else if(b>Math.max(W,Lg)){st.className='warn';st.textContent=t('wider');wt.textContent=''}
  else if(!(L>0)){st.className='';st.textContent=strips(Math.floor(W/b)||n,S.lang);wt.textContent=t('stripsHint')}
  else if(L>Math.max(W,Lg)||num(S.item.parts)>=2&&splitLen(L,S.item.parts).n>1){const sp=splitLen(L,S.item.parts);if(!sp){st.className='warn';st.textContent=t('tooLong');wt.textContent=''}
    else{const pp=perSheet(b,sp.pl);st.className='';st.textContent=t('splitV',{n:sp.n,l:mmL(sp.pl)});wt.textContent=t('jointV',{o:mmL(sp.ov)})+' · '+t('sheetsFor',{q:fmt(q*sp.n),s:pp>0?sheetsWord(Math.ceil(q*sp.n/pp),S.lang):'—'})}}
  else{st.className='';st.textContent=t('perSheetV',{n:per});wt.textContent=t('sheetsFor',{q:fmt(q),s:sheetsWord(Math.ceil(q/per),S.lang)})}
  $('#rMarks').textContent=marksText(S.prof,t('hem'),S.lang);
  $('#rPiece').textContent=L>0?`${fmt(m2,2)} ${t('m2')} · ${fmt(m2*num(S.item.t,.5)*7.85,1)} ${t('kg')}`:'—';
}
function renderChips(){
  $('#chips').innerHTML=PRESETS.map((p,i)=>`<button class="chip" data-act="preset" data-i="${i}">${esc(NAMES[p.key][S.lang])}</button>`).join('')+
    S.lib.map((p,i)=>{const n=pname(p)||t('untitled');return`<span class="chip own"><button class="cb" data-act="lib" data-i="${i}">${esc(n)}</button><button class="cb del" data-act="libDel" data-i="${i}" aria-label="${esc(t('delTpl',{n}))}">×</button></span>`}).join('');
}
function renderEditor(){
  fixProf(S.prof);const p=S.prof,n=p.segs.length,pn=$('#pname');
  if(document.activeElement!==pn)pn.value=p.name||'';pn.placeholder=(NAMES[p.key]&&NAMES[p.key][S.lang])||'';
  $('#segs').innerHTML=p.segs.map((L,i)=>{
    let h=`<div class="seg${S.hl===i?' on':''}"><span class="lab">${esc(t('side',{i:i+1}))}</span><span class="inp"><input id="L${i}" data-k="L" data-i="${i}" inputmode="decimal" autocomplete="off" value="${esc(L)}" aria-label="${esc(t('side',{i:i+1}))}, ${esc(t('mm'))}"><span>${esc(t('mm'))}</span></span>${n>1?`<button class="x" data-act="del" data-i="${i}" aria-label="${esc(t('delSide',{i:i+1}))}">×</button>`:'<span></span>'}</div>`;
    if(i<n-1){const b=p.bends[i];h+=`<div class="bend"><span class="lab">${esc(t('bend',{i:i+1,j:i+2}))}</span><span class="inp"><input id="A${i}" data-k="A" data-i="${i}" inputmode="decimal" list="angs" autocomplete="off" value="${esc(b.a)}" aria-label="${esc(t('angleAria',{i:i+1,j:i+2}))}"><span>°</span></span><button class="btn sm dir" data-act="dir" data-i="${i}">${esc(b.d>0?t('left'):t('right'))}</button><span class="tag" id="tg${i}"${num(b.a)<1?'':' hidden'}>${esc(t('hemTag'))}</span></div>`}
    return h}).join('');
  $('#bUndo').disabled=!S.hist.length;renderDims();
  const e=S.editIdx>=0;$('#editing').hidden=!e;$('#eTxt').textContent=e?t('editing',{n:S.editIdx+1}):'';$('#bAdd').textContent=e?t('saveItem',{n:S.editIdx+1}):t('add');
}
function renderItem(){const it=S.item;$('#shW').value=S.sheet.w;$('#shL').value=S.sheet.l;$('#shOv').value=shOv();$('#ilen').value=it.len;$('#iqty').value=it.qty;$('#icol').value=it.color;if(document.activeElement!==$('#imat'))$('#imat').value=matName(it.mat);$('#ithk').value=String(num(it.t,.5));$('#inote').value=it.note||'';$('#iparts').value=String(num(it.parts)>=2?num(it.parts):'')}
/* габаритные размеры в редакторе */
const DSYM={h:'↔',v:'↕',d:'↗'},DKEY={h:'dimH',v:'dimV',d:'dimD'};
const dimShow=d=>String(Math.round(dimVal(S.prof,d)*10)/10);
function renderDims(){const ds=S.prof.dims||[];
  $('#dims').innerHTML=ds.map((d,i)=>{let op=`<option value="">${esc(t('dimAuto'))}</option>`;for(let j=d.a;j<d.b;j++)op+=`<option value="s${j}"${d.s===j?' selected':''}>${esc(t('side',{i:j+1}))}</option>`;
    for(let k=Math.max(0,d.a-1);k<=d.b-2;k++)op+=`<option value="k${k}"${d.k===k?' selected':''}>${esc(t('bend',{i:k+1,j:k+2}))}</option>`;
    const pr=dimPair(S.prof,d);
    return`<div class="dim${S.dhl===i?' on':''}"><div class="dh"><span class="lab">${esc(t('dimRow',{n:i+1,a:d.a+1,b:d.b+1}))}</span><button class="x" data-act="dimDel" data-i="${i}" aria-label="${esc(t('dimDel',{n:i+1}))}">×</button></div><div class="db"><span class="dax" role="group">${DAX.map(a=>`<button data-act="dimAx" data-i="${i}" data-ax="${a}" aria-pressed="${d.ax===a}" title="${esc(t(DKEY[a]))}" aria-label="${esc(t(DKEY[a]))}">${DSYM[a]}</button>`).join('')}</span><span class="inp"><input data-dv="${i}" inputmode="decimal" autocomplete="off" value="${esc(dimShow(d))}" aria-label="${esc(t('dimVal',{n:i+1}))}"><span>${esc(t('mm'))}</span></span>${pr?`<span class="hint">${esc(t('dimPairTag'))}</span>`:`<label class="inp"><span>${esc(t('dimSide'))}</span><select data-ds="${i}">${op}</select></label>`}</div></div>`}).join('');
  const b=$('#bDim');b.setAttribute('aria-pressed',String(!!S.dpick));b.textContent=S.dpick?t('cancel'):t('addDim');
  const m=$('#dimMsg');m.className=S.dpick?'status':'hint';m.textContent=S.dpick?t(S.dpick.length?'dimPick2':'dimPick1'):ds.length?t('dimNote'):''}
// числа размеров обновляются при любой правке сторон и углов (кроме поля, в котором сейчас пишут)
function dimVals(){document.querySelectorAll('#dims input[data-dv]').forEach(el=>{const d=S.prof.dims&&S.prof.dims[+el.dataset.dv];if(d&&document.activeElement!==el)el.value=dimShow(d)})}
let dsnap=null;
$('#dims').addEventListener('focusin',e=>{const i=e.target.dataset.dv;if(i==null)return;S.dhl=+i;document.querySelectorAll('.dim').forEach((r,k)=>r.classList.toggle('on',k===S.dhl));drawMain()});
$('#dims').addEventListener('focusout',e=>{if(e.target.dataset.dv==null)return;S.dhl=-1;document.querySelectorAll('.dim').forEach(r=>r.classList.remove('on'));drawMain()});
$('#dims').addEventListener('change',e=>{const tg=e.target,p=S.prof;
  if(tg.dataset.ds!=null){const d=p.dims[+tg.dataset.ds];push();delete d.s;delete d.k;if(tg.value[0]==='s')d.s=+tg.value.slice(1);else if(tg.value[0]==='k')d.k=+tg.value.slice(1);$('#bUndo').disabled=false;persist();return}
  if(tg.dataset.dv==null)return;const d=p.dims[+tg.dataset.dv],T=num(tg.value,-1);
  if(Math.abs(T-dimVal(p,d))<.05){tg.value=dimShow(d);return}
  const r=dimSolve(p,d,T);if(!r){toast(t('dimFail',{v:fmtD(T)}));tg.value=dimShow(d);return}
  push();const msg=[];if(r.k!=null){if(r.k<0){p.rot=r.A;msg.push(t('dimSetR',{v:fmtD(r.A)}))}else{p.bends[r.k].a=r.A;msg.push(t('dimSetA',{i:r.k+1,j:r.k+2,v:fmtD(r.A)}))}}
  if(r.j!=null){p.segs[r.j]=r.L;msg.unshift(t('dimSet',{i:r.j+1,v:fmtD(r.L)}))}toast(msg.join(' · '));profChanged(true)});
// выбор точек касанием чертежа
fig.addEventListener('click',e=>{if(!S.dpick||!figOut.V)return;const r=fig.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let k=-1,best=36;figOut.V.forEach((V,i)=>{const dd=Math.hypot(V[0]-x,V[1]-y);if(dd<best){best=dd;k=i}});
  if(k<0||S.dpick.includes(k))return;S.dpick.push(k);
  if(S.dpick.length<2){renderDims();drawMain();return}
  const[a,b]=S.dpick,V=figOut.V,ax=Math.abs(V[b][0]-V[a][0])>=Math.abs(V[b][1]-V[a][1])?'h':'v';
  push();const p=S.prof;p.dims=(p.dims||[]).concat({a:Math.min(a,b),b:Math.max(a,b),ax});fixDims(p);S.dpick=null;profChanged(true)});
// после переноса из эскиза: подсветить «+ Размер» на несколько секунд, чтобы было видно, где ставить размеры
let flashT=0;function dimFlash(){const b=$('#bDim');b.classList.add('flash');clearTimeout(flashT);flashT=setTimeout(()=>b.classList.remove('flash'),6000);toast(t('skDimToast'))}
function push(){S.hist.push(JSON.stringify(S.prof));if(S.hist.length>60)S.hist.shift()}
function profChanged(full){if(full)renderEditor();edgeBtns();drawMain();renderRead();persist()}
let snap=null;
$('#segs').addEventListener('focusin',e=>{const tg=e.target;if(!tg.dataset.k)return;snap=JSON.stringify(S.prof);S.hl=tg.dataset.k==='L'?+tg.dataset.i:-1;document.querySelectorAll('.seg').forEach((r,i)=>r.classList.toggle('on',i===S.hl));drawMain()});
$('#segs').addEventListener('focusout',e=>{if(!e.target.dataset.k)return;S.hl=-1;document.querySelectorAll('.seg').forEach(r=>r.classList.remove('on'));drawMain()});
$('#segs').addEventListener('input',e=>{const tg=e.target,i=+tg.dataset.i;if(tg.dataset.k==='L')S.prof.segs[i]=tg.value;else if(tg.dataset.k==='A'){S.prof.bends[i].a=tg.value;const tag=$('#tg'+i);if(tag)tag.hidden=!(num(tg.value,90)<1)}profChanged(false)});
$('#segs').addEventListener('change',e=>{const tg=e.target,i=+tg.dataset.i;if(tg.dataset.k==='L')S.prof.segs[i]=num(tg.value);else if(tg.dataset.k==='A'){const a=Math.min(180,Math.max(0,num(tg.value,90)));S.prof.bends[i].a=a;tg.value=a}if(snap&&snap!==JSON.stringify(S.prof)){S.hist.push(snap);$('#bUndo').disabled=false}snap=JSON.stringify(S.prof);drawMain();renderRead();persist()});
$('#pname').addEventListener('input',e=>{S.prof.name=e.target.value;persist()});
const itemKeys={ilen:'len',iqty:'qty',icol:'color',ithk:'t',inote:'note',iparts:'parts'};
for(const id in itemKeys)$('#'+id).addEventListener('input',e=>{S.item[itemKeys[id]]=e.target.value;e.target.closest('label').classList.remove('err');renderRead();persist()});
$('#imat').addEventListener('input',e=>{S.item.mat=matKey(e.target.value);persist()});
$('#imat').addEventListener('change',e=>{e.target.value=matName(S.item.mat)});
for(const[id,k]of[['shW','w'],['shL','l']])$('#'+id).addEventListener('input',e=>{const v=num(e.target.value);if(v>0){S.sheet[k]=v;renderRead();renderTotals();persist()}});
$('#shOv').addEventListener('input',e=>{const v=num(e.target.value,-1);if(e.target.value.trim()!==''&&v>=0&&v<=1000){S.sheet.ov=v;renderRead();renderOrder();persist()}});
