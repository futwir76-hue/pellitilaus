/* Вкладка «Эскиз»: рисование на canvas, режимы «от руки» и «по точкам», загибы, перенос в профиль. */
// pts — линия от руки; v — вершины режима «по точкам»; hs/he — загиб в начале/конце (0, 1 ↶, -1 ↷);
// ed — размеры и углы, которые человек уже поправил (чтобы не терялись при добавлении точек)
const SK={pts:[],draw:false,prof:null,v:[],cur:null,hs:0,he:0,ns:0,ne:0,ed:{s:{},a:{}},o:[0,0],z:2,pan:false,tp:new Map(),pin:null};
// сетка «по точкам»: S.skGrid — мм в клетке (0 — без сетки). Вид: SK.z — px на 1 мм, SK.o — экранная точка 0 мм.
// Клетка на экране = SK.z × шаг. Двигать и масштабировать вид — отдельно от шага (пальцы, колесо, кнопки)
const SK_GRIDS=[0,5,10,20,50],SK_CMIN=8,SK_CMAX=160;
const skCell=()=>SK.z*(S.skGrid||10);
// вид: масштаб f вокруг (cx, cy) и сдвиг (dx, dy); вершины в мм при этом не меняются
function skView(f,cx,cy,dx,dy){const c=skCell();f=Math.min(SK_CMAX,Math.max(SK_CMIN,c*f))/c;
  const m=p=>[cx+(p[0]-cx)*f+dx,cy+(p[1]-cy)*f+dy];SK.v=SK.v.map(m);if(SK.cur)SK.cur=m(SK.cur);SK.o=m(SK.o);SK.z*=f;skPaint()}
// весь рисунок в холст (с полями)
function skViewFit(){const r=skc.getBoundingClientRect(),V=SK.v;if(!V.length||!r.width)return;
  const xs=V.map(p=>p[0]),ys=V.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),cx=(x0+x1)/2,cy=(y0+y1)/2;
  const f=V.length>1?Math.min((r.width-80)/Math.max(1,x1-x0),(r.height-80)/Math.max(1,y1-y0)):1;skView(f,cx,cy,r.width/2-cx,r.height/2-cy)}
const skG=()=>S.skMode==='pts'&&S.skGrid>0;
const skNode=p=>{const c=skCell();return p.map((v,i)=>SK.o[i]+Math.round((v-SK.o[i])/c)*c)};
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
  // подгиб 165°: как загиб (сбоку от стороны), но угол острый и полоса не параллельна, а расходится со стороной на 15°
  const nek=(M,Q,d)=>{const mx=M[0],my=-M[1],h=Math.atan2(-Q[1]-my,Q[0]-mx)+Math.PI,nx=-Math.sin(h)*d,ny=Math.cos(h)*d,
      f=h+Math.PI-d*Math.PI/12,X=[mx+Math.cos(h)*3+nx*6,my+Math.sin(h)*3+ny*6],K=24;
    c.strokeStyle=col;c.lineWidth=3;c.lineJoin='miter';c.beginPath();c.moveTo(mx,-my);c.lineTo(X[0],-X[1]);
    c.lineTo(X[0]+Math.cos(f)*K,-(X[1]+Math.sin(f)*K));c.stroke();c.lineJoin='round'};
  if(SK.hs)hook(P[0],P[1],-SK.hs);if(SK.he)hook(P[P.length-1],P[P.length-2],SK.he);
  if(SK.ns)nek(P[0],P[1],-SK.ns);if(SK.ne)nek(P[P.length-1],P[P.length-2],SK.ne)}
