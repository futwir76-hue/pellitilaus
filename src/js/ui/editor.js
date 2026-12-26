/* Вкладка «Профиль» (2.0.0): чертёж сверху, под ним одна панель из [Стороны] [Размеры] [Торцы].
   Стороны — цепочкой «начало · 40 · 135°↷ · 160 · … · конец»; правка одной стороны или края — в карточке
   (касание стороны или конечной точки на чертеже, или фишки в цепочке). Позиция заказа — в нижней панели «В заказ». */
const fig = $('#fig');
let figOut = {};
// что открыто на экране (не сохраняется): панель, выбранная сторона, выбранный край ('s' / 'e'), опора поворота при вводе угла
const PS = { panel: 'sides', sel: 0, edge: null, keep: null };
const ANGS = [45, 90, 120, 135, 150];
// основные стороны — без загиба / подгиба на краях (они показываются фишками): [первая, последняя]
function mainRange(p) {
  const n = p.segs.length - 1;
  if (n < 1) return [0, 0];
  if (n === 1 && edgeKind(p, 0)) {
    const a = num(p.segs[0]) <= num(p.segs[1]) ? 1 : 0;
    return [a, a];
  }
  let a = 0,
    b = n;
  if (edgeKind(p, 0)) a = 1;
  if (b > a && edgeKind(p, b)) b = n - 1;
  return [a, b];
}
// край e: что стоит ('' / 'hem' / 'nek') и номер его стороны
function edgeAt(p, e) {
  const n = p.segs.length - 1,
    [a, b] = mainRange(p),
    has = e === 's' ? a > 0 : b < n;
  return { i: e === 's' ? 0 : n, b: e === 's' ? 0 : n - 1, k: has ? edgeKind(p, e === 's' ? 0 : n) : '' };
}
function drawMain() {
  const p = S.prof,
    lb = $('#bLevel');
  if (lb) lb.classList.toggle('warn', needLevel(p));
  const W = fig.clientWidth,
    H = fig.clientHeight;
  if (!W || !H) return;
  const d = p.dims && p.dims[S.dhl];
  let hl = -1;
  if (PS.panel === 'sides') {
    if (PS.edge) {
      const E = edgeAt(p, PS.edge);
      if (E.k) hl = E.i;
    } else hl = PS.sel;
  }
  fig.classList.toggle('pick', !!S.dpick);
  figOut = {};
  fig.innerHTML = svgProfile(p, W, H, {
    ...scrSvg,
    fs: W < 520 ? 13 : 15,
    hl,
    dhl: S.dhl,
    pnum: S.dpick ? true : d ? [d.a, d.b] : false,
    psel: S.dpick,
    out: figOut,
  });
  dimVals();
}
const figRO = new ResizeObserver(drawMain);
figRO.observe(fig);
function renderRead() {
  const b = blank(S.prof),
    W = shW(),
    Lg = shL(),
    L = num(S.item.len),
    q = Math.max(1, num(S.item.qty, 1)),
    m2 = (b * L) / 1e6,
    n = b > 0 ? Math.max(Math.floor(W / b), Math.floor(Lg / b)) : 0,
    per = perSheet(b, L);
  $('#rBlank').textContent = fmtD(blankD(S.prof));
  $('#rInfo').textContent = t('bendsN', { n: Math.max(0, S.prof.segs.length - 1) });
  $('#rCoil').textContent = t('fromSheet', { w: mmL(W), l: mmL(Lg) });
  const st = $('#rStrips'),
    wt = $('#rWaste');
  if (!(b > 0)) {
    st.className = '';
    st.textContent = '—';
    wt.textContent = '';
  } else if (b > Math.max(W, Lg)) {
    st.className = 'warn';
    st.textContent = t('wider');
    wt.textContent = '';
  } else if (!(L > 0)) {
    st.className = '';
    st.textContent = strips(Math.floor(W / b) || n, S.lang);
    wt.textContent = t('stripsHint');
  } else if (L > Math.max(W, Lg) || (num(S.item.parts) >= 2 && splitLen(L, S.item.parts).n > 1)) {
    const sp = splitLen(L, S.item.parts);
    if (!sp) {
      st.className = 'warn';
      st.textContent = t('xNoSplit');
      wt.textContent = '';
    } else {
      const pp = perSheet(b, sp.pl);
      st.className = pp > 0 ? '' : 'warn';
      st.textContent = t('splitV', { n: sp.n, l: mmL(sp.pl) });
      wt.textContent =
        t('jointV', { o: mmL(sp.ov) }) +
        ' · ' +
        (pp > 0
          ? t('sheetsFor', { q: qtyT(qSum([q * sp.n])), s: sheetsWord(Math.ceil((q * sp.n) / pp), S.lang) })
          : t('xNoFit'));
    }
  } else if (!per) {
    st.className = 'warn';
    st.textContent = t('xNoFit');
    wt.textContent = '';
  } else {
    st.className = '';
    st.textContent = t('perSheetV', { n: per });
    wt.textContent = t('sheetsFor', { q: qtyT(q), s: sheetsWord(Math.ceil(q / per), S.lang) });
  }
  $('#rMarks').textContent = marksText(S.prof, t('hem'), S.lang, t('bendW'))
    .split('  ·  ')
    .map(m => m.replace(/ /g, '\u00a0'))
    .join('  ·  '); // гиб не рвётся при переносе
  $('#rPiece').textContent =
    L > 0 ? `${fmt(m2, 2)} ${t('m2')} · ${fmt(m2 * num(S.item.t, T_DEF) * matDens(S.item.mat), 1)} ${t('kg')}` : '—';
  renderBar();
}
/* шаблоны — в нижней панели: встроенные, свои (× удалить; подписи различимы — tplLabels), импорт / экспорт файлом */
function tplHtml() {
  return (
    `<div class="chips">` +
    PRESETS.map((p, i) => `<button class="chip" data-act="preset" data-i="${i}">${esc(presetLabel(p))}</button>`).join(
      ''
    ) +
    tplLabels(S.lib)
      .map((n, i) => {
        return `<span class="chip own"><button class="cb" data-act="lib" data-i="${i}">${esc(n)}</button><button class="cb del" data-act="libDel" data-i="${i}" aria-label="${esc(t('delTpl', { n }))}">×</button></span>`;
      })
      .join('') +
    `</div><div class="tplio"><button class="btn xs" data-act="tplImport" aria-label="${esc(t('tplImport'))}"><span aria-hidden="true">⤓ </span>${esc(t('tplImpS'))}</button><button class="btn xs" data-act="tplExport" aria-label="${esc(t('tplExport'))}"><span aria-hidden="true">⤒ </span>${esc(t('tplExpS'))}</button></div>`
  );
}
// панель шаблонов и открытые панели сохранения и импорта — заново (смена языка, библиотека изменилась)
function renderChips() {
  if (BS.cur === 'tpl') $('#bsMenuB').innerHTML = tplHtml();
  tsRender();
  tiRender();
}
/* цепочка сторон: фишки краёв на концах, между сторонами — угол и направление гиба */
function edgeChip(e) {
  const E = edgeAt(S.prof, e),
    v = E.k === 'hem' ? t('hem') : E.k === 'nek' ? t('nek') : '—';
  return `<button class="ch end${PS.edge === e ? ' on' : ''}" data-act="selEdge" data-e="${e}" aria-label="${esc(t(e === 's' ? 'edgeTS' : 'edgeTE'))}: ${esc(E.k ? v : t('edgeNo'))}"><small>${esc(t(e === 's' ? 'edgeS' : 'edgeE'))}</small>${esc(v)}</button>`;
}
function renderChain() {
  const p = S.prof,
    [a, b] = mainRange(p);
  let h = edgeChip('s');
  for (let i = a; i <= b; i++) {
    const L = fmtD(num(p.segs[i]));
    h += `<button class="ch${!PS.edge && PS.sel === i ? ' on' : ''}" data-act="selSide" data-i="${i}" aria-label="${esc(t('side', { i: i + 1 }))}: ${esc(L)} ${esc(t('mm'))}"><small>${i + 1}</small>${esc(L)}</button>`;
    if (i < b) {
      const bd = p.bends[i];
      h += `<span class="ang">${isHem(bd.a) ? esc(t('hem')) : esc(fmtD(num(bd.a))) + '°'}${bd.d > 0 ? '↶' : '↷'}</span>`;
    }
  }
  $('#chain').innerHTML = h + edgeChip('e');
}
/* карточка: одна сторона (длина, угол после неё, куда гнуть) или край (нет / загиб / подгиб, перевернуть) */
function renderCard() {
  const p = S.prof,
    n = p.segs.length - 1,
    [a, b] = mainRange(p),
    c = $('#card'),
    ae = document.activeElement;
  if (c.contains(ae) && ae.tagName === 'INPUT') return; // поле, в котором пишут, не перерисовываем
  if (PS.edge) {
    const e = PS.edge,
      E = edgeAt(p, e),
      k = E.k;
    c.innerHTML =
      `<div class="ctop"><h3>${esc(t(e === 's' ? 'edgeTS' : 'edgeTE'))}</h3><div class="nav"><button class="btn" data-act="cardX" aria-label="${esc(t('close'))}">✕</button></div></div>
    <div class="f"><span>${esc(t('edgeK'))}</span><div class="pills">${[
      ['', t('edgeNo')],
      ['hem', t('hemTag')],
      ['nek', t('edgeNek')],
    ]
      .map(
        ([v, l]) =>
          `<button class="pill${v === 'nek' && k !== 'nek' && !nekFits(p, e) ? ' dim' : ''}" data-act="edgeSet" data-k="${v}" aria-pressed="${k === v}">${esc(l)}</button>`
      )
      .join('')}</div></div>` +
      // полоса и угол края правятся, как поля стороны в 1.19 (другой угол — край становится обычной стороной)
      (k
        ? `<div class="f"><label for="L${E.i}">${esc(t('edgeStrip'))}</label><div class="in"><input id="L${E.i}" data-k="L" data-i="${E.i}" inputmode="decimal" autocomplete="off" value="${esc(p.segs[E.i])}"><span>${esc(t('mm'))}</span></div></div>
    <div class="f"><label for="A${E.b}">${esc(t('edgeAng'))}</label><div class="in"><input id="A${E.b}" data-k="A" data-i="${E.b}" inputmode="decimal" list="angs" autocomplete="off" value="${esc(p.bends[E.b].a)}"><span>°</span></div></div>`
        : '') +
      (k
        ? `<div class="f"><span>${esc(t('edgeFlipL'))}</span><div class="pills"><button class="pill" data-act="edgeFlip">${esc(t('edgeFlip'))}</button></div></div>`
        : '') +
      `<p class="hint">${esc(t(k === 'nek' ? 'edgeHNek' : k === 'hem' ? 'edgeHHem' : 'edgeHNone', nekTip()))}</p>`;
    return;
  }
  const i = Math.min(b, Math.max(a, PS.sel)),
    bd = i < b ? p.bends[i] : null;
  PS.sel = i;
  let h = `<div class="ctop"><h3>${esc(t('side', { i: i + 1 }))}</h3><div class="nav"><button class="btn" data-act="cPrev" aria-label="${esc(t('sPrev'))}"${i > a ? '' : ' disabled'}>‹</button><button class="btn" data-act="cNext" aria-label="${esc(t('sNext'))}"${i < b ? '' : ' disabled'}>›</button><button class="btn" data-act="del" data-i="${i}" aria-label="${esc(t('delSide', { i: i + 1 }))}"${b > a ? '' : ' disabled'}>🗑</button></div></div>
  <div class="f"><label for="L${i}">${esc(t('cLen'))}</label><div class="in"><input id="L${i}" data-k="L" data-i="${i}" inputmode="decimal" autocomplete="off" value="${esc(p.segs[i])}"><span>${esc(t('mm'))}</span></div></div>`;
  if (bd) {
    const A = num(bd.a);
    h += `<div class="f"><label for="A${i}">${esc(t('cBend', { i: i + 1, j: i + 2 }))}</label><div class="in"><input id="A${i}" data-k="A" data-i="${i}" inputmode="decimal" list="angs" autocomplete="off" value="${esc(bd.a)}" aria-label="${esc(t('angleAria', { i: i + 1, j: i + 2 }))}"><span>°</span></div></div>
    <div class="f"><span></span><div class="pills" id="cAngs">${ANGS.map(v => `<button class="pill" data-act="cAng" data-a="${v}" aria-pressed="${A === v}">${v}°</button>`).join('')}<button class="pill" data-act="cAng" data-a="0" aria-pressed="${A < 1}">${esc(t('hem'))}</button></div></div>
    <div class="f"><span>${esc(t('cDir'))}</span><div class="pills"><button class="pill" data-act="cDir" data-d="1" aria-pressed="${bd.d > 0}">${esc(t('left'))}</button><button class="pill" data-act="cDir" data-d="-1" aria-pressed="${bd.d < 0}">${esc(t('right'))}</button></div></div>`;
  } else h += `<p class="hint">${esc(t(b < n ? 'lastSideE' : 'lastSide'))}</p>`;
  c.innerHTML = h;
}
// номер правленой позиции в сообщениях: метка группы или место в заказе
const editNo = () => {
  const i = editPos();
  return i < 0 ? '?' : itemLabel(S.order.items[i]) || i + 1;
};
function renderEditor() {
  fixProf(S.prof);
  const p = S.prof,
    pn = $('#pname'),
    [a, b] = mainRange(p);
  if (document.activeElement !== pn) pn.value = p.name || '';
  pn.placeholder = (NAMES[p.key] && NAMES[p.key][S.lang]) || t('pname');
  PS.sel = Math.min(b, Math.max(a, PS.sel));
  renderChain();
  renderCard();
  $('#pnSn').textContent = b - a + 1;
  $('#pnDn').textContent = (p.dims || []).length || '';
  $('#bUndo').disabled = !S.hist.length;
  renderDims();
  renderEnds();
  const e = !!S.editId;
  $('#editing').hidden = !e;
  $('#eTxt').textContent = e ? t('editing', { n: editNo() }) : '';
  renderAddBtn();
}
function showPanel() {
  const P = PS.panel;
  document.querySelectorAll('.seg3 button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.p === P)));
  $('#pSides').hidden = P !== 'sides';
  $('#pDims').hidden = P !== 'dims';
  $('#pEnds').hidden = P !== 'ends';
  if (P !== 'dims' && S.dpick) {
    S.dpick = null;
    renderDims();
  }
  renderEnds();
  drawMain();
}
function selSide(i) {
  PS.edge = null;
  PS.sel = i;
  if (PS.panel !== 'sides') {
    PS.panel = 'sides';
    showPanel();
  } else drawMain();
  renderChain();
  renderCard();
}
function selEdge(e) {
  PS.edge = e;
  if (PS.panel !== 'sides') {
    PS.panel = 'sides';
    showPanel();
  } else drawMain();
  renderChain();
  renderCard();
}
/* «Толщина» (решение 49): поле показывает толщину, с которой позиция сохранится. Допустимая не из списка (0,45 из
   старого PDF) — один временный вариант на своём месте по порядку; стала другой — он убирается. S.item не меняется.
   Вне пределов, а при правке и не число («0.45abc» — останется как есть) — вариантом не становится, поле пустое */
function renderThk() {
  const el = $('#ithk'),
    raw = S.item.t,
    v = num(raw, T_DEF),
    ok = v >= LIM.t0 && v <= LIM.t1 && !(S.editId && typeof raw === 'string' && isNaN(strictNum(raw)));
  [...el.options].forEach(o => o.dataset.tmp && !(ok && num(o.value) === v) && o.remove());
  if (ok && ![...el.options].some(o => num(o.value) === v)) {
    const o = document.createElement('option');
    o.value = String(v);
    o.dataset.tmp = '1';
    el.insertBefore(o, [...el.options].find(x => num(x.value) > v) || null);
  }
  [...el.options].forEach(o => (o.textContent = `${fmtD(num(o.value))} ${t('mm')}`));
  el.value = String(v); // нет такого варианта — ничего не выбрано: браузер не подставит первый
}
function renderItem() {
  const it = S.item;
  $('#shW').value = S.sheet.w;
  $('#shL').value = S.sheet.l;
  $('#shOv').value = shOv();
  ['shW', 'shL', 'shOv', ...ITEM_LIVE].forEach(id => liveReset($('#' + id)));
  $('#ilen').value = it.len;
  $('#iqty').value = it.qty;
  $('#icol').value = it.color;
  if (document.activeElement !== $('#imat')) $('#imat').value = matName(it.mat);
  renderThk();
  $('#inote').value = it.note || '';
  $('#iparts').value = String(num(it.parts) >= 2 ? num(it.parts) : '');
}
/* торцы — заглушка «В разработке»: пример вида в объёме и выкройки на текущем профиле, параметры не нажимаются */
function renderEnds() {
  if (PS.panel !== 'ends') return;
  const p = S.prof,
    [a, b] = mainRange(p),
    ts = Math.min(b, a + 1),
    h = 20;
  $('#enSides').innerHTML = Array.from(
    { length: b - a + 1 },
    (_, k) => `<button class="pill" disabled aria-pressed="${a + k === ts}">${a + k + 1}</button>`
  ).join('');
  const V = vtx({ ...p, segs: p.segs.map(v => num(v)) }).slice(a, b + 2);
  if (V.length < 2) return;
  const cx = V.reduce((s, q) => s + q[0], 0) / V.length,
    cy = V.reduce((s, q) => s + q[1], 0) / V.length,
    A = V[ts - a],
    B = V[ts - a + 1];
  let nx = -(B[1] - A[1]),
    ny = B[0] - A[0];
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  if ((cx - (A[0] + B[0]) / 2) * nx + (cy - (A[1] + B[1]) / 2) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const tab = [A, B, [B[0] + nx * h, B[1] + ny * h], [A[0] + nx * h, A[1] + ny * h]];
  const iso = $('#enIso'),
    W = iso.clientWidth,
    H = iso.clientHeight;
  if (W && H) {
    const Lz = Math.max(150, blank(p) * 1.2),
      ka = Math.cos(Math.PI / 5) * 0.55,
      kb = Math.sin(Math.PI / 5) * 0.55,
      pr = (q, z) => [q[0] + z * ka, q[1] + z * kb];
    const raw = [];
    V.concat(tab).forEach(q => raw.push(pr(q, 0), pr(q, Lz)));
    const x0 = Math.min(...raw.map(q => q[0])),
      x1 = Math.max(...raw.map(q => q[0])),
      y0 = Math.min(...raw.map(q => q[1])),
      y1 = Math.max(...raw.map(q => q[1]));
    const k = Math.min((W - 30) / (x1 - x0 || 1), (H - 30) / (y1 - y0 || 1)),
      ox = (W - (x1 - x0) * k) / 2 - x0 * k,
      oy = (H + (y1 - y0) * k) / 2 + y0 * k,
      P = (q, z) => {
        const v = pr(q, z);
        return (ox + v[0] * k).toFixed(1) + ',' + (oy - v[1] * k).toFixed(1);
      };
    const poly = (a2, f, st) =>
      `<polygon points="${a2.join(' ')}" fill="${f}" stroke="${st || 'var(--ink)'}" stroke-width="1.3" stroke-linejoin="round"/>`;
    let s = '';
    for (let i = 0; i < V.length - 1; i++)
      s += poly([P(V[i], 0), P(V[i + 1], 0), P(V[i + 1], Lz), P(V[i], Lz)], i % 2 ? 'var(--sheet)' : 'var(--grid)');
    s += poly(
      tab.map(q => P(q, 0)),
      'color-mix(in srgb,var(--sel) 30%,var(--sheet))',
      'var(--sel)'
    );
    iso.innerHTML = s + `<text x="8" y="16" font-size="12" fill="var(--mute)">${esc(t('enIsoT'))}</text>`;
  }
  const fl = $('#enFlat'),
    FW = fl.clientWidth,
    FH = fl.clientHeight,
    segs = p.segs.slice(a, b + 1).map(v => num(v)),
    tot = segs.reduce((x, y) => x + y, 0) || 1;
  if (FW && FH) {
    const L = 600,
      k = Math.min((FW - 60) / (L + h), (FH - 40) / tot),
      x0 = (FW - (L + h) * k) / 2 + h * k,
      y0 = (FH - tot * k) / 2;
    let s = `<rect x="${x0}" y="${y0}" width="${L * k}" height="${tot * k}" fill="var(--sheet)" stroke="var(--ink)" stroke-width="1.4"/>`,
      c = 0;
    segs.forEach((l, j) => {
      const y = y0 + c * k,
        hh = l * k;
      if (a + j === ts)
        s += `<rect x="${x0 - h * k}" y="${y}" width="${h * k}" height="${hh}" fill="color-mix(in srgb,var(--sel) 30%,var(--sheet))" stroke="var(--sel)" stroke-width="1.2"/><line x1="${x0}" y1="${y}" x2="${x0}" y2="${y + hh}" stroke="var(--ink)" stroke-dasharray="4 3"/>`;
      c += l;
      if (j < segs.length - 1) {
        const yy = y0 + c * k;
        s += `<line x1="${x0}" y1="${yy}" x2="${x0 + L * k}" y2="${yy}" stroke="var(--mute)" stroke-dasharray="6 4"/>`;
        if (a + j === ts || a + j + 1 === ts)
          s += `<line x1="${x0 - h * k - 4}" y1="${yy}" x2="${x0}" y2="${yy}" stroke="var(--paint)" stroke-width="2.4"/>`;
      }
      s += `<text x="${x0 + (L * k) / 2}" y="${y + hh / 2 + 4}" text-anchor="middle" font-size="12" fill="var(--mute)">${a + j + 1}: ${esc(fmtD(l))}</text>`;
    });
    fl.innerHTML = s;
  }
}
/* габаритные размеры (панель «Размеры») */
const DSYM = { h: '↔', v: '↕', d: '↗' },
  DKEY = { h: 'dimH', v: 'dimV', d: 'dimD' };
const dimShow = d => String(dimShown(S.prof, d));
// «↔ 1–3: 250 мм» — для сообщения о фактических габаритах
const dimText = ({ d, v }) => `${DSYM[d.ax]} ${d.a + 1}–${d.b + 1}: ${fmtD(v)} ${t('mm')}`;
function renderDims() {
  const ds = S.prof.dims || [];
  $('#dims').innerHTML = ds
    .map((d, i) => {
      let op = `<option value="">${esc(t('dimAuto'))}</option>`;
      for (let j = d.a; j < d.b; j++)
        op += `<option value="s${j}"${d.s === j ? ' selected' : ''}>${esc(t('side', { i: j + 1 }))}</option>`;
      for (let k = Math.max(0, d.a - 1); k <= d.b - 2; k++)
        op += `<option value="k${k}"${d.k === k ? ' selected' : ''}>${esc(t('bend', { i: k + 1, j: k + 2 }))}</option>`;
      const pr = dimPair(S.prof, d);
      return `<div class="dim${S.dhl === i ? ' on' : ''}"><div class="dh"><span class="lab">${esc(t('dimRow', { n: i + 1, a: d.a + 1, b: d.b + 1 }))}</span><button class="x" data-act="dimDel" data-i="${i}" aria-label="${esc(t('dimDel', { n: i + 1 }))}">×</button></div><div class="db"><span class="dax" role="group">${DAX.map(a => `<button data-act="dimAx" data-i="${i}" data-ax="${a}" aria-pressed="${d.ax === a}" title="${esc(t(DKEY[a]))}" aria-label="${esc(t(DKEY[a]))}">${DSYM[a]}</button>`).join('')}</span><span class="inp"><input data-dv="${i}" inputmode="decimal" autocomplete="off" value="${esc(dimShow(d))}" aria-label="${esc(t('dimVal', { n: i + 1 }))}"><span>${esc(t('mm'))}</span></span>${pr ? `<span class="hint">${esc(t('dimPairTag'))}</span>` : `<label class="inp"><span>${esc(t('dimSide'))}</span><select data-ds="${i}">${op}</select></label>`}</div></div>`;
    })
    .join('');
  const b = $('#bDim');
  b.setAttribute('aria-pressed', String(!!S.dpick));
  b.textContent = S.dpick ? t('cancel') : t('addDim');
  const m = $('#dimMsg');
  m.className = S.dpick ? 'status' : 'hint';
  m.textContent = S.dpick ? t(S.dpick.length ? 'dimPick2' : 'dimPick1') : ds.length ? t('dimNote') : t('dimsHint2');
  $('#pnDn').textContent = ds.length || '';
}
// числа размеров обновляются при любой правке сторон и углов (кроме поля, в котором сейчас пишут)
function dimVals() {
  document.querySelectorAll('#dims input[data-dv]').forEach(el => {
    const d = S.prof.dims && S.prof.dims[+el.dataset.dv];
    if (d && document.activeElement !== el) el.value = dimShow(d);
  });
}
$('#dims').addEventListener('focusin', e => {
  const i = e.target.dataset.dv;
  if (i == null) return;
  S.dhl = +i;
  document.querySelectorAll('.dim').forEach((r, k) => r.classList.toggle('on', k === S.dhl));
  drawMain();
});
$('#dims').addEventListener('focusout', e => {
  if (e.target.dataset.dv == null) return;
  S.dhl = -1;
  document.querySelectorAll('.dim').forEach(r => r.classList.remove('on'));
  drawMain();
});
$('#dims').addEventListener('change', e => {
  const tg = e.target,
    p = S.prof;
  if (tg.dataset.ds != null) {
    const d = p.dims[+tg.dataset.ds];
    push();
    delete d.s;
    delete d.k;
    if (tg.value[0] === 's') d.s = +tg.value.slice(1);
    else if (tg.value[0] === 'k') d.k = +tg.value.slice(1);
    $('#bUndo').disabled = false;
    persist();
    return;
  }
  if (tg.dataset.dv == null) return;
  const d = p.dims[+tg.dataset.dv],
    T0 = strictNum(tg.value),
    T = rndMm(T0);
  if (isNaN(T0) || T0 < 0) {
    toast(t('numBad', { v: valShort(tg.value) }));
    tg.value = dimShow(d);
    return;
  }
  if (T === dimShown(p, d)) {
    tg.value = dimShow(d);
    return;
  }
  const r = dimSolve(p, d, T);
  if (!r) {
    toast(t('dimFail', { v: fmtD(T) }));
    tg.value = dimShow(d);
    return;
  }
  // сторона, которую подгоняет размер, — в пределах (или не больше прежней, уже сверх предела) (2.1.5)
  if (r.j != null && !numOk(r.L, 0, LIM.seg, false, p.segs[r.j])) {
    toast(t('maxSeg', { n: LIM.seg }));
    tg.value = dimShow(d);
    return;
  }
  push();
  const msg = [],
    off = dimOff(p, d, T, r);
  if (r.k != null) {
    if (r.k < 0) {
      p.rot = r.A;
      msg.push(t('dimSetR'));
    } else {
      p.bends[r.k].a = r.A;
      msg.push(t('dimSetA', { i: r.k + 1, j: r.k + 2, v: fmtD(r.A) }));
    }
  }
  if (r.j != null) {
    p.segs[r.j] = r.L;
    msg.unshift(t('dimSet', { i: r.j + 1, v: fmtD(r.L) }));
  }
  // целые мм и градусы: какие габариты получились на самом деле, если не те, что просили (решение 53)
  if (off.length) msg.push(t('dimGot', { l: off.map(dimText).join(', ') }));
  toast(msg.join(' · '), false, off.length ? 7000 : undefined);
  profChanged(true);
});
// касание чертежа: при выборе точек размера — точка; иначе сторона (карточка стороны) или конечная точка / полоса края (карточка края)
fig.addEventListener('click', e => {
  const r = fig.getBoundingClientRect(),
    x = e.clientX - r.left,
    y = e.clientY - r.top;
  if (S.dpick) {
    if (!figOut.V) return;
    let k = -1,
      best = 36;
    figOut.V.forEach((V, i) => {
      const dd = Math.hypot(V[0] - x, V[1] - y);
      if (dd < best) {
        best = dd;
        k = i;
      }
    });
    if (k < 0 || S.dpick.includes(k)) return;
    S.dpick.push(k);
    if (S.dpick.length < 2) {
      renderDims();
      drawMain();
      return;
    }
    const [a, b] = S.dpick,
      V = figOut.V,
      ax = Math.abs(V[b][0] - V[a][0]) >= Math.abs(V[b][1] - V[a][1]) ? 'h' : 'v';
    push();
    const p = S.prof;
    p.dims = (p.dims || []).concat({ a: Math.min(a, b), b: Math.max(a, b), ax });
    fixDims(p);
    S.dpick = null;
    profChanged(true);
    return;
  }
  if (!figOut.S || !figOut.S.length) return;
  const p = S.prof,
    [a, b] = mainRange(p),
    V = figOut.V;
  const ds = (A, B) => {
    const dx = B[0] - A[0],
      dy = B[1] - A[1],
      l = dx * dx + dy * dy || 1,
      u = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / l));
    return Math.hypot(A[0] + u * dx - x, A[1] + u * dy - y);
  };
  let best = null;
  figOut.S.forEach(([A, B], i) => {
    const d = ds(A, B);
    if (d < 28 && (!best || d < best.d)) best = { d, i };
  });
  const E = [
    ['s', V[0]],
    ['e', V[V.length - 1]],
  ]
    .map(([w, P]) => ({ w, d: Math.hypot(P[0] - x, P[1] - y) }))
    .sort((u, v) => u.d - v.d)[0];
  if (E.d < 22 && (!best || E.d <= best.d + 8)) {
    selEdge(E.w);
    return;
  }
  if (!best) return;
  if (best.i < a) selEdge('s');
  else if (best.i > b) selEdge('e');
  else selSide(best.i);
});
// после переноса из эскиза: подсветить вкладку «Размеры» на несколько секунд — габариты ставятся там
let flashT = 0;
function dimFlash() {
  const b = $('#pnD');
  b.classList.add('flash');
  clearTimeout(flashT);
  flashT = setTimeout(() => b.classList.remove('flash'), 6000);
  toast(t('skDimToast'));
}
function push() {
  S.hist.push(JSON.stringify(S.prof));
  if (S.hist.length > 60) S.hist.shift();
}
function profChanged(full) {
  if (full) renderEditor();
  else {
    renderChain();
    $('#bUndo').disabled = !S.hist.length;
  }
  drawMain();
  renderRead();
  persist();
}
// ввод угла: самая длинная сторона остаётся на месте (опора запоминается при входе в поле)
function keepRot() {
  const k = PS.keep;
  if (!k) return;
  const p = S.prof,
    r = (((num(p.rot) + k.d0 - dirOf(p, k.j)) % 360) + 360) % 360;
  p.rot = (Math.round(r * 100) / 100) % 360;
}
let snap = null;
const card = $('#card');
card.addEventListener('focusin', e => {
  const tg = e.target;
  if (!tg.dataset.k) return;
  snap = JSON.stringify(S.prof);
  PS.keep = null;
  if (tg.dataset.k === 'A') {
    const j = longIdx(S.prof);
    PS.keep = { j, d0: dirOf(S.prof, j) };
  }
});
// сторона и угол (2.1.5): в профиль — только число в пределах, сразу целое (решение 53); иначе поле красное, в профиле — значение до правки
const sideOk = (tg, o) => numOk(tg.value, 0, tg.dataset.k === 'L' ? LIM.seg : 180, false, o);
card.addEventListener('input', e => {
  const tg = e.target,
    i = +tg.dataset.i;
  if (tg.dataset.k === 'L') {
    const o = F0.has(tg) ? F0.get(tg) : S.prof.segs[i];
    S.prof.segs[i] = liveIn(tg, S.prof.segs[i], sideOk(tg, o)) ? rndMm(tg.value) : o;
  } else if (tg.dataset.k === 'A') {
    const o = F0.has(tg) ? F0.get(tg) : S.prof.bends[i].a;
    S.prof.bends[i].a = liveIn(tg, S.prof.bends[i].a, sideOk(tg, o)) ? rndA(tg.value) : o;
    keepRot();
    const v = num(tg.value, -1) < 0 ? -1 : rndA(tg.value);
    card.querySelectorAll('#cAngs .pill').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.a === v)));
  } else return;
  profChanged(false);
});
card.addEventListener('change', e => {
  const tg = e.target,
    i = +tg.dataset.i;
  if (!tg.dataset.k) return;
  const L = tg.dataset.k === 'L',
    o = F0.has(tg) ? F0.get(tg) : L ? S.prof.segs[i] : S.prof.bends[i].a,
    good = sideOk(tg, o),
    hint = isNaN(strictNum(tg.value))
      ? t('numBad', { v: valShort(tg.value) })
      : L
        ? t('maxSeg', { n: LIM.seg })
        : t('maxAng');
  liveOut(tg, good, hint);
  const v = good ? (L ? rndMm : rndA)(tg.value) : o;
  if (good) tg.value = v; // дробное в поле — целым
  if (L) S.prof.segs[i] = v;
  else if (tg.dataset.k === 'A') {
    S.prof.bends[i].a = v;
    tg.value = v;
    keepRot();
  }
  if (snap && snap !== JSON.stringify(S.prof)) S.hist.push(snap);
  snap = JSON.stringify(S.prof);
  profChanged(false);
});
card.addEventListener('focusout', e => {
  if (e.target.dataset.k)
    setTimeout(() => {
      if (!card.contains(document.activeElement)) renderCard();
    }, 0);
});
// название профиля (2.1.5): не длиннее TXT.name или прежнего; длиннее — поле красное, в профиле прежнее
$('#pname').addEventListener('input', e => {
  const el = e.target,
    o = F0.has(el) ? F0.get(el) : S.prof.name;
  S.prof.name = liveIn(el, S.prof.name, txtOk(el.value, TXT.name, o)) ? el.value : o;
  persist();
  renderBar();
});
$('#pname').addEventListener('change', e => {
  const el = e.target;
  liveOut(
    el,
    txtOk(el.value, TXT.name, F0.has(el) ? F0.get(el) : S.prof.name),
    t('maxTxt', { f: t('rf_name'), n: TXT.name })
  );
});
/* поля позиции (2.1.5): длина и количество — строго число (пусто — черновик без значения), количество целое;
   цвет и примечание — не длиннее предела или прежнего; толщина и «частей» — выбор из списка */
