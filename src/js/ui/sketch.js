/* Вкладка «Эскиз»: рисование на canvas, режимы «от руки» и «по точкам», загибы, перенос в профиль. */
// pts — линия от руки; v — вершины режима «по точкам»; hs/he — загиб в начале/конце (0, 1 ↶, -1 ↷);
// ed — размеры и углы, которые человек уже поправил (чтобы не терялись при добавлении точек)
const SK={pts:[],draw:false,prof:null,v:[],cur:null,hs:0,he:0,ed:{s:{},a:{}},o:[0,0]};
// сетка «по точкам»: клетка SK_CELL px = S.skGrid мм (0 — без сетки); SK.o — узел сетки (px), от которого считаются мм
const SK_GRIDS=[0,5,10,20,50],SK_CELL=20;
const skG=()=>S.skMode==='pts'&&S.skGrid>0;
const skNode=p=>p.map((v,i)=>SK.o[i]+Math.round((v-SK.o[i])/SK_CELL)*SK_CELL);
const skc=$('#skc');
function skFit(){const r=skc.getBoundingClientRect();if(!r.width)return;const k=devicePixelRatio||1;skc.width=Math.round(r.width*k);skc.height=Math.round(r.height*k);skPaint()}
// цвета темы для canvas: light-dark() canvas не понимает, поэтому берём вычисленный цвет
const skCol=v=>{skc.style.color=`var(${v})`;return getComputedStyle(skc).color};
// загибы на рисунке: короткая линия назад вдоль первой/последней стороны, сбоку по направлению загиба
function skHemDraw(c,P,col){if(!P||P.length<2)return;const L=20,g=7,hook=(M,Q,d)=>{
    // M — конец стороны, Q — соседняя точка той же стороны; в математических координатах (y вверх)
    const mx=M[0],my=-M[1],h=Math.atan2(-Q[1]-my,Q[0]-mx)+Math.PI,nx=-Math.sin(h)*d,ny=Math.cos(h)*d,
      X=[mx+nx*g,my+ny*g],T=[X[0]-Math.cos(h)*L,X[1]-Math.sin(h)*L];
    c.strokeStyle=col;c.lineWidth=3;c.beginPath();c.moveTo(mx,-my);c.quadraticCurveTo(mx+Math.cos(h)*g*.8+nx*g/2,-(my+Math.sin(h)*g*.8+ny*g/2),X[0],-X[1]);c.lineTo(T[0],-T[1]);c.stroke()};
  // начало: идём от загиба к стороне, поэтому направление стороны «назад» и знак поворота обратный
  if(SK.hs)hook(P[0],P[1],-SK.hs);if(SK.he)hook(P[P.length-1],P[P.length-2],SK.he)}
