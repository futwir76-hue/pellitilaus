/* Действия A.* по data-act (один обработчик кликов), сообщения toast / status. */
function fieldErr(id) {
  const el = $('#' + id);
  el.closest('label').classList.add('err');
  el.focus();
  // после сообщения (toast идёт следом): строка в заголовке панели меняет его высоту и прокрутку
  requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}
/* Поля с автосохранением (2.1.5, решение 44): в состояние — а значит, и в хранилище при любом persist() — попадает
   только допустимое значение. Пока человек печатает недопустимое, поле красное, а в состоянии остаётся значение до
   начала правки поля (не промежуточное); при уходе из поля недопустимое заменяется этим значением с подсказкой.
   F0 — значение в состоянии до начала правки поля. */
const F0 = new WeakMap();
// при вводе: good — можно записать; возвращает, что положить в состояние
function liveIn(el, cur, good) {
  if (!F0.has(el)) F0.set(el, cur);
  el.classList.toggle('bad', !good);
  const l = el.closest('label');
  if (l) l.classList.remove('err');
  return good;
}
// при уходе из поля (change): good — всё в порядке; иначе — прежнее значение в поле и подсказка; возвращает прежнее
function liveOut(el, good, hint) {
  const had = F0.has(el),
    v0 = F0.get(el);
  F0.delete(el);
  el.classList.remove('bad');
  if (good) return undefined;
  if (had) el.value = v0 ?? '';
  if (hint) toast(hint);
  liveRev = { el, hint: hint || '' };
  return v0;
}
/* Неверное значение, которое вернуло к прежнему это же нажатие (аудит 2.1.5, замечание 7): касание «Добавить»
   прямо из неверного поля сначала уводит из него фокус (change раньше click). Такое нажатие не должно молча
   добавить позицию с прежним значением — add() отказывает один раз. Сбрасывается в начале каждого нажатия и
   клавиши: уход из поля раньше (Tab, другое поле) прежнее значение уже показал — повторное «Добавить» работает. */
let liveRev = null;
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => (liveRev = null), true);
// для add(): неверное поле ещё в фокусе (уход из него не случился) — уйти из него, как при касании кнопки;
// значение вернулось к прежнему этим нажатием — подсказка (в строке панели), поле в фокусе с красной подписью,
// true (ничего не делать)
function liveStop(msg) {
  const ae = document.activeElement;
  if (ae && ae.classList && ae.classList.contains('bad')) ae.blur();
  const r = liveRev;
  liveRev = null;
  if (!r) return false;
  toast(t(msg, { r: r.hint }));
  if (document.contains(r.el)) {
    const l = r.el.closest('label');
    if (l) l.classList.add('err');
    r.el.focus();
    r.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  return true;
}
// поле заново заполнено из состояния — правка закончена
function liveReset(el) {
  F0.delete(el);
  el.classList.remove('bad');
}
// профиль после изменения q (было before): новые или выросшие проблемы — подсказка и false
function profWorse(q, before, msg) {
  const l = newIssues(profIssues(q), profIssues(before));
  if (!l.length) return false;
  toast(msg ? t(msg, { r: issuesText(l) }) : issuesText(l));
  return true;
}
let toastT = 0,
  bsFresh = null;
/* сообщение. Открыта нижняя панель — в строке под её заголовком (2.1.5, аудит: плавающее закрывала панель): красным,
   ok — обычным цветом (успех, справка); строка остаётся, пока не начали ввод в панели или её не закрыли.
   Иначе — плавающее внизу, на 2,6 с */
function toast(m, ok) {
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
  }, 2600);
}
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
/* Сохранение в шаблоны (решение 46, блок 4): общая нижняя панель для «Профиля» и «Эскиза», поверх вкладки — профиль
   и эскиз не трогаются. Нет своего названия — ввод названия («Мой профиль» не подставляется); совпадение (tplSaveCheck,
   без зависимости от языка) с одной записью — вопрос и отдельные «Отмена» / «Заменить» (не на месте «Сохранить», не от
   Enter, «Заменить» включается через 400 мс — двойное нажатие ничего не заменяет); правка названия возвращает к
   «Сохранить»; несколько совпадений или двойник цели — замены нет. Запись — одна: библиотека и (из «Профиля») название
   текущего профиля одним persist({ lib, prof }); показ, редактор и библиотека меняются только после удачной записи.
   Позиция заказа при правке не меняется — название попадёт в неё по «Сохранить позицию». Из «Эскиза» — только шаблон. */
