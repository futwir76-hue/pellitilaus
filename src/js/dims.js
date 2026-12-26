/* Габаритные размеры между точками: значение, подгонка стороны или угла, сдвиг номеров. Без DOM. */
/* ---------- габаритные размеры ----------
   p.dims (необязательно): [{a,b,ax,s?}] — точки a<b (0 — начало с точкой, k — конец стороны k),
   ax: 'h' по горизонтали / 'v' по вертикали (как профиль лежит на чертеже, с учётом rot) / 'd' напрямую;
   s — какая сторона меняется при вводе числа (нет — авто: последняя перед точкой b, которая влияет на размер).
   Размер всегда считается из сторон и углов; ввод числа один раз меняет сторону, углы не трогаются. */
const DAX = ['h', 'v', 'd'];
function fixDims(p) {
  const n = p.segs.length;
  if (!Array.isArray(p.dims)) {
    delete p.dims;
    return;
  }
  p.dims = p.dims
    .filter(d => d && typeof d === 'object')
    .map(d => {
      let a = Math.round(num(d.a, -1)),
        b = Math.round(num(d.b, -1));
      if (a > b) [a, b] = [b, a];
      const o = { a, b, ax: DAX.includes(d.ax) ? d.ax : 'h' };
      const s = Math.round(num(d.s, -1));
      if (d.s != null && d.s !== '' && s >= a && s < b) o.s = s;
      else {
        const k = Math.round(num(d.k, -9));
        if (d.k != null && d.k !== '' && k >= Math.max(0, a - 1) && k <= b - 2) o.k = k;
      }
      return o;
    })
    .filter(d => d.a >= 0 && d.b <= n && d.a < d.b)
    .slice(0, MAXN.dims);
  if (!p.dims.length) delete p.dims;
}
const dimVec = (ax, w) => (ax === 'h' ? Math.abs(w[0]) : ax === 'v' ? Math.abs(w[1]) : Math.hypot(w[0], w[1]));
function dimVal(p, d) {
  const V = vtx(p),
    A = V[d.a],
    B = V[d.b];
  return A && B ? dimVec(d.ax, [B[0] - A[0], B[1] - A[1]]) : 0;
}
// размер для показа — фактический, до целого мм (решение 53); 1e-6 — погрешность синусов: 12,5 → 13
const dimShown = (p, d) => Math.round(dimVal(p, d) + 1e-6);
// сторона j, при которой размер d станет T (без округления); из двух решений — ближе к текущей длине; null — нельзя
function sideRaw(p, d, j, T) {
  const G = geom(p, 1e-9).G,
    V = vtx(p),
    A = V[d.a],
    B = V[d.b],
    g = G[j];
  if (!A || !B || !g) return null;
  const w = [B[0] - A[0], B[1] - A[1]],
    u = [Math.cos(g.h), Math.sin(g.h)],
    L0 = g.L;
  let ds;
  if (d.ax === 'd') {
    const wu = w[0] * u[0] + w[1] * u[1],
      D = wu * wu - (w[0] * w[0] + w[1] * w[1] - T * T);
    if (D < 0) return null;
    const r = Math.sqrt(D);
    ds = [-wu + r, -wu - r];
  } else {
    const e = d.ax === 'h' ? 0 : 1,
      c = u[e];
    if (Math.abs(c) < 1e-6) return null;
    ds = [(T - w[e]) / c, (-T - w[e]) / c];
  }
  ds = ds
    .map(x => L0 + x)
    .filter(L => L >= 0.5)
    .sort((x, y) => Math.abs(x - L0) - Math.abs(y - L0));
  return ds.length ? ds[0] : null;
}
// угол гиба k (k = −1 — поворот вида) = A; копия профиля
function withAng(p, k, A) {
  const q = { ...p, segs: p.segs.slice(), bends: p.bends.map(b => ({ ...b })) };
  if (k < 0) q.rot = A;
  else q.bends[k].a = A;
  return q;
}
const angOf = (p, k) => (k < 0 ? num(p.rot) : num(p.bends[k].a, 90));
// корни g на [lo, hi]: перебор с шагом и деление пополам; NaN — «нет решения» в этой точке
function roots(g, lo, hi, step) {
  const out = [];
  let x0 = lo,
    y0 = g(lo);
  if (y0 === 0) out.push(lo);
  for (let x = lo + step; x <= hi + 1e-9; x += step) {
    const y = g(x);
    if (y === 0) out.push(x);
    else if (isFinite(y0) && isFinite(y) && y0 * y < 0) {
      let a = x0,
        b = x,
        fa = y0;
      for (let it = 0; it < 50; it++) {
        const m = (a + b) / 2,
          fm = g(m);
        if (!isFinite(fm)) break;
        if (fa * fm <= 0) b = m;
        else {
          a = m;
          fa = fm;
        }
      }
      out.push((a + b) / 2);
    }
    x0 = x;
    y0 = y;
  }
  return out;
}
// стороны между точками, которые влияют на размер (сначала ближняя к точке b)
const dimSides = d => {
  const js = [];
  for (let j = d.b - 1; j >= d.a; j--) js.push(j);
  return js;
};
// гибы, которые поворачивают часть пути между точками (−1 — поворот вида, если путь начинается с первой стороны)
const dimBends = d => {
  const ks = [];
  for (let k = d.b - 2; k >= Math.max(-1, d.a - 1); k--) ks.push(k);
  return ks;
};
// второй размер на тех же точках: ↔ в паре с ↕
const dimPair = (p, d) =>
  (p.dims || []).find(e => e !== d && e.a === d.a && e.b === d.b && e.ax !== d.ax && e.ax !== 'd' && d.ax !== 'd') ||
  null;