function skPaint(){const c=skc.getContext('2d'),k=devicePixelRatio||1;
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,skc.width,skc.height);c.setTransform(k,0,0,k,0,0);c.lineCap=c.lineJoin='round';
  const line=(P,col,w)=>{if(P.length<2)return;c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(P[0][0],P[0][1]);P.slice(1).forEach(p=>c.lineTo(p[0],p[1]));c.stroke()};
  $('#skw').classList.toggle('g',skG());
  if(skG()){const W=skc.width/k,H=skc.height/k,g1=skCol('--grid2'),g2=skCol('--mute'),ox=SK.o[0],oy=SK.o[1],C=skCell();
    // каждая 5-я линия темнее, чтобы считать клетки
    const gl=(a0,n,hor)=>{for(let a=((a0%C)+C)%C;a<=(hor?H:W);a+=C){const m=Math.round((a-a0)/C)%5===0;if(!m&&C<12)continue;
      c.strokeStyle=m?g2:g1;c.globalAlpha=m?.45:1;c.lineWidth=1;c.beginPath();if(hor){c.moveTo(0,a+.5);c.lineTo(W,a+.5)}else{c.moveTo(a+.5,0);c.lineTo(a+.5,H)}c.stroke()}c.globalAlpha=1};
    gl(ox,0,false);gl(oy,0,true);
    c.font='600 12px "Fira Sans",Arial,sans-serif';c.fillStyle=skCol('--mute');c.fillText(t('skCell',{n:S.skGrid}),8,H-8)}
  if(S.skMode==='pts'){const ink=skCol('--ink'),V=SK.v;line(V,ink,3.5);
    if(SK.cur&&V.length){c.setLineDash([6,5]);line([V[V.length-1],SK.cur],skCol('--paint'),2.5);c.setLineDash([]);
      // подсказка: угол к прошлой стороне (или направление первой)
      const q=V[V.length-1],h=Math.atan2(SK.cur[1]-q[1],SK.cur[0]-q[0]);let txt;
      if(V.length>1){const p0=V[V.length-2];let tt=(h-Math.atan2(q[1]-p0[1],q[0]-p0[0]))/RAD;while(tt>180)tt-=360;while(tt<-180)tt+=360;txt=Math.round(180-Math.abs(tt))+'°'}else txt=((Math.round(-h/RAD)%360+360)%360)+'°';
      if(skG())txt=Math.round(Math.hypot(SK.cur[0]-q[0],SK.cur[1]-q[1])/SK.z)+' '+t('mm')+' · '+txt;
      // плашка в углу поля (не под пальцем): слева сверху, а если палец там — справа сверху
      c.font='700 18px "Fira Sans",Arial,sans-serif';const W=skc.width/k,tw=c.measureText(txt).width,bw=tw+28,bh=40,m=10;
      let bx=m;if(SK.cur[0]<bx+bw+50&&SK.cur[1]<m+bh+50)bx=W-m-bw;
      c.beginPath();c.moveTo(bx+10,m);c.arcTo(bx+bw,m,bx+bw,m+bh,10);c.arcTo(bx+bw,m+bh,bx,m+bh,10);c.arcTo(bx,m+bh,bx,m,10);c.arcTo(bx,m,bx+bw,m,10);c.closePath();
      c.fillStyle=skCol('--soft');c.fill();c.strokeStyle=skCol('--paint');c.lineWidth=2;c.stroke();
      c.fillStyle=ink;c.textBaseline='middle';c.fillText(txt,bx+14,m+bh/2+1);c.textBaseline='alphabetic'}
    skHemDraw(c,V,skCol('--paint'));c.fillStyle=ink;V.forEach(([x,y],i)=>{c.beginPath();c.arc(x,y,i?4:5.5,0,7);c.fill()});$('#skPh').hidden=V.length>0;return}
  line(SK.pts,skCol(SK.prof?'--mute':'--ink'),SK.prof?3:4);
  if(SK.prof)line(SK.prof._pts,skCol('--paint'),3);if(SK.base)skHemDraw(c,SK.base._pts,skCol('--paint'));
  $('#skPh').hidden=SK.pts.length>0}
function skSetMode(m){if(S.skMode!==m){S.skMode=m;persist();A.skClear()}skMode()}
function skMode(){const pts=S.skMode==='pts';$('#skMF').setAttribute('aria-pressed',String(!pts));$('#skMP').setAttribute('aria-pressed',String(pts));
  const gr=$('#skGr');gr.hidden=!pts;if(pts){$('#skGrL').textContent=t('skGrid');
    $('#skGrB').innerHTML=SK_GRIDS.map(n=>`<button data-act="skGrid" data-n="${n}" aria-pressed="${S.skGrid===n}">${n?n:esc(t('skGridOff'))}</button>`).join('')}
  $('#skPh').textContent=t(pts?(skG()?'skHintGrid':'skHintPts'):'skHint');$('#skNote').textContent=t(pts?'skNotePts':'skNote');$('#skBack').hidden=!pts;$('#skVw').hidden=!pts;$('#skPan').setAttribute('aria-pressed',String(SK.pan));skc.classList.toggle('pan',pts&&SK.pan);
  const hv=pts||!!SK.base;$('#skHS').parentNode.hidden=$('#skHE').parentNode.hidden=!hv;
  for(const[id,v]of[['skHS',SK.hs],['skHE',SK.he],['skNS',SK.ns],['skNE',SK.ne]])$('#'+id).setAttribute('aria-pressed',String(!!v));$('#skFS').hidden=!(SK.hs||SK.ns);$('#skFE').hidden=!(SK.he||SK.ne)}
