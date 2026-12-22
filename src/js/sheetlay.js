/* Раскладка листа заказа (решение 46, блок 2, вариант Б) — без DOM и рисования.
   Переносы текста, плитки форм рядами по две, строки сводки, продолжения длинных записей, страницы, подвал.
   Ширина текста — функцией mw(font, text): в браузере measureText холста (pdf.js), в Node — оценка (dev/test_calc.js).
   Сначала laySheet() раскладывает всё по страницам A4 (1240 × 1754 px, 150 dpi), затем renderPages() рисует по готовым
   координатам. Производственный текст не обрезается: перенос по «  ·  » (между гибами), по пробелам, слово без пробелов —
   по знакам, без дефиса. Сокращения по решению 46: «+N» в «Osat» и в названиях формы — всё есть в сводке. */
const LAY = {
  W: 1240,
  H: 1754,
  M: 70,
  G: 24, // зазор между плитками
  img: 200, // наименьшая высота чертежа в плитке
  imgPref: 380, // высота чертежа, до которой растёт высокая плитка, если на странице есть место
  LH: 29, // строка текста в плитке
  osat: 4, // строк в «Osat», дальше «+N — ks. yhteenveto»
  gap: 26, // между схемами листов раскроя
};
LAY.top0 = LAY.M + 78; // начало текста первой страницы (под заголовком)
LAY.top = LAY.M + 142; // начало текста остальных страниц (под строкой «kohde · tilaaja»)
const LAYF = (() => {
  const B = '"Fira Sans Condensed",Arial,sans-serif',
    T = '"Fira Sans",Arial,sans-serif';
  return {
    title: `700 46px ${B}`,
    date: `400 22px ${T}`,
    sub: `600 24px ${T}`,
    foot: `400 18px ${T}`,
    hk: `400 18px ${T}`, // подпись поля шапки
    hv: `600 25px ${T}`, // значение поля шапки
    hn: `400 23px ${T}`, // примечание заказа
    warn: `700 22px ${T}`, // раскрой неполный
    badge: `700 30px ${B}`,
    tt: `600 24px ${T}`, // заголовок плитки
    tk: `400 19px ${T}`, // подпись строки плитки
    tv: `500 21px ${T}`,
    tb: `700 21px ${T}`,
    sec: `700 30px ${B}`, // заголовок раздела
    th: `700 19px ${T}`, // шапка таблицы сводки
    td: `400 19px ${T}`, // ячейка сводки, примечание, исключённые
    gh: `700 21px ${B}`, // заголовок группы
    cont: `600 17px ${T}`, // «… – jatkuu»
    note: `400 18px ${T}`, // пояснение раскроя
    sh: `600 22px ${T}`, // заголовок листа раскроя
    exh: `700 24px ${B}`, // «Ei mukana leikkauskaavassa»
  };
})();
/* перенос на строки не шире w. s — строка: текст человека ('\n' — новая строка), все знаки на месте, перенос по
   пробелам, слово шире строки — по знакам. s — массив полей служебной строки (гибы, «материал · цвет · толщина»): поля
   через sep, перенос сначала между полями, разделитель на месте переноса не рисуется (Codex 7.2: «  ·  » внутри текста
   человека — не разделитель). Пустая строка — [''] (что показать вместо — решает вызывающий) */
function layWrap(s, w, mw, f, sep = '') {
  if (Array.isArray(s)) return layFields(s, w, mw, f, sep);
  const out = [];
  String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .forEach(p => out.push(...layPara(p, w, mw, f)));
  return out;
}
function layFields(fs, w, mw, f, sep) {
  const one = fs.join(sep);
  if (mw(f, one) <= w) return [one];
  const out = [];
  let cur = '';
  for (const t of fs) {
    if (t === '') continue;
    const c = cur ? cur + sep + t : t;
    if (mw(f, c) <= w) cur = c;
    else if (mw(f, t) <= w) {
      out.push(cur);
      cur = t;
    } else {
      // поле шире строки — как текст, продолжает текущую строку
      const sub = layPara(t, w, mw, f, cur, cur ? sep : '');
      out.push(...sub.slice(0, -1));
      cur = sub[sub.length - 1];
    }
  }
  out.push(cur);
  return out;
}
/* абзац текста: base — уже набранное начало строки (и bsep — разделитель после него), чтобы длинное слово продолжало
   строку, а не оставляло её пустой. Пробелы между словами внутри строки — как в тексте; пропадают только на месте
   переноса */