const ITEM_LIVE = ['ilen', 'iqty', 'icol', 'inote'];
const itemKeys = { ilen: 'len', iqty: 'qty', icol: 'color', ithk: 't', inote: 'note', iparts: 'parts' };
const itemOk = {
  ilen: (v, o) => v.trim() === '' || numOk(v, 0, LIM.len, false, o),
  iqty: (v, o) => v.trim() === '' || numOk(v, 1, LIM.qty, true, o),
  icol: (v, o) => txtOk(v, TXT.color, o),
  inote: (v, o) => txtOk(v, TXT.note, o),
};
const itemHint = (id, v) =>
  (id === 'ilen' || id === 'iqty') && isNaN(strictNum(v))
    ? t('numBad', { v: valShort(v) })
    : id === 'ilen'
      ? t('maxLen', { n: fmt(LIM.len, 0) })
      : id === 'iqty'
        ? t('qtyInt', { n: LIM.qty })
        : t('maxTxt', { f: t(id === 'icol' ? 'rf_color' : 'rf_note'), n: id === 'icol' ? TXT.color : TXT.note });
// длина — целая (решение 53); количество дробным не бывает (itemOk)
const itemVal = (id, v) =>
  (id === 'ilen' || id === 'iqty') && v.trim() !== '' ? (id === 'ilen' ? rndMm(v) : strictNum(v)) : v;