function skPaint(){const c=skc.getContext('2d'),k=devicePixelRatio||1;
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,skc.width,skc.height);c.setTransform(k,0,0,k,0,0);c.lineCap=c.lineJoin='round';
  const line=(P,col,w)=>{if(P.length<2)return;c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(P[0][0],P[0][1]);P.slice(1).forEach(p=>c.lineTo(p[0],p[1]));c.stroke()};
  $('#skw').classList.toggle('g',skG());
  if(skG()){const W=skc.width/k,H=skc.height/k,g1=skCol('--grid2'),g2=skCol('--mute'),ox=SK.o[0],oy=SK.o[1];
    // каждая 5-я линия темнее, чтобы считать клетки
    const gl=(a0,n,hor)=>{for(let a=((a0%SK_CELL)+SK_CELL)%SK_CELL;a<=(hor?H:W);a+=SK_CELL){const m=Math.round((a-a0)/SK_CELL)%5===0;
      c.strokeStyle=m?g2:g1;c.globalAlpha=m?.45:1;c.lineWidth=1;c.beginPath();if(hor){c.moveTo(0,a+.5);c.lineTo(W,a+.5)}else{c.moveTo(a+.5,0);c.lineTo(a+.5,H)}c.stroke()}c.globalAlpha=1};
    gl(ox,0,false);gl(oy,0,true);
    c.font='600 12px "Fira Sans",Arial,sans-serif';c.fillStyle=skCol('--mute');c.fillText(t('skCell',{n:S.skGrid}),8,H-8)}
  if(S.skMode==='pts'){const ink=skCol('--ink'),V=SK.v;line(V,ink,3.5);
    if(SK.cur&&V.length){c.setLineDash([6,5]);line([V[V.length-1],SK.cur],skCol('--paint'),2.5);c.setLineDash([]);
      // подсказка: угол к прошлой стороне (или направление первой)
      const q=V[V.length-1],h=Math.atan2(SK.cur[1]-q[1],SK.cur[0]-q[0]);let txt;
      if(V.length>1){const p0=V[V.length-2];let tt=(h-Math.atan2(q[1]-p0[1],q[0]-p0[0]))/RAD;while(tt>180)tt-=360;while(tt<-180)tt+=360;txt=Math.round(180-Math.abs(tt))+'°'}else txt=((Math.round(-h/RAD)%360+360)%360)+'°';
      if(skG())txt=Math.round(Math.hypot(SK.cur[0]-q[0],SK.cur[1]-q[1])/SK_CELL*S.skGrid)+' '+t('mm')+' · '+txt;
      c.font='600 14px "Fira Sans",Arial,sans-serif';c.fillStyle=ink;const tw=c.measureText(txt).width,tx=SK.cur[0]+10+tw>skc.width/k-4?SK.cur[0]-10-tw:SK.cur[0]+10;c.fillText(txt,tx,Math.max(16,SK.cur[1]-10))}
    skHemDraw(c,V,skCol('--paint'));c.fillStyle=ink;V.forEach(([x,y],i)=>{c.beginPath();c.arc(x,y,i?4:5.5,0,7);c.fill()});$('#skPh').hidden=V.length>0;return}
  line(SK.pts,skCol(SK.prof?'--mute':'--ink'),SK.prof?3:4);
  if(SK.prof)line(SK.prof._pts,skCol('--paint'),3);if(SK.base)skHemDraw(c,SK.base._pts,skCol('--paint'));
  $('#skPh').hidden=SK.pts.length>0}
function skSetMode(m){if(S.skMode!==m){S.skMode=m;persist();A.skClear()}skMode()}
function skMode(){const pts=S.skMode==='pts';$('#skMF').setAttribute('aria-pressed',String(!pts));$('#skMP').setAttribute('aria-pressed',String(pts));
  const gr=$('#skGr');gr.hidden=!pts;if(pts){$('#skGrL').textContent=t('skGrid');
    $('#skGrB').innerHTML=SK_GRIDS.map(n=>`<button data-act="skGrid" data-n="${n}" aria-pressed="${S.skGrid===n}">${n?n:esc(t('skGridOff'))}</button>`).join('')}
  $('#skPh').textContent=t(pts?(skG()?'skHintGrid':'skHintPts'):'skHint');$('#skNote').textContent=t(pts?'skNotePts':'skNote');$('#skBack').hidden=!pts;
  const hv=pts||!!SK.base;$('#skHS').parentNode.hidden=$('#skHE').parentNode.hidden=!hv;
  $('#skHS').setAttribute('aria-pressed',String(!!SK.hs));$('#skHE').setAttribute('aria-pressed',String(!!SK.he));$('#skFS').hidden=!SK.hs;$('#skFE').hidden=!SK.he}
function skSetGrid(n){if(!SK_GRIDS.includes(n)||n===S.skGrid)return;const o=S.skGrid,r=skc.getBoundingClientRect();
  if(SK.v.length&&o&&n){const M=SK.v.map(p=>p.map((v,i)=>(v-SK.o[i])/SK_CELL*o));
    const ax=i=>{const a=M.map(m=>m[i]);return(Math.min(...a)+Math.max(...a))/2};
    SK.o=[0,1].map(i=>Math.round((i?r.height:r.width)/2-ax(i)/n*SK_CELL));SK.v=M.map(m=>m.map((v,i)=>SK.o[i]+v/n*SK_CELL))}
  else if(SK.v.length&&n)SK.v=SK.v.map(skNode);
  S.skGrid=n;persist();skBuild()}