function layPara(p, w, mw, f, base = '', bsep = '') {
  const one = base ? base + bsep + p : p;
  if (mw(f, one) <= w) return [one];
  const out = [];
  let cur = base,
    gap = bsep;
  // неразрывный пробел (разделитель тысяч в «2 500») — не место переноса: число не рвётся на «2» и «500»
  for (const [i, t] of p.split(/([^\S\u00a0\u202f]+)/).entries()) {
    if (t === '') continue;
    if (i % 2) {
      gap += t;
      continue;
    }
    const c = cur ? cur + gap + t : t;
    if (mw(f, c) <= w) cur = c;
    else if (mw(f, t) <= w) {
      out.push(cur);
      cur = t;
    } else {
      // слово шире строки — по знакам, продолжает текущую строку
      const sub = layChars(t, w, mw, f, cur, gap);
      out.push(...sub.slice(0, -1));
      cur = sub[sub.length - 1];
    }
    gap = '';
  }
  out.push(cur);
  return out;
}
// слово без пробелов — по знакам (кодовым точкам: пара суррогатов не разрывается), без дефиса; base, bsep — как в layPara
function layChars(t, w, mw, f, base = '', bsep = '') {
  const out = [];
  let cur = base,
    cs = base ? bsep : '';
  for (const ch of t) {
    const c = cur + cs + ch;
    if (!cur || mw(f, c) <= w) cur = c;
    else {
      out.push(cur);
      cur = ch;
    }
    cs = '';
  }
  out.push(cur);
  return out;
}
/* список записей через «  ·  » не больше max строк; не помещается — последние записи заменяются на more(N)
   («+ N muuta – ks. yhteenveto»), молча ничего не пропадает. Запись шире строки переносится, а не обрезается. */
function layList(ents, w, max, more, mw, f) {
  const pack = list => {
    const out = [];
    let cur = '';
    for (const e of list) {
      const c = cur ? cur + '  ·  ' + e : e;
      if (cur && mw(f, c) <= w) {
        cur = c;
        continue;
      }
      if (cur) out.push(cur);
      const sub = layWrap(e, w, mw, f);
      out.push(...sub.slice(0, -1));
      cur = sub[sub.length - 1];
    }
    if (cur) out.push(cur);
    return out;
  };
  let ls = pack(ents);
  if (ls.length <= max) return ls;
  // наибольшее k, при котором первые k записей помещаются (строк с ростом k не меньше — поиск делением)
  let lo = 0,
    hi = ents.length;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (pack(ents.slice(0, m)).length <= max) lo = m;
    else hi = m - 1;
  }
  for (let k = lo; k >= 0; k--) {
    ls = pack([...ents.slice(0, k), more(ents.length - k)]);
    if (ls.length <= max) return ls;
  }
  return layWrap(more(ents.length), w, mw, f);
}
/* заголовок плитки: «Muoto N · название · название», не больше двух строк, дальше more(N). ok — первое название
   целиком; иначе (старые данные с названием длиннее пределов) — две строки и «… ks. yhteenveto» */
function layTitle(t, w, mw) {
  const f = LAYF.tt,
    n = t.names.length,
    txt = k => [t.title, ...t.names.slice(0, k), ...(k < n ? [t.more(n - k)] : [])].join(' · '),
    fits = k => layWrap(txt(k), w, mw, f).length <= 2;
  if (fits(n)) return { lines: layWrap(txt(n), w, mw, f), ok: true };
  let lo = 0,
    hi = n - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (fits(m)) lo = m;
    else hi = m - 1;
  }
  if (lo > 0) return { lines: layWrap(txt(lo), w, mw, f), ok: true };
  const ls = layWrap(`${t.title} · ${t.names[0]}`, w, mw, f).slice(0, 2),
    tail = `… ${t.seeSum}`;
  let l2 = [...(ls[1] || '')];
  while (l2.length && mw(f, l2.join('') + tail) > w) l2.pop();
  return { lines: [ls[0], l2.join('') + tail], ok: false };
}
/* плитка формы шириной w (решение 46): номер, заголовок, чертёж, строки «подпись значение». Значение в одну строку —
   подпись слева, иначе подпись строкой над значением, значение во всю ширину. Строка текста — отрезки {s, x, f, m}
   (m — серая подпись). t = {no, title, names, more, seeSum, cont, rows: [{k, v, b, list, sep}], foot}; v — строка
   текста, список записей (list) или поля служебной строки через sep. */
