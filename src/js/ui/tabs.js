/* Вкладки по location.hash и нижняя полоса (2.0.0): итог вкладки и главная кнопка —
   Профиль «В заказ →», Заказ «Лист заказа →», Лист заказа «Отправить PDF» и «⋯», Эскиз «В профиль →». */
const VIEWS = ['profile', 'order', 'sheet', 'draw'];
const curView = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'profile');
function route() {
  const v = curView();
  VIEWS.forEach(k => {
    $('#v-' + k).hidden = k !== v;
    const tb = $('#t-' + k);
    if (k === v) tb.setAttribute('aria-current', 'page');
    else tb.removeAttribute('aria-current');
  });
  closeBs(true);
  if (v === 'profile') requestAnimationFrame(drawMain);
  if (v === 'order') renderOrder();
  if (v === 'sheet') renderSheet();
  if (v === 'draw') {
    skMode();
    skHelpAuto();
    requestAnimationFrame(() => {
      skFit();
      skPrev();
    });
  }
  renderBar();
}
window.addEventListener('hashchange', () => {
  route();
  window.scrollTo(0, 0);
});
// куда уйдёт позиция: «A12V» для проёма, «Kulmat 3» для простой группы
function tgtLabel() {
  const g = grpById(S.item.g);
  if (!g) return '';
  const o = Math.max(1, Math.round(num(S.item.o))) || 1;
  return g.kind === 'open' ? (g.code || '') + o + (S.item.side || '') : `${g.name} ${o}`;
}
function renderBar() {
  const v = curView(),
    sh = (id, on) => {
      const e = $('#' + id);
      if (e) e.hidden = !on;
    };
  sh('bToOrder', v === 'profile');
  sh('bToSheet', v === 'order');
  sh('bLsMore', v === 'sheet');
  sh('bShare', v === 'sheet');
  sh('bTake', v === 'draw');
  let h = '';
  if (v === 'profile') {
    const it = S.item,
      L = num(it.len),
      tg = tgtLabel();
    h =
      `<b>${S.editId ? '✎ ' : ''}${esc(pname(S.prof) || t('untitled'))}</b>` +
      (L > 0
        ? ` · ${esc(mmL(L))} ${esc(t('mm'))} × ${esc(qtyT(Math.max(1, num(it.qty, 1))))}`
        : `<br>${esc(t('barNoLen'))}`) +
      (tg ? ` · → ${esc(tg)}` : '');
  } else if (v === 'order') h = barOrderHtml();
  else if (v === 'sheet') h = barSheetHtml();
  else h = barDrawHtml();
  $('#barSum').innerHTML = h;
}
