/* Расчёты: развёртка, гибы от края, расход листов (S.sheet), итоги заказа (S.order). Без DOM. */
const blank=p=>p.segs.reduce((a,v)=>a+Math.max(0,num(v)),0);
const angText=(p,hem,lang)=>p.bends.slice(0,p.segs.length-1).map(b=>num(b.a)<1?hem:fmtD(num(b.a),lang)+'°').join(' / ')||'—';
const sidesText=(p,lang)=>p.segs.map(v=>fmtD(num(v),lang)).join(' / ');
/* sheet use: strips are cut along either side of the sheet, whichever gives more pieces */
const shW=()=>num(S.sheet.w,1250)||1250,shL=()=>num(S.sheet.l,2500)||2500;
function perSheet(b,len){if(!(b>0&&len>0))return 0;const W=shW(),Lg=shL();return Math.max(Math.floor(W/b)*Math.floor(Lg/len),Math.floor(Lg/b)*Math.floor(W/len))}
function itemCalc(it){const b=blank(it.prof),L=num(it.len),q=num(it.qty),th=num(it.t,.5),m2=b*L*q/1e6,per=perSheet(b,L);return{b,L,jm:L*q/1000,m2,kg:m2*th*7.85,q,per,sheets:per>0?Math.ceil(q/per):null,noLen:!(L>0),tooLong:L>Math.max(shW(),shL())}}
function totals(){return S.order.items.reduce((a,it)=>{const c=itemCalc(it);a.q+=c.q;a.jm+=c.jm;a.m2+=c.m2;a.kg+=c.kg;if(c.sheets==null)a.unknown=true;else a.sheets+=c.sheets;return a},{q:0,jm:0,m2:0,kg:0,sheets:0,unknown:false})}
/* bend lines measured from the start edge (the dot), with direction relative to the painted side */
function bendMarks(p){const out=[];let pos=0;const n=p.segs.length,ps=p.paint<0?-1:1;for(let i=0;i<n-1;i++){pos+=Math.max(0,num(p.segs[i]));const b=p.bends[i];if(!b)continue;const A=Math.min(180,Math.max(0,num(b.a,90)));if(A>179.5)continue;out.push({pos,A,up:(b.d<0?-1:1)===ps})}return out}
const marksText=(p,hem,lang)=>bendMarks(p).map(m=>`${fmtD(m.pos,lang)} ${m.up?'↑':'↓'}${m.A<1?hem:fmtD(m.A,lang)+'°'}`).join('  ·  ')||'—';