function layTile(t, w, mw) {
  const iw = w - 32,
    bw = Math.max(54, mw(LAYF.badge, String(t.no)) + 24),
    ti = layTitle(t, w - bw - 26, mw),
    lines = [];
  for (const r of t.rows) {
    const f = r.b ? LAYF.tb : LAYF.tv,
      kw = mw(LAYF.tk, r.k + ' '),
      fit = ww => (r.list ? layList(r.v, ww, LAY.osat, t.more, mw, f) : layWrap(r.v, ww, mw, f, r.sep)),
      one = fit(iw - kw);
    if (one.length === 1) {
      lines.push([
        { s: r.k, x: 0, f: LAYF.tk, m: 1 },
        { s: one[0], x: kw, f },
      ]);
      continue;
    }
    lines.push([{ s: r.k, x: 0, f: LAYF.tk, m: 1 }]);
    fit(iw).forEach(s => lines.push([{ s, x: 0, f }]));
  }
  if (t.foot) layWrap(t.foot, iw, mw, LAYF.tk).forEach(s => lines.push([{ s, x: 0, f: LAYF.tk, m: 1 }]));
  const head = ti.lines.length > 1 ? 80 : 52,
    text = LAY.LH * lines.length + 26;
  return { t, w, bw, title: ti.lines, ok: ti.ok, lines, head, text, minH: head + LAY.img + text };
}
/* Страницы: pages[{sec, blocks}], у блока y — абсолютный (px страницы). Подвал — строки foot по ширине страницы, снизу
   вверх; текст страницы кончается на bot, выше первой строки подвала. Новая страница раздела начинается с его шапки
   (pro: {h, put(y) → блоки}). */
function layPager(foot, mw) {
  const { W, H, M } = LAY,
    fl = foot.flatMap(s => layWrap(s, W - 2 * M, mw, LAYF.foot)),
    footY = H - M + 12 - 26 * (fl.length - 1),
    P = { pages: [], foot: fl, footY, bot: footY - 46, y: 0, y0: 0, sec: '', pro: null, cur: null };
  P.page = (sec = P.sec, pro = P.pro) => {
    P.sec = sec;
    P.pro = pro;
    P.cur = { sec, blocks: [] };
    P.pages.push(P.cur);
    P.y = P.pages.length > 1 ? LAY.top : LAY.top0;
    if (pro) {
      P.cur.blocks.push(...pro.put(P.y));
      P.y += pro.h;
    }
    P.y0 = P.y;
  };
  P.room = () => P.bot - P.y;
  P.empty = () => P.y === P.y0;
  P.fresh = (proH = 0) => P.bot - LAY.top - proH;
  return P;
}
/* Поток записей по страницам. Запись (unit) — строки высотой hs[i]; top — отступ перед первой строкой, ctop — перед
   продолжением на следующей странице (там рисуется метка «… – jatkuu»), bot — после последней строки.
   keep — запись целиком переносится на новую страницу, если там помещается (позиция с примечанием не рвётся); иначе
   режется по строкам. next — запись (заголовок группы) не остаётся последней на странице: с ней должна поместиться
   следующая запись — целиком, если та переносится целиком (keep) и вместе с заголовком помещается на новой странице,
   иначе её первая строка (Codex 7.1). Запись сразу под таким заголовком начинается на его странице, а не уходит
   целиком на следующую. Блок: {k, d, a, b (строки a…b−1), y, h, ys (верх каждой строки)} */
