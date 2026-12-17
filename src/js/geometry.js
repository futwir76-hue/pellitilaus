/* Геометрия профиля и SVG-чертёж. Без DOM: только расчёты и строка SVG (S.lang — язык по умолчанию для чисел). */
/* g — зазор загиба 180° в единицах модели; svgProfile подбирает его так, чтобы на чертеже он был одинаковым в пикселях */
function geom(p, g) {
  const segs = p.segs.map(v => Math.max(0, num(v))),
    n = segs.length,
    tot = segs.reduce((a, b) => a + b, 0) || 1;
  if (!(g > 0)) g = Math.max(2, tot * 0.02);
  let x = 0,
    y = 0,
    h = (p.rot || 0) * RAD;
  const G = [],
    C = [],
    H = [];
  for (let i = 0; i < n; i++) {
    const L = segs[i],
      dx = Math.cos(h),
      dy = Math.sin(h),
      a = [x, y];
    x += L * dx;
    y += L * dy;
    G.push({ a, b: [x, y], h, L });
    const bd = p.bends[i];
    if (!bd || i === n - 1) continue;
    const A = Math.min(180, Math.max(0, num(bd.a, 90))),
      d = bd.d < 0 ? -1 : 1,
      tt = (180 - A) * d * RAD;
    C.push({ v: [x, y], hin: h, hout: h + tt, A });
    if (A < 1) {
      const nx = -Math.sin(h) * d,
        ny = Math.cos(h) * d;
      H[i] = { c: [x + dx * g * 0.75 + (nx * g) / 2, y + dy * g * 0.75 + (ny * g) / 2], q: [x + nx * g, y + ny * g] };
      x += nx * g;
      y += ny * g;
    }
    h += tt;
  }
  return { G, C, H };
}
/* «Выровнять»: поворот вида, при котором профиль лежит ровно (меняется только rot — картинка).
   Симметричный профиль — ось симметрии вертикально (середина горизонтально), иначе самая длинная сторона горизонтально.
   Из двух вариантов (t и t+180°) берётся ближайший к текущему виду, чтобы профиль не переворачивался. */
const eq01 = (a, b) => Math.abs(a - b) < 0.01;
function isSym(p) {
  const n = p.segs.length;
  return (
    n > 1 &&
    p.segs.every((v, i) => eq01(num(v), num(p.segs[n - 1 - i]))) &&
    p.bends.slice(0, n - 1).every((b, i) => {
      const c = p.bends[n - 2 - i];
      return b && c && eq01(num(b.a, 90), num(c.a, 90)) && b.d < 0 === c.d < 0;
    })
  );
}
/* подсветка кнопки: симметричный профиль, а лежит наискось (больше 1° от ровного).
   Не подсвечиваем, если есть и горизонтальная, и вертикальная сторона — это уголок «буквой Г», он стоит ровно. */
function needLevel(p) {
  if (!isSym(p)) return false;
  const ax = G => {
      const v = (((G.h / RAD) % 90) + 90) % 90;
      return Math.min(v, 90 - v) < 1 ? (((Math.round(G.h / RAD / 90) % 2) + 2) % 2 ? 'v' : 'h') : '';
    },
    A = new Set(
      geom(p)
        .G.filter(g => g.L > 0)
        .map(ax)
    );
  if (A.has('h') && A.has('v')) return false;
  return Math.abs(((((levelRot(p) - num(p.rot)) % 180) + 270) % 180) - 90) > 1;
}
function levelRot(p) {
  const G = geom({ ...p, rot: 0 }).G,
    n = G.length,
    cur = num(p.rot);
  if (!n) return cur;
  const sym = isSym(p);
  let t;
  if (sym) t = -(G[0].h + G[n - 1].h) / 2 / RAD;
  else {
    let k = 0;
    G.forEach((g, i) => {
      if (g.L > G[k].L) k = i;
    });
    t = -G[k].h / RAD;
  }
  const dist = x => Math.abs(((((x - cur) % 360) + 540) % 360) - 180);
  if (dist(t + 180) < dist(t)) t += 180;
  return (Math.round((((t % 360) + 360) % 360) * 100) / 100) % 360;
}
/* «Не перекручивать при смене угла» (2.0.0): направление стороны j (градусы) — rot плюс повороты гибов до неё.
   keepLong(p, fn): fn меняет угол или направление гиба, а rot подбирается так, чтобы самая длинная сторона
   (при равных — первая) осталась с тем же направлением; поворачивается короткая часть. Меняется только вид (rot). */
