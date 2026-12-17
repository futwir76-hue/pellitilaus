/* Распознавание наброска пальцем: линия точек → профиль. Без DOM. */
// Распознавание: упрощение линии (Рамер — Дуглас — Пекер), склейка почти прямых участков,
// крючок на конце → загиб 180°, углы округляются до типовых. Размеры — оценка по пропорциям.
function rdp(P, eps) {
  if (P.length < 3) return P.slice();
  const [a, b] = [P[0], P[P.length - 1]],
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = Math.hypot(dx, dy) || 1;
  let im = 0,
    dm = -1;
  for (let i = 1; i < P.length - 1; i++) {
    const d = Math.abs((P[i][0] - a[0]) * dy - (P[i][1] - a[1]) * dx) / l;
    if (d > dm) {
      dm = d;
      im = i;
    }
  }
  if (dm <= eps) return [a, b];
  return rdp(P.slice(0, im + 1), eps)
    .slice(0, -1)
    .concat(rdp(P.slice(im), eps));
}
function sketchRecognize(raw) {
  // raw — точки экрана (y вниз); дальше математические координаты (y вверх)
  const P = raw.map(([x, y]) => [x, -y]);
  if (P.length < 2) return null;
  let x0 = 1 / 0,
    x1 = -1 / 0,
    y0 = 1 / 0,
    y1 = -1 / 0;
  P.forEach(([x, y]) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  });
  const diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 30) return null;
  const segsOf = V =>
    V.slice(1).map((p, i) => {
      const dx = p[0] - V[i][0],
        dy = p[1] - V[i][1];
      return { l: Math.hypot(dx, dy), h: Math.atan2(dy, dx) };
    });
  const turn = (a, b) => {
    let t = (b.h - a.h) / RAD;
    while (t > 180) t -= 360;
    while (t < -180) t += 360;
    return t;
  };
  // 1) крючки ищем на подробной линии: короткий кусок у конца, где направление разворачивается на ≥ 135°
  let F = rdp(P, Math.max(1.5, diag * 0.008));
  // дрожание пальца: убрать крошечные отрезки, особенно на концах (у них случайное направление)
  const minL = Math.max(3, diag * 0.01),
    d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (F.length > 2 && d2(F[0], F[1]) < minL) F.splice(1, 1);
  while (F.length > 2 && d2(F[F.length - 1], F[F.length - 2]) < minL) F.splice(F.length - 2, 1);
  for (let i = 1; i < F.length - 1;)
    if (d2(F[i], F[i - 1]) < minL) F.splice(i, 1);
    else i++;
  const FG = segsOf(F),
    total = FG.reduce((a, g) => a + g.l, 0);
  const hookAt = idx => {
    let len = 0,
      tt = 0;
    for (let k = 1; k < FG.length; k++) {
      const a = FG[idx(k - 1)],
        b = FG[idx(k)];
      len += a.l;
      tt += idx === I ? turn(a, b) : turn(b, a);
      if (len > total * 0.15) break;
      if (Math.abs(tt) >= 135) return { k, d: tt > 0 ? 1 : -1 };
    }
    return null;
  };
  const I = k => k,
    R = k => FG.length - 1 - k;
  const hemS = hookAt(I);
  if (hemS) F = F.slice(hemS.k);
  const hemE = FG.length - (hemS ? hemS.k : 0) > 1 ? hookAt(R) : null;
  if (hemE) F = F.slice(0, F.length - hemE.k);
  if (F.length < 2) return null;
  // 2) основная линия: упрощение, без крошек, почти прямые участки склеиваются
  let V = rdp(F, Math.max(4, diag * 0.025));
  for (let ch = true; ch;) {
    ch = false;
    const S2 = segsOf(V);
    for (let i = 0; i < S2.length; i++)
      if (S2.length > 1 && S2[i].l < diag * 0.04) {
        V.splice(i === S2.length - 1 ? i : i + 1, 1);
        ch = true;
        break;
      }
    if (ch) continue;
    for (let i = 0; i < S2.length - 1; i++)
      if (Math.abs(turn(S2[i], S2[i + 1])) < 15) {
        V.splice(i + 1, 1);
        ch = true;
        break;
      }
    if (ch) continue;
    // короткий хвостик у конца с небольшим поворотом — это не сторона, а смазанный конец
    const n2 = S2.length;
    if (n2 > 1) {
      if (S2[0].l < diag * 0.08 && Math.abs(turn(S2[0], S2[1])) < 45) {
        V.splice(1, 1);
        ch = true;
        continue;
      }
      if (S2[n2 - 1].l < diag * 0.08 && Math.abs(turn(S2[n2 - 2], S2[n2 - 1])) < 45) {
        V.splice(n2 - 1, 1);
        ch = true;
        continue;
      }
    }
    // скруглённый угол: короткий кусок между поворотами в одну сторону, в сумме ≤ 120° → один угол
    for (let i = 1; i < n2 - 1; i++) {
      const t1 = turn(S2[i - 1], S2[i]),
        t2 = turn(S2[i], S2[i + 1]);
      if (S2[i].l < total * 0.05 && t1 * t2 > 0 && Math.abs(t1 + t2) <= 120) {
        const A = V[i - 1],
          B = V[i],
          C = V[i + 1],
          D = V[i + 2],
          ux = B[0] - A[0],
          uy = B[1] - A[1],
          vx = D[0] - C[0],
          vy = D[1] - C[1],
          den = ux * vy - uy * vx;
        if (Math.abs(den) < 1e-9) continue;
        const tt = ((C[0] - A[0]) * vy - (C[1] - A[1]) * vx) / den;
        V.splice(i, 2, [A[0] + ux * tt, A[1] + uy * tt]);
        ch = true;
        break;
      }
    }
  }
  const G = segsOf(V);
  if (!G.length) return null;
  // направления сторон округляем сами по себе (к 0/90/180/270°, если близко, иначе шаг 15°),
  // а углы получаем из разницы — так ошибки не копятся от гиба к гибу
  const snapH = h => {
    const d = h / RAD,
      q = Math.round(d / 90) * 90;
    return (Math.abs(d - q) < 12 ? q : Math.round(d / 15) * 15) * RAD;
  };
  G.forEach(g => (g.h = snapH(g.h)));
  for (let i = 0; i < G.length - 1;)
    if (Math.abs(turn(G[i], G[i + 1])) < 1) {
      G[i].l += G[i + 1].l;
      G.splice(i + 1, 1);
    } else i++;
  const segs = [],
    bends = [];
  const big = Math.max(...G.map(g => g.l)),
    est = l => Math.max(5, Math.round(((l / big) * 100) / 5) * 5);
  if (hemS) {
    segs.push(EDGE.w);
    bends.push({ a: 0, d: hemS.d });
  }
  G.forEach((g, i) => {
    segs.push(est(g.l));
    if (i < G.length - 1) {
      const tt = turn(g, G[i + 1]),
        A = 180 - Math.abs(tt);
      bends.push({ a: A < 25 ? 0 : Math.round(A), d: tt > 0 ? 1 : -1 });
    }
  });
  if (hemE) {
    bends.push({ a: 0, d: hemE.d });
    segs.push(EDGE.w);
  }
  // вид: направление первой стороны, округлено до 15°; при загибе в начале первая сторона идёт назад
  let rot = Math.round(G[0].h / RAD) + (hemS ? 180 : 0);
  rot = ((rot % 360) + 360) % 360;
  return {
    key: '',
    name: '',
    segs,
    bends,
    paint: -1,
    rot,
    _pts: V.map(([x, y]) => [x, -y]),
    _hs: hemS ? hemS.d : 0,
    _he: hemE ? hemE.d : 0,
  };
}