function layFlow(P, units) {
  let held = false; // предыдущая запись — заголовок (next): эта начинается под ним, на той же странице
  units.forEach((u, i) => {
    const hold = held,
      n = u.hs.length,
      top = a => (a ? u.ctop : u.top),
      H = (a, b) => top(a) + u.hs.slice(a, b).reduce((x, v) => x + v, 0) + u.bot,
      put = (a, b) => {
        const ys = [];
        let y = P.y + top(a);
        for (let j = a; j < b; j++) {
          ys.push(y);
          y += u.hs[j];
        }
        P.cur.blocks.push({ k: u.k, d: u.d, a, b, n, y: P.y, h: H(a, b), ys });
        P.y += H(a, b);
      };
    held = false;
    if (!n) {
      if (H(0, 0) <= P.room()) put(0, 0); // разделитель в конце страницы не нужен
      return;
    }
    const v = units[i + 1],
      fresh = P.fresh(P.pro ? P.pro.h : 0);
    if (u.next && v && v.hs.length) {
      const vh = v.top + v.hs.reduce((x, y) => x + y, 0) + v.bot,
        need = v.keep !== false && H(0, n) + vh <= fresh ? vh : v.top + v.hs[0];
      if (H(0, n) + need > P.room() && !P.empty()) P.page();
    }
    let a = 0;
    for (let guard = 0; guard < 1e5; guard++) {
      if (H(a, n) <= P.room()) {
        put(a, n);
        break;
      }
      if (!a && !hold && u.keep !== false && !P.empty() && H(0, n) <= fresh) {
        P.page(); // целиком на новой странице, раз там помещается
        continue;
      }
      let b = a;
      while (b < n && H(a, b + 1) <= P.room()) b++;
      if (b === a) {
        if (!P.empty()) {
          P.page();
          continue;
        }
        b = a + 1; // строка выше целой страницы (не бывает при обычном тексте): ставится как есть
      }
      put(a, b);
      if (b >= n) break;
      P.page();
      a = b;
    }
    held = !!u.next;
  });
}
/* Шапка первой страницы: пары полей «подпись / значение» целиком, предупреждение о неполном раскрое, примечание
   заказа, черта. h = {cells: [[k, v] × 6], warn, note: [k, v], cont} */
function layHead(h, mw) {
  const { W, M } = LAY,
    cw = (W - 2 * M - 30) / 2,
    out = [];
  for (let i = 0; i < h.cells.length; i += 2) {
    const cells = h.cells.slice(i, i + 2).map(([k, v], j) => ({
      k,
      x: M + j * (cw + 30),
      ls: layWrap(v || '—', cw, mw, LAYF.hv),
    }));
    out.push({
      k: 'hrow',
      d: { cells, cont: h.cont },
      top: 30,
      ctop: 30,
      hs: Array(Math.max(...cells.map(c => c.ls.length))).fill(31),
      bot: 1,
    });
  }
  if (h.warn) {
    const ls = layWrap(h.warn, W - 2 * M, mw, LAYF.warn);
    out.push({ k: 'warn', d: { ls }, top: 4, ctop: 0, hs: ls.map(() => 28), bot: 12 });
  }
  const ls = layWrap(h.note[1] || '—', W - 2 * M, mw, LAYF.hn);
  out.push({ k: 'hnote', d: { k: h.note[0], ls, cont: h.cont }, top: 28, ctop: 28, hs: ls.map(() => 29), bot: 9 });
  out.push({ k: 'rule', d: {}, top: 20, ctop: 0, hs: [], bot: 0 });
  return out;
}
/* Плитки форм: в половину ширины рядами по две, высота ряда — по более высокой; плитке мало половины (выше обычного ряда
   или первое название не помещается в две строки) — во всю ширину. На странице не больше двух рядов (4 формы); свободное
   место отдаётся чертежам: ряд — до половины страницы, высокий — пока чертёж не станет LAY.imgPref. Плитка выше
   страницы — текст продолжается на следующей («Muoto N – jatkuu»). Блок плитки: {k: 'tile', d: плитка, x, y, w, h,
   img: {x, y, w, h}, ty, a, b} */