const TS = { p: null, from: '', j: -1, n: 0 };
function tsPrep(p, from) {
  delete p.id;
  delete p.createdAt;
  delete p.updatedAt;
  TS.p = p;
  TS.from = from;
  TS.j = -1;
}
function tsOpen(p, from) {
  tsPrep(p, from);
  openBs('bsMenu', t('saveLib'), tsHtml(tplOwn(p)), 'tsave');
  $('#tsName').focus();
}
function tsHtml(v) {
  const ph = pname({ key: tplKey(TS.p) }) || t('pname');
  return (
    `<label class="fl"><span>${esc(t('tsName'))}</span><input id="tsName" autocomplete="off" value="${esc(v)}"` +
    ` placeholder="${esc(ph)}"></label><div id="tsAct">${tsActs()}</div>`
  );
}
function tsActs() {
  if (TS.j < 0)
    return (
      `<div class="acts"><button class="btn pri" data-act="tsSave">${esc(t('tsSave'))}</button>` +
      `<button class="btn" data-act="bsClose">${esc(t('cancel'))}</button></div>`
    );
  return (
    `<p class="warnt">${esc(t('tsRep', { n: tplLabels(S.lib)[TS.j] }))}</p>` +
    `<div class="acts"><button class="btn" data-act="bsClose">${esc(t('cancel'))}</button>` +
    `<button class="btn pri" data-act="tsRep" disabled>${esc(t('tsGo'))}</button></div>`
  );
}
// показать состояние кнопок; «Заменить» — через 400 мс (второе касание «Сохранить» не попадает в замену)
function tsShow() {
  const n = ++TS.n;
  $('#tsAct').innerHTML = tsActs();
  if (TS.j >= 0)
    setTimeout(() => {
      const b = BS.cur === 'tsave' && TS.n === n && $('#tsAct [data-act=tsRep]');
      if (b) b.disabled = false;
    }, 400);
}
// смена языка: подписи панели заново, введённое название остаётся
function tsRender() {
  if (BS.cur !== 'tsave') return;
  const v = $('#tsName').value;
  $('#bsMenuT').textContent = t('saveLib');
  $('#bsMenuB').innerHTML = tsHtml(v);
  if (TS.j >= 0) tsShow();
}
const tsName = () => $('#tsName').value.trim();
// проверка перед записью (nm — название, по умолчанию из поля панели): null — сказано, почему нельзя;
// иначе { k: 'new' | 'rep', j, p }
function tsCheck(nm = tsName()) {
  const p = { ...clone(TS.p), name: nm },
    c = tplSaveCheck(S.lib, p);
  const why = { name: 'tsNeed', many: 'tsMany', twin: 'tsTwin' }[c.k];
  if (why) {
    toast(t(why, { n: p.name }));
    fieldErr('tsName');
    return null;
  }
  // те же правила, что у импорта шаблонов (2.1.5): замена — не хуже прежнего
  const bad = newIssues(profIssues(JSON.parse(JSON.stringify(p))), c.k === 'rep' ? profIssues(S.lib[c.j]) : []);
  if (bad.length) {
    toast(t('tplSaveBad', { r: issuesText(bad) }));
    return null;
  }
  return { ...c, p };
}
function tsCommit(c) {
  if (Store.lock) return toast(t('tsLock'));
  const lib = S.lib.slice(),
    p = c.p;
  if (c.k === 'rep') {
    p.id = lib[c.j].id;
    p.createdAt = lib[c.j].createdAt;
    p.updatedAt = now();
    lib[c.j] = tplIds(p);
  } else lib.push(tplIds(p));
  const over = { lib },
    prof = TS.from === 'prof' ? { ...clone(S.prof), name: p.name } : null;
  if (prof) over.prof = prof;
  if (!persist(over)) return toast(t('tsNoSave'));
  S.lib = lib;
  if (prof) S.prof.name = p.name; // в памяти — то же, что записано (объект профиля прежний)
  closeBs();
  renderChips();
  if (prof) {
    renderEditor();
    renderBar();
  }
  toast(t('tplSaved', { n: p.name }), true);
}
// правка названия — снова «Сохранить»; Enter — только «Сохранить», замену не нажимает
document.addEventListener('input', e => {
  if (e.target.id !== 'tsName' || BS.cur !== 'tsave') return;
  e.target.closest('label').classList.remove('err');
  if (TS.j >= 0) {
    TS.j = -1;
    tsShow();
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.id !== 'tsName' || BS.cur !== 'tsave') return;
  e.preventDefault();
  A.tsSave();
});
const emptyHead = () => ({ site: '', client: '', contact: '', phone: '', date: '', note: '' });
const newOrder = () => ({ id: uid(), createdAt: now(), head: emptyHead(), groups: [], items: [] });
// пример заказа заменяется пустым настоящим: первая своя позиция, созданная группа, ввод в шапку; правка сбрасывается
const realOrder = () => {
  if (S.order.sample) {
    S.order = newOrder();
    S.editId = null;
    return true;
  }
  return false;
};
// что уже стоит на крайней стороне i (0 — начало, последняя — конец): 'hem' загиб 180°, 'nek' подгиб EDGE.nekA (полоса ≤ NEK_MIN)
function edgeKind(p, i) {
  const b = p.segs.length > 1 ? p.bends[i === 0 ? 0 : i - 1] : null;
  if (!b) return '';
  if (isHem(b.a)) return 'hem';
  if (num(b.a) === EDGE.nekA && num(p.segs[i]) <= NEK_MIN) return 'nek';
  return '';
}
// загиб / подгиб на краю: кнопка работает как переключатель — нет → ставит, стоит этот → снимает,
// стоит другой → заменяет. e: 's' начало / 'e' конец; новый ложится на изнанку (d = −paint)
function edgeDel(p, i) {
  const b = p.bends[i === 0 ? 0 : i - 1],
    nek = num(b.a) >= 1;
  p.segs.splice(i, 1);
  p.bends.splice(i === 0 ? 0 : i - 1, 1);
  if (i === 0) {
    p.rot = ((((p.rot || 0) + (nek ? (180 - EDGE.nekA) * b.d : 180)) % 360) + 360) % 360;
  }
  if (nek) {
    const j = i === 0 ? 0 : p.segs.length - 1;
    p.segs[j] = num(p.segs[j]) + EDGE.w;
  }
  dimShift(p, (k, ty) => (ty >= 2 ? (k === i ? null : k > i ? k - 1 : k) : k > i ? k - 1 : k));
}
// в начале вид поворачивается (на 180° для загиба, на 15° для подгиба), чтобы профиль остался на месте
function edgeAdd(p, e, kind) {
  const d = -p.paint,
    n = p.segs.length - 1,
    nek = kind === 'nek',
    a = nek ? EDGE.nekA : 0,
    w = EDGE.w;
  if (e === 's') {
    if (nek) p.segs[0] = num(p.segs[0]) - w;
    p.segs.unshift(w);
    p.bends.unshift({ a, d });
    p.rot = ((((p.rot || 0) + (nek ? -(180 - EDGE.nekA) * d : 180)) % 360) + 360) % 360;
    dimShift(p, k => k + 1);
  } else {
    if (nek) p.segs[n] = num(p.segs[n]) - w;
    p.bends.splice(n, 0, { a, d });
    p.segs.push(w);
  }
}
// крайняя сторона, из которой берётся подгиб (если на краю уже загиб/подгиб — сторона за ним)
function edgeBase(p, e) {
  const n = p.segs.length - 1,
    i = e === 's' ? 0 : n;
  return edgeKind(p, i) ? num(p.segs[e === 's' ? 1 : n - 1]) + (edgeKind(p, i) === 'nek' ? EDGE.w : 0) : num(p.segs[i]);
}
const nekFits = (p, e) => nekOk(edgeBase(p, e)); // правило — nekOk в util.js
function edgeToggle(e, kind) {
  const p = S.prof,
    i = e === 's' ? 0 : p.segs.length - 1,
    cur = edgeKind(p, i);
  if (kind === 'nek' && cur !== 'nek' && !nekFits(p, e)) {
    toast(t('nekShort', nekTip()));
    return;
  }
  const before = JSON.stringify(p);
  if (cur) edgeDel(p, i);
  if (kind && cur !== kind) edgeAdd(p, e, kind);
  // стороне не больше LIM.seg, сторон не больше MAXN.segs (или не хуже прежнего) — иначе ничего не меняется (2.1.5)
  if (profWorse(p, JSON.parse(before))) {
    S.prof = JSON.parse(before);
    return;
  }
  S.hist.push(before);
  if (S.hist.length > 60) S.hist.shift();
  profChanged(true);
}
const A = {
  // новая сторона — после последней основной (перед загибом / подгибом на конце), сразу выбрана
  // как в 1.19: новая сторона 50 мм в самый конец (и после загиба на конце), угол 90°, направление как у последнего гиба
  addSide() {
    if (S.prof.segs.length >= MAXN.segs) {
      toast(t('maxSides', { n: MAXN.segs }));
      return;
    }
    push();
    const p = S.prof,
      last = p.bends[p.segs.length - 2];
    p.bends.splice(p.segs.length - 1, 0, { a: 90, d: last ? last.d : 1 });
    p.segs.push(50);
    PS.edge = null;
    PS.sel = p.segs.length - 1;
    if (PS.panel !== 'sides') {
      PS.panel = 'sides';
      showPanel();
    }
    profChanged(true);
  },
  hemStart() {
    edgeToggle('s', 'hem');
  },
  hemEnd() {
    edgeToggle('e', 'hem');
  },
  // nekkaus: подгиб края 10 мм на 165°, берётся из крайней стороны (развёртка та же)
  nekStart() {
    edgeToggle('s', 'nek');
  },
  nekEnd() {
    edgeToggle('e', 'nek');
  },
  del(i) {
    push();
    const p = S.prof;
    p.segs.splice(i, 1);
    p.bends.splice(Math.min(i, p.bends.length - 1), 1);
    p.bends.length = Math.max(0, p.segs.length - 1);
    dimShift(p, (k, ty) => (ty >= 2 ? (k === i ? null : k > i ? k - 1 : k) : k > i ? k - 1 : k));
    PS.sel = Math.max(0, i - 1);
    profChanged(true);
  },
  dir(i) {
    push();
    keepLong(S.prof, () => (S.prof.bends[i].d *= -1));
    profChanged(true);
  },
  // карточка стороны / края и панели под чертежом
  pPanel(_, b) {
    PS.panel = b.dataset.p;
    showPanel();
  },
  selSide(i) {
    selSide(i);
  },
  selEdge(_, b) {
    selEdge(b.dataset.e);
  },
  cPrev() {
    selSide(PS.sel - 1);
  },
  cNext() {
    selSide(PS.sel + 1);
  },
  cardX() {
    PS.edge = null;
    renderChain();
    renderCard();
    drawMain();
  },
  cAng(_, b) {
    const i = PS.sel,
      a = +b.dataset.a;
    if (!S.prof.bends[i]) return;
    push();
    keepLong(S.prof, () => (S.prof.bends[i].a = a));
    angUse(a);
    profChanged(true);
  },
  cDir(_, b) {
    const i = PS.sel,
      d = +b.dataset.d;
    if (!S.prof.bends[i] || S.prof.bends[i].d === d) return;
    push();
    keepLong(S.prof, () => (S.prof.bends[i].d = d));
    profChanged(true);
  },
  edgeSet(_, b) {
    const e = PS.edge;
    if (!e || edgeAt(S.prof, e).k === b.dataset.k) return;
    edgeToggle(e, b.dataset.k);
  },
  // край на другую сторону: основная часть профиля не поворачивается
  edgeFlip() {
    const p = S.prof,
      e = PS.edge,
      E = e && edgeAt(p, e);
    if (!E || !E.k) return;
    const bi = e === 's' ? 0 : p.segs.length - 2;
    push();
    keepLong(p, () => (p.bends[bi].d *= -1));
    profChanged(true);
  },
  pMore() {
    openBs(
      'bsMenu',
      t('more'),
      menuHtml([
        ['mirror', 'mirror'],
        ['rot', 'rot'],
        ['paint', 'flipPaint'],
        ['saveLib', 'saveLib'],
        ['newp', 'newp'],
      ]),
      'pmore'
    );
  },
  tplOpen() {
    openBs('bsMenu', t('templates'), tplHtml(), 'tpl');
  },
  orderOpen() {
    renderItem();
    renderTarget();
    renderRead();
    $('#bsOrderT').textContent = t('toOrderT', { n: pname(S.prof) || t('untitled') });
    openBs('bsOrder');
    if (!(num(S.item.len) > 0))
      setTimeout(() => {
        if (BS.cur === 'bsOrder') $('#ilen').focus();
      }, 80);
  },
  bsClose() {
    closeBs();
  },
  mirror() {
    push();
    S.prof.bends.forEach(b => (b.d *= -1));
    S.prof.paint *= -1;
    S.prof.rot = (540 - (S.prof.rot || 0)) % 360;
    profChanged(true);
  },
  rot() {
    push();
    S.prof.rot = ((S.prof.rot || 0) + 45) % 360;
    profChanged(false);
  },
  level() {
    push();
    S.prof.rot = levelRot(S.prof);
    profChanged(false);
  },
  paint() {
    push();
    S.prof.paint *= -1;
    profChanged(false);
  },
  dimAdd() {
    S.dpick = S.dpick ? null : [];
    renderDims();
    drawMain();
  },
  dimAx(i, b) {
    push();
    S.prof.dims[i].ax = b.dataset.ax;
    profChanged(true);
  },
  dimDel(i) {
    push();
    S.prof.dims.splice(i, 1);
    fixDims(S.prof);
    S.dhl = -1;
    profChanged(true);
  },
  undo() {
    const s = S.hist.pop();
    if (s) {
      S.prof = JSON.parse(s);
      profChanged(true);
    }
  },
  newp() {
    push();
    S.prof = { key: '', name: '', segs: [50, 50], bends: [{ a: 90, d: 1 }], paint: 1, rot: 0 };
    S.editId = null;
    PS.edge = null;
    PS.sel = 0;
    if (PS.panel !== 'sides') {
      PS.panel = 'sides';
      showPanel();
    }
    profChanged(true);
    const l = $('#L0');
    if (l) l.focus();
  },
  preset(i) {
    push();
    S.prof = preset(i);
    PS.edge = null;
    PS.sel = 0;
    closeBs();
    profChanged(true);
  },
  lib(i) {
    push();
    S.prof = clone(S.lib[i]);
    PS.edge = null;
    PS.sel = 0;
    closeBs();
    profChanged(true);
  },
  /* удаление своего шаблона «×»: новая библиотека — копией, запись до изменения памяти и экрана (как tsCommit);
     запрет или сбой записи — сообщение (в открытой панели), библиотека прежняя. Удаляется запись с номером i —
     именно выбранная, и при повторах id и названий из старых данных */
  libDel(i) {
    if (Store.lock) return toast(t('delLock'));
    if (!(i >= 0 && i < S.lib.length)) return;
    const lib = S.lib.filter((p, k) => k !== i);
    if (!persist({ lib })) return toast(t('delNoSave'));
    S.lib = lib;
    if (BS.el) bsMsgOff(BS.el); // прежнее сообщение о сбое в открытой панели устарело
    renderChips();
  },
  // своё название без совпадений — сразу одной записью, без панели (решение 46); иначе — панель
  saveLib() {
    const p = clone(S.prof);
    if (tplSaveCheck(S.lib, p).k !== 'new') return tsOpen(p, 'prof');
    tsPrep(p, 'prof');
    const c = tsCheck(tplOwn(p));
    if (c) tsCommit(c);
  },
  tsSave() {
    if (BS.cur !== 'tsave' || TS.j >= 0) return;
    const c = tsCheck();
    if (!c) return;
    if (c.k === 'new') return tsCommit(c);
    TS.j = c.j;
    tsShow();
  },
  tsRep() {
    if (BS.cur !== 'tsave' || TS.j < 0) return;
    const c = tsCheck();
    if (!c) return;
    // библиотека не менялась — та же цель; иначе — снова вопрос
    if (c.k !== 'rep' || c.j !== TS.j) {
      TS.j = c.k === 'rep' ? c.j : -1;
      return tsShow();
    }
    tsCommit(c);
  },
  add() {
    // правила 2.1.5 (решение 44): позиция — по rules.js; правка старой позиции — не хуже прежней; не больше MAXN.items
    // неверное значение в поле позиции не попало в состояние — сказать о нём, а не добавлять прежнее;
    // поля, которые при уходе возвращают прежнее (материал, лист, нахлёст, № в группе), — liveStop
    if (liveStop('itemBad')) return;
    for (const l of $('#bsOrder').querySelectorAll('label.err')) l.classList.remove('err'); // прежние отказы
    for (const id of ITEM_LIVE) {
      const el = $('#' + id);
      if (el.classList.contains('bad')) {
        fieldErr(id);
        toast(itemHint(id, el.value));
        return;
      }
    }
    const ei0 = editPos(),
      old = ei0 >= 0 ? S.order.items[ei0] : null,
      // keep: поле правленой позиции не трогали — старое значение остаётся как есть, без преобразований (аудит 2.1.5)
      keep = k => !!old && S.item[k] === old[k],
      unch = k => keep(k) || (!!old && strictNum(S.item[k]) === strictNum(old[k])),
      Lv = strictNum(S.item.len),
      Qv = strictNum(S.item.qty);
    if (!keep('len') && !(Lv > 0)) {
      fieldErr('ilen');
      toast(isNaN(Lv) && String(S.item.len ?? '').trim() ? t('numBad', { v: valShort(S.item.len) }) : t('needLen'));
      return;
    }
    if (!keep('qty') && !(Qv >= 1)) {
      fieldErr('iqty');
      toast(isNaN(Qv) && String(S.item.qty ?? '').trim() ? t('numBad', { v: valShort(S.item.qty) }) : t('needQty'));
      return;
    }
    if (!unch('len') && !numOk(Lv, 0, LIM.len, false, old && old.len)) {
      fieldErr('ilen');
      toast(t('maxLen', { n: fmt(LIM.len, 0) }));
      return;
    }
    if (!unch('qty') && !numOk(Qv, 1, LIM.qty, true, old && old.qty)) {
      fieldErr('iqty');
      toast(t('qtyInt', { n: LIM.qty }));
      return;
    }
    const nItems = S.order.sample ? 0 : S.order.items.length;
    if (!old && nItems >= MAXN.items) {
      toast(S.editId ? t('editFull', { n: MAXN.items }) : t('maxItems', { n: MAXN.items }));
      return;
    }
    const sv = v => (isNaN(strictNum(v)) ? v : strictNum(v)); // неверное остаётся как есть — его покажет проверка
    const it = {
      prof: clone(S.prof),
      len: keep('len') ? old.len : Lv,
      qty: keep('qty') ? old.qty : Qv,
      color: S.item.color,
      t: keep('t') ? old.t : num(S.item.t, 0.5),
      note: S.item.note,
    };
    if (it.t === undefined) delete it.t;
    if (old && S.item.mat === (old.mat || '')) {
      if (old.mat != null) it.mat = old.mat;
    } else {
      const mt = matKey(S.item.mat);
      if (mt) it.mat = mt;
    }
    if (old && S.item.parts === (old.parts || '')) {
      if (old.parts != null) it.parts = old.parts;
    } else {
      const pt = Math.round(num(S.item.parts));
      if (pt >= 2 && pt <= 9) it.parts = pt;
    }
    // профиль не правили (совпадает с тем, что редактор сделал из старого при открытии) — старый как есть
    let p0 = null;
    try {
      p0 = old && clone(old.prof);
      if (p0) fixProf(p0);
    } catch {
      p0 = null;
    }
    if (p0 && JSON.stringify(p0) === JSON.stringify(S.prof)) it.prof = clone(old.prof);
    else {
      it.prof.segs = it.prof.segs.map(sv);
      it.prof.bends = it.prof.bends.slice(0, it.prof.segs.length - 1).map(b => ({ a: sv(b.a), d: b.d }));
    }
    const g = grpById(S.item.g),
      open = !!g && g.kind === 'open',
      gone = !g && !!S.item.g && !!old && old.g === S.item.g; // группа правленой позиции не найдена — оставить
    if (old && tgtKept()) {
      // «Добавить в» не меняли — группа, № и сторона как были в позиции (тип группы мог смениться, аудит 2.1.5)
      for (const k of ['g', 'o', 'side']) if (old[k] != null) it[k] = old[k];
    } else if (g) {
      it.g = g.id;
      const o0 = String(S.item.o ?? '').trim();
      it.o = o0 === '' ? grpNext(g.id) : sv(S.item.o);
      if (o0 === '' && it.o > MAXN.o) {
        toast(t('maxONext', { n: MAXN.o }));
        return;
      }
      if (open && SIDES.includes(S.item.side)) it.side = S.item.side;
    } else if (gone) {
      it.g = old.g;
      if (old.o != null) it.o = old.o;
      if (old.side != null) it.side = old.side;
    }
    const bad = newIssues(
      itemIssues(JSON.parse(JSON.stringify(it))),
      old ? itemIssues(JSON.parse(JSON.stringify(old))) : []
    );
    if (bad.length) {
      toast(t('itemBad', { r: issuesText(bad) }));
      return;
    }
    realOrder();
    const wasEdit = !!S.editId,
      ei = editPos();
    let msg;
    if (ei >= 0) {
      const prev = S.order.items[ei];
      it.id = prev.id;
      it.createdAt = prev.createdAt || now();
      it.updatedAt = now();
      S.order.items[ei] = it;
      msg = t('updated', { n: itemLabel(it) || ei + 1 }) + (gone ? ' · ' + t('grpKept') : '');
    } else {
      it.id = uid();
      it.createdAt = now();
      S.order.items.push(it);
      msg =
        (wasEdit ? t('editLost') + ' · ' : '') +
        (itemLabel(it)
          ? t(sameSide(it).length > 1 ? 'addedPart' : 'addedL', { l: itemLabel(it) })
          : t('added', { n: S.order.items.length }));
    }
    S.editId = null;
    // такая же форма уже есть в заказе — подсказать метку (поставщик гнёт одну форму)
    const same = sameAs(it.prof, it.id);
    toast(msg + (same ? ' · ' + t('sameHint', { l: same }) : ''), true);
    if (g && !open) S.item.o = grpNext(g.id) <= MAXN.o ? grpNext(g.id) : ''; // 99999 сохранена, следующего нет
    if (open && it.side) S.item.side = SIDES[(SIDES.indexOf(it.side) + 1) % SIDES.length];
    S.item.len = '';
    S.item.qty = 1;
    S.item.note = '';
    S.item.parts = '';
    renderItem();
    renderRead();
    renderEditor();
    renderTarget();
    renderOrder();
    persist();
    if (!wasEdit && open && BS.cur === 'bsOrder') $('#ilen').focus();
    else closeBs();
  },
  pickSide(_, b) {
    S.item.side = b.dataset.s;
    renderTarget();
    persist();
  },
  cancelEdit() {
    S.editId = null;
    renderEditor();
    renderTarget();
    renderBar();
  },
  edit(i) {
    const it = S.order.items[i];
    S.prof = clone(it.prof);
    S.item = {
      len: it.len,
      qty: it.qty,
      mat: it.mat || '',
      color: it.color,
      t: it.t,
      note: it.note || '',
      g: it.g || '',
      o: it.o || '',
      side: it.side || '',
      parts: it.parts || '',
    };
    S.editId = it.id;
    edTgt = { id: it.id, g: S.item.g, o: S.item.o, side: S.item.side };
    S.hist = [];
    PS.edge = null;
    PS.sel = 0;
    renderEditor();
    renderItem();
    renderTarget();
    drawMain();
    renderRead();
    location.hash = 'profile';
  },
  dup(i) {
    // копия добавляет позицию: не больше MAXN.items, и не копируем старую позицию сверх пределов (2.1.5)
    if (!S.order.sample && S.order.items.length >= MAXN.items) {
      toast(t('maxItems', { n: MAXN.items }));
      return;
    }
    const bad = itemIssues(JSON.parse(JSON.stringify(S.order.items[i])));
    if (bad.length) {
      toast(t('copyBad', { r: issuesText(bad) }));
      return;
    }
    const c = clone(S.order.items[i]);
    c.id = uid();
    c.createdAt = now();
    delete c.updatedAt;
    S.order.items.splice(i + 1, 0, c);
    renderOrder();
    persist();
  },
  rm(i) {
    const x = S.order.items.splice(i, 1)[0];
    if (x && x.id === S.editId) S.editId = null;
    renderOrder();
    renderEditor();
    persist();
  },
  clear() {
    const b = $('#bClear');
    if (Date.now() - clearArm > 4000) {
      clearArm = Date.now();
      b.textContent = t('clearSure');
      clearTimeout(clearT);
      clearT = setTimeout(() => {
        if (document.contains(b)) b.textContent = t('clear');
      }, 4000);
      return;
    }
    clearArm = 0;
    closeBs(true);
    S.order = newOrder();
    S.editId = null;
    S.item.g = '';
    S.item.o = '';
    renderTarget();
    renderOrder();
    renderEditor();
    persist();
  },
  pdfImport() {
    const b = $('#bPdfIn');
    if (S.order.items.length && !S.order.sample && Date.now() - pdfArm > 4000) {
      pdfArm = Date.now();
      b.textContent = t('pdfReplace');
      clearTimeout(pdfT);
      pdfT = setTimeout(() => {
        if (document.contains(b)) b.textContent = t('pdfOpen');
      }, 4000);
      return;
    }
    pdfArm = 0;
    closeBs(true);
    $('#pdfFile').click();
  },
  // «Заказ»: строка позиции, ± шт, «⋯», выбор проёма для копии
  oRow(i) {
    const x = S.order.items[i];
    OS.open = OS.open === x.id ? null : x.id;
    renderOrder();
  },
  // ± шт (2.1.5): к ближайшему целому в направлении нажатия (2,5 → 3 или 2); не меньше 1; «+» не выше LIM.qty
  // (старое сверх предела можно только уменьшать); пустое или не число — 1
  qStep(i, b) {
    const x = S.order.items[i],
      q = strictNum(x.qty),
      up = num(b.dataset.d) > 0,
      n = isNaN(q) ? 1 : Math.max(1, up ? Math.floor(q) + 1 : Math.ceil(q) - 1);
    if (up && n > LIM.qty) {
      toast(t('maxQty', { n: LIM.qty }));
      return;
    }
    x.qty = n;
    renderOrder();
    persist();
  },
  oMore() {
    openBs('bsMenu', t('more'), oMoreHtml(), 'omore');
  },
  opPick() {
    openBs('bsMenu', t('copyOpT'), opPickHtml(), 'oppick');
  },
  lsLang() {
    const i = LANGS.indexOf(S.sheetLang);
    S.sheetLang = LANGS[(i + 1) % LANGS.length];
    persist();
    renderSheet();
  },
  lsHelp(i, b) {
    const h = $('#lsHelp');
    h.hidden = !h.hidden;
    b.setAttribute('aria-expanded', String(!h.hidden));
  },
  lsMore() {
    openBs(
      'bsMenu',
      t('more'),
      `<div class="menu"><button class="btn" data-act="pdf" id="bPdf" data-close="1">${esc(t('dlPdf'))}</button><button class="btn" data-act="png" data-close="1">${esc(t('dlPng'))}</button><button class="btn" data-act="copy" data-close="1">${esc(t('copy'))}</button></div>`,
      'lsmore'
    );
  },
  sendPdf() {
    docGate(() => exportFile('pdf', canShareFiles()), 'pdfWarn');
  },
  pdf() {
    docGate(() => exportFile('pdf'), 'pdfWarn');
  },
  docFix() {
    location.hash = 'order';
  },
  warnGo() {
    const go = warnGo;
    warnGo = null;
    if (go) go();
  },
  png() {
    docGate(() => exportFile('png'));
  },
  // экспорт: значения вне пределов или повтор названия / id — эта версия файл не примет; повтор показанных названий 2.1.5
  // (решение 46, блок 4) — откат 2.1.5 на этих языках откажет в импорте целиком. Пояснение о 2.1.5 говорит «эта версия
  // откроет» только когда она действительно примет файл; языки отказа 2.1.5 перечислены все (причин — не больше 5).
  // Файл создать можно
  tplExport() {
    const lib = JSON.parse(JSON.stringify({ kind: 'templates', v: DATA_V, templates: S.lib })),
      cur = S.lib.length ? tplFileIssues(lib) : [],
      old = tpl215Issues(S.lib),
      l = [...new Set(old.map(x => x.m))].join(', ');
    warnFirst(cur, 'tplWarn', tplExport, [['t215', old, t(cur.length ? 't215Also' : 't215H', { l })]]);
  },
  tplImport() {
    $('#tplFile').click();
  },
  theme() {
    S.theme = darkNow() ? 'light' : 'dark';
    applyTheme();
    persist();
    skPaint();
  },
  // загиб по кругу: нет → ↶ → ↷ → нет
  // загиб: кнопка включает/выключает, «⇅» переворачивает на другую сторону
  // на краю либо загиб 180°, либо подгиб 165° (nekkaus): включение одного выключает другое; «⇅» переворачивает тот, что стоит
  storeReset() {
    storeReset();
  },
  copy() {
    docGate(() =>
      navigator.clipboard
        .writeText(orderText())
        .then(() => status(t('copied')))
        .catch(() => status(t('copyFail')))
    );
  },
};
document.addEventListener('click', e => {
  const lb = e.target.closest('.lang button');
  if (lb) {
    setLang(lb.dataset.lang);
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const fn = A[b.dataset.act];
  if (fn) {
    e.preventDefault();
    if (b.dataset.close) closeBs(true);
    fn(b.dataset.i != null ? +b.dataset.i : undefined, b);
  }
});
$('#shade').addEventListener('click', () => closeBs());
function status(m) {
  $('#status').textContent = m;
}
// полоса хранилища (2.1.4): запись запрещена (данные не прочитаны) или не удалась — видна, пока так
const STORE_K = {
  newer: 'storeNewer',
  bad: 'storeBad',
  noread: 'storeNoread',
  crash: 'storeCrash',
  stale: 'storeStale',
};
function storeBar() {
  const b = $('#storeBar'),
    k = Store.lock ? STORE_K[Store.lock] : Store.err ? 'storeErr' : '';
  b.hidden = !k;
  b.dataset.k = k;
  if (!k) return;
  $('#storeTxt').textContent = t(k);
  const r = $('#bStoreReset');
  r.hidden = Store.lock !== 'bad';
  if (Date.now() - resetArm > 4000) r.textContent = t('storeReset');
}
// «Начать заново» (только повреждённые данные): второе касание за 4 с — резервная копия, потом запись (Store.reset)
let resetArm = 0,
  resetT = 0;
function storeReset() {
  const b = $('#bStoreReset');
  if (Date.now() - resetArm > 4000) {
    resetArm = Date.now();
    b.textContent = t('storeResetSure');
    clearTimeout(resetT);
    resetT = setTimeout(() => {
      if (document.contains(b)) b.textContent = t('storeReset');
    }, 4000);
    return;
  }
  resetArm = 0;
  clearTimeout(resetT);
  S.ts = Date.now();
  const bk = Store.reset(dataObj());
  toast(bk ? t('storeResetOk', { k: bk }) : t(Store.lock === 'bad' ? 'storeResetFail' : 'storeResetStale'));
  storeBar();
}
Store.ui = storeBar;
