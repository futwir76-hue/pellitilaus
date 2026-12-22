/* Раскрой листа для всего заказа (решение 26), без DOM.
   Детали = развёртка × длина части (длинные уже поделены на части со стыком, splitLen). На одном листе — только
   один материал, цвет и толщина. Резка ручная, двухэтапная: лист режется на полосы во всю длину (или ширину) листа,
   полоса — поперёк на детали. Припуск на край и на рез — 0 (режут от заводского края).
   Жадно (FFDH): детали от широких к узким, внутри — от длинных к коротким. Каждая — в первую полосу, где хватает
   длины и ширина полосы близка к развёртке; иначе новая полоса; иначе любая полоса, где влезает; иначе новый лист.
   Деталь можно повернуть (цвет один, рисунка нет). Пробуются оба направления полос, берётся где меньше листов. */
const NEST_TOL = 0.2; // «близкая» ширина: лишнее в полосе ≤ 20 % её ширины или ≤ 20 мм
const NEST_MAX = 5000; // предел деталей, чтобы телефон не зависал
const nestKey = it =>
  JSON.stringify([
    matKey(it.mat),
    String(it.color || '')
      .trim()
      .toUpperCase(),
    num(it.t, 0.5),
  ]);
/* Итог позиции в раскрое (решение 46): физических деталей total = округлённое количество qr × части n; placed — сколько
   разложено, pin — разложено по частям (/1, /2 …). why — одна причина для всех неразложенных деталей позиции:
   noLen — нет длины; noSplit — нельзя разделить (длина больше LIM.len или нахлёст ≥ половины листа); noBlank — развёртка 0;
   qty0 — после округления 0 деталей; noFit — деталь не помещается на лист ни так, ни повёрнутой; limit — сверх NEST_MAX
   (позиция может войти частично). Количество не меняется: дробное округляется только здесь (Math.round, как в 2.1.5). */
const NEST_WHY = ['noLen', 'noSplit', 'noBlank', 'qty0', 'noFit', 'limit'];
// метка части детали: A12V/1 (у метки с «/» — A12V/2.1); одна часть — без номера
const partLb = (lb, n, p) => (n > 1 ? `${lb}${lb.includes('/') ? '.' : '/'}${p + 1}` : lb);
/* детали заказа по группам «материал + цвет + толщина», в порядке заказа; метки частей — как в листе заказа (A12V/1).
   Сначала отделяются детали, которые не могут попасть в раскрой; лимит NEST_MAX — только по подходящим, в порядке
   заказа (позиция за позицией, внутри — все /1, затем /2). st — итог каждой позиции по её месту в S.order.items
   (st[i], r.i = i), а не по id: id в старых данных и PDF может повторяться (аудит блока 1); ord — те же итоги в
   порядке заказа (orderedItems). */
