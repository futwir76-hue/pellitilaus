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
