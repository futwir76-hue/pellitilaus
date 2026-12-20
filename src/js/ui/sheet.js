/* Вкладка «Лист заказа» (2.0.0): сверху «Лист: FI ▾» (язык листа по кругу), «N стр. · заказ зашит в PDF», «?»;
   настоящие страницы (касание — во весь экран, ещё касание — закрыть); внизу «Отправить PDF» / «Скачать PDF» и «⋯». */
let sheetRun = 0;
const LS = { pages: 0 };
function renderLsTop() {
  $('#bLsLang').textContent = t('lsLang', { l: S.sheetLang.toUpperCase() }) + ' ▾';
  $('#lsInfo').textContent = (LS.pages ? t('pagesN', { n: LS.pages }) + ' · ' : '') + t('pdfEmb');
}
async function renderSheet() {
  renderLsTop();
  if ($('#v-sheet').hidden) return;
  const run = ++sheetRun,
    box = $('#pages');
  // решение 47: значения, которые человек исправит сам, — страницы не строятся, вместо них причины и «К заказу»
  // (старые страницы не остаются; после исправления лист строится при следующем открытии вкладки)
  const fix = docIssues().fix;
  if (fix.length) {
    const n = 10,
      li = fix.slice(0, n).map(x => `<li>${esc(issueText(x))}</li>`);
    if (fix.length > n) li.push(`<li>${esc(t('rMore', { n: fix.length - n }))}</li>`);
    box.innerHTML =
      `<div class="docbad" role="alert"><h3>${esc(t('docBadT'))}</h3><p class="hint">${esc(t('docBadH'))}</p>` +
      `<ul class="warnt">${li.join('')}</ul><button class="btn pri" data-act="docFix">${esc(t('docFix'))}</button></div>`;
    LS.pages = 0;
    renderLsTop();
    renderBar();
    return;
  }
  box.innerHTML = `<p class="note">${esc(t('drawing'))}</p>`;
  try {
    const pages = await renderPages();
    if (run !== sheetRun) return;
    box.innerHTML = '';
    LS.pages = pages.length;
    pages.forEach((c, i) => {
      const im = new Image();
      im.alt = t('pageAlt', { n: i + 1 });
      im.src = c.toDataURL('image/png');
      im.tabIndex = 0;
      im.dataset.pg = i;
      box.appendChild(im);
    });
  } catch (e) {
    box.innerHTML = `<p class="note">${esc(t('drawFail'))}</p>`;
    LS.pages = 0;
  }
  renderLsTop();
  renderBar();
}
// страница во весь экран
function pgOpen(im) {
  const f = $('#pgFull');
  f.querySelector('img').src = im.src;
  f.querySelector('img').alt = im.alt;
  f.hidden = false;
  f.scrollTop = 0;
  document.body.classList.add('bsopen');
}
function pgClose() {
  const f = $('#pgFull');
  if (f.hidden) return;
  f.hidden = true;
  document.body.classList.remove('bsopen');
}
$('#pages').addEventListener('click', e => {
  const im = e.target.closest('img');
  if (im) pgOpen(im);
});
$('#pages').addEventListener('keydown', e => {
  const im = e.target.closest('img');
  if (im && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    pgOpen(im);
  }
});
$('#pgFull').addEventListener('click', pgClose);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') pgClose();
});
// главная кнопка полосы: на телефоне — «Отправить PDF», где нельзя отправить файл — «Скачать PDF»
function barSheetHtml() {
  $('#bShare').textContent = t(canShareFiles() ? 'sharePdf' : 'dlPdf');
  return `<b>${esc(t('sheetTitle'))}</b>` + (LS.pages ? ` · ${esc(t('pagesN', { n: LS.pages }))}` : '');
}
