/* Группы в интерфейсе: «Добавить в» на вкладке «Профиль» (группа, № проёма, кнопки сторон V/O/Y/A),
   окно группы (создать / изменить), действия с группами и проёмами во вкладке «Заказ». */
/* «Добавить в» правленой позиции, как его открыл edit() (аудит 2.1.5, замечание 8). Пока человек не менял группу,
   № и сторону, форма их не подставляет сама (сторона V, следующий №), а «Сохранить» оставляет g, o и side как были
   в позиции — даже если тип группы с тех пор сменили. Только в памяти, не в хранилище. */
let edTgt = null;
const tgtKept = () =>
  !!S.editId && !!edTgt && edTgt.id === S.editId && ['g', 'o', 'side'].every(k => S.item[k] === edTgt[k]);
function renderTarget() {
  const g = grpById(S.item.g),
    open = g && g.kind === 'open';
  // группа правленой позиции не найдена (старые данные) — оставить ссылку, пока не выбрано другое (2.1.5)
  const ei = S.item.g && !g ? editPos() : -1,
    gone = ei >= 0 && S.order.items[ei].g === S.item.g;
  if (S.item.g && !g && !gone) S.item.g = '';
  const opts =
    (gone ? `<option value="${esc(S.item.g)}" selected>${esc(t('grpGone'))}</option>` : '') +
    `<option value="">${esc(t('noGroup'))}</option>` +
    grpList()
      .map(
        x =>
          `<option value="${esc(x.id)}"${x.id === S.item.g ? ' selected' : ''}>${esc(x.name)}${x.code ? ' (' + esc(x.code) + ')' : ''}</option>`
      )
      .join('') +
    `<option value="__new">${esc(t('newGroup'))}…</option>`;
  const kept = tgtKept();
  if (g && !kept && !(num(S.item.o) > 0)) {
    const nx = open ? Math.max(1, grpNext(g.id) - 1) : grpNext(g.id);
    S.item.o = nx <= MAXN.o ? nx : '';
  }
  if (open && !kept && !SIDES.includes(S.item.side)) S.item.side = SIDES[0];
  const o = Math.max(1, Math.round(num(S.item.o))) || 1;
  $('#tgt').innerHTML =
    `<label class="fl"><span>${esc(t('whereTo'))}</span><select id="igrp">${opts}</select></label>` +
    (g
      ? `<div class="opn"><label class="fl"><span>${esc(t(open ? 'opNo' : 'partNo'))}</span><input id="iop" inputmode="numeric" autocomplete="off" value="${esc(S.item.o)}"></label>${open ? `<button class="btn" data-act="opNext">${esc(t('opNext'))}</button>` : ''}</div>`
      : '') +
    (open
      ? `<div class="fl"><span id="opSideL">${esc(t('opSide', { n: (g.code || '') + o }))}</span><div class="side4" role="group" aria-labelledby="opSideL">${SIDES.map(x => `<button class="pill" data-act="pickSide" data-s="${x}" aria-pressed="${S.item.side === x}"><b>${esc(x)}</b><small>${esc(t('side' + x))}</small></button>`).join('')}</div></div>`
      : '');
  renderAddBtn();
  renderBar();
}
// кнопка панели «В заказ»: «Добавить A12V» для проёма, «Сохранить позицию N» при правке
function renderAddBtn() {
  const g = grpById(S.item.g),
    b = $('#bAdd');
  if (!b) return;
  if (S.editId) b.textContent = t('saveItem', { n: editPos() + 1 || '?' });
  else if (g && g.kind === 'open')
    b.textContent = t('addX', {
      l: (g.code || '') + (Math.max(1, Math.round(num(S.item.o))) || 1) + (S.item.side || ''),
    });
  else b.textContent = t('addS');
}
function renderSides() {
  renderAddBtn();
  const g = grpById(S.item.g),
    l = $('#opSideL');
  if (l && g) l.textContent = t('opSide', { n: (g.code || '') + (Math.max(1, Math.round(num(S.item.o))) || 1) });
  renderBar();
}
const gfTitle = f => (f.id ? t('gEditT', { n: f.name || '…' }) : t('gNew'));
// форма группы: в «Профиле» — внутри панели «В заказ», в «Заказе» — своя нижняя панель (заголовок там)
function gFormHtml(bs) {
  const f = S.gf;
  return `<div class="gform${bs ? '' : ' panel'}">${bs ? '' : `<h2>${esc(gfTitle(f))}</h2>`}
  <div class="skmode" role="group" aria-label="${esc(t('gKind'))}"><button data-act="gKind" data-k="open" aria-pressed="${f.kind === 'open'}">${esc(t('gOpen'))}</button><button data-act="gKind" data-k="plain" aria-pressed="${f.kind !== 'open'}">${esc(t('gPlain'))}</button></div>
  <div class="g2"><label class="fl"><span>${esc(t('gName'))}</span><input id="gfName" list="gnames" autocomplete="off" value="${esc(f.name)}"></label>
  <label class="fl"><span>${esc(t('gCode'))}</span><input id="gfCode" autocomplete="off" autocapitalize="characters" value="${esc(f.code)}"></label></div>
  <p class="hint">${esc(t('gCodeHint'))}</p>
  <div class="acts"><button class="btn pri" data-act="gSave">${esc(t('gSave'))}</button><button class="btn" data-act="gCancel">${esc(t('cancel'))}</button></div></div>`;
}
function renderGForm() {
  const f = S.gf;
  $('#gfP').innerHTML = f && f.at === 'p' ? gFormHtml() : '';
  if (f && f.at === 'o') {
    if (BS.cur === 'gf') {
      $('#bsMenuT').textContent = gfTitle(f);
      $('#bsMenuB').innerHTML = gFormHtml(true);
    }
  } else if (BS.cur === 'gf') closeBs();
}
function gOpenForm(at, g) {
  S.gf = g
    ? { at, id: g.id, kind: g.kind, name: g.name, code: g.code }
    : { at, id: null, kind: 'open', name: '', code: '' };
  if (at === 'o') openBs('bsMenu', gfTitle(S.gf), gFormHtml(true), 'gf');
  else renderGForm();
  const n = $('#gfName');
  if (n) {
    n.focus();
    if (at === 'p') n.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
let gDelArm = { id: null, t: 0 };
Object.assign(A, {
  addAt(i, b) {
    S.item.side = b.dataset.s;
    A.add();
  },
  opNext() {
    const nx = grpNext(S.item.g);
    if (nx > MAXN.o) {
      toast(t('maxONext', { n: MAXN.o }));
      return;
    }
    S.item.o = nx;
    S.item.side = SIDES[0];
    renderTarget();
    persist();
  },
  gNewO() {
    gOpenForm('o');
  },
  gKind(i, b) {
    S.gf.kind = b.dataset.k;
    renderGForm();
  },
  gCancel() {
    const at = S.gf && S.gf.at;
    S.gf = null;
    renderGForm();
    if (at === 'p') renderTarget();
  },
  gSave() {
    const f = S.gf,
      name = f.name.trim();
    if (!name) {
      fieldErr('gfName');
      toast(t('gNeedName'));
      return;
    }
    const code = f.code.replace(/\s+/g, ''),
      g0 = f.id ? grpById(f.id) : null;
    // правила 2.1.5: не больше MAXN.groups; старое длинное название или код можно оставить, но не удлинить
    if (!g0 && !S.order.sample && grpList().length >= MAXN.groups) {
      toast(t('maxGroups', { n: MAXN.groups }));
      return;
    }
    if (!txtOk(name, TXT.gname, g0 && g0.name)) {
      fieldErr('gfName');
      toast(t('maxTxt', { f: t('rf_gname'), n: TXT.gname }));
      return;
    }
    if (!txtOk(code, TXT.gcode, g0 && g0.code)) {
      fieldErr('gfCode');
      toast(t('maxTxt', { f: t('rf_gcode'), n: TXT.gcode }));
      return;
    }
    if (f.id) {
      const g = g0;
      if (g) {
        g.name = name;
        g.code = code;
        g.kind = f.kind;
      }
    } else {
      realOrder();
      const g = { id: uid(), createdAt: now(), name, code, kind: f.kind };
      grpList().push(g);
      if (f.at === 'p') {
        S.item.g = g.id;
        S.item.o = 1;
      }
    }
    S.gf = null;
    renderGForm();
    renderTarget();
    renderOrder();
    persist();
  },
  gEdit(i, b) {
    gOpenForm('o', grpById(b.dataset.g));
  },
  gDel(i, b) {
    const id = b.dataset.g;
    if (gDelArm.id !== id || Date.now() - gDelArm.t > 4000) {
      gDelArm = { id, t: Date.now() };
      b.textContent = t('gDelSure');
      return;
    }
    gDelArm = { id: null, t: 0 };
    S.order.items.forEach(it => {
      if (it.g === id) {
        delete it.g;
        delete it.o;
        delete it.side;
      }
    });
    S.order.groups = grpList().filter(g => g.id !== id);
    if (S.item.g === id) {
      S.item.g = '';
      S.item.o = '';
    }
    renderOrder();
    renderTarget();
    persist();
    toast(t('gDeleted'));
  },
  // «+ Проём» / «+ Деталь» из заказа: в «Профиль» с выбранной группой и номером
  // «+ Проём» / «+ Деталь» из заказа: в «Профиль» с выбранной группой и номером (видно в нижней полосе)
  gAdd(i, b) {
    const id = b.dataset.g;
    if (!b.dataset.o && grpNext(id) > MAXN.o) {
      toast(t('maxONext', { n: MAXN.o }));
      return;
    }
    S.item.g = id;
    S.item.o = b.dataset.o || grpNext(id);
    if (!b.dataset.o) S.item.side = SIDES[0];
    S.editId = null;
    renderEditor();
    renderTarget();
    persist();
    location.hash = 'profile';
  },
  opCopy(i, b) {
    const id = b.dataset.g,
      o = num(b.dataset.o),
      n = grpNext(id),
      src = S.order.items.filter(it => it.g === id && num(it.o) === o);
    // правила 2.1.5: проём копируется целиком или никак — всё проверяется до первой вставки
    if (n > MAXN.o) {
      toast(t('maxONext', { n: MAXN.o }));
      return;
    }
    if (S.order.items.length + src.length > MAXN.items) {
      toast(t('maxItems', { n: MAXN.items }));
      return;
    }
    const bad = src.map(it => itemIssues(JSON.parse(JSON.stringify(it)))).flat();
    if (bad.length) {
      toast(t('copyBad', { r: issuesText(bad) }));
      return;
    }
    src.forEach(it => {
      const c = clone(it);
      c.id = uid();
      c.createdAt = now();
      delete c.updatedAt;
      c.o = n;
      S.order.items.push(c);
    });
    renderOrder();
    persist();
    toast(t('opCopied', { a: o, b: n }));
  },
});
$('#tgt').addEventListener('change', e => {
  if (e.target.id !== 'igrp') return;
  const v = e.target.value;
  if (v === '__new') {
    e.target.value = S.item.g || '';
    gOpenForm('p');
    return;
  }
  S.item.g = v;
  S.item.o = '';
  renderTarget();
  persist();
});
$('#tgt').addEventListener('input', e => {
  if (e.target.id !== 'iop') return;
  // в состояние — только допустимый номер (1…MAXN.o, целое) или пусто (= следующий)
  const v = e.target.value,
    ok = !String(v).trim() || numOk(strictNum(v), 1, MAXN.o, true);
  liveIn(e.target, S.item.o, ok);
  S.item.o = !ok ? F0.get(e.target) : String(v).trim() ? strictNum(v) : '';
  renderSides();
  persist();
});
$('#tgt').addEventListener('change', e => {
  if (e.target.id !== 'iop') return;
  const v = e.target.value,
    ok = !String(v).trim() || numOk(strictNum(v), 1, MAXN.o, true),
    v0 = liveOut(e.target, ok, t('maxO', { n: MAXN.o }));
  if (v0 !== undefined) {
    S.item.o = v0;
    renderSides();
    persist();
  }
});
document.addEventListener('input', e => {
  if (!S.gf) return;
  const g0 = S.gf.id ? grpById(S.gf.id) : null;
  if (e.target.id === 'gfName') {
    S.gf.name = e.target.value;
    e.target.classList.toggle('bad', !txtOk(S.gf.name.trim(), TXT.gname, g0 && g0.name));
  } else if (e.target.id === 'gfCode') {
    S.gf.code = e.target.value.toUpperCase();
    e.target.classList.toggle('bad', !txtOk(S.gf.code.replace(/\s+/g, ''), TXT.gcode, g0 && g0.code));
  } else return;
  e.target.closest('label').classList.remove('err');
});
$('#rows').addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (d.dataset && d.dataset.g != null) S.gShut[d.dataset.g] = !d.open;
  },
  true
);
