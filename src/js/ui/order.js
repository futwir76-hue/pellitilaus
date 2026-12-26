/* Вкладка «Заказ» (2.0.0): данные заказа и стоимость — свёрнутые блоки, итоги строкой (касание — 6 плиток),
   позиция — одна строка (касание раскрывает «− шт +», «Изменить», «Копия», 🗑 и подробности), группы сворачиваются. */
const HEAD = [
  ['site', 'hSite'],
  ['client', 'hClient'],
  ['contact', 'hContact'],
  ['phone', 'hPhone'],
  ['date', 'hDate'],
  ['note', 'hNote'],
];
const OS = { open: null, ns: null }; // id раскрытой позиции; раскрой на время отрисовки списка
const dmShort = d => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || '');
  return m ? m[3] + '.' + m[2] : '';
};
function renderOHead() {
  const h = S.order.head;
  $('#oHeadS').textContent = [h.site, dmShort(h.date)].filter(Boolean).join(' · ') || '—';
}
/* подстрока позиции i: причина, по которой её детали не вошли в раскрой (решение 46; частично — сколько вошло),
   и округление дробного количества; без них — цвет и заготовка. r — итог позиции по её месту в заказе, не по id */
function rowSub(x, i) {
  const r = OS.ns && OS.ns.st[i],
    q = num(x.qty),
    qr = qRnd(q);
  const warn = [
    r && r.why ? (r.placed ? t('xPart', { a: r.placed, b: r.total }) + ': ' : '') + t(whyKey(r.why)) : '',
    qr !== q && !(r && r.why === 'qty0') ? t('qRoundS', { n: qr }) : '', // «меньше 0,5» уже говорит, что 0 шт
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    wr: !!warn,
    html: warn
      ? `<span class="warnt">${esc(warn)}</span>`
      : esc([x.color || t('noColor'), t('blankS', { b: fmtD(blankD(x.prof)) })].join(' · ')),
  };
}
/* после ручного ввода «шт» или смены листа список не перерисовывается (фокус и курсор в поле остаются),
   поэтому подстроки всех строк сверяются с новым раскроем здесь: меняется только текст, не поля ввода */
