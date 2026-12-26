/* Сообщения toast, нижние панели, предупреждение и запрет перед документом. */
let toastT = 0,
  bsFresh = null;
/* сообщение. Открыта нижняя панель — в строке под её заголовком (2.1.5, аудит: плавающее закрывала панель): красным,
   ok — обычным цветом (успех, справка); строка остаётся, пока не начали ввод в панели или её не закрыли.
   Иначе — плавающее внизу, на 2,6 с (важное — дольше, ms) */
function toast(m, ok, ms = 2600) {
  const pm = BS.el && BS.el.querySelector('.bsmsg');
  if (pm) {
    bsKeep(BS.el, () => {
      pm.textContent = m;
      pm.classList.toggle('ok', !!ok);
      pm.hidden = false;
    });
    // панель закрывается этим же действием («Добавить») — сообщение перейдёт в плавающее (closeBs)
    bsFresh = m;
    setTimeout(() => (bsFresh = null), 0);
    clearTimeout(toastT);
    $('#toast').hidden = true;
    return;
  }
  const el = $('#toast');
  el.textContent = m;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    el.hidden = true;
    toastT = setTimeout(() => (el.textContent = ''), 400);
  }, ms);
}
// долгое сообщение лежит поверх полей — касание его убирает
$('#toast').addEventListener('click', e => (e.currentTarget.hidden = true));
let clearArm = 0,
  clearT = 0,
  pdfArm = 0,
  pdfT = 0;
/* нижние панели (2.0.0): «В заказ» (#bsOrder) и общая (#bsMenu: «⋯», шаблоны, сетка, группа…). Открыта одна;
   закрывают ✕, «Отмена», тень вокруг и Esc. kind — что сейчас в общей панели (для перерисовки при смене языка) */
const BS = { cur: null, el: null, from: null };
/* строка сообщения меняет высоту заголовка, а он — часть прокрутки панели: прокрутку сдвинуть на столько же, чтобы
   поля и кнопки не сдвинулись под пальцем (касание «Добавить» после change иначе приходилось мимо кнопки) */
function bsKeep(el, fn) {
  const ref = el.querySelector('.bsh').nextElementSibling,
    y = ref.getBoundingClientRect().top;
  fn();
  el.scrollTop += ref.getBoundingClientRect().top - y;
  el.style.scrollPaddingTop = el.querySelector('.bsh').offsetHeight + 'px'; // поле в фокусе — не под заголовком
}
function bsMsgOff(el) {
  const pm = el.querySelector('.bsmsg');
  if (pm.hidden) return;
  bsKeep(el, () => {
    pm.hidden = true;
    pm.textContent = '';
  });
}
// ввод в панели — прежнее сообщение устарело
for (const id of ['bsOrder', 'bsMenu']) $('#' + id).addEventListener('input', e => bsMsgOff(e.currentTarget));
function openBs(id, title, body, kind) {
  if (BS.el) closeBs(true);
  const el = $('#' + id);
  bsMsgOff(el);
  if (id === 'bsMenu') {
    $('#bsMenuT').textContent = title;
    $('#bsMenuB').innerHTML = body;
  }
  BS.cur = kind || id;
  BS.el = el;
  BS.from = document.activeElement;
  el.hidden = false;
  $('#shade').hidden = false;
  document.body.classList.add('bsopen');
  el.scrollTop = 0;
}
function closeBs(quiet) {
  if (!BS.el) return;
  const fresh = bsFresh;
  bsFresh = null;
  bsMsgOff(BS.el);
  BS.el.hidden = true;
  $('#shade').hidden = true;
  document.body.classList.remove('bsopen');
  const k = BS.cur;
  BS.el = null;
  BS.cur = null;
  if (k === 'gf' && S.gf && S.gf.at === 'o') S.gf = null;
  if (!quiet && BS.from && document.contains(BS.from))
    try {
      BS.from.focus({ preventScroll: true });
    } catch (e) {}
  if (fresh) toast(fresh);
}
/* предупреждение перед созданием файла (2.1.5, решение 44, вариант Б): в данных значения вне пределов (старые
   данные) — этот файл приложение полностью не откроет. Нижняя панель с причинами остаётся, пока её не закроют
   (сообщения «Готовлю…» её не скрывают); «Создать» — прежнее действие отдельным нажатием (отправка возможна) */
let warnGo = null;
// more — ещё разделы [k2, проблемы, пояснение] (пояснение по умолчанию — t(k2 + 'H'); заголовок — t(k2 + 'T'), если нет
// основных)
function warnFirst(issues, k, go, more) {
  const sec = (issues.length ? [[k, issues]] : []).concat((more || []).filter(m => m[1].length));
  if (!sec.length) return go();
  warnGo = go;
  openBs(
    'bsMenu',
    t(sec[0][0] + 'T'),
    sec
      .map(([sk, l, h]) => `<p class="hint">${esc(h || t(sk + 'H'))}</p><p class="warnt">${esc(issuesText(l, 5))}</p>`)
      .join('') +
      `<div class="acts"><button class="btn pri" data-act="warnGo" data-close="1">${esc(t(k + 'Go'))}</button>` +
      `<button class="btn" data-act="bsClose">${esc(t('cancel'))}</button></div>`,
    'warn'
  );
}
/* перед документом (решение 47): значения, которые человек исправит сам, — документ не создаётся, панель с причинами
   и «К заказу», без «Создать всё равно»; иначе служебные — предупреждение warnK (решение 44), без него — сразу go */
function docGate(go, warnK) {
  const d = docIssues();
  if (d.fix.length) return docBlock(d.fix);
  return warnK ? warnFirst(d.svc, warnK, go) : go();
}
function docBlock(fix) {
  openBs(
    'bsMenu',
    t('docBadT'),
    `<p class="hint">${esc(t('docBadH'))}</p><p class="warnt">${esc(issuesText(fix, 5))}</p>` +
      `<div class="acts"><button class="btn pri" data-act="docFix" data-close="1">${esc(t('docFix'))}</button>` +
      `<button class="btn" data-act="bsClose">${esc(t('close'))}</button></div>`,
    'warn'
  );
}
const menuHtml = items =>
  `<div class="menu">${items.map(([act, key, x]) => `<button class="btn" data-act="${act}" data-close="1"${x || ''}>${esc(t(key))}</button>`).join('')}</div>`;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && BS.el) closeBs();
});