for (const id in itemKeys) {
  const k = itemKeys[id],
    el = $('#' + id),
    ok = itemOk[id] || (() => true),
    o0 = () => (F0.has(el) ? F0.get(el) : S.item[k]);
  el.addEventListener('input', () => {
    const o = o0();
    S.item[k] = liveIn(el, S.item[k], ok(el.value, o)) ? itemVal(id, el.value) : o;
    el.closest('label').classList.remove('err');
    if (id === 'ithk') renderThk(); // выбрана другая — временный вариант убрать
    renderRead();
    persist();
  });
  // неверное остаётся в поле с красной рамкой (в состоянии — значение до правки), «Добавить» о нём скажет
  if (itemOk[id])
    el.addEventListener('change', () => {
      if (ok(el.value, o0())) {
        liveOut(el, true);
        if (id === 'ilen') el.value = S.item.len;
      } else toast(itemHint(id, el.value));
    });
}
// материал: своё название не длиннее TXT.mat (раньше обрезалось молча); известное — ключом
$('#imat').addEventListener('input', e => {
  const el = e.target,
    o = F0.has(el) ? F0.get(el) : S.item.mat;
  S.item.mat = liveIn(el, S.item.mat, el.value.trim().length <= TXT.mat) ? matKey(el.value) : o;
  renderRead(); // вес — по плотности материала
  persist();
});
$('#imat').addEventListener('change', e => {
  liveOut(e.target, e.target.value.trim().length <= TXT.mat, t('maxTxt', { f: t('rf_mat'), n: TXT.mat }));
  e.target.value = matName(S.item.mat);
});
for (const [id, k] of [
  ['shW', 'w'],
  ['shL', 'l'],
]) {
  // размер листа (2.1.5): строго число больше 0, целое (решение 53), верхнего предела нет; иначе прежнее с подсказкой
  const el = $('#' + id),
    good = () => strictNum(el.value) > 0 && rndMm(el.value) > 0;
  // неверное — в состоянии и хранилище значение до правки (промежуточное не остаётся)
  el.addEventListener('input', () => {
    const ok = good();
    liveIn(el, S.sheet[k], ok);
    S.sheet[k] = ok ? rndMm(el.value) : F0.get(el);
    renderRead();
    renderTotals();
    persist();
  });
  el.addEventListener('change', () => {
    const ok = good();
    liveOut(el, ok, t('sheetBad'));
    if (ok) el.value = S.sheet[k];
  });
}
// нахлёст стыка: 0…1000 мм (как раньше), неверное — подсказка (раньше молча не применялось)
$('#shOv').addEventListener('input', e => {
  const el = e.target;
  // в F0 — само поле ov (может не быть: тогда нахлёст по умолчанию и поле не пишется)
  const ok = numOk(el.value, 0, 1000);
  liveIn(el, S.sheet.ov, ok);
  const v = ok ? rndMm(el.value) : F0.get(el);
  if (v === undefined) delete S.sheet.ov;
  else S.sheet.ov = v;
  renderRead();
  renderOrder();
  persist();
});
$('#shOv').addEventListener('change', e => {
  const ok = numOk(e.target.value, 0, 1000);
  liveOut(e.target, ok, t('ovBad', { n: 1000 }));
  e.target.value = shOv();
});
