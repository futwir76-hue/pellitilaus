/* Запуск: загрузка сохранённого, первая отрисовка, service worker, подсказка установки. */
function renderAll() {
  angList();
  applyLang();
  renderChips();
  renderEditor();
  renderItem();
  renderTarget();
  renderGForm();
  renderRead();
  renderOrder();
  drawMain();
}
/* 2.1.4: что не прочитано — не перезаписывается (Store.lock). Сбой при запуске — не доказательство повреждения данных:
   запись запрещена (crash, без «Начать заново»), приложение открывается с начальным состоянием */
function start() {
  const S0 = JSON.stringify(S),
    r = Store.read();
  let rnd = 0;
  $('#ver').textContent = APP_VERSION;
  if (r.st === 'ok')
    try {
      rnd = apply(r.d);
      // округлённое записывается только после копии исходных данных; нет копии — запись запрещена
      if (rnd) Store.lock = Store.backup();
    } catch (e) {
      Store.lock = 'crash';
      console.error(e);
    }
  else if (r.st === 'none') withIds(S.order);
  else Store.lock = r.st;
  if (Store.lock === 'crash') Object.assign(S, JSON.parse(S0));
  try {
    renderAll();
    route();
  } catch (e) {
    console.error(e);
    if (!Store.lock) Store.lock = 'crash';
    Object.assign(S, JSON.parse(S0));
    try {
      renderAll();
      route();
    } catch (e2) {}
  }
  storeBar();
  if (rnd && !Store.lock && persist()) toast(t('rndNote', { n: rnd }) + '. ' + t('rndBk'), true, 9000);
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (!S.theme) applyTheme();
    });
  } catch (e) {}
  try {
    navigator.storage && navigator.storage.persist && navigator.storage.persist();
  } catch (e) {}
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
    navigator.serviceWorker.register('sw.js').catch(() => {});
  /* install hints */
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(KEY + '.inst') === '1';
  } catch (e) {}
  const bar = $('#instBar'),
    showBar = (k, btn) => {
      if (standalone || dismissed) return;
      bar.dataset.k = k;
      $('#instTxt').textContent = t(k);
      $('#bInstall').hidden = !btn;
      bar.hidden = false;
    };
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    showBar('installTxt', true);
  });
  window.addEventListener('appinstalled', () => {
    bar.hidden = true;
  });
  $('#bInstall').addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    try {
      await deferred.userChoice;
    } catch (e) {}
    deferred = null;
    bar.hidden = true;
  });
  $('#bInstX').addEventListener('click', () => {
    bar.hidden = true;
    try {
      localStorage.setItem(KEY + '.inst', '1');
    } catch (e) {}
  });
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && /^https?:$/.test(location.protocol)) showBar('iosHint', false);
}
start();