function skSetGrid(n){if(!SK_GRIDS.includes(n)||n===S.skGrid)return;const o=S.skGrid;S.skGrid=n;persist();
  // пустой холст — клетка 20 px; с рисунком масштаб тот же (рисунок стоит на месте), только если клетка не слишком мелкая/крупная
  if(!SK.v.length)SK.z=20/(n||10);else{const c=skCell();if(c<SK_CMIN||c>SK_CMAX){SK.z*=Math.min(SK_CMAX,Math.max(SK_CMIN,c))/c;SK.o=SK.v[0];skViewFit()}
    if(!o&&n)SK.v=SK.v.map(skNode)}
  skBuild()}
const skShift=dl=>{for(const k of['s','a']){const o=SK.ed[k],n={};for(const i in o)if(+i+dl>=0)n[+i+dl]=o[i];SK.ed[k]=n}};
// привязка: направление от прошлой точки шагом 15°
const skSnap=(q,p)=>{const dx=p[0]-q[0],dy=p[1]-q[1],l=Math.hypot(dx,dy),h=Math.round(Math.atan2(dy,dx)/RAD/15)*15*RAD;return[q[0]+Math.cos(h)*l,q[1]+Math.sin(h)*l]};
// профиль из вершин «по точкам»: углы как нарисованы (шаг 15°), размеры по пропорции
function skFromPts(){const V=SK.v.map(([x,y])=>[x,-y]);if(V.length<2)return null;
  const G=V.slice(1).map((p,i)=>({l:Math.hypot(p[0]-V[i][0],p[1]-V[i][1]),h:Math.atan2(p[1]-V[i][1],p[0]-V[i][0])}));
  // с сеткой: длина в мм по клеткам (до 1 мм), угол как нарисован (до 1°); без сетки — по пропорции, шаг 15°
  const big=Math.max(...G.map(g=>g.l)),segs=[],bends=[],gr=skG(),st=gr?1:15;
  G.forEach((g,i)=>{segs.push(gr?Math.max(1,Math.round(g.l/SK.z)):Math.max(5,Math.round(g.l/big*100/5)*5));if(i<G.length-1){let tt=(G[i+1].h-g.h)/RAD;while(tt>180)tt-=360;while(tt<-180)tt+=360;tt=Math.round(tt/st)*st;bends.push({a:180-Math.abs(tt),d:tt>=0?1:-1})}});
  let rot=Math.round(G[0].h/RAD/st)*st;rot=((rot%360)+360)%360;
  return{key:'',name:'',segs,bends,paint:-1,rot,_pts:SK.v.slice()}}
// загибы добавляются к основе (base) отдельно, чтобы их можно было включать и переворачивать в обоих режимах
// лицевая (окрашенная) сторона — та, что смотрит вверх: сумма длин × «вверх-составляющая» левой нормали
function skUpPaint(b){const g=geom({...b,segs:b.segs.map(v=>num(v)),bends:b.bends});let up=0;g.G.forEach(s=>up+=s.L*Math.cos(s.h));return up>=0?1:-1}
// подгиб 165° берёт 10 мм из крайней стороны (развёртка та же), ставится, только если сторона длиннее 20 мм
const skNekFits=(b,i)=>!b||num(b.segs[i==='e'?b.segs.length-1:0])>20;
function skHems(b){const p=clone(b),n=p.segs.length-1;
  if(SK.hs){p.segs.unshift(10);p.bends.unshift({a:0,d:SK.hs});p.rot=(p.rot+180)%360}
  else if(SK.ns&&skNekFits(b,'s')){p.segs[0]=num(p.segs[0])-10;p.segs.unshift(10);p.bends.unshift({a:165,d:SK.ns});p.rot=((p.rot-15*SK.ns)%360+360)%360}
  if(SK.he){p.segs.push(10);p.bends.push({a:0,d:SK.he})}
  else if(SK.ne&&skNekFits(b,'e')){const m=p.segs.length-1;p.segs[m]=num(p.segs[m])-10;p.segs.push(10);p.bends.push({a:165,d:SK.ne})}
  return p}
