/* Лист заказа: текст, страницы A4 на canvas, PDF/PNG, данные заказа внутри PDF и «Открыть из PDF». */
const fiDate = (s, lang) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(LOCALE[lang]) : '';
};
const today = lang => new Date().toLocaleDateString(LOCALE[lang]);
function orderText() {
  const L = S.sheetLang,
    s = SH[L],
    h = S.order.head,
    tt = totals(),
    ns = nestOrder(),
    out = [`${s.title} ${today(L)}`],
    shapes = shapeList(),
    SN = new Map();
  [
    [s.site, h.site],
    [s.client, h.client],
    [s.contact, h.contact],
    [s.phone, h.phone],
    [s.delivery, fiDate(h.date, L)],
    [s.notes, h.note],
  ].forEach(([k, v]) => v && out.push(`${k}: ${v}`));
  out.push('');
  // 1) формы: одна форма — один раз, под ней все детали этой формы
  shapes.forEach(sh => {
    const it = sh.it,
      c = sh.items[0].c,
      q = qSum(sh.items.map(e => e.c.q)),
      qr = sh.items.reduce((a, e) => a + qRnd(e.c.q), 0);
    sh.items.forEach(e => SN.set(e.it, sh.no));
    out.push(
      `${s.shape} ${sh.no}. ${[...new Set(sh.items.map(e => pname(e.it.prof, L) || s.profile))].join(' · ')}: ${s.blank.toLowerCase()} ${fmtD(blankD(it.prof), L)} ${s.mm}, ${matOr(it, L)}${it.color || s.noColor}, ${fmtD(num(it.t, 0.5), L)} ${s.mm} — ${qtyR(q, L, qr)}`
    );
    out.push(`   ${s.sides} ${sidesText(it.prof, L)} ${s.mm}; ${s.angles.toLowerCase()} ${angText(it.prof, s.hem, L)}`);
    out.push(`   ${s.bends}: ${marksText(it.prof, s.hem, L, s.bendW)}`);
    if (it.prof.dims)
      out.push(
        `   ${s.dims}: ${it.prof.dims.map(d => `${DSYM[d.ax]} ${fmtD(dimShown(it.prof, d), L)} ${s.mm} (${d.a + 1}–${d.b + 1})`).join(', ')}`
      );
    // деталь с примечанием — «*», примечание целиком — в сводке
    out.push(`   ${s.partsT}: ${sh.items.map(e => partEntry(e, L) + (e.it.note ? ' *' : '')).join('  ·  ')}`);
    if (sh.items.some(e => e.it.note)) out.push(`   ${s.noteMark}`);
    out.push(`   ${s.sheets} ${shT(L)}: ${shapeNos(sh, ns, s)}`);
  });
  // 2) сводка: все детали по группам
  out.push('', `== ${s.summary} ==`);
  let cg = 0;
  orderedItems().forEach(({ it, g }, k) => {
    const c = itemCalc(it),
      lb = itemLabel(it) || '#' + (k + 1);
    if (g !== cg && (g || k)) {
      cg = g;
      out.push(`== ${g ? g.name + (g.code ? ' (' + g.code + ')' : '') : s.noGroup} ==`);
    }
    out.push(
      `${lb} — ${s.shape.toLowerCase()} ${SN.get(it)} · ${pname(it.prof, L) || s.profile}${it.side ? ' · ' + s['side' + it.side] : ''}: ${s.length.toLowerCase()} ${mmL(it.len, L)} ${s.mm}, ${qtyR(c.q, L)}, ${matOr(it, L)}${it.color || s.noColor}, ${fmtD(num(it.t, 0.5), L)} ${s.mm}`
    );
    if (c.n > 1)
      out.push(
        `   ${s.joint}: ${s.jointV(c.n, mmL(c.pl, L), mmL(c.ov, L))}${itemLabel(it) ? ' — ' + partLabels(it, c.n) : ''}`
      );
    cg = g;
    if (it.note) out.push(`   ${s.note} ${it.note}`);
  });
  if (S.order.items.some(it => it.side)) out.push('', s.labelsNote);
  // 3) раскрой: по листам — полосы и детали в них
  if (ns.sheets.length) {
    out.push('', `== ${s.cut} ==`, s.cutNote);
    nestGroups(ns).forEach(gr => {
      const sh = gr.sh;
      out.push(`${sheetHead(gr, ns, L)}`);
      sh.strips.forEach(st =>
        out.push(
          `   ${s.strip} ${fmtD(stripH(st), L)}: ${st.pcs.map(p => `${p.lb} ${mmL(p.l, L)}${p.r ? ' ↻' : ''}`).join(', ')}`
        )
      );
    });
  }
  const ex = exclLines(ns, L);
  if (ex.length) out.push('', `== ${s.exTitle} ==`, ...ex);
  out.push(
    '',
    `${s.total}: ${qtyT(tt.q, L)} ${s.pcs}, ${fmt(tt.jm, 1, L)} ${s.jm}, ${fmt(tt.m2, 2, L)} ${s.m2}, ${tt.unknown ? '≥' : ''}${s.sheetsWord(tt.sheets)} ${shT(L)}${tt.sheets && !tt.unknown ? `, ${s.waste} ${fmt(tt.waste, 0, L)} %` : ''}`,
    ...(tt.unknown ? [s.cutPartial(ns.excl.length, ns.pcs - ns.placed)] : []),
    s.foot[1],
    s.att
  );
  return out.join('\n');
}
// материал перед цветом: «Maalattu teräs, RAL 9002» (не указан — ничего)
const matOr = (it, L) => (it.mat ? matName(it.mat, L) + ', ' : '');
/* листы раскроя, где режется форма: «nro 1–3, 5 (ks. leikkauskaava)» — по каждой позиции отдельно (решение 46):
   позиция без длины или невлезающая не убирает номера остальных; у неразложенных — причина, одинаковые вместе
   («#3, #4 — pituus puuttuu»); частично вошедшая — сколько деталей не вошло («A1V ×2 — yli rajan 5000») */