function dirOf(p, j) {
  let h = num(p.rot);
  for (let k = 0; k < j && k < p.bends.length; k++) {
    const b = p.bends[k];
    if (b) h += (b.d < 0 ? -1 : 1) * (180 - Math.min(180, Math.max(0, num(b.a, 90))));
  }
  return h;
}
function longIdx(p) {
  let j = 0;
  p.segs.forEach((v, i) => {
    if (num(v) > num(p.segs[j])) j = i;
  });
  return j;
}
function keepLong(p, fn, j = longIdx(p)) {
  const d0 = dirOf(p, j);
  fn();
  const r = (((num(p.rot) + d0 - dirOf(p, j)) % 360) + 360) % 360;
  p.rot = (Math.round(r * 100) / 100) % 360;
}
// вершины без зазора загиба (математические координаты, y вверх)
function vtx(p) {
  const G = geom(p, 1e-9).G;
  return G.length ? [G[0].a, ...G.map(g => g.b)] : [];
}
function svgProfile(p, W, H, o) {
  const fs = o.fs || 14,
    lab = o.labels !== false,
    m = o.m ?? (lab ? fs * 3.2 : 8),
    f = v => v.toFixed(1),
    lg = o.lang || S.lang,
    off = o.off || (lab ? 5 : 2.5);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  // зазор загиба на чертеже постоянный и маленький (загиб плоский); окраска внутри загиба — одна линия посередине
  // габаритные размеры: горизонтальные — над или под профилем, вертикальные — справа или слева (ближе к точкам),
  // каждый следующий на той же стороне дальше на step; под них увеличивается поле чертежа
  const DM = lab && o.dims !== false && Array.isArray(p.dims) ? p.dims : [],
    step = fs * 2.3,
    eM = { t: 0, b: 0, l: 0, r: 0 },
    dside = [];
  if (DM.length) {
    const V0 = vtx(p);
    let bx0 = 1 / 0,
      bx1 = -1 / 0,
      by0 = 1 / 0,
      by1 = -1 / 0;
    V0.forEach(([x, y]) => {
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    });
    const mcx = (bx0 + bx1) / 2,
      mcy = (by0 + by1) / 2;
    DM.forEach(d => {
      const A = V0[d.a],
        B = V0[d.b];
      let sd = '';
      if (A && B) {
        if (d.ax === 'h') sd = (A[1] + B[1]) / 2 >= mcy - 1e-6 ? 't' : 'b';
        else if (d.ax === 'v') sd = (A[0] + B[0]) / 2 >= mcx - 1e-6 ? 'r' : 'l';
      }
      dside.push(sd ? [sd, eM[sd]++] : null);
    });
  }
  const eX = (eM.l + eM.r) * step,
    eY = (eM.t + eM.b) * step;
  const gapPx = off * 1.8,
    fit = g => {
      const r = geom(p, g),
        pts = [];
      r.G.forEach(s => pts.push(s.a, s.b));
      r.H.forEach(h => h && pts.push(h.c));
      let x0 = 1 / 0,
        x1 = -1 / 0,
        y0 = 1 / 0,
        y1 = -1 / 0;
      for (const [x, y] of pts) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      const bw = Math.max(x1 - x0, 1e-6),
        bh = Math.max(y1 - y0, 1e-6);
      return { ...r, x0, y1, bw, bh, k: Math.max(1e-6, Math.min((W - 2 * m - eX) / bw, (H - 2 * m - eY) / bh)) };
    };
  let R;
  if (o.fix) R = { ...geom(p, gapPx / Math.max(o.fix.k, 1e-6)), k: o.fix.k };
  else {
    R = fit(0);
    if (R.H.some(Boolean)) for (let it = 0; it < 3; it++) R = fit(gapPx / Math.max(R.k, 1e-6));
  }
  const { G, C, H: HM, x0, y1, bw, bh, k } = R;
  if (!G.length) return head + '</svg>';
  const ox = o.fix ? o.fix.ox : (W - eX - bw * k) / 2 + eM.l * step - x0 * k,
    oy = o.fix ? o.fix.oy : (H - eY - bh * k) / 2 + eM.t * step + y1 * k,
    T = ([x, y]) => [ox + x * k, oy - y * k];
  const SS = G.map(s => {
    const a = T(s.a),
      b = T(s.b),
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    return { a, b, u: [dx / l, dy / l], L: s.L };
  });
  const VS = [SS[0].a, ...SS.map(s => s.b)];
  if (o.out) {
    o.out.V = VS;
    o.out.S = SS.map(s => [s.a, s.b]);
  }
  const ink = o.ink,
    txt = `font-family:${o.font};font-size:${fs}px;fill:${ink};paint-order:stroke;stroke:${o.bg};stroke-width:4px;stroke-linejoin:round`;
  let out = head;
  const hlL = (a, b, w, c, op) =>
    `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" style="stroke:${c};stroke-width:${w};stroke-linecap:round;opacity:${op}"/>`;
  if (o.hl >= 0 && SS[o.hl])
    out += o.selc ? hlL(SS[o.hl].a, SS[o.hl].b, 16, o.selc, 0.18) : hlL(SS[o.hl].a, SS[o.hl].b, 12, o.hv, 0.9);
  const ps = p.paint < 0 ? -1 : 1;
  // окраска смотрит внутрь загиба → у обеих сторон загиба красная линия ровно посередине зазора
  const so = SS.map(() => off);
  SS.forEach((s, i) => {
    if (!HM[i] || !SS[i + 1]) return;
    const v = [SS[i + 1].a[0] - s.b[0], SS[i + 1].a[1] - s.b[1]];
    if ((s.u[1] * v[0] - s.u[0] * v[1]) * ps > 0) {
      const g = Math.hypot(v[0], v[1]) / 2;
      so[i] = Math.min(so[i], g);
      so[i + 1] = Math.min(so[i + 1], g);
    }
  });
  const OL = SS.map((s, i) => {
    const o2 = so[i],
      n = [s.u[1] * ps, -s.u[0] * ps];
    return { a: [s.a[0] + n[0] * o2, s.a[1] + n[1] * o2], b: [s.b[0] + n[0] * o2, s.b[1] + n[1] * o2], u: s.u };
  });
  for (let i = 0; i < OL.length - 1; i++) {
    if (HM[i]) continue;
    const A = OL[i],
      B = OL[i + 1],
      den = A.u[0] * B.u[1] - A.u[1] * B.u[0];
    if (Math.abs(den) < 1e-6) continue;
    const wx = B.a[0] - A.a[0],
      wy = B.a[1] - A.a[1],
      tt = (wx * B.u[1] - wy * B.u[0]) / den,
      X = [A.a[0] + A.u[0] * tt, A.a[1] + A.u[1] * tt];
    if (Math.hypot(X[0] - A.b[0], X[1] - A.b[1]) < off * 4) {
      A.b = X;
      B.a = X;
    }
  }
  out += `<path d="${OL.map(s => `M${f(s.a[0])} ${f(s.a[1])}L${f(s.b[0])} ${f(s.b[1])}`).join('')}" style="fill:none;stroke:${o.paint};stroke-width:${o.pw || (lab ? 3 : 2)};stroke-linecap:round"/>`;
  let d = `M${f(SS[0].a[0])} ${f(SS[0].a[1])}`;
  SS.forEach((s, i) => {
    d += `L${f(s.b[0])} ${f(s.b[1])}`;
    if (HM[i]) {
      const c = T(HM[i].c),
        q = T(HM[i].q);
      d += `Q${f(c[0])} ${f(c[1])} ${f(q[0])} ${f(q[1])}`;
    }
  });
  out += `<path d="${d}" style="fill:none;stroke:${ink};stroke-width:${lab ? 2.6 : 1.8};stroke-linejoin:round;stroke-linecap:round"/>`;
  if (o.selc && o.hl >= 0 && SS[o.hl]) out += hlL(SS[o.hl].a, SS[o.hl].b, 3, o.selc, 1);
  out += `<circle cx="${f(SS[0].a[0])}" cy="${f(SS[0].a[1])}" r="${lab ? 4.5 : 2.5}" style="fill:${ink}"/>`;
  if (lab) {
    // подписи без наложений: у каждой несколько мест-кандидатов, берётся место с наименьшим штрафом
    // (налезает на другую подпись, пересекает линию, выходит за чертёж). Далеко отодвинутая — с выноской.
    const lines = [...OL.map(s => [s.a, s.b]), ...SS.map(s => [s.a, s.b])],
      boxes = [],
      pad = 2,
      hh = fs * 1.15,
      tw = t => t.length * fs * 0.6 + 4;
    const segHit = (a, b, r) => {
      let t0 = 0,
        t1 = 1;
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      for (const [pp, q] of [
        [-dx, a[0] - r.x0],
        [dx, r.x1 - a[0]],
        [-dy, a[1] - r.y0],
        [dy, r.y1 - a[1]],
      ]) {
        if (Math.abs(pp) < 1e-9) {
          if (q < 0) return false;
          continue;
        }
        const t = q / pp;
        if (pp < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
      return true;
    };
    const cost = r => {
      let c = 0;
      if (r.x0 < 1 || r.y0 < 1 || r.x1 > W - 1 || r.y1 > H - 1) c += 1e4;
      for (const b of boxes) {
        const ix = Math.min(r.x1, b.x1) - Math.max(r.x0, b.x0),
          iy = Math.min(r.y1, b.y1) - Math.max(r.y0, b.y0);
        if (ix > 0 && iy > 0) c += 1e3 + ix * iy;
      }
      for (const [a, b] of lines) if (segHit(a, b, r)) c += 500;
      // полоса вдоль размерной линии — только для числа размера: длина стороны рядом с ней читается как габарит
      for (const z of dzones) {
        const ix = Math.min(r.x1, z.x1) - Math.max(r.x0, z.x0),
          iy = Math.min(r.y1, z.y1) - Math.max(r.y0, z.y0);
        if (ix > 0 && iy > 0) c += 800 + ix * iy;
      }
      return c;
    };
    const dzones = [];
    let leads = '',
      texts = '';
    // cands: [x, y, ax, ay] — центр подписи и точка, к которой ведёт выноска; near — дальше этого рисуется выноска
    const place = (str, cands, near, st, dot) => {
      const w = tw(str);
      let best = null;
      cands.forEach(([x, y, ax, ay], k) => {
        const r = { x0: x - w / 2 - pad, x1: x + w / 2 + pad, y0: y - hh / 2 - pad, y1: y + hh / 2 + pad },
          c = cost(r) + k * 0.3 + Math.hypot(x - ax, y - ay) * 0.05;
        if (!best || c < best.c) best = { c, x, y, ax, ay, r };
      });
      boxes.push(best.r);
      const { x, y, ax, ay, r } = best;
      if (Math.hypot(x - ax, y - ay) > near) {
        const ex = Math.max(r.x0, Math.min(ax, r.x1)),
          ey = Math.max(r.y0, Math.min(ay, r.y1));
        leads += `<line x1="${f(ax)}" y1="${f(ay)}" x2="${f(ex)}" y2="${f(ey)}" style="stroke:${o.mute || ink};stroke-width:1"/>`;
        if (dot) leads += `<circle cx="${f(ax)}" cy="${f(ay)}" r="1.8" style="fill:${o.mute || ink}"/>`;
      }
      texts += `<text x="${f(x)}" y="${f(y)}" text-anchor="middle" dominant-baseline="central" style="${st}">${esc(str)}</text>`;
    };
    let cx = 0,
      cy = 0;
    SS.forEach(s => {
      cx += (s.a[0] + s.b[0]) / 2;
      cy += (s.a[1] + s.b[1]) / 2;
    });
    cx /= SS.length;
    cy /= SS.length;
    // габаритные размеры рисуются до подписей сторон, чтобы те их обходили
    if (DM.length) {
      let sx0 = 1 / 0,
        sx1 = -1 / 0,
        sy0 = 1 / 0,
        sy1 = -1 / 0;
      VS.forEach(([x, y]) => {
        sx0 = Math.min(sx0, x);
        sx1 = Math.max(sx1, x);
        sy0 = Math.min(sy0, y);
        sy1 = Math.max(sy1, y);
      });
      const dc = o.dimc || ink,
        arrow = (P, Q) => {
          const dx = P[0] - Q[0],
            dy = P[1] - Q[1],
            l = Math.hypot(dx, dy) || 1,
            ux = dx / l,
            uy = dy / l,
            a = 8,
            b = 3.2;
          return `<path d="M${f(P[0])} ${f(P[1])}L${f(P[0] - ux * a - uy * b)} ${f(P[1] - uy * a + ux * b)}L${f(P[0] - ux * a + uy * b)} ${f(P[1] - uy * a - ux * b)}Z" style="fill:${dc}"/>`;
        };
      DM.forEach((d, i) => {
        const A = VS[d.a],
          B = VS[d.b],
          sd = dside[i];
        if (!A || !B) return;
        let P1,
          P2,
          nx = 0,
          ny = 0;
        if (sd) {
          const [w, lv] = sd,
            dd = fs * 1.9 + lv * step;
          if (w === 't' || w === 'b') {
            const y = w === 't' ? sy0 - dd : sy1 + dd;
            P1 = [A[0], y];
            P2 = [B[0], y];
            ny = w === 't' ? -1 : 1;
          } else {
            const x = w === 'r' ? sx1 + dd : sx0 - dd;
            P1 = [x, A[1]];
            P2 = [x, B[1]];
            nx = w === 'r' ? 1 : -1;
          }
        } else {
          const ux = B[0] - A[0],
            uy = B[1] - A[1],
            l = Math.hypot(ux, uy) || 1;
          nx = uy / l;
          ny = -ux / l;
          const mx = (A[0] + B[0]) / 2,
            my = (A[1] + B[1]) / 2;
          if ((mx - cx) * nx + (my - cy) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          const dd = fs * 1.6;
          P1 = [A[0] + nx * dd, A[1] + ny * dd];
          P2 = [B[0] + nx * dd, B[1] + ny * dd];
        }
        const ext = (V, P) => {
          const ex = P[0] - V[0],
            ey = P[1] - V[1],
            l = Math.hypot(ex, ey);
          if (l < 4) return '';
          const ux = ex / l,
            uy = ey / l,
            S0 = [V[0] + ux * 4, V[1] + uy * 4],
            E = [P[0] + ux * 5, P[1] + uy * 5];
          lines.push([S0, P]);
          return `<line x1="${f(S0[0])}" y1="${f(S0[1])}" x2="${f(E[0])}" y2="${f(E[1])}" style="stroke:${dc};stroke-width:1"/>`;
        };
        let g = '';
        if (o.dhl === i)
          g += `<line x1="${f(P1[0])}" y1="${f(P1[1])}" x2="${f(P2[0])}" y2="${f(P2[1])}" style="stroke:${o.selc || o.hv};stroke-width:10;stroke-linecap:round;opacity:${o.selc ? 0.25 : 0.9}"/>`;
        g += ext(A, P1) + ext(B, P2);
        const len = Math.hypot(P2[0] - P1[0], P2[1] - P1[1]);
        {
          const zp = fs * 1.3;
          dzones.push({
            x0: Math.min(P1[0], P2[0]) - zp,
            x1: Math.max(P1[0], P2[0]) + zp,
            y0: Math.min(P1[1], P2[1]) - zp,
            y1: Math.max(P1[1], P2[1]) + zp,
          });
        }
        if (len > 1) {
          g +=
            `<line x1="${f(P1[0])}" y1="${f(P1[1])}" x2="${f(P2[0])}" y2="${f(P2[1])}" style="stroke:${dc};stroke-width:1.3"/>` +
            arrow(P1, P2) +
            arrow(P2, P1);
          lines.push([P1, P2]);
        }
        const str = fmtD(Math.round(dimVal(p, d) * 10) / 10, lg),
          w = tw(str),
          mx = (P1[0] + P2[0]) / 2,
          my = (P1[1] + P2[1]) / 2;
        // подпись снаружи от размерной линии
        const X = mx + nx * (w / 2 + 4),
          Y = my + ny * (hh / 2 + 3);
        boxes.push({ x0: X - w / 2 - pad, x1: X + w / 2 + pad, y0: Y - hh / 2 - pad, y1: Y + hh / 2 + pad });
        texts += `<text x="${f(X)}" y="${f(Y)}" text-anchor="middle" dominant-baseline="central" style="${txt};font-weight:700;fill:${dc}">${esc(str)}</text>`;
        leads += g;
      });
    }
    // сначала короткие стороны: им труднее найти место
    SS.map((s, i) => ({ s, i, l: Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) }))
      .filter(e => e.s.L)
      .sort((a, b) => a.l - b.l)
      .forEach(({ s, l }) => {
        const str = fmtD(s.L, lg),
          w = tw(str),
          mx = (s.a[0] + s.b[0]) / 2,
          my = (s.a[1] + s.b[1]) / 2;
        let n = [s.u[1], -s.u[0]];
        if ((mx - cx) * n[0] + (my - cy) * n[1] < 0) n = [-n[0], -n[1]];
        const cl = v => Math.abs(v[0]) * (w / 2 + pad) + Math.abs(v[1]) * (hh / 2 + pad) + off + 3,
          shifts = [0];
        if (l > w * 1.6) shifts.push(0.25, -0.25, 0.4, -0.4);
        const cands = [],
          d0 = cl(n);
        for (const k of [0, 1, 2, 3.2, 4.5])
          for (const sg of [1, -1])
            for (const t of shifts) {
              const v = [n[0] * sg, n[1] * sg],
                dd = cl(v) + k * fs,
                ax = mx + s.u[0] * l * t,
                ay = my + s.u[1] * l * t;
              cands.push([ax + v[0] * dd, ay + v[1] * dd, ax, ay]);
            }
        place(str, cands, d0 + fs * 0.7, `${txt};font-weight:600`, true);
      });
    C.forEach(c => {
      if (c.A < 1 || c.A > 179) return;
      const V = T(c.v),
        bx = -Math.cos(c.hin) + Math.cos(c.hout),
        by = Math.sin(c.hin) - Math.sin(c.hout),
        l = Math.hypot(bx, by);
      if (l < 0.05) return;
      const b0 = Math.atan2(by, bx),
        cands = [];
      for (const r of [2.1, 3, 4, 5.2])
        for (const da of [0, 25, -25, 50, -50]) {
          const a = b0 + da * RAD;
          cands.push([V[0] + Math.cos(a) * r * fs, V[1] + Math.sin(a) * r * fs, V[0], V[1]]);
        }
      place(fmtD(c.A, lg) + '°', cands, fs * 2.8, `${txt};fill:${o.mute || ink}`, false);
    });
    out += leads + texts;
  }
  // номера точек — когда выбирают точки размера (o.pnum: true — все, или список номеров)
  if (o.pnum)
    VS.forEach((V, k) => {
      if (o.pnum !== true && !o.pnum.includes(k)) return;
      const sel = o.psel && o.psel.includes(k),
        r = Math.max(10, fs * 0.8);
      out += `<circle cx="${f(V[0])}" cy="${f(V[1])}" r="${f(r)}" style="fill:${sel ? o.selc || o.hv : o.bg};stroke:${ink};stroke-width:1.5;opacity:.95"/><text x="${f(V[0])}" y="${f(V[1])}" text-anchor="middle" dominant-baseline="central" style="font-family:${o.font};font-size:${f(r * 1.15)}px;font-weight:700;fill:${sel ? (o.selc ? '#fff' : o.hvink || ink) : ink}">${k + 1}</text>`;
    });
  return out + '</svg>';
}
const pageSvg = {
  ink: 'var(--ink)',
  paint: 'var(--paint)',
  hv: 'var(--hv)',
  hvink: '#121518',
  bg: 'var(--sheet)',
  mute: 'var(--mute)',
  font: "'Fira Sans',Arial,sans-serif",
};
// экран 2.0.0: выделение синее, окраска — тонкая красная линия (лист заказа рисуется своими настройками и не меняется)
const scrSvg = { ...pageSvg, selc: 'var(--sel)', pw: 1.8 };