function nestPieces() {
  const gs = new Map(),
    st = [],
    ord = [],
    E = 1e-6,
    A = Math.max(shW(), shL()),
    B = Math.min(shW(), shL()),
    fits = (b, l) => (l <= A + E && b <= B + E) || (b <= A + E && l <= B + E);
  let cnt = 0;
  orderedItems().forEach((e, k) => {
    const it = e.it,
      c = itemCalc(it),
      lb = itemLabel(it) || '#' + (k + 1),
      q = Math.max(0, Math.round(c.q)),
      r = { it, i: e.i, lb, q: c.q, qr: q, n: c.n, b: c.b, pl: c.pl, total: q * c.n, placed: 0, why: '', pin: [] };
    r.nos = new Set(); // номера листов, где разложены детали позиции
    for (let p = 0; p < c.n; p++) r.pin.push(0);
    st[e.i] = r;
    ord.push(r);
    r.why =
      c.noLen || !(c.pl > 0)
        ? 'noLen'
        : c.tooLong
          ? 'noSplit'
          : !(c.b > 0)
            ? 'noBlank'
            : !q
              ? 'qty0'
              : !fits(c.b, c.pl)
                ? 'noFit'
                : '';
    if (r.why) return;
    const key = nestKey(it);
    let g = gs.get(key);
    if (!g) {
      g = { key, mat: matKey(it.mat), color: String(it.color || '').trim(), t: num(it.t, 0.5), pcs: [] };
      gs.set(key, g);
    }
    for (let p = 0; p < c.n; p++) {
      const pl = partLb(lb, c.n, p);
      for (let j = 0; j < q; j++) {
        if (cnt >= NEST_MAX) {
          r.why = 'limit';
          return;
        }
        g.pcs.push({ b: c.b, l: c.pl, lb: pl, it, rec: r, pi: p });
        cnt++;
        r.placed++;
        r.pin[p]++;
      }
    }
  });
  return { groups: [...gs.values()].filter(g => g.pcs.length), st, ord };
}
// раскладка деталей pcs по листам: полосы длиной SL, укладываются поперёк на SS. null — какая-то деталь не влезает
function nestPack(pcs, SL, SS) {
  const P = [],
    E = 1e-6;
  for (const p of pcs) {
    let h = p.b,
      len = p.l,
      r = false;
    if (!(len <= SL + E && h <= SS + E)) {
      if (p.b <= SL + E && p.l <= SS + E) {
        h = p.l;
        len = p.b;
        r = true;
      } else return null;
    }
    P.push({ ...p, h, len, r });
  }
  P.sort((a, b) => b.h - a.h || b.len - a.len);
  const sheets = [],
    fits = (st, p, tight) =>
      st.h + E >= p.h && st.used + p.len <= SL + E && (!tight || st.h - p.h <= Math.max(20, st.h * NEST_TOL) + E),
    find = tight => {
      for (const sh of sheets) {
        const st = sh.strips.find(s => fits(s, p0, tight));
        if (st) return st;
      }
      return null;
    };
  let p0;
  for (const p of P) {
    p0 = p;
    let st = find(true);
    if (!st) {
      const sh = sheets.find(s => s.used + p.h <= SS + E);
      if (sh) {
        st = { y: sh.used, h: p.h, used: 0, pcs: [] };
        sh.strips.push(st);
        sh.used += p.h;
      }
    }
    if (!st) st = find(false);
    if (!st) {
      st = { y: 0, h: p.h, used: 0, pcs: [] };
      sheets.push({ used: p.h, strips: [st] });
    }
    st.pcs.push({ x: st.used, len: p.len, h: p.h, r: p.r, b: p.b, l: p.l, lb: p.lb, it: p.it });
    st.used += p.len;
  }
  return sheets;
}
/* весь раскрой: sheets — [{no, mat, color, t, dir: 'L' (полосы вдоль длинной стороны) | 'W', SL, SS, strips, area}],
   waste — отход, % от площади листов; st[i] — итог позиции S.order.items[i] (nestPieces), в нём nos — номера её
   листов; excl — позиции с неразложенными деталями, в порядке заказа; pcs / placed — всего физических деталей и
   разложено; full — раскрой полный (excl пуст). Кэш — пока заказ и лист те же, причём те же объекты позиций:
   итог ссылается на позиции (it), а заказ из файла или PDF приходит новыми объектами с тем же содержимым. */