function shapeNos(sh, ns, s) {
  const set = new Set(),
    why = new Map();
  sh.items.forEach(e => {
    const r = ns.st[e.i]; // по месту позиции в заказе: id может повторяться
    if (!r) return;
    r.nos.forEach(n => set.add(n));
    if (r.why) {
      const w = s[whyKey(r.why)];
      if (!why.has(w)) why.set(w, []);
      why.get(w).push(r.placed ? `${r.lb} ×${r.total - r.placed}` : r.lb);
    }
  });
  const out = set.size ? [`${s.sheetNos} ${nosText(set)} (${s.cutRef})`] : [];
  why.forEach((lbs, w) => out.push(`${lbs.join(', ')} — ${w}`));
  return out.join('; ') || '—';
}
// одинаковые листы подряд (те же полосы и метки) — одной схемой «Лист 2–4 (3 шт)»
function nestGroups(ns) {
  const out = [];
  let prev = '';
  ns.sheets.forEach(sh => {
    const k = JSON.stringify([
      sh.mat,
      sh.color,
      sh.t,
      sh.dir,
      sh.strips.map(st => [st.h, st.pcs.map(p => [p.lb, p.len, p.h])]),
    ]);
    if (k === prev) out[out.length - 1].to = sh.no;
    else out.push({ sh, to: sh.no });
    prev = k;
  });
  return out;
}
function sheetHead(gr, ns, L) {
  const s = SH[L],
    sh = gr.sh,
    n = gr.to - sh.no + 1,
    A = shW() * shL(),
    w = A > 0 ? Math.max(0, (1 - sh.area / A) * 100) : 0;
  return `${s.sheetNo} ${sh.no}${n > 1 ? `–${gr.to} (${n} ${s.pcs})` : ''}/${ns.sheets.length} · ${sh.mat ? matName(sh.mat, L) + ' · ' : ''}${sh.color || s.noColor} · ${fmtD(sh.t, L)} ${s.mm} · ${shT(L)} · ${s.waste} ${fmt(w, 0, L)} %`;
}
// деталь в списке под чертежом: метка, длина, части стыка, количество (не 1 — как сохранено, с пометкой округления)
const partEntry = (e, L) =>
  `${e.ref}: ${mmL(e.it.len, L)} ${SH[L].mm}${e.c.n > 1 ? ` (${e.c.n} × ${mmL(e.c.pl, L)})` : ''}${e.c.q !== 1 ? `, ${qtyR(e.c.q, L)}` : ''}`;
