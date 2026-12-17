/* Тема и язык интерфейса: тексты по data-t, переключение языка. */
// тема: '' — как в системе, 'light' / 'dark' — выбрана кнопкой
const darkNow = () => (S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
function applyTheme() {
  const r = document.documentElement;
  if (S.theme) r.dataset.theme = S.theme;
  else delete r.dataset.theme;
  const b = $('#bTheme'),
    k = darkNow() ? 'themeLight' : 'themeDark';
  b.textContent = darkNow() ? '\u2600' : '\u263E';
  b.title = t(k);
  b.setAttribute('aria-label', t(k));
}
function applyLang() {
  applyTheme();
  const r = document.documentElement;
  r.lang = S.lang;
  document.title = t('title');
  document.querySelectorAll('[data-t]').forEach(e => (e.textContent = t(e.dataset.t)));
  document.querySelectorAll('[data-tp]').forEach(e => (e.placeholder = t(e.dataset.tp)));
  document.querySelectorAll('[data-ta]').forEach(e => e.setAttribute('aria-label', t(e.dataset.ta)));
  document
    .querySelectorAll('.lang button')
    .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === S.lang)));
  const th = $('#ithk');
  [...th.options].forEach(o => (o.textContent = `${fmt(num(o.value), 1)} ${t('mm')}`));
  // материалы: подсказки и поле — на языке экрана (в позиции хранится ключ)
  $('#mats').innerHTML = Object.keys(MATS)
    .map(k => `<option value="${esc(MATS[k][S.lang])}">`)
    .join('');
  if (document.activeElement !== $('#imat')) $('#imat').value = matName(S.item.mat);
  renderLsTop();
  if (PREV && !PREV.startsWith('__')) {
    $('#oldWrap').hidden = false;
    $('#oldVer').href = 'v/' + PREV + '/';
    $('#oldVer').textContent = t('oldVer', { v: PREV });
  }
  if (OLD1 && !OLD1.startsWith('__')) {
    $('#old1Wrap').hidden = false;
    $('#old1').href = 'v/' + OLD1 + '/';
  }
}
function setLang(l) {
  if (!LANGS.includes(l) || l === S.lang) return;
  S.lang = l;
  applyLang();
  const ib = $('#instBar');
  if (!ib.hidden && ib.dataset.k) $('#instTxt').textContent = t(ib.dataset.k);
  storeBar();
  renderChips();
  renderEditor();
  renderTarget();
  renderGForm();
  renderRead();
  renderOrder();
  drawMain();
  skMode();
  if (SK.prof || SK.pts.length) skShow();
  status('');
  persist();
}