function layShapes(P, tiles, mw) {
  const { W, M, G } = LAY,
    fw = W - 2 * M,
    cw = (fw - G) / 2,
    std = (P.fresh() - G) / 2,
    ts = tiles.map(t => {
      const h = layTile(t, cw, mw);
      return h.ok && h.minH <= std ? h : layTile(t, fw, mw);
    }),
    rows = [];
  for (let i = 0; i < ts.length; i++) {
    if (ts[i].w < fw && ts[i + 1] && ts[i + 1].w < fw) rows.push([ts[i], ts[++i]]);
    else rows.push([ts[i]]);
  }
  let cur = [];
  // рядов плиток уже на странице (в том числе кусок высокой плитки)
  const onPage = () => new Set(P.cur.blocks.filter(b => b.k === 'tile' || b.k === 'tileF').map(b => b.y)).size,
    close = () => {
      if (!cur.length) return;
      const hs = cur.map(r => r.minH);
      let extra = P.bot - P.y - hs.reduce((a, v) => a + v, 0) - G * (cur.length - 1);
      for (let pass = 0; pass < 3 && extra > 0.5; pass++) {
        const open = cur.map((r, i) => i).filter(i => hs[i] < cur[i].pref);
        if (!open.length) break;
        const share = extra / open.length;
        open.forEach(i => {
          const d = Math.min(share, cur[i].pref - hs[i]);
          hs[i] += d;
          extra -= d;
        });
      }
      cur.forEach((r, i) => {
        const h = Math.floor(hs[i]);
        r.ts.forEach((t, j) => {
          const x = M + j * (cw + G);
          P.cur.blocks.push({
            k: 'tile',
            d: t,
            x,
            y: P.y,
            w: t.w,
            h,
            img: { x: x + 16, y: P.y + t.head, w: t.w - 32, h: h - t.head - t.text },
            ty: P.y + h - t.text,
            a: 0,
            b: t.lines.length,
          });
        });
        P.y += h + G;
      });
      cur = [];
    };
  for (const r of rows) {
    const minH = Math.max(...r.map(t => t.minH));
    if (minH > P.fresh()) {
      // выше страницы (только во всю ширину): чертёж и начало текста, дальше — продолжение
      close();
      const t = r[0];
      layFlow(P, [
        { k: 'tileF', d: t, top: t.head + LAY.img, ctop: 52, hs: t.lines.map(() => LAY.LH), bot: 26, keep: false },
      ]);
      P.y += G;
      continue;
    }
    if (cur.length + onPage() >= 2 || cur.reduce((a, x) => a + x.minH + G, 0) + minH > P.room()) {
      close();
      P.page();
    }
    // обычный ряд растёт до половины страницы, высокий — пока чертёж не станет обычного размера (LAY.imgPref)
    cur.push({ ts: r, minH, pref: Math.max(std, minH - LAY.img + LAY.imgPref) });
  }
  close();
}
/* Сводка (вариант Б): колонки cols [[заголовок, ширина, num]], все ячейки переносятся; примечание — строками «Huom.: …» под
   своей позицией от второй колонки до правого поля; позиция с примечанием не рвётся, если помещается на странице;
   продолжение — с меткой «A1V (muoto 1) – jatkuu» (r.cont); заголовок группы — вместе со следующей строкой. На каждой
   странице сводки — название раздела и строка заголовков колонок. */