const svgImg = src =>
  new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
const expSvg = {
  ink: '#121518',
  paint: '#d2341a',
  hv: '#000',
  bg: '#ffffff',
  mute: '#3b4146',
  font: 'Arial,Helvetica,sans-serif',
};
function clip(x, s, w) {
  s = String(s);
  if (x.measureText(s).width <= w) return s;
  while (s.length > 1 && x.measureText(s + '…').width > w) s = s.slice(0, -1);
  return s + '…';
}
/* подпись схемы раскроя: ставит шрифт. Дробное число длиннее целого — чтобы оно не обрезалось и не налезало на соседнее
   там, где целое помещалось, шрифт уменьшается до ширины w (не мельче 9 px); у целых — всегда fs, как раньше */
function fitFont(x, s, w, wt, fs, ff, frac) {
  x.font = `${wt} ${fs}px ${ff}`;
  const m = frac ? x.measureText(s).width : 0;
  if (m > w) x.font = `${wt} ${Math.max(9, Math.floor(((fs * w) / m) * 10) / 10)}px ${ff}`;
}
/* данные листа для раскладки (sheetlay.js, решение 46): шапка, плитки форм, сводка, раскрой — строки на языке листа */
function sheetDoc(L, shapes, ns, tt) {
  const s = SH[L],
    h = S.order.head;
  return {
    head: {
      cells: [
        [s.site, h.site],
        [s.delivery, fiDate(h.date, L)],
        [s.client, h.client],
        [s.contact, h.contact],
        [s.phone, h.phone],
        [
          s.total,
          `${qtyT(tt.q, L)} ${s.pcs} · ${fmt(tt.jm, 1, L)} ${s.jm} · ${fmt(tt.m2, 2, L)} ${s.m2} · ${tt.unknown ? '≥' : ''}${s.sheetsWord(tt.sheets)} ${shT(L)}`,
        ],
      ],
      warn: tt.unknown ? s.cutPartial(ns.excl.length, ns.pcs - ns.placed) : '',
      note: [s.notes, h.note],
      cont: s.cont,
    },
    tiles: shapes.map(sh => shapeTile(sh, ns, L)),
    sum: sumDoc(L, shapes),
    cut: cutDoc(L, shapes, ns, tt),
    foot: s.foot,
  };
}
/* раскрой (решения 26, 46): схемы листов (одинаковые подряд — одной схемой) и полный перечень исключённого;
   раздел есть, если есть хоть один лист или исключённая позиция; при неполном раскрое — предупреждение */
function cutDoc(L, shapes, ns, tt) {
  const s = SH[L],
    SN = new Map();
  if (!ns.sheets.length && !ns.excl.length) return null;
  shapes.forEach(sh => sh.items.forEach(e => SN.set(e.i, sh.no)));
  return {
    title: s.cut,
    note: ns.sheets.length ? s.cutNote : '',
    warn: tt.unknown ? s.cutPartial(ns.excl.length, ns.pcs - ns.placed) : '',
    sheets: nestGroups(ns).map(gr => ({ head: sheetHead(gr, ns, L), d: gr })),
    exTitle: s.exTitle,
    excl: exclLines(ns, L).map((t, i) => ({
      s: t,
      cont: `${ns.excl[i].lb} (${s.shape.toLowerCase()} ${SN.get(ns.excl[i].i)}) – ${s.cont}`,
    })),
  };
}
/* сводка, вариант Б (решение 46): по группам; у каждой позиции колонка названия (своё целиком, без своего —
   автоматическое на языке листа, у свободного профиля — «Profiili»), количество как сохранено с пометкой округления,
   примечание — строкой «Huom.: …» под позицией; cont — метка продолжения «A1V (muoto 1) – jatkuu» */
