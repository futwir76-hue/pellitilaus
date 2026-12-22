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
/* размер для показа (решение 48): складывается из сторон без остатка (вдоль сторон, гибы 90°) — точно, как стороны
   (416,66, а не 416,7 рядом с «416,66»); наклонный — бесконечная дробь, округляется до 0,1 мм, как и раньше.
   Допуск — на погрешность синусов и зазор загиба 1e-9 в vtx */
function dimShown(p, d) {
  const v = dimVal(p, d),
    segs = p.segs.slice(d.a, d.b),
    k = Math.min(6, Math.max(1, ...segs.map(decN))),
    x = [+v.toFixed(k), sumD(segs)].find(y => Math.abs(y - v) < 5e-8);
  return x === undefined ? Math.round(v * 10) / 10 : x;
}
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
   d.k — меняется угол (длина та же); иначе — длина стороны d.s или авто. */
function dimSolve(p, d, T) {
  if (!(T >= 0)) return null;
  const r1 = x => Math.round(x * 10) / 10;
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
        const q = withAng(p, k, r1(A) % (k < 0 ? 360 : 1e9)),
          L = sideRaw(q, d, j, T);
        if (L != null) return { j, L: r1(L), k, A: r1(A) % (k < 0 ? 360 : 1e9) };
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
    return rs.length ? { k, A: r1(rs[0]) } : null;
  }
  for (const j of d.s != null ? [d.s] : dimSides(d)) {
    const L = sideRaw(p, d, j, T);
    if (L != null && r1(L) >= 0.5) return { j, L: r1(L) };
  }
  return null;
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