const skShift=dl=>{for(const k of['s','a']){const o=SK.ed[k],n={};for(const i in o)if(+i+dl>=0)n[+i+dl]=o[i];SK.ed[k]=n}};
// привязка: направление от прошлой точки шагом 15°
const skSnap=(q,p)=>{const dx=p[0]-q[0],dy=p[1]-q[1],l=Math.hypot(dx,dy),h=Math.round(Math.atan2(dy,dx)/RAD/15)*15*RAD;return[q[0]+Math.cos(h)*l,q[1]+Math.sin(h)*l]};
// профиль из вершин «по точкам»: углы как нарисованы (шаг 15°), размеры по пропорции
function skFromPts(){const V=SK.v.map(([x,y])=>[x,-y]);if(V.length<2)return null;
  const G=V.slice(1).map((p,i)=>({l:Math.hypot(p[0]-V[i][0],p[1]-V[i][1]),h:Math.atan2(p[1]-V[i][1],p[0]-V[i][0])}));
  // с сеткой: длина в мм по клеткам (до 1 мм), угол как нарисован (до 1°); без сетки — по пропорции, шаг 15°
  const big=Math.max(...G.map(g=>g.l)),segs=[],bends=[],gr=skG(),st=gr?1:15;
  G.forEach((g,i)=>{segs.push(gr?Math.max(1,Math.round(g.l/SK_CELL*S.skGrid)):Math.max(5,Math.round(g.l/big*100/5)*5));if(i<G.length-1){let tt=(G[i+1].h-g.h)/RAD;while(tt>180)tt-=360;while(tt<-180)tt+=360;tt=Math.round(tt/st)*st;bends.push({a:180-Math.abs(tt),d:tt>=0?1:-1})}});
  let rot=Math.round(G[0].h/RAD/st)*st;rot=((rot%360)+360)%360;
  return{key:'',name:'',segs,bends,paint:-1,rot,_pts:SK.v.slice()}}
// загибы добавляются к основе (base) отдельно, чтобы их можно было включать и переворачивать в обоих режимах
// лицевая (окрашенная) сторона — та, что смотрит вверх: сумма длин × «вверх-составляющая» левой нормали
function skUpPaint(b){const g=geom({...b,segs:b.segs.map(v=>num(v)),bends:b.bends});let up=0;g.G.forEach(s=>up+=s.L*Math.cos(s.h));return up>=0?1:-1}
function skHems(b){const p=clone(b);if(SK.hs){p.segs.unshift(10);p.bends.unshift({a:0,d:SK.hs});p.rot=(p.rot+180)%360}if(SK.he){p.segs.push(10);p.bends.push({a:0,d:SK.he})}return p}
function skBuild(){if(S.skMode==='pts')SK.base=skFromPts();if(SK.base)SK.base.paint=skUpPaint(SK.base);SK.prof=SK.base?skHems(SK.base):null;{if(SK.prof){for(const i in SK.ed.s)if(+i<SK.prof.segs.length)SK.prof.segs[+i]=SK.ed.s[i];for(const i in SK.ed.a)if(+i<SK.prof.bends.length)SK.prof.bends[+i].a=SK.ed.a[i]}}
  skMode();skPaint();skShow()}