function sumDoc(L, shapes) {
  const s = SH[L],
    SN = new Map(),
    rows = [];
  shapes.forEach(sh => sh.items.forEach(e => SN.set(e.i, sh.no)));
  let cg = 0;
  orderedItems().forEach(({ it, i, g }, k) => {
    if (g !== cg && (g || rows.length))
      rows.push({ head: g ? g.name + (g.code ? ' (' + g.code + ')' : '') : s.noGroup });
    cg = g;
    const c = itemCalc(it),
      lb = itemLabel(it) || '#' + (k + 1),
      r = qRnd(c.q);
    rows.push({
      cells: [
        lb,
        String(SN.get(i)),
        pname(it.prof, L) || s.profile,
        mmL(it.len, L),
        c.n > 1 ? `${c.n} × ${mmL(c.pl, L)} · ${s.ovShort} ${mmL(c.ov, L)}` : '—',
        qtyT(c.q, L) + (r === c.q ? '' : ` (${s.qRound(r)})`),
        it.mat ? matName(it.mat, L) : '—',
        it.color || '—',
        fmtD(num(it.t, 0.5), L),
      ],
      note: it.note ? `${s.note}: ${it.note}` : '',
      cont: `${lb} (${s.shape.toLowerCase()} ${SN.get(i)}) – ${s.cont}`,
    });
  });
  return {
    title: s.summary,
    cols: [
      [s.colLabel, 112],
      [s.shape, 80],
      [s.colName, 196],
      [`${s.length}, ${s.mm}`, 96, true],
      [s.joint, 176],
      [s.pcs, 112],
      [s.mat, 136],
      [s.color, 132],
      [s.mm, 60, true],
    ],
    rows,
  };
}
/* плитка формы (решение 46): все разные названия позиций формы (без своего — автоматическое, у свободного профиля —
   «Profiili»); строки: развёртка и количество, материал, стороны, гибы от края, листы, детали. Деталь с примечанием —
   «*» в «Osat» и пояснение звёздочки под списком */
function shapeTile(sh, ns, L) {
  const s = SH[L],
    it = sh.it,
    c = sh.items[0].c,
    q = qSum(sh.items.map(e => e.c.q)),
    qr = sh.items.reduce((a, e) => a + qRnd(e.c.q), 0),
    star = sh.items.some(e => e.it.note);
  return {
    no: sh.no,
    title: `${s.shape} ${sh.no}`,
    names: [...new Set(sh.items.map(e => pname(e.it.prof, L) || s.profile))],
    more: s.moreParts,
    seeSum: s.seeSum,
    cont: `${s.shape} ${sh.no} – ${s.cont}`,
    prof: it.prof,
    rows: [
      // поля служебной строки — массивом с разделителем sep: «·» внутри цвета или материала — текст человека (Codex 7.2)
      { k: s.blank, v: [`${fmtD(blankD(it.prof), L)} ${s.mm}`, qtyR(q, L, qr)], sep: '   ·   ', b: true },
      {
        k: it.mat ? s.mat : s.color,
        v: [
          it.mat ? matName(it.mat, L) : '',
          it.color || (it.mat ? '' : '—'),
          `${s.thick} ${fmtD(num(it.t, 0.5), L)} ${s.mm}`,
        ].filter(Boolean),
        sep: '   ·   ',
      },
      { k: s.sides, v: `${sidesText(it.prof, L)} ${s.mm}` },
      // гибы: marksText — только числа и слова словаря, без текста человека; поля — по его разделителю
      { k: s.bends, v: marksText(it.prof, s.hem, L, s.bendW).split('  ·  '), sep: '  ·  ', b: true },
      { k: `${s.sheets} ${shT(L)}`, v: shapeNos(sh, ns, s) },
      { k: s.partsT, v: sh.items.map(e => partEntry(e, L) + (e.it.note ? ' *' : '')), b: true, list: true },
    ],
    foot: star ? s.noteMark : '',
  };
}
const INK = '#121518',
  MUTE = '#5a6065';