// кнопки края: e — 's' начало / 'e' конец, k — 'h' загиб / 'n' подгиб; повторное нажатие снимает
function skEdge(e,k){const H='h'+e,N='n'+e,was=!!(SK[H]||SK[N]),d=SK[H]||SK[N]||(SK.base?-SK.base.paint:1);
  if(k==='n'&&!SK[N]&&!skNekFits(SK.base,e)){toast(t('nekShort'));return}
  const on=k==='h'?!SK[H]:!SK[N];SK[H]=SK[N]=0;if(on)SK[k==='h'?H:N]=d;
  // сторона в начале добавилась или убралась — номера поправок сторон и углов сдвигаются
  if(e==='s'&&was!==on)skShift(on?1:-1);skBuild()}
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
// два пальца (или «✋ Двигать» и один палец / мышь) — двигать и масштабировать вид; колесо мыши — масштаб
const skPin=()=>{const P=[...SK.tp.values()];return{m:P.length>1?[(P[0][0]+P[1][0])/2,(P[0][1]+P[1][1])/2]:P[0],d:P.length>1?Math.hypot(P[0][0]-P[1][0],P[0][1]-P[1][1]):0}};
skc.addEventListener('pointerdown',e=>{e.preventDefault();skc.setPointerCapture(e.pointerId);SK.tp.set(e.pointerId,skXY(e));
  if(S.skMode==='pts'&&(SK.pan||SK.tp.size>1)){
    // второй палец: начатая точка отменяется
    if(SK.draw){SK.draw=false;SK.cur=null;if(SK.first){SK.v.pop();SK.first=false;skBuild()}else skPaint()}
    SK.pin=skPin();return}
  if(SK.tp.size>1)return;SK.draw=true;
  if(S.skMode==='pts'){const p=skG()?skNode(skXY(e)):skXY(e);if(!SK.v.length){SK.v.push(p);SK.cur=null;skBuild();SK.first=true}else{SK.first=false;SK.cur=skG()?p:skSnap(SK.v[SK.v.length-1],p);skPaint()}return}
  SK.prof=null;SK.base=null;SK.ed={s:{},a:{}};SK.pts=[skXY(e)];skPaint();$('#skRes').hidden=true;$('#skMsg').textContent=''});
skc.addEventListener('pointermove',e=>{if(SK.tp.has(e.pointerId))SK.tp.set(e.pointerId,skXY(e));
  if(SK.pin){const n=skPin(),o=SK.pin,f=o.d&&n.d?n.d/o.d:1;skView(f,o.m[0],o.m[1],n.m[0]-o.m[0],n.m[1]-o.m[1]);SK.pin=skPin();return}
  if(!SK.draw)return;const p=skXY(e);
  if(S.skMode==='pts'){if(SK.v.length&&!(SK.first&&Math.hypot(p[0]-SK.v[0][0],p[1]-SK.v[0][1])<8)){SK.cur=skG()?skNode(p):skSnap(SK.v[SK.v.length-1],p);skPaint()}return}
  const q=SK.pts[SK.pts.length-1];if(Math.hypot(p[0]-q[0],p[1]-q[1])>=2){SK.pts.push(p);skPaint()}});
const skEnd=()=>{if(!SK.draw)return;SK.draw=false;
  if(S.skMode==='pts'){const q=SK.v[SK.v.length-1],c=SK.cur;SK.cur=null;if(c&&Math.hypot(c[0]-q[0],c[1]-q[1])>=(skG()?1:8))SK.v.push(c);skBuild();return}
  // от руки: распознанные загибы отделяем от основы, дальше ими управляют кнопки
  const r=sketchRecognize(SK.pts);SK.ed={s:{},a:{}};SK.hs=SK.he=SK.ns=SK.ne=0;
  if(r){SK.hs=r._hs;SK.he=r._he;if(r._hs){r.segs.shift();r.bends.shift();r.rot=(r.rot+180)%360}if(r._he){r.segs.pop();r.bends.pop()}}
  SK.base=r;skBuild()};
const skUp=e=>{const was=SK.pin;SK.tp.delete(e.pointerId);if(was){SK.pin=SK.tp.size&&(SK.pan||SK.tp.size>1)?skPin():null;return}skEnd()};
skc.addEventListener('pointerup',skUp);skc.addEventListener('pointercancel',skUp);
skc.addEventListener('wheel',e=>{if(S.skMode!=='pts')return;e.preventDefault();const p=skXY(e);skView(Math.exp(-e.deltaY*.0015),p[0],p[1],0,0)},{passive:false});
$('#skSegs').addEventListener('input',e=>{if(!SK.prof)return;const i=e.target.dataset.sk,j=e.target.dataset.ska;
  if(i!=null){SK.prof.segs[+i]=e.target.value;SK.ed.s[i]=e.target.value}else if(j!=null){SK.prof.bends[+j].a=e.target.value;SK.ed.a[j]=e.target.value}else return;skPrev()});
new ResizeObserver(()=>{if(!$('#v-draw').hidden)skFit()}).observe(skc);
// нижняя полоса «Эскиза»: сколько сторон и развёртка, или подсказка
function barDrawHtml(){const p=SK.prof;return p?`<b>${esc(t('skSidesN',{n:p.segs.length}))}</b> · ${esc(t('blankW'))} ${esc(fmtD(blank(p)))} ${esc(t('mm'))}`:`<b>${esc(t('skEmpty'))}</b><br>${esc(t('skEmptyH'))}`}