function rowSubSync() {
  for (const b of $('#rows').querySelectorAll('.orow > .ohit[data-i]')) {
    const i = +b.dataset.i,
      x = S.order.items[i],
      el = b.querySelector('.osub');
    if (!x || !el) continue;
    const s = rowSub(x, i);
    if (el.innerHTML !== s.html) el.innerHTML = s.html;
    el.classList.toggle('wr', s.wr);
  }
}
function rowHtml(x, i) {
  const c = itemCalc(x),
    lb = itemLabel(x),
    op = OS.open === x.id,
    mm = esc(t('mm')),
    q = num(x.qty),
    sb = rowSub(x, i);
  const per =
    esc(t('fromSheet', { w: mmL(shW()), l: mmL(shL()) })) +
    ': <b>' +
    esc(t('perSheetV', { n: c.per })) +
    '</b> → <b>' +
    // не помещается (или развёртка 0) — причина словами, как в раскрое
    esc(c.per > 0 ? sheetsWord(c.sheets, S.lang) : t(c.b > 0 ? 'xNoFit' : 'xNoBlank')) +
    '</b>';
  const more = op
    ? `<div class="oex"><div class="tools4"><span class="qty"><button class="btn" data-act="qStep" data-i="${i}" data-d="-1" aria-label="${esc(t('qtyLess'))}">−</button><input data-q="${i}" inputmode="numeric" value="${esc(x.qty)}" aria-label="${esc(t('qtyAria', { n: lb || i + 1 }))}"><button class="btn" data-act="qStep" data-i="${i}" data-d="1" aria-label="${esc(t('qtyMore'))}">+</button></span>
    <button class="btn" data-act="edit" data-i="${i}">${esc(t('edit'))}</button><button class="btn" data-act="dup" data-i="${i}">${esc(t('dup'))}</button><button class="btn" data-act="rm" data-i="${i}" aria-label="${esc(t('del'))}">🗑</button></div>
    <p class="meta">${esc(sidesText(x.prof, S.lang))} ${mm} · ${esc(angText(x.prof, t('hem'), S.lang))}</p>
    <p class="meta">${esc(t('blank'))} <b>${fmtD(blankD(x.prof))} ${mm}</b>${x.mat ? ' · ' + esc(matName(x.mat)) : ''} · ${esc(x.color || t('noColor'))} · ${fmtD(num(x.t, 0.5))} ${mm}${x.note ? ' · ' + esc(x.note) : ''}</p>
    ${c.noLen || c.tooLong ? '' : `<p class="meta">${c.n > 1 ? `<b>${esc(t('splitV', { n: c.n, l: mmL(c.pl) }))}</b> · ${esc(t('jointV', { o: mmL(c.ov) }))}${lb ? ' · ' + esc(partLabels(x, c.n)) : ''}<br>` : ''}${per}</p>`}</div>`
    : '';
  return `<article class="orow${op ? ' on' : ''}"><button class="ohit" data-act="oRow" data-i="${i}" aria-expanded="${op}"><span class="thumb">${svgProfile(x.prof, 96, 56, { ...scrSvg, labels: false, m: 5 })}</span>
    <span class="otx"><span class="onm">${lb ? `<span class="lbl">${esc(lb)}</span> ` : `<span class="ono">#${i + 1}</span> `}${esc(pname(x.prof) || t('profile'))}</span><span class="osub${sb.wr ? ' wr' : ''}">${sb.html}</span></span>
    <span class="olen"><b>${c.noLen ? '—' : mmL(num(x.len)) + ' ' + mm}</b><small>× ${esc(qtyT(q))} ${esc(t('pcsShort'))}</small></span></button>${more}</article>`;
}
function renderOrder() {
  const it = S.order.items,
    h = S.order.head;
  $('#cnt').textContent = it.length;
  // в примере заказа значения шапки — серые подсказки, поля пустые (2.1.4): ввод не дописывается к примеру
  const smp = !!S.order.sample;
  for (const [k, id] of HEAD) {
    const el = $('#' + id);
    if (document.activeElement !== el) el.value = smp ? '' : h[k] || '';
    el.placeholder = smp ? h[k] || '' : '';
  }
  renderOHead();
  $('#sampleNote').hidden = !S.order.sample;
  if (OS.open && !it.some(x => x.id === OS.open)) OS.open = null;
  OS.ns = nestOrder(); // один раз на всю отрисовку: строки берут итог позиции из раскроя
  const gs = S.order.groups || [],
    box = $('#rows');
  if (!it.length && !gs.length) box.innerHTML = `<div class="empty">${esc(t('empty'))}</div>`;
  else if (!gs.length) box.innerHTML = `<div class="olist">${it.map((x, i) => rowHtml(x, i)).join('')}</div>`;
  else {
    // по группам: группа сворачивается; в группе «Проёмы» — подзаголовок у каждого проёма
    const ord = orderedItems(),
      qty = l => qSum(l.map(e => num(e.it.qty)));
    const sec = (g, list) => {
      const id = g ? g.id : '',
        shut = !!S.gShut[id],
        open = g && g.kind === 'open';
      let inner = '',
        os = [];
      if (open) {
        os = [...new Set(list.map(e => num(e.it.o)))];
        inner = os
          .map(
            o =>
              `<div class="op"><h4>${esc(t('opening', { n: (g.code || '') + o }))}</h4><button class="btn sm" data-act="gAdd" data-g="${esc(id)}" data-o="${o}">${esc(t('gAddPart'))}</button><button class="btn sm" data-act="opCopy" data-g="${esc(id)}" data-o="${o}">${esc(t('opCopy'))}</button></div>` +
              list
                .filter(e => num(e.it.o) === o)
                .map(e => rowHtml(e.it, e.i))
                .join('')
          )
          .join('');
      } else inner = list.map(e => rowHtml(e.it, e.i)).join('');
      const cnt = [
        open ? t('gOpenN', { n: os.length }) : '',
        t('gPartsN', { n: list.length }),
        t('gCount', { n: qtyT(qty(list)) }),
      ]
        .filter(Boolean)
        .join(' · ');
      const acts = g
        ? `<div class="gacts"><button class="btn sm pri" data-act="gAdd" data-g="${esc(id)}">${esc(t(open ? 'gAddOpen' : 'gAddPart'))}</button><button class="btn sm" data-act="gEdit" data-g="${esc(id)}">${esc(t('gEdit'))}</button><button class="btn sm" data-act="gDel" data-g="${esc(id)}">${esc(t('gDel'))}</button></div>`
        : '';
      return `<details class="grp" data-g="${esc(id)}"${shut ? '' : ' open'}><summary><span class="gn">${esc(g ? g.name : t('noGroup'))}${g && g.code ? ` <span class="gcode">(${esc(g.code)})</span>` : ''}</span><span class="gc">${esc(cnt)}</span><span class="tplv" aria-hidden="true">▾</span></summary><div class="olist">${inner}</div>${acts}</details>`;
    };
    const free = ord.filter(e => !e.g);
    box.innerHTML =
      gs
        .map(g =>
          sec(
            g,
            ord.filter(e => e.g === g)
          )
        )
        .join('') + (free.length ? sec(null, free) : '');
  }
  renderTotals();
}
function renderTotals() {
  const tt = totals(),
    ns = (OS.ns = nestOrder()),
    wst = tt.sheets && !tt.unknown, // общий отход — только при полном раскрое (решение 46)
    pr = S.price;
  $('#totS').innerHTML =
    `<span><b>${esc(qtyT(tt.q))}</b> ${esc(t('pcsShort'))} ·</span> <span><b>${fmt(tt.jm, 1)}</b> ${esc(t('jm'))} ·</span> <span><b>${tt.unknown ? '≥ ' : ''}${esc(sheetsWord(tt.sheets, S.lang))}</b>${wst ? ' ·' : ''}</span>${wst ? ' <span>' + esc(t('wasteS', { w: fmt(tt.waste, 0) })) + '</span>' : ''}`;
  $('#oTot>summary').setAttribute('aria-label', t('totA'));
  $('#tot').innerHTML =
    `<div><span class="k">${esc(t('pcs'))}</span><span class="big">${esc(qtyT(tt.q))}</span></div><div><span class="k">${esc(t('runM'))}</span><span class="big">${fmt(tt.jm, 1)}</span></div><div><span class="k">${esc(t('blankM2'))}</span><span class="big">${fmt(tt.m2, 2)}</span></div><div><span class="k">${esc(t('weight'))}</span><span class="big">${fmt(tt.kg, 0)}</span></div><div><span class="k">${esc(t('sheetsTot', { w: mmL(shW()), l: mmL(shL()) }))}</span><span class="big">${tt.unknown ? '≥ ' : ''}${fmt(tt.sheets)}</span></div><div><span class="k">${esc(t('wasteTot'))}</span><span class="big">${wst ? fmt(tt.waste, 0) + ' %' : '—'}</span></div>`;
  const cw = $('#cutWarn');
  cw.hidden = tt.unknown !== true;
  cw.textContent = tt.unknown ? '⚠ ' + t('cutWarn', { m: ns.excl.length, n: ns.pcs - ns.placed }) : '';
  rowSubSync();
  $('#pMode').value = pr.mode;
  if (document.activeElement !== $('#pVal')) $('#pVal').value = pr.val;
  $('#pAlv').checked = !!pr.alv;
  const v = num(pr.val),
    net = (pr.mode === 'm2' ? tt.m2 : tt.jm) * v,
    vat = pr.alv ? net * ALV : 0;
  $('#oCostS').textContent = v > 0 ? '≈ ' + fmt(net + vat, 2) + ' €' : '—';
  $('#pSum').innerHTML =
    v > 0
      ? `<p><span>${esc(t('exVat'))}</span><b>${fmt(net, 2)} €</b></p>${pr.alv ? `<p><span>${esc(t('vat'))}</span><b>${fmt(vat, 2)} €</b></p><p><span>${esc(t('total'))}</span><b>${fmt(net + vat, 2)} €</b></p>` : ''}<p class="note">${esc(t('priceX', { x: pr.mode === 'm2' ? fmt(tt.m2, 2) + ' ' + t('m2') : fmt(tt.jm, 1) + ' ' + t('jm') }))}</p>`
      : `<p class="note">${esc(t('enterPrice'))}</p>`;
  renderBar();
}
// «⋯» заказа: + Группа, Копировать проём (список проёмов), Открыть из PDF и Очистить заказ (оба — вторым касанием)
function oMoreHtml() {
  return `<div class="menu"><button class="btn" data-act="gNewO" data-close="1">${esc(t('newGroup'))}</button><button class="btn" data-act="opPick">${esc(t('opCopy'))}</button><button class="btn" data-act="pdfImport" id="bPdfIn">${esc(t('pdfOpen'))}</button><button class="btn" data-act="clear" id="bClear">${esc(t('clear'))}</button></div>`;
}
function opPickHtml() {
  const l = [];
  for (const g of grpList())
    if (g.kind === 'open')
      [...new Set(S.order.items.filter(x => x.g === g.id).map(x => num(x.o)))]
        .sort((a, b) => a - b)
        .forEach(o =>
          l.push(
            `<button class="btn" data-act="opCopy" data-g="${esc(g.id)}" data-o="${o}" data-close="1">${esc(g.name)} · ${esc(t('opening', { n: (g.code || '') + o }))}</button>`
          )
        );
  return l.length ? `<div class="menu">${l.join('')}</div>` : `<p class="hint">${esc(t('noOpenings'))}</p>`;
}
// первый ввод в шапку примера — настоящий заказ: демо-позиции и демо-значения уходят, введённое остаётся
// (поле в фокусе renderOrder не трогает — ввод продолжается)
// правила 2.1.5: длиннее TXT.head не записывается (старый длинный текст можно оставить или сократить)
const headStart = (el, k) => (F0.has(el) ? F0.get(el) : S.order.sample ? '' : (S.order.head[k] ?? ''));
for (const [k, id] of HEAD) {
  $('#' + id).addEventListener('input', e => {
    const el = e.target,
      st = headStart(el, k);
    if (!liveIn(el, st, txtOk(el.value, TXT.head, st))) {
      // неверное: в заказе — текст до правки (промежуточный не остаётся); у примера писать нечего
      if (!S.order.sample && S.order.head[k] !== st) {
        S.order.head[k] = st;
        renderOHead();
        persist();
      }
      return;
    }
    const was = realOrder();
    S.order.head[k] = e.target.value;
    if (was) {
      renderOrder();
      renderEditor();
      renderTarget();
    } else renderOHead();
    persist();
  });
  $('#' + id).addEventListener('change', e => {
    const el = e.target,
      st = headStart(el, k),
      v0 = liveOut(el, txtOk(el.value, TXT.head, st), t('maxTxt', { f: t('rf_head'), n: TXT.head }));
    if (v0 === undefined || S.order.sample) return;
    S.order.head[k] = v0;
    renderOHead();
    persist();
  });
}
// «шт» в списке: в состояние — только целое 1…LIM.qty (или не больше старого значения сверх предела)
function qtyShow(el, q) {
  const r = el.closest('.orow');
  if (r) r.querySelector('.olen small').textContent = '× ' + qtyT(num(q)) + ' ' + t('pcsShort');
}
$('#rows').addEventListener('input', e => {
  const i = e.target.dataset.q;
  if (i == null) return;
  const it = S.order.items[+i],
    st = F0.has(e.target) ? F0.get(e.target) : it.qty;
  // неверное — в заказе «шт» до правки (промежуточное, например 2 из «2,5», не остаётся)
  it.qty = liveIn(e.target, it.qty, numOk(e.target.value, 1, LIM.qty, true, st)) ? strictNum(e.target.value) : st;
  editQty(+i);
  renderTotals();
  qtyShow(e.target, it.qty);
  persist();
});
$('#rows').addEventListener('change', e => {
  const i = e.target.dataset.q;
  if (i == null) return;
  const it = S.order.items[+i],
    st = F0.has(e.target) ? F0.get(e.target) : it.qty,
    v = e.target.value,
    hint = isNaN(strictNum(v)) && String(v).trim() ? t('numBad', { v: valShort(v) }) : t('qtyInt', { n: LIM.qty }),
    v0 = liveOut(e.target, numOk(v, 1, LIM.qty, true, st), hint);
  if (v0 === undefined) return;
  it.qty = v0;
  editQty(+i);
  renderTotals();
  qtyShow(e.target, v0);
  persist();
});
$('#pMode').addEventListener('change', e => {
  S.price.mode = e.target.value;
  renderTotals();
  persist();
});
$('#pVal').addEventListener('input', e => {
  S.price.val = e.target.value;
  renderTotals();
  persist();
});
$('#pAlv').addEventListener('change', e => {
  S.price.alv = e.target.checked;
  renderTotals();
  persist();
});
// нижняя полоса «Заказа»: позиций, штук, листов
function barOrderHtml() {
  const tt = totals(),
    n = S.order.items.length;
  return `<b>${esc(t('itemsN', { n }))}</b> · ${esc(qtyT(tt.q))} ${esc(t('pcsShort'))} · ${tt.unknown ? '≥ ' : ''}${esc(sheetsWord(tt.sheets, S.lang))}`;
}