/* Страницы A4 (1240 × 1754): сначала раскладка (laySheet, sheetlay.js), затем рисование по её координатам */
async function renderPages() {
  // решение 47: на значениях, которые человек исправит сам, документ не строится (кнопки и предпросмотр проверяют раньше)
  if (docIssues().fix.length) throw new Error('docIssues');
  try {
    await Promise.all([
      document.fonts.load('700 40px "Fira Sans Condensed"', 'AÄЖ'),
      document.fonts.load('400 20px "Fira Sans"', 'AÄЖ'),
      document.fonts.load('600 20px "Fira Sans"', 'AÄЖ'),
    ]);
  } catch (e) {}
  const L = S.sheetLang,
    s = SH[L],
    { W, H, M } = LAY,
    h = S.order.head,
    tt = totals(),
    ns = nestOrder(),
    shapes = shapeList(),
    out = [],
    mc = document.createElement('canvas').getContext('2d');
  let cf = '';
  const mw = (f, t) => {
    if (f !== cf) {
      mc.font = f;
      cf = f;
    }
    return mc.measureText(t).width;
  };
  const lay = laySheet(sheetDoc(L, shapes, ns, tt), mw);
  const FT = '"Fira Sans",Arial,sans-serif', // подписи внутри схемы раскроя
    n = lay.pages.length,
    A = Math.max(shW(), shL()),
    B = Math.min(shW(), shL());
  // рамка страницы: заголовок, дата и «Sivu X/N», со второй страницы — «kohde · tilaaja» (обрезка — согласованное
  // исключение решения 46), подвал
  const frame = pg => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const x = cv.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    x.fillStyle = INK;
    x.textBaseline = 'alphabetic';
    x.font = LAYF.title;
    x.fillText(s.title, M, M + 40);
    x.font = LAYF.date;
    x.textAlign = 'right';
    x.fillText(`${today(L)}   ${s.page} ${pg + 1}/${n}`, W - M, M + 36);
    x.textAlign = 'left';
    x.fillRect(M, M + 64, W - 2 * M, 3);
    if (pg) {
      x.font = LAYF.sub;
      x.fillText(clip(x, [h.site, h.client].filter(Boolean).join(' · ') || ' ', W - 2 * M), M, LAY.top0 + 28);
      x.fillRect(M, LAY.top0 + 44, W - 2 * M, 1);
    }
    x.fillStyle = MUTE;
    x.font = LAYF.foot;
    lay.foot.forEach((l, i) => x.fillText(l, M, lay.footY + 26 * i));
    x.fillStyle = INK;
    return { cv, x };
  };
  // чертежи плиток — картинки по размеру места в плитке
  const withImg = lay.pages.flatMap(p => p.blocks.filter(b => b.k === 'tile' || (b.k === 'tileF' && !b.a))),
    imgs = new Map(
      await Promise.all(
        withImg.map(async b => {
          const w = b.k === 'tile' ? b.img.w : W - 2 * M - 32,
            ih = b.k === 'tile' ? b.img.h : LAY.img;
          return [
            b,
            await svgImg(svgProfile(b.d.t.prof, Math.round(w), Math.round(ih), { ...expSvg, fs: 21, m: 54, lang: L })),
          ];
        })
      )
    );
  const text = (x, f, c, str, tx, ty) => {
    x.font = f;
    x.fillStyle = c;
    x.fillText(str, tx, ty);
  };
  // плитка формы: рамка, номер, заголовок (или «Muoto N – jatkuu»), чертёж, строки «подпись значение»
  const tileDraw = (x, b) => {
    const t = b.d,
      full = b.k === 'tileF',
      X = full ? M : b.x,
      TW = full ? W - 2 * M : b.w;
    x.strokeStyle = '#bfc3bd';
    x.lineWidth = 2;
    x.strokeRect(X, b.y, TW, b.h);
    x.fillStyle = INK;
    x.fillRect(X, b.y, t.bw, 46);
    x.textAlign = 'center';
    text(x, LAYF.badge, '#fff', String(t.t.no), X + t.bw / 2, b.y + 34);
    x.textAlign = 'left';
    (b.a ? [t.t.cont] : t.title).forEach((l, i) => text(x, LAYF.tt, INK, l, X + t.bw + 14, b.y + 32 + 28 * i));
    const im = imgs.get(b);
    if (im) x.drawImage(im, X + 16, b.y + t.head);
    for (let i = b.a; i < b.b; i++) {
      const by = (full ? b.ys[i - b.a] : b.ty + LAY.LH * (i - b.a)) + 23;
      t.lines[i].forEach(g => text(x, g.f, g.m ? MUTE : INK, g.s, X + 16 + g.x, by));
    }
  };
  const draw = (x, b) => {
    const d = b.d;
    if (b.k === 'tile' || b.k === 'tileF') tileDraw(x, b);
    else if (b.k === 'hrow')
      d.cells.forEach(c => {
        if (b.a && c.ls.length <= b.a) return;
        text(x, LAYF.hk, MUTE, b.a ? `${c.k} – ${d.cont}` : c.k, c.x, b.y + 20);
        c.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.hv, INK, l, c.x, b.ys[i] + 20));
      });
    else if (b.k === 'hnote') {
      text(x, LAYF.hk, MUTE, b.a ? `${d.k} – ${d.cont}` : d.k, M, b.y + 20);
      d.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.hn, INK, l, M, b.ys[i] + 20));
    } else if (b.k === 'warn')
      d.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.warn, '#b3261e', l, M, b.ys[i] + 22));
    else if (b.k === 'sec') text(x, LAYF.sec, INK, b.s, M, b.y + 28);
    else if (b.k === 'thead') {
      x.fillStyle = '#e8e9e5';
      x.fillRect(M, b.y, W - 2 * M, b.h);
      d.cells.forEach((c, i) => c.forEach((l, j) => text(x, LAYF.th, INK, l, d.xs[i] + 6, b.y + 24 + 24 * j)));
      x.fillStyle = '#d5d8d2';
      x.fillRect(M, b.y + b.h - 1, W - 2 * M, 1);
    } else if (b.k === 'srow') {
      // строка сводки: ячейки (каждая — своими строками), под ней примечание «Huom.: …»; продолжение — с меткой
      if (b.a) text(x, LAYF.cont, MUTE, d.cont, M + 6, b.y + 19);
      for (let i = b.a; i < b.b; i++) {
        const by = b.ys[i - b.a] + 24;
        if (i < d.n) d.cells.forEach((c, j) => c[i] && text(x, d.fs[j], INK, c[i], d.xs[j] + 6, by));
        else text(x, LAYF.td, INK, d.note[i - d.n], d.nx, by);
      }
      x.fillStyle = '#d5d8d2';
      x.fillRect(M, b.y + b.h - 1, W - 2 * M, 1);
    } else if (b.k === 'shead') {
      d.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.gh, INK, l, M + 6, b.ys[i] + 25));
      x.fillStyle = INK;
      x.fillRect(M, b.y + b.h - 2, W - 2 * M, 2);
    } else if (b.k === 'cnote') d.ls.forEach((l, i) => text(x, LAYF.note, MUTE, l, M, b.y + 18 + 22 * i));
    else if (b.k === 'sheet') sheetDraw(x, b);
    else if (b.k === 'xhead') d.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.exh, INK, l, M, b.ys[i] + 26));
    else if (b.k === 'xrow') {
      // исключённая позиция; продолжение на новой странице — с меткой и номером формы
      if (b.a) text(x, LAYF.cont, MUTE, d.cont, M, b.y + 19);
      d.ls.slice(b.a, b.b).forEach((l, i) => text(x, LAYF.td, INK, l, M, b.ys[i] + 20));
    } else if (b.k === 'rule') {
      x.fillStyle = INK;
      x.fillRect(M, b.y, W - 2 * M, 1);
    }
    x.fillStyle = INK;
  };
  // схема листа раскроя: заголовок (переносится) и под ним сам лист; подписи в прямоугольниках обрезаются по их
  // размеру — согласованное исключение решения 46
  const sheetDraw = (x, b) => {
    const d = b.d,
      sh = d.sh.sh,
      nl = d.ls.length,
      k = Math.min((W - 2 * M - 78) / A, (d.D - 14 - 30) / B),
      ox = M,
      oy = b.ys[nl] + 14;
    d.ls.forEach((l, i) => text(x, LAYF.sh, INK, l, M, b.ys[i] + 22));
    x.fillStyle = '#e4e6e1';
    x.fillRect(ox, oy, A * k, B * k);
    // полоса и деталь → прямоугольник на схеме (длинная сторона листа — по горизонтали)
    const R = (st, p) =>
      sh.dir === 'L'
        ? p
          ? [ox + p.x * k, oy + st.y * k, p.len * k, p.h * k]
          : [ox, oy + st.y * k, A * k, st.h * k]
        : p
          ? [ox + st.y * k, oy + p.x * k, p.h * k, p.len * k]
          : [ox + st.y * k, oy, st.h * k, B * k];
    sh.strips.forEach(st => {
      st.pcs.forEach(p => {
        const [rx, ry, rw, rh] = R(st, p);
        x.fillStyle = '#fff';
        x.fillRect(rx, ry, rw, rh);
        x.strokeStyle = '#121518';
        x.lineWidth = 1.5;
        x.strokeRect(rx + 0.75, ry + 0.75, rw - 1.5, rh - 1.5);
        // подпись: метка и размер «длина × развёртка»; узкая высокая деталь — текст повёрнут
        const vert = rh > rw * 1.2,
          bw = vert ? rh : rw,
          bh = vert ? rw : rh,
          two = bh >= 48,
          fs = two ? Math.min(22, bh * 0.36) : Math.max(9, Math.min(18, bh * 0.62));
        x.save();
        x.beginPath();
        x.rect(rx, ry, rw, rh);
        x.clip();
        x.translate(rx + rw / 2, ry + rh / 2);
        if (vert) x.rotate(-Math.PI / 2);
        x.textAlign = 'center';
        x.fillStyle = '#121518';
        const dim = `${mmL(p.l, L)}×${fmtD(pcB(p), L)}`,
          frac = p.l % 1 !== 0 || pcB(p) % 1 !== 0;
        if (two) {
          x.font = `700 ${fs}px ${FT}`;
          x.fillText(clip(x, p.lb, bw - 8), 0, -fs * 0.15);
          fitFont(x, dim, bw - 8, 400, fs * 0.8, FT, frac);
          x.fillText(clip(x, dim, bw - 8), 0, fs * 0.95);
        } else {
          fitFont(x, `${p.lb}  ${dim}`, bw - 8, 700, fs, FT, frac);
          x.fillText(clip(x, `${p.lb}  ${dim}`, bw - 8), 0, fs * 0.35);
        }
        x.restore();
      });
      // ширина полосы — у края листа (справа или снизу)
      const [sx, sy, sw, sh2] = R(st);
      x.strokeStyle = '#121518';
      x.lineWidth = 2.5;
      x.strokeRect(sx, sy, sw, sh2);
      x.fillStyle = '#3b4146';
      const hT = fmtD(stripH(st), L);
      fitFont(x, hT, sh.dir === 'L' ? 68 : sw - 4, 600, 17, FT, stripH(st) % 1 !== 0);
      if (sh.dir === 'L') {
        x.textAlign = 'left';
        if (sh2 >= 14) x.fillText(hT, ox + A * k + 8, sy + sh2 / 2 + 6);
      } else {
        x.textAlign = 'center';
        if (sw >= 30) x.fillText(hT, sx + sw / 2, oy + B * k + 22);
      }
      x.textAlign = 'left';
    });
    x.strokeStyle = '#121518';
    x.lineWidth = 3;
    x.strokeRect(ox, oy, A * k, B * k);
  };
  // по раскладке: шапка и формы → сводка → раскрой (схемы листов, затем исключённое)
  lay.pages.forEach((p, pg) => {
    const { cv, x } = frame(pg);
    p.blocks.forEach(b => draw(x, b));
    out.push(cv);
  });
  return out;
}
/* the order travels inside every PDF (document keywords), so a PDF can be opened again here or imported into a database later */
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(v) {
  v = v.replace(/-/g, '+').replace(/_/g, '/');
  while (v.length % 4) v += '=';
  const bin = atob(v),
    bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
const orderPayload = () => ({
  app: 'pellitilaus',
  kind: 'order',
  v: DATA_V,
  appVersion: APP_VERSION,
  exportedAt: now(),
  sheetLang: S.sheetLang,
  sheet: S.sheet,
  order: {
    id: S.order.id,
    createdAt: S.order.createdAt,
    head: S.order.head,
    groups: S.order.groups || [],
    items: S.order.items,
  },
});
// импорт (2.1.5, решение 44): всё или ничего — файл проверяется по rules.js целиком; сначала записывается
// проверенный заказ, и только после удачной записи он показывается. Отказ — заказ и хранилище прежние
$('#pdfFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (Store.lock) {
    toast(t('pdfLock'));
    return;
  }
  let d, m;
  try {
    const txt = new TextDecoder('latin1').decode(await f.arrayBuffer());
    m = txt.match(/pellitilaus-data:v(\d+):([A-Za-z0-9_-]+)/);
    if (!m) throw 0;
    d = JSON.parse(b64urlDecode(m[2]));
  } catch (err) {
    toast(t('pdfBad'));
    return;
  }
  // проверка и чистка повреждённого файла не должны бросить исключение мимо отказа: любая ошибка — «PDF не открыт»
  let order, sheet, sheetLang, item, n;
  try {
    const bad = orderFileIssues(d, m[1]);
    if (bad.length) {
      toast(bad[0].f === 'file' ? t('pdfBad') : t('pdfNo', { r: issuesText(bad) }));
      return;
    }
    const items = d.order.items.map(sanitizeItem),
      h = d.order.head || {},
      head = {};
    if (items.some(x => !x)) {
      toast(t('pdfBad'));
      return;
    }
    for (const k of HEAD.map(x => x[0])) head[k] = str(h[k], TXT.head);
    const groups = sanitizeGroups(d.order.groups);
    // проверка прошла — чистка ничего не должна отбросить; отбросила — отказ, а не молчаливая потеря
    if (groups.length !== (Array.isArray(d.order.groups) ? d.order.groups.length : 0)) {
      toast(t('pdfBad'));
      return;
    }
    order = withIds({
      id: typeof d.order.id === 'string' ? d.order.id : uid(),
      createdAt: typeof d.order.createdAt === 'string' ? d.order.createdAt : now(),
      head,
      groups,
      items,
    });
    sheet = isNone(d.sheet) ? S.sheet : sheetOf(d.sheet);
    sheetLang = LANGS.includes(d.sheetLang) ? d.sheetLang : S.sheetLang;
    item = { ...S.item, g: '', o: '' };
    n = items.length;
  } catch {
    toast(t('pdfBad'));
    return;
  }
  if (!persist({ order, sheet, sheetLang, item })) {
    toast(t('pdfNoSave'));
    return;
  }
  S.order = order;
  S.sheet = sheet;
  S.sheetLang = sheetLang;
  S.item.g = '';
  S.item.o = '';
  S.editId = null;
  renderAll();
  if (location.hash !== '#order') location.hash = 'order';
  toast(t('pdfLoaded', { n }));
});
async function buildFile(kind) {
  const pages = await renderPages();
  if (kind === 'pdf') {
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    doc.setDocumentProperties({
      title: 'Pellitilaus ' + new Date().toISOString().slice(0, 10),
      subject: 'Pellitilaus order',
      creator: 'Pellitilaus ' + APP_VERSION,
      keywords: `pellitilaus-data:v${DATA_V}:` + b64urlEncode(JSON.stringify(orderPayload())),
    });
    pages.forEach((c, i) => {
      if (i) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    });
    return doc.output('blob');
  }
  const all = document.createElement('canvas');
  all.width = 1240;
  all.height = 1754 * pages.length;
  const x = all.getContext('2d');
  pages.forEach((c, i) => x.drawImage(c, 0, i * 1754));
  return await new Promise(r => all.toBlob(r, 'image/png'));
}