function laySum(sm, mw) {
  const { W, M } = LAY,
    pad = 6,
    xs = sm.cols.reduce((a, c, i) => (a.push(i ? a[i - 1] + sm.cols[i - 1][1] : M), a), []),
    wrapCells = (vals, f) => vals.map((v, i) => layWrap(v, sm.cols[i][1] - 2 * pad, mw, f)),
    th = wrapCells(
      sm.cols.map(c => c[0]),
      LAYF.th
    ),
    thH = 34 + 24 * (Math.max(...th.map(l => l.length)) - 1),
    ni = sm.cols[0][1],
    units = sm.rows.map(r => {
      if (r.head !== undefined) {
        const ls = layWrap(r.head, W - 2 * M - 2 * pad, mw, LAYF.gh);
        return { k: 'shead', d: { ls }, top: 0, ctop: 0, hs: ls.map(() => 26), bot: 8, next: true };
      }
      // число (колонка num) не рвётся на строки: не помещается — шрифт меньше, до 9 px (решение 48)
      const cells = wrapCells(r.cells, LAYF.td),
        fs = r.cells.map((v, i) => {
          const w = sm.cols[i][1] - 2 * pad;
          if (!sm.cols[i][2] || cells[i].length < 2) return LAYF.td;
          for (let z = 18; z >= 9; z--) {
            const f = LAYF.td.replace('19px', z + 'px');
            if (mw(f, v) <= w) {
              cells[i] = [v];
              return f;
            }
          }
          return LAYF.td;
        }),
        n = Math.max(...cells.map(l => l.length)),
        note = r.note ? layWrap(r.note, W - 2 * M - ni - 2 * pad, mw, LAYF.td) : [];
      return {
        k: 'srow',
        d: { cells, fs, n, note, xs, nx: M + ni + pad, cont: r.cont },
        top: 0,
        ctop: 26,
        hs: Array(n + note.length).fill(24),
        bot: 10,
      };
    });
  return {
    pro: {
      h: 56 + thH,
      put: y => [
        { k: 'sec', y, s: sm.title },
        { k: 'thead', y: y + 56, h: thH, d: { cells: th, xs } },
      ],
    },
    units,
  };
}
/* Раскрой: шапка раздела — название и пояснение (на каждой странице раскроя); предупреждение о неполном раскрое; схемы
   листов — три на странице (заголовок листа переносится, схема — в оставшейся высоте, строка hs последняя); блок
   «Ei mukana leikkauskaavassa» по позициям, есть и без единого листа. c = {title, note, warn, sheets: [{head, d}],
   exTitle, excl: [{s, cont}]} */
function layCut(c, mw, P) {
  const { W, M, gap } = LAY,
    fw = W - 2 * M,
    nl = c.note ? layWrap(c.note, fw, mw, LAYF.note) : [],
    proH = 44 + (nl.length ? 22 * nl.length + 12 : 0),
    wl = c.warn ? layWrap(c.warn, fw, mw, LAYF.warn) : [],
    wh = wl.length ? 28 * wl.length + 16 : 0,
    // три схемы на странице раскроя; на первой — под предупреждением, оно учтено в высоте места
    slot = Math.floor((P.fresh(proH) - wh) / 3),
    units = [];
  if (wl.length) units.push({ k: 'warn', d: { ls: wl }, top: 0, ctop: 0, hs: wl.map(() => 28), bot: 16 });
  c.sheets.forEach(s => {
    const ls = layWrap(s.head, fw, mw, LAYF.sh),
      D = Math.max(slot - 28 * ls.length - gap, 164);
    units.push({ k: 'sheet', d: { ls, sh: s.d, D }, top: 0, ctop: 0, hs: [...ls.map(() => 28), D], bot: gap });
  });
  if (c.excl.length) {
    const ls = layWrap(c.exTitle, fw, mw, LAYF.exh);
    units.push({ k: 'xhead', d: { ls }, top: 10, ctop: 0, hs: ls.map(() => 32), bot: 4, next: true });
    c.excl.forEach(e => {
      const ls = layWrap(e.s, fw, mw, LAYF.td);
      units.push({ k: 'xrow', d: { ls, cont: e.cont }, top: 0, ctop: 26, hs: ls.map(() => 24), bot: 8 });
    });
  }
  return {
    pro: {
      h: proH,
      put: y => [{ k: 'sec', y, s: c.title }, ...(nl.length ? [{ k: 'cnote', y: y + 44, d: { ls: nl } }] : [])],
    },
    units,
  };
}
/* Весь лист: doc = {head, tiles, sum: {title, cols, rows}, cut: {…} | null, foot: [строки подвала]} →
   {pages: [{sec, blocks}], foot: строки подвала, footY: базовая линия первой из них, bot: низ текста страницы}.
   Порядок разделов (решения 24, 26): шапка и формы → сводка с новой страницы → раскрой с новой страницы. */
function laySheet(doc, mw) {
  const P = layPager(doc.foot, mw);
  P.page('head');
  layFlow(P, layHead(doc.head, mw));
  layShapes(P, doc.tiles, mw);
  if (doc.sum.rows.length) {
    const s = laySum(doc.sum, mw);
    P.page('sum', s.pro);
    layFlow(P, s.units);
  }
  if (doc.cut) {
    const c = layCut(doc.cut, mw, P);
    P.page('cut', c.pro);
    layFlow(P, c.units);
  }
  return { pages: P.pages, foot: P.foot, footY: P.footY, bot: P.bot };
}
