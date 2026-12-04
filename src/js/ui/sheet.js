/* Вкладка «Лист заказа»: превью страниц. */
$('#sLang').addEventListener('change',e=>{S.sheetLang=e.target.value;persist();renderSheet()});
let sheetRun=0;
async function renderSheet(){if($('#v-sheet').hidden)return;const run=++sheetRun,box=$('#pages');box.innerHTML=`<p class="note">${esc(t('drawing'))}</p>`;try{const pages=await renderPages();if(run!==sheetRun)return;box.innerHTML='';pages.forEach((c,i)=>{const im=new Image();im.alt=t('pageAlt',{n:i+1});im.src=c.toDataURL('image/png');box.appendChild(im)})}catch(e){box.innerHTML=`<p class="note">${esc(t('drawFail'))}</p>`}}
// нижняя полоса «Листа заказа»: число страниц (известно после отрисовки превью)
const LS={pages:0};
function barSheetHtml(){return`<b>${esc(t('sheetTitle'))}</b>`+(LS.pages?` · ${esc(t('pagesN',{n:LS.pages}))}`:'')}