function skShow(){const p=SK.prof,res=$('#skRes');res.hidden=!p;
  if(!p){$('#skMsg').textContent=SK.pts.length?t('skFail'):'';return}
  $('#skMsg').textContent=t('skFound',{n:p.segs.length});
  $('#skSegs').innerHTML=p.segs.map((L,i)=>{const hem=(i===0&&p.bends[0]&&num(p.bends[0].a)<1)||(i===p.segs.length-1&&p.bends[i-1]&&num(p.bends[i-1].a)<1);
    return`<div class="seg"><span class="lab">${esc(t('side',{i:i+1}))}</span><span class="inp"><input data-sk="${i}" inputmode="decimal" autocomplete="off" value="${esc(L)}" aria-label="${esc(t('side',{i:i+1}))}, ${esc(t('mm'))}"><span>${esc(t('mm'))}</span></span>${hem?`<span class="hint">${esc(t('hem'))}</span>`:'<span></span>'}</div>`+
      // угол после стороны: можно поправить (0 = загиб 180°)
      (i<p.segs.length-1?`<div class="bend"><span class="lab">${esc(t('bend',{i:i+1,j:i+2}))}</span><span class="inp"><input data-ska="${i}" inputmode="decimal" list="angs" autocomplete="off" value="${esc(p.bends[i].a)}" aria-label="${esc(t('angleAria',{i:i+1,j:i+2}))}"><span>°</span></span><span></span></div>`:'')}).join('');
  skPrev()}
function skPrev(){const f=$('#skPrev'),W=f.clientWidth,H=f.clientHeight;if(!SK.prof||!W)return;f.innerHTML=svgProfile(SK.prof,W,H,{...pageSvg,fs:13})}
const skXY=e=>{const r=skc.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
// «по точкам»: первое касание — начало; дальше нажал (или протянул) и отпустил — новая вершина, линия ровная
skc.addEventListener('pointerdown',e=>{e.preventDefault();skc.setPointerCapture(e.pointerId);SK.draw=true;
  if(S.skMode==='pts'){const p=skG()?skNode(skXY(e)):skXY(e);if(!SK.v.length){SK.v.push(p);SK.cur=null;skBuild();SK.first=true}else{SK.first=false;SK.cur=skG()?p:skSnap(SK.v[SK.v.length-1],p);skPaint()}return}
  SK.prof=null;SK.base=null;SK.ed={s:{},a:{}};SK.pts=[skXY(e)];skPaint();$('#skRes').hidden=true;$('#skMsg').textContent=''});
skc.addEventListener('pointermove',e=>{if(!SK.draw)return;const p=skXY(e);
  if(S.skMode==='pts'){if(SK.v.length&&!(SK.first&&Math.hypot(p[0]-SK.v[0][0],p[1]-SK.v[0][1])<8)){SK.cur=skG()?skNode(p):skSnap(SK.v[SK.v.length-1],p);skPaint()}return}
  const q=SK.pts[SK.pts.length-1];if(Math.hypot(p[0]-q[0],p[1]-q[1])>=2){SK.pts.push(p);skPaint()}});
const skEnd=()=>{if(!SK.draw)return;SK.draw=false;
  if(S.skMode==='pts'){const q=SK.v[SK.v.length-1],c=SK.cur;SK.cur=null;if(c&&Math.hypot(c[0]-q[0],c[1]-q[1])>=(skG()?1:8))SK.v.push(c);skBuild();return}
  // от руки: распознанные загибы отделяем от основы, дальше ими управляют кнопки
  const r=sketchRecognize(SK.pts);SK.ed={s:{},a:{}};SK.hs=SK.he=0;
  if(r){SK.hs=r._hs;SK.he=r._he;if(r._hs){r.segs.shift();r.bends.shift();r.rot=(r.rot+180)%360}if(r._he){r.segs.pop();r.bends.pop()}}
  SK.base=r;skBuild()};
skc.addEventListener('pointerup',skEnd);skc.addEventListener('pointercancel',skEnd);
$('#skSegs').addEventListener('input',e=>{if(!SK.prof)return;const i=e.target.dataset.sk,j=e.target.dataset.ska;
  if(i!=null){SK.prof.segs[+i]=e.target.value;SK.ed.s[i]=e.target.value}else if(j!=null){SK.prof.bends[+j].a=e.target.value;SK.ed.a[j]=e.target.value}else return;skPrev()});
new ResizeObserver(()=>{if(!$('#v-draw').hidden)skFit()}).observe(skc);
