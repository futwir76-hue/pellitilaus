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
// детали заказа по группам «материал + цвет + толщина», в порядке заказа; метки частей — как в листе заказа (A12V/1)
function nestPieces() {
  const gs = new Map();
  let cnt = 0;
  orderedItems().forEach((e, k) => {
    const it = e.it,
      c = itemCalc(it);
    if (c.noLen || c.tooLong || !(c.b > 0) || !(c.pl > 0)) return;
    const key = nestKey(it);
    let g = gs.get(key);
    if (!g) {
      g = { key, mat: matKey(it.mat), color: String(it.color || '').trim(), t: num(it.t, 0.5), pcs: [] };
      gs.set(key, g);
    }
    const lb = itemLabel(it) || '#' + (k + 1),
      q = Math.max(0, Math.round(c.q));
    for (let p = 0; p < c.n; p++) {
      const pl = c.n > 1 ? `${lb}${lb.includes('/') ? '.' : '/'}${p + 1}` : lb;
      for (let j = 0; j < q && cnt < NEST_MAX; j++, cnt++) g.pcs.push({ b: c.b, l: c.pl, lb: pl, it });
    }
  });
  return [...gs.values()].filter(g => g.pcs.length);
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
   waste — отход, % от площади листов; byItem — номера листов каждой позиции (по id). Кэш — пока заказ и лист те же. */
let nestCache = { k: '', v: null };
function nestOrder() {
  const ck = JSON.stringify([S.order.items, S.order.groups || [], S.sheet]);
  if (nestCache.k === ck && nestCache.v) return nestCache.v;
  const W = shW(),
    Lg = shL(),
    A = Math.max(W, Lg),
    B = Math.min(W, Lg),
    out = { sheets: [], waste: 0, used: 0, byItem: new Map() };
  for (const g of nestPieces()) {
    const a = nestPack(g.pcs, A, B),
      b = A > B ? nestPack(g.pcs, B, A) : null;
    const best =
      a && (!b || a.length <= b.length)
        ? { s: a, dir: 'L', SL: A, SS: B }
        : b
          ? { s: b, dir: 'W', SL: B, SS: A }
          : null;
    if (!best) continue;
    best.s.forEach(sh => {
      const no = out.sheets.length + 1,
        area = sh.strips.reduce((x, st) => x + st.pcs.reduce((y, p) => y + p.b * p.l, 0), 0);
      out.used += area;
      sh.strips.forEach(st =>
        st.pcs.forEach(p => {
          const id = p.it.id || p.it;
          let m = out.byItem.get(id);
          if (!m) out.byItem.set(id, (m = new Set()));
          m.add(no);
        })
      );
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
  const tot = out.sheets.length * W * Lg;
  out.waste = tot > 0 ? Math.max(0, (1 - out.used / tot) * 100) : 0;
  nestCache = { k: ck, v: out };
  return out;
}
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