let nestCache = { k: '', v: null, its: [] };
function nestOrder() {
  const its = S.order.items,
    ck = JSON.stringify([its, S.order.groups || [], S.sheet]);
  if (
    nestCache.k === ck &&
    nestCache.v &&
    nestCache.its.length === its.length &&
    nestCache.its.every((x, i) => x === its[i])
  )
    return nestCache.v;
  const W = shW(),
    Lg = shL(),
    A = Math.max(W, Lg),
    B = Math.min(W, Lg),
    np = nestPieces(),
    out = { sheets: [], waste: 0, used: 0, st: np.st, excl: [], pcs: 0, placed: 0, full: true },
    recOf = new Map(np.ord.map(r => [r.it, r])); // деталь на листе → итог её позиции (по объекту позиции, не по id)
  for (const g of np.groups) {
    const a = nestPack(g.pcs, A, B),
      b = A > B ? nestPack(g.pcs, B, A) : null;
    const best =
      a && (!b || a.length <= b.length)
        ? { s: a, dir: 'L', SL: A, SS: B }
        : b
          ? { s: b, dir: 'W', SL: B, SS: A }
          : null;
    if (!best) {
      // не бывает: невлезающие детали отделены в nestPieces; на всякий случай — не молча, а исключением
      g.pcs.forEach(p => {
        p.rec.placed--;
        p.rec.pin[p.pi]--;
        p.rec.why = 'noFit';
      });
      continue;
    }
    best.s.forEach(sh => {
      const no = out.sheets.length + 1,
        area = sh.strips.reduce((x, st) => x + st.pcs.reduce((y, p) => y + p.b * p.l, 0), 0);
      out.used += area;
      sh.strips.forEach(st => st.pcs.forEach(p => recOf.get(p.it).nos.add(no)));
      out.sheets.push({
        no,
        mat: g.mat,
        color: g.color,
        t: g.t,
        dir: best.dir,
        SL: best.SL,
        SS: best.SS,
        strips: sh.strips,
        area,
      });
    });
  }
  for (const r of np.ord) {
    out.pcs += r.total;
    out.placed += r.placed;
    if (r.why) out.excl.push(r);
  }
  out.full = !out.excl.length;
  const tot = out.sheets.length * W * Lg;
  out.waste = tot > 0 ? Math.max(0, (1 - out.used / tot) * 100) : 0;
  nestCache = { k: ck, v: out, its: its.slice() };
  return out;
}
// для показа: развёртка детали и ширина полосы (её задаёт первая деталь полосы — развёрткой или, повёрнутая, длиной)
const pcB = p => blankD(p.it.prof),
  stripH = st => (st.pcs[0].r ? st.pcs[0].l : pcB(st.pcs[0]));
// номера листов списком с диапазонами: 1–3, 5
function nosText(set) {
  const a = [...set].sort((x, y) => x - y),
    r = [];
  for (let i = 0; i < a.length;) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    r.push(j > i ? `${a[i]}–${a[j]}` : String(a[i]));
    i = j + 1;
  }
  return r.join(', ');
}
// причина исключения (r.why) — ключ словаря UI / SH: xNoLen, xNoSplit, xNoBlank, xQty0, xNoFit, xLimit
const whyKey = why => 'x' + why[0].toUpperCase() + why.slice(1);
/* вошедшие и исключённые части позиции по номерам, на языке листа L:
   «mukana 4: A1V/1 ×3, A1V/2 ×1; ei mukana 2: A1V/2 ×2» */
function cutPartsText(r, L) {
  const s = SH[L],
    inn = [],
    out = [];
  r.pin.forEach((k, p) => {
    if (k > 0) inn.push(`${partLb(r.lb, r.n, p)} ×${k}`);
    if (r.qr - k > 0) out.push(`${partLb(r.lb, r.n, p)} ×${r.qr - k}`);
  });
  return [
    r.placed ? `${s.cutIn} ${r.placed}: ${inn.join(', ')}` : '',
    r.total > r.placed ? `${s.cutOut} ${r.total - r.placed}: ${out.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
}
/* перечень исключённых (блок «Ei mukana leikkauskaavassa»), по позициям в порядке заказа: метка, форма, название,
   развёртка × длина части, количество как сохранено (с пометкой округления и частями), причина. Частично вошедшая —
   ещё вошедшие и исключённые части по номерам. */
function exclLines(ns, L) {
  const s = SH[L],
    SN = new Map(); // номер формы по месту позиции в S.order.items
  if (!ns.excl.length) return [];
  shapeList().forEach(sh => sh.items.forEach(e => SN.set(e.i, sh.no)));
  return ns.excl.map(r => {
    const it = r.it,
      bT = fmtD(blankD(it.prof), L),
      q = `${qtyR(r.q, L)}${r.n > 1 ? ` × ${s.partsN(r.n)}` : ''}`;
    return `${r.lb} — ${s.shape.toLowerCase()} ${SN.get(r.i)} · ${pname(it.prof, L) || s.profile}: ${r.pl > 0 ? `${bT} × ${mmL(r.pl, L)} ${s.mm}` : `${bT} ${s.mm} × —`}, ${q}${r.placed ? ': ' + cutPartsText(r, L) : ''} — ${s[whyKey(r.why)]}`;
  });
}