/* как получить размер d = T. Ответ: {j, L} — длина стороны, {k, A} — угол гиба (k = −1 — вид), или оба; null — невозможно.
   Есть пара ↔/↕ на тех же точках — её число держится: меняются и длина стороны, и угол перед ней.
   d.k — меняется угол (длина та же); иначе — длина стороны d.s или авто.
   Сторона и угол — целые (решение 53), поэтому габарит может немного отличаться от введённого: x — точное решение
   (для сравнения, dimOff). Поворот вида (k = −1) — не гиб, остаётся до 0,1°. У пары из соседних целых углов и длин
   берётся то сочетание, где наибольшее отклонение двух габаритов меньше: у почти вертикальной стороны длина,
   подогнанная под один габарит при округлённом угле, меняла второй на десятки мм (10 × 500 → 9 × 570). */
function dimSolve(p, d, T) {
  if (!(T >= 0)) return null;
  const near = A => [Math.floor(A + 1e-6), Math.ceil(A - 1e-6)].map(a => Math.min(180, Math.max(1, a))),
    best = l => l.reduce((m, c) => (!m || c.e < m.e - 1e-9 ? c : m), null);
  const pr = dimPair(p, d);
  if (pr) {
    const Ty = dimVal(p, pr),
      js = d.s != null ? [d.s] : dimSides(d);
    for (const j of js) {
      const k = j - 1 >= d.a - 1 ? j - 1 : null;
      if (k == null) continue;
      const lo = k < 0 ? 0 : 1,
        hi = k < 0 ? 360 : 180,
        cur = angOf(p, k);
      const g = A => {
        const q = withAng(p, k, A),
          L = sideRaw(q, d, j, T);
        if (L == null) return NaN;
        q.segs[j] = L;
        return dimVal(q, pr) - Ty;
      };
      const rs = roots(g, lo, hi, 0.5).sort((x, y) => Math.abs(x - cur) - Math.abs(y - cur));
      for (const A of rs) {
        // перебор находит и скачок между двумя решениями — там второй габарит не держится: это не ответ
        const Q = withAng(p, k, A),
          L0 = sideRaw(Q, d, j, T);
        if (L0 == null) continue;
        Q.segs[j] = L0;
        if (Math.abs(dimVal(Q, pr) - Ty) > 0.01) continue;
        const c = [];
        for (const a of k < 0 ? [(Math.round(A * 10) / 10) % 360] : near(A)) {
          const q = withAng(p, k, a);
          for (const L of [L0, sideRaw(q, d, j, T), sideRaw(q, pr, j, Ty)]) {
            if (L == null) continue;
            q.segs[j] = Math.max(1, Math.round(L));
            c.push({ L: q.segs[j], A: a, e: Math.max(Math.abs(dimVal(q, d) - T), Math.abs(dimVal(q, pr) - Ty)) });
          }
        }
        const b = best(c);
        return { j, L: b.L, k, A: b.A, x: { L: L0, A } };
      }
    }
    return null;
  }
  if (d.k != null) {
    const k = d.k,
      cur = angOf(p, k),
      rs = roots(A => dimVal(withAng(p, k, A), d) - T, 1, 180, 0.5).sort(
        (x, y) => Math.abs(x - cur) - Math.abs(y - cur)
      );
    if (!rs.length) return null;
    const b = best(near(rs[0]).map(A => ({ A, e: Math.abs(dimVal(withAng(p, k, A), d) - T) })));
    return { k, A: b.A, x: { A: rs[0] } };
  }
  for (const j of d.s != null ? [d.s] : dimSides(d)) {
    const L = sideRaw(p, d, j, T);
    if (L != null) return { j, L: Math.max(1, Math.round(L)), x: { L } };
  }
  return null;
}
// применить решение r к копии профиля: x — точное (без округления) или r — целое
function dimApply(p, r, x) {
  const q = r.k != null ? withAng(p, r.k, x.A) : withAng(p, -1, p.rot);
  if (r.j != null) q.segs[r.j] = x.L;
  return q;
}
// габариты, которые из-за целых мм и градусов получились не такими, как при точном решении (d — введённый, T — его число)
function dimOff(p, d, T, r) {
  const ex = dimApply(p, r, r.x),
    q = dimApply(p, r, r);
  return p.dims.filter(e => dimShown(q, e) !== (e === d ? T : dimShown(ex, e))).map(e => ({ d: e, v: dimShown(q, e) }));
}
// сдвиг номеров точек и сторон, когда сторону удалили (del) или добавили в начало (hemStart)
function dimShift(p, f) {
  if (!p.dims) return;
  p.dims.forEach(d => {
    d.a = f(d.a, 0);
    d.b = f(d.b, 1);
    if (d.s != null) {
      const s = f(d.s, 2);
      if (s == null) delete d.s;
      else d.s = s;
    }
    if (d.k != null) {
      const k = f(d.k, 3);
      if (k == null) delete d.k;
      else d.k = k;
    }
  });
  p.dims = p.dims.filter(d => d.a != null && d.b != null);
  fixDims(p);
}
