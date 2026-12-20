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
      q = sh.items.reduce((a, e) => a + e.c.q, 0),
      qr = sh.items.reduce((a, e) => a + qRnd(e.c.q), 0);
    sh.items.forEach(e => SN.set(e.it, sh.no));
    out.push(
      `${s.shape} ${sh.no}. ${pname(it.prof, L) || s.profile}: ${s.blank.toLowerCase()} ${fmtD(c.b, L)} ${s.mm}, ${matOr(it, L)}${it.color || s.noColor}, ${fmt(num(it.t, 0.5), 1, L)} ${s.mm} — ${qtyR(q, L, qr)}`
    );
    out.push(`   ${s.sides} ${sidesText(it.prof, L)} ${s.mm}; ${s.angles.toLowerCase()} ${angText(it.prof, s.hem, L)}`);
    out.push(`   ${s.bends}: ${marksText(it.prof, s.hem, L, s.bendW)}`);
    if (it.prof.dims)
      out.push(
        `   ${s.dims}: ${it.prof.dims.map(d => `${DSYM[d.ax]} ${fmtD(Math.round(dimVal(it.prof, d) * 10) / 10, L)} ${s.mm} (${d.a + 1}–${d.b + 1})`).join(', ')}`
      );
    out.push(`   ${s.partsT}: ${sh.items.map(e => partEntry(e, L)).join('  ·  ')}`);
    out.push(`   ${s.sheets} ${shW()}×${shL()}: ${shapeNos(sh, ns, s)}`);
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
      `${lb} — ${s.shape.toLowerCase()} ${SN.get(it)}${it.side ? ' · ' + s['side' + it.side] : ''}: ${s.length.toLowerCase()} ${mmL(num(it.len))} ${s.mm}, ${qtyR(c.q, L)}, ${matOr(it, L)}${it.color || s.noColor}, ${fmt(num(it.t, 0.5), 1, L)} ${s.mm}`
    );
    if (c.n > 1)
      out.push(
        `   ${s.joint}: ${s.jointV(c.n, mmL(c.pl), mmL(c.ov))}${itemLabel(it) ? ' — ' + partLabels(it, c.n) : ''}`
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
          `   ${s.strip} ${fmtD(st.h, L)}: ${st.pcs.map(p => `${p.lb} ${mmL(p.l)}${p.r ? ' ↻' : ''}`).join(', ')}`
        )
      );
    });
  }
  const ex = exclLines(ns, L);
  if (ex.length) out.push('', `== ${s.exTitle} ==`, ...ex);
  out.push(
    '',
    `${s.total}: ${qtyT(tt.q, L)} ${s.pcs}, ${fmt(tt.jm, 1, L)} ${s.jm}, ${fmt(tt.m2, 2, L)} ${s.m2}, ${tt.unknown ? '≥' : ''}${s.sheetsWord(tt.sheets)} ${shW()}×${shL()}${tt.sheets && !tt.unknown ? `, ${s.waste} ${fmt(tt.waste, 0, L)} %` : ''}`,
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
  return `${s.sheetNo} ${sh.no}${n > 1 ? `–${gr.to} (${n} ${s.pcs})` : ''}/${ns.sheets.length} · ${sh.mat ? matName(sh.mat, L) + ' · ' : ''}${sh.color || s.noColor} · ${fmt(sh.t, 1, L)} ${s.mm} · ${shW()}×${shL()} · ${s.waste} ${fmt(w, 0, L)} %`;
}
// деталь в списке под чертежом: метка, длина, части стыка, количество (не 1 — как сохранено, с пометкой округления)
const partEntry = (e, L) =>
  `${e.ref}: ${mmL(e.it.len)} ${SH[L].mm}${e.c.n > 1 ? ` (${e.c.n} × ${mmL(e.c.pl)})` : ''}${e.c.q !== 1 ? `, ${qtyR(e.c.q, L)}` : ''}`;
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
// перенос текста на строки не шире w: рвём по «  ·  » (между гибами), затем по пробелам; последняя строка обрезается
function wrapT(x, s, w, max) {
  s = String(s);
  const sep = s.includes('  ·  ') ? '  ·  ' : ' ',
    tok = s.split(sep),
    out = [];
  let cur = '';
  for (const t of tok) {
    const c = cur ? cur + sep + t : t;
    if (!cur || x.measureText(c).width <= w) cur = c;
    else {
      out.push(cur);
      cur = t;
    }
  }
  if (cur) out.push(cur);
  const res = out.flatMap(l => (x.measureText(l).width <= w || sep === ' ' ? [l] : wrapT(x, l, w, max)));
  if (res.length > max) {
    const r = res.slice(0, max);
    r[max - 1] = clip(x, res.slice(max - 1).join(sep) + '…', w);
    return r;
  }
  return res.map(l => clip(x, l, w));
}
// список деталей под чертежом: целые записи по строкам; не влезает — последняя строка «+N — см. сводку», ничего не теряется молча
function listLines(x, ents, w, max, s) {
  const pack = list => {
    const out = [];
    let cur = '';
    for (const e of list) {
      const c = cur ? cur + '  ·  ' + e : e;
      if (!cur || x.measureText(c).width <= w) cur = c;
      else {
        out.push(cur);
        cur = e;
      }
    }
    if (cur) out.push(cur);
    return out;
  };
  let ls = pack(ents);
  if (ls.length <= max) return ls.map(l => clip(x, l, w));
  for (let k = ents.length - 1; k > 0; k--) {
    ls = pack([...ents.slice(0, k), s.moreParts(ents.length - k)]);
    if (ls.length <= max) return ls.map(l => clip(x, l, w));
  }
  return [clip(x, s.moreParts(ents.length), w)];
}
async function renderPages() {
  try {
    await Promise.all([
      document.fonts.load('700 40px "Fira Sans Condensed"', 'AÄЖ'),
      document.fonts.load('400 20px "Fira Sans"', 'AÄЖ'),
      document.fonts.load('600 20px "Fira Sans"', 'AÄЖ'),
    ]);
  } catch (e) {}
  const L = S.sheetLang,
    s = SH[L],
    shapes = shapeList(),
    per = 4,
    W = 1240,
    H = 1754,
    M = 70,
    h = S.order.head,
    tt = totals(),
    ns = nestOrder(),
    ng = nestGroups(ns),
    out = [];
  const FB = '"Fira Sans Condensed",Arial,sans-serif',
    FT = '"Fira Sans",Arial,sans-serif';
  // сводка в конце: строки таблицы (заголовок группы или деталь) и сколько страниц она займёт
  const SN = new Map();
  shapes.forEach(sh => sh.items.forEach(e => SN.set(e.it, sh.no)));
  const rows = [];
  let cg = 0;
  orderedItems().forEach(({ it, g }, k) => {
    if (g !== cg && (g || rows.length)) {
      cg = g;
      rows.push({ head: g ? g.name + (g.code ? ' (' + g.code + ')' : '') : s.noGroup });
    }
    cg = g;
    rows.push({ it, k, c: itemCalc(it) });
  });
  const RH = 34,
    TOP = M + 64 + 14 + 44 + 20 + 56,
    perT = Math.floor((H - M - 60 - TOP) / RH),
    nT = rows.length ? Math.ceil(rows.length / perT) : 0;
  const nS = Math.max(1, Math.ceil(shapes.length / per)),
    perC = 3,
    nC = Math.ceil(ng.length / perC),
    n = nS + nT + nC;
  const page = pg => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const x = cv.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    x.fillStyle = '#121518';
    x.textBaseline = 'alphabetic';
    x.font = `700 46px ${FB}`;
    x.fillText(s.title, M, M + 40);
    x.font = `400 22px ${FT}`;
    x.textAlign = 'right';
    x.fillText(`${today(L)}   ${s.page} ${pg + 1}/${n}`, W - M, M + 36);
    x.textAlign = 'left';
    let y = M + 64;
    x.fillRect(M, y, W - 2 * M, 3);
    y += 14;
    if (pg === 0) {
      const cells = [
          [s.site, h.site],
          [s.delivery, fiDate(h.date, L)],
          [s.client, h.client],
          [s.contact, h.contact],
          [s.phone, h.phone],
          [
            s.total,
            `${qtyT(tt.q, L)} ${s.pcs} · ${fmt(tt.jm, 1, L)} ${s.jm} · ${fmt(tt.m2, 2, L)} ${s.m2} · ${tt.unknown ? '≥' : ''}${s.sheetsWord(tt.sheets)} ${shW()}×${shL()}`,
          ],
        ],
        cw = (W - 2 * M - 30) / 2;
      cells.forEach(([k, v], i) => {
        const cx = M + (i % 2) * (cw + 30),
          cy = y + Math.floor(i / 2) * 62;
        x.fillStyle = '#5a6065';
        x.font = `400 18px ${FT}`;
        x.fillText(k, cx, cy + 20);
        x.fillStyle = '#121518';
        x.font = `600 25px ${FT}`;
        x.fillText(clip(x, v || '—', cw), cx, cy + 50);
      });
      y += 3 * 62;
      x.fillStyle = '#5a6065';
      x.font = `400 18px ${FT}`;
      x.fillText(s.notes, M, y + 20);
      x.fillStyle = '#121518';
      x.font = `400 23px ${FT}`;
      x.fillText(clip(x, h.note || '—', W - 2 * M), M, y + 48);
      y += 66;
    } else {
      x.font = `600 24px ${FT}`;
      x.fillText(clip(x, [h.site, h.client].filter(Boolean).join(' · ') || ' ', W - 2 * M), M, y + 28);
      y += 44;
    }
    x.fillStyle = '#121518';
    x.fillRect(M, y, W - 2 * M, 1);
    y += 20;
    x.fillStyle = '#5a6065';
    x.font = `400 18px ${FT}`;
    x.fillText(clip(x, s.foot[0], W - 2 * M), M, H - M - 14);
    x.fillText(clip(x, s.foot[1], W - 2 * M), M, H - M + 12);
    x.fillStyle = '#121518';
    return { cv, x, y };
  };
  // 1) формы: одна форма — один чертёж, под ним все детали этой формы (метка, длина, части, шт)
  for (let pg = 0; pg < nS; pg++) {
    const { cv, x, y } = page(pg);
    const gap = 24,
      cw = (W - 2 * M - gap) / 2,
      ch = (H - M - 60 - y - gap) / 2,
      slice = shapes.slice(pg * per, pg * per + per);
    // строки под картинкой: [подпись, значение, жирный, макс. строк]; длинные гибы и список деталей переносятся
    const LH = 29,
      lay = slice.map(sh => {
        const it = sh.it,
          c = sh.items[0].c,
          q = sh.items.reduce((a, e) => a + e.c.q, 0),
          qr = sh.items.reduce((a, e) => a + qRnd(e.c.q), 0);
        return [
          [s.blank, `${fmtD(c.b, L)} ${s.mm}   ·   ${qtyR(q, L, qr)}`, true, 1],
          [
            it.mat ? s.mat : s.color,
            [
              it.mat ? matName(it.mat, L) : '',
              it.color || (it.mat ? '' : '—'),
              `${s.thick} ${fmt(num(it.t, 0.5), 1, L)} ${s.mm}`,
            ]
              .filter(Boolean)
              .join('   ·   '),
            false,
            2,
          ],
          [s.sides, `${sidesText(it.prof, L)} ${s.mm}`, false, 2],
          [s.bends, marksText(it.prof, s.hem, L, s.bendW), true, 5],
          [`${s.sheets} ${shW()}×${shL()}`, shapeNos(sh, ns, s), false, 1],
          [s.partsT, sh.items.map(e => partEntry(e, L)), true, 4],
        ].map(([k, v, b, mx]) => {
          x.font = `400 19px ${FT}`;
          const kw = x.measureText(k + ' ').width;
          x.font = `${b ? 700 : 500} 21px ${FT}`;
          return {
            k,
            kw,
            b,
            ls: Array.isArray(v) ? listLines(x, v, cw - 32 - kw, mx, s) : wrapT(x, v, cw - 32 - kw, mx),
          };
        });
      });
    const extra = lay.map(r => r.reduce((a, e) => a + e.ls.length, 0) - 6);
    const imgs = await Promise.all(
      slice.map((sh, j) =>
        svgImg(
          svgProfile(sh.it.prof, Math.round(cw - 32), Math.round(ch - 252 - extra[j] * LH), {
            ...expSvg,
            fs: 21,
            m: 54,
            lang: L,
          })
        )
      )
    );
    slice.forEach((sh, j) => {
      const cx = M + (j % 2) * (cw + gap),
        cy = y + Math.floor(j / 2) * (ch + gap);
      x.strokeStyle = '#bfc3bd';
      x.lineWidth = 2;
      x.strokeRect(cx, cy, cw, ch);
      const lb = String(sh.no);
      x.font = `700 30px ${FB}`;
      const bw = Math.max(54, x.measureText(lb).width + 24);
      x.fillStyle = '#121518';
      x.fillRect(cx, cy, bw, 46);
      x.fillStyle = '#fff';
      x.textAlign = 'center';
      x.fillText(lb, cx + bw / 2, cy + 34);
      x.textAlign = 'left';
      x.fillStyle = '#121518';
      x.font = `600 24px ${FT}`;
      x.fillText(
        clip(x, `${s.shape} ${sh.no} · ${pname(sh.it.prof, L) || s.profile}`, cw - bw - 26),
        cx + bw + 14,
        cy + 32
      );
      x.drawImage(imgs[j], cx + 16, cy + 52);
      let ty = cy + ch - 177 - extra[j] * LH;
      lay[j].forEach(({ k, kw, b, ls }) => {
        x.fillStyle = '#5a6065';
        x.font = `400 19px ${FT}`;
        x.fillText(k, cx + 16, ty);
        x.fillStyle = '#121518';
        x.font = `${b ? 700 : 500} 21px ${FT}`;
        ls.forEach(l => {
          x.fillText(l, cx + 16 + kw, ty);
          ty += LH;
        });
      });
    });
    out.push(cv);
  }
  // 2) сводка: все детали по группам — метка, форма, длина, стык, шт, цвет, толщина, примечание
  const COLS = [
    [s.colLabel, 140],
    [s.shape, 80],
    [`${s.length}, ${s.mm}`, 110],
    [s.joint, 210],
    [s.pcs, 60],
    [s.mat, 170],
    [s.color, 130],
    [s.mm, 60],
    [s.note, 140],
  ];
  for (let tp = 0; tp < nT; tp++) {
    const { cv, x, y: y0 } = page(nS + tp);
    let y = y0;
    x.font = `700 30px ${FB}`;
    x.fillText(s.summary, M, y + 28);
    y += 56;
    const row = (cells, bold, fill) => {
      if (fill) {
        x.fillStyle = fill;
        x.fillRect(M, y, W - 2 * M, RH);
      }
      let cx = M;
      x.fillStyle = '#121518';
      x.font = `${bold ? 700 : 400} 19px ${FT}`;
      cells.forEach((v, i) => {
        x.fillText(clip(x, v, COLS[i][1] - 10), cx + 6, y + 24);
        cx += COLS[i][1];
      });
      x.fillStyle = '#d5d8d2';
      x.fillRect(M, y + RH - 1, W - 2 * M, 1);
      y += RH;
    };
    row(
      COLS.map(c => c[0]),
      true,
      '#e8e9e5'
    );
    rows.slice(tp * perT, tp * perT + perT).forEach(r => {
      if (r.head) {
        x.font = `700 21px ${FB}`;
        x.fillStyle = '#121518';
        x.fillText(clip(x, r.head, W - 2 * M - 12), M + 6, y + 25);
        x.fillRect(M, y + RH - 2, W - 2 * M, 2);
        y += RH;
        return;
      }
      const it = r.it,
        c = r.c;
      row(
        [
          itemLabel(it) || '#' + (r.k + 1),
          String(SN.get(it)),
          mmL(num(it.len)),
          c.n > 1 ? `${c.n} × ${mmL(c.pl)} · ${s.ovShort} ${mmL(c.ov)}` : '—',
          qtyT(c.q, L), // как сохранено; пометка округления — в плитке формы (колонка узкая, блок 2 решения 46)
          it.mat ? matName(it.mat, L) : '—',
          it.color || '—',
          fmt(num(it.t, 0.5), 1, L),
          it.note || '',
        ],
        false
      );
    });
    out.push(cv);
  }
  // 3) раскрой (решение 26): до 3 схем листа на странице; одинаковые листы подряд — одна схема «Levy 2–4 (3 kpl)»
  const A = Math.max(shW(), shL()),
    B = Math.min(shW(), shL());
  for (let cp = 0; cp < nC; cp++) {
    const { cv, x, y: y0 } = page(nS + nT + cp);
    let y = y0;
    x.font = `700 30px ${FB}`;
    x.fillText(s.cut, M, y + 28);
    y += 44;
    x.fillStyle = '#5a6065';
    x.font = `400 18px ${FT}`;
    x.fillText(clip(x, s.cutNote, W - 2 * M), M, y + 18);
    y += 34;
    const gap = 26,
      slot = (H - M - 60 - y - gap * (perC - 1)) / perC,
      RW = 78,
      RB = 30,
      k = Math.min((W - 2 * M - RW) / A, (slot - 42 - RB) / B);
    ng.slice(cp * perC, cp * perC + perC).forEach((gr, j) => {
      const sh = gr.sh,
        top = y + j * (slot + gap),
        ox = M,
        oy = top + 42;
      x.fillStyle = '#121518';
      x.font = `600 22px ${FT}`;
      x.fillText(clip(x, sheetHead(gr, ns, L), W - 2 * M), M, top + 26);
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
          const dim = `${mmL(p.l)}×${fmtD(p.b, L)}`;
          if (two) {
            x.font = `700 ${fs}px ${FT}`;
            x.fillText(clip(x, p.lb, bw - 8), 0, -fs * 0.15);
            x.font = `400 ${fs * 0.8}px ${FT}`;
            x.fillText(clip(x, dim, bw - 8), 0, fs * 0.95);
          } else {
            x.font = `700 ${fs}px ${FT}`;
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
        x.font = `600 17px ${FT}`;
        if (sh.dir === 'L') {
          x.textAlign = 'left';
          if (sh2 >= 14) x.fillText(fmtD(st.h, L), ox + A * k + 8, sy + sh2 / 2 + 6);
        } else {
          x.textAlign = 'center';
          if (sw >= 30) x.fillText(fmtD(st.h, L), sx + sw / 2, oy + B * k + 22);
        }
        x.textAlign = 'left';
      });
      x.strokeStyle = '#121518';
      x.lineWidth = 3;
      x.strokeRect(ox, oy, A * k, B * k);
    });
    out.push(cv);
  }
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
