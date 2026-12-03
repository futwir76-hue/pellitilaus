/* Вкладка «Заказ»: данные заказа, позиции, итоги и цена. */
const HEAD=[['site','hSite'],['client','hClient'],['contact','hContact'],['phone','hPhone'],['date','hDate'],['note','hNote']];
function renderOrder(){
  const it=S.order.items,h=S.order.head;$('#cnt').textContent=it.length;
  for(const[k,id]of HEAD)if(document.activeElement!==$('#'+id))$('#'+id).value=h[k]||'';
  $('#sampleNote').hidden=!S.order.sample;
  $('#rows').innerHTML=it.length?it.map((x,i)=>{const c=itemCalc(x);return`<article class="row"><div class="thumb">${svgProfile(x.prof,128,88,{...pageSvg,labels:false,m:8})}</div><div><h3>${i+1}. ${esc(pname(x.prof)||t('profile'))}</h3>
    <div class="meta">${esc(sidesText(x.prof,S.lang))} ${esc(t('mm'))} · ${esc(angText(x.prof,t('hem'),S.lang))}</div>
    <div class="meta">${esc(t('blank'))} <b>${fmtD(c.b)} ${esc(t('mm'))}</b> · ${esc(t('length'))} <b>${fmt(num(x.len))} ${esc(t('mm'))}</b> · ${esc(x.color||t('noColor'))} · ${fmt(num(x.t,.5),1)} ${esc(t('mm'))}${x.note?' · '+esc(x.note):''}</div>
    <div class="meta">${c.noLen?`<span class="warnt">${esc(t('noLen'))}</span>`:c.tooLong?`<span class="warnt">${esc(t('tooLong'))}</span>`:esc(t('fromSheet',{w:shW(),l:shL()}))+': <b>'+esc(t('perSheetV',{n:c.per}))+'</b> → <b>'+esc(sheetsWord(c.sheets,S.lang))+'</b>'}</div>
    <div class="rowacts"><label class="meta">${esc(t('pcsShort'))} <input data-q="${i}" inputmode="numeric" value="${esc(x.qty)}" aria-label="${esc(t('qtyAria',{n:i+1}))}"></label><button class="btn sm" data-act="edit" data-i="${i}">${esc(t('edit'))}</button><button class="btn sm" data-act="dup" data-i="${i}">${esc(t('dup'))}</button><button class="btn sm" data-act="rm" data-i="${i}">${esc(t('del'))}</button></div></div></article>`}).join('')
    :`<div class="empty">${esc(t('empty'))}</div>`;
  renderTotals();
}
function renderTotals(){
  const tt=totals(),pr=S.price;
  $('#tot').innerHTML=`<div><span class="k">${esc(t('pcs'))}</span><span class="big">${fmt(tt.q)}</span></div><div><span class="k">${esc(t('runM'))}</span><span class="big">${fmt(tt.jm,1)}</span></div><div><span class="k">${esc(t('blankM2'))}</span><span class="big">${fmt(tt.m2,2)}</span></div><div><span class="k">${esc(t('weight'))}</span><span class="big">${fmt(tt.kg,0)}</span></div><div><span class="k">${esc(t('sheetsTot',{w:shW(),l:shL()}))}</span><span class="big">${tt.unknown?'≥ ':''}${fmt(tt.sheets)}</span></div>`;
  $('#pMode').value=pr.mode;if(document.activeElement!==$('#pVal'))$('#pVal').value=pr.val;$('#pAlv').checked=!!pr.alv;
  const v=num(pr.val),net=(pr.mode==='m2'?tt.m2:tt.jm)*v,vat=pr.alv?net*ALV:0;
  $('#pSum').innerHTML=v>0?`<p><span>${esc(t('exVat'))}</span><b>${fmt(net,2)} €</b></p>${pr.alv?`<p><span>${esc(t('vat'))}</span><b>${fmt(vat,2)} €</b></p><p><span>${esc(t('total'))}</span><b>${fmt(net+vat,2)} €</b></p>`:''}<p class="note">${esc(t('priceX',{x:pr.mode==='m2'?fmt(tt.m2,2)+' '+t('m2'):fmt(tt.jm,1)+' '+t('jm')}))}</p>`:`<p class="note">${esc(t('enterPrice'))}</p>`;
}
for(const[k,id]of HEAD)$('#'+id).addEventListener('input',e=>{S.order.head[k]=e.target.value;S.order.sample=false;$('#sampleNote').hidden=true;persist()});
$('#rows').addEventListener('input',e=>{const i=e.target.dataset.q;if(i==null)return;S.order.items[+i].qty=e.target.value;renderTotals();persist()});
$('#pMode').addEventListener('change',e=>{S.price.mode=e.target.value;renderTotals();persist()});
$('#pVal').addEventListener('input',e=>{S.price.val=e.target.value;renderTotals();persist()});
$('#pAlv').addEventListener('change',e=>{S.price.alv=e.target.checked;renderTotals();persist()});
