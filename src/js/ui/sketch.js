/* Вкладка «Эскиз» (2.0.0): сверху «✎ Рука | • Точки | Фото·скоро» и «?»; холст с кнопками + − ⤢ ⊾ ✋ и «клетка N мм ▾»;
   под холстом ↶ ↷, 🗑 Очистить, ⋯; цепочка сторон и карточка, превью «как будет в профиле», полоса «В профиль →».
   Профиль на холсте рисуется поверх (svgProfile с заданным масштабом): те же подписи, окраска и края, что в «Профиле». */
// pts — линия от руки; v — вершины «по точкам» (экран, px); fb — распознанная основа «от руки» (без краёв);
// hs/he — загиб в начале/конце, ns/ne — подгиб 165° (0, 1 ↶, -1 ↷); pf — окраска перевёрнута (−1);
// ed — поправки из карточки по номерам сторон и гибов ОСНОВЫ (без краёв): s длина, a угол, d направление;
// k — px на единицу без сетки (пока поправок нет — самая длинная сторона = 100); un/re — история ↶ ↷ (только холст)
const SK = {
  pts: [],
  draw: false,
  prof: null,
  base: null,
  fb: null,
  fj: 0,
  fd: 0,
  fa: null,
  v: [],
  cur: null,
  hs: 0,
  he: 0,
  ns: 0,
  ne: 0,
  pf: 1,
  ed: { s: {}, a: {}, d: {} },
  el: {},
  ea: {},
  o: [0, 0],
  z: 2,
  k: 1,
  pan: false,
  tp: new Map(),
  pin: null,
  first: false,
  un: [],
  re: [],
  sel: 0,
  edge: null,
  keepJ: null,
  photo: false,
  fsnap: null,
};
// сетка «по точкам»: S.skGrid — мм в клетке (0 — без сетки). Вид: SK.z — px на 1 мм, SK.o — экранная точка 0 мм.
const SK_GRIDS = [0, 5, 10, 20, 50],
  SK_CMIN = 8,
  SK_CMAX = 160,
  SK_HIST = 100;
const skCell = () => SK.z * (S.skGrid || 10);
const skPts = () => S.skMode === 'pts';
const skG = () => skPts() && S.skGrid > 0;
const skNode = p => {
  const c = skCell();
  return p.map((v, i) => SK.o[i] + Math.round((v - SK.o[i]) / c) * c);
};
const skKpx = () => (skG() ? SK.z : SK.k); // px на мм (единицу) чертежа на холсте
const skNoEd = () => !Object.keys(SK.ed.s).length && !Object.keys(SK.ed.a).length && !Object.keys(SK.ed.d).length;
const skc = $('#skc');
// вид: масштаб f вокруг (cx, cy) и сдвиг (dx, dy); вершины в мм при этом не меняются
function skView(f, cx, cy, dx, dy) {
  const c = skCell();
  f = Math.min(SK_CMAX, Math.max(SK_CMIN, c * f)) / c;
  const m = p => [cx + (p[0] - cx) * f + dx, cy + (p[1] - cy) * f + dy];
  SK.v = SK.v.map(m);
  if (SK.cur) SK.cur = m(SK.cur);
  SK.o = m(SK.o);
  SK.z *= f;
  SK.k *= f;
  skPaint();
}
// весь рисунок в холст (с полями)
function skViewFit() {
  const r = skc.getBoundingClientRect(),
    V = SK.v;
  if (!V.length || !r.width) return;
  const xs = V.map(p => p[0]),
    ys = V.map(p => p[1]),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys),
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const f = V.length > 1 ? Math.min((r.width - 90) / Math.max(1, x1 - x0), (r.height - 90) / Math.max(1, y1 - y0)) : 1;
  skView(f, cx, cy, r.width / 2 - cx, r.height / 2 - cy);
}
function skFit() {
  const r = skc.getBoundingClientRect();
  if (!r.width) return;
  const k = devicePixelRatio || 1;
  skc.width = Math.round(r.width * k);
  skc.height = Math.round(r.height * k);
  skPaint();
}
// цвета темы для canvas: light-dark() canvas не понимает, поэтому берём вычисленный цвет
const skCol = v => {
  skc.style.color = `var(${v})`;
  return getComputedStyle(skc).color;
};
function skPaint() {
  const c = skc.getContext('2d'),
    k = devicePixelRatio || 1;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, skc.width, skc.height);
  c.setTransform(k, 0, 0, k, 0, 0);
  c.lineCap = c.lineJoin = 'round';
  const line = (P, col, w) => {
    if (P.length < 2) return;
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(P[0][0], P[0][1]);
    P.slice(1).forEach(p => c.lineTo(p[0], p[1]));
    c.stroke();
  };
  $('#skw').classList.toggle('g', skG());
  if (skG()) {
    const W = skc.width / k,
      H = skc.height / k,
      g1 = skCol('--grid2'),
      g2 = skCol('--mute'),
      ox = SK.o[0],
      oy = SK.o[1],
      C = skCell();
    // каждая 5-я линия темнее, чтобы считать клетки
    const gl = (a0, hor) => {
      for (let a = ((a0 % C) + C) % C; a <= (hor ? H : W); a += C) {
        const m = Math.round((a - a0) / C) % 5 === 0;
        if (!m && C < 12) continue;
        c.strokeStyle = m ? g2 : g1;
        c.globalAlpha = m ? 0.45 : 1;
        c.lineWidth = 1;
        c.beginPath();
        if (hor) {
          c.moveTo(0, a + 0.5);
          c.lineTo(W, a + 0.5);
        } else {
          c.moveTo(a + 0.5, 0);
          c.lineTo(a + 0.5, H);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
    };
    gl(ox, false);
    gl(oy, true);
  }
  if (skPts()) {
    const ink = skCol('--ink'),
      V = SK.v;
    if (!SK.prof) line(V, ink, 3);
    if (SK.cur && V.length) {
      c.setLineDash([6, 5]);
      line([V[V.length - 1], SK.cur], skCol('--paint'), 2.5);
      c.setLineDash([]);
      // подсказка: угол к прошлой стороне (или направление первой)
      const q = V[V.length - 1],
        h = Math.atan2(SK.cur[1] - q[1], SK.cur[0] - q[0]);
      let txt;
      if (V.length > 1) {
        const p0 = V[V.length - 2];
        let tt = (h - Math.atan2(q[1] - p0[1], q[0] - p0[0])) / RAD;
        while (tt > 180) tt -= 360;
        while (tt < -180) tt += 360;
        txt = Math.round(180 - Math.abs(tt)) + '°';
      } else txt = (((Math.round(-h / RAD) % 360) + 360) % 360) + '°';
      const Lmm = Math.hypot(SK.cur[0] - q[0], SK.cur[1] - q[1]) / skKpx();
      if (skG() || !skNoEd()) txt = Math.round(Lmm) + ' ' + t('mm') + ' · ' + txt;
      // плашка в углу поля (не под пальцем): слева сверху, а если палец там — справа сверху
      c.font = '700 15px "Fira Sans",Arial,sans-serif';
      const W = skc.width / k,
        tw = c.measureText(txt).width,
        bw = tw + 22,
        bh = 32,
        m = 8;
      let bx = m;
      if (SK.cur[0] < bx + bw + 50 && SK.cur[1] < m + bh + 50) bx = W - m - bw;
      c.beginPath();
      c.moveTo(bx + 8, m);
      c.arcTo(bx + bw, m, bx + bw, m + bh, 8);
      c.arcTo(bx + bw, m + bh, bx, m + bh, 8);
      c.arcTo(bx, m + bh, bx, m, 8);
      c.arcTo(bx, m, bx + bw, m, 8);
      c.closePath();
      c.fillStyle = skCol('--soft');
      c.fill();
      c.strokeStyle = skCol('--paint');
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = ink;
      c.textBaseline = 'middle';
      c.fillText(txt, bx + 11, m + bh / 2 + 1);
      c.textBaseline = 'alphabetic';
    }
    c.fillStyle = ink;
    V.forEach(([x, y], i) => {
      c.beginPath();
      c.arc(x, y, i ? 4 : 5.5, 0, 7);
      c.fill();
    });
    $('#skPh').hidden = V.length > 0;
  } else {
    line(SK.pts, skCol(SK.prof ? '--mute' : '--ink'), SK.prof ? 2.5 : 4);
    $('#skPh').hidden = SK.pts.length > 0;
  }
  skOverlay();
}
// профиль поверх холста: масштаб и место как у рисунка (по точкам — у самой длинной стороны, от руки — по середине)
function skOverlay() {
  const ov = $('#skOv'),
    p = SK.prof,
    W = skc.clientWidth,
    H = skc.clientHeight;
  if (!p || !W || (skPts() && SK.v.length < 2) || (!skPts() && !SK.fa)) {
    ov.innerHTML = '';
    return;
  }
  let k, ox, oy;
  const g = 9;
  if (skPts()) {
    k = skKpx();
    const j = longIdx(SK.base),
      vb = j > 0 ? j : 1,
      vi = vb + skShiftS(),
      G = geom(p, g / k).G,
      P = vi < G.length ? G[vi].a : G[G.length - 1].b,
      A = SK.v[vb];
    ox = A[0] - P[0] * k;
    oy = A[1] + P[1] * k;
  } else {
    k = SK.fa.k;
    const r = geom(p, g / k);
    let x0 = 1 / 0,
      x1 = -1 / 0,
      y0 = 1 / 0,
      y1 = -1 / 0;
    r.G.forEach(s =>
      [s.a, s.b].forEach(([x, y]) => {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      })
    );
    ox = SK.fa.cx - ((x0 + x1) / 2) * k;
    oy = SK.fa.cy + ((y0 + y1) / 2) * k;
  }
  ov.innerHTML = svgProfile(p, W, H, { ...scrSvg, fs: 13, fix: { k, ox, oy }, hl: skHl() });
}
const skHl = () => {
  const p = SK.prof;
  if (!p) return -1;
  if (SK.edge) {
    const E = edgeAt(p, SK.edge);
    return E.k ? E.i : -1;
  }
  return SK.sel;
};
// сколько сторон краёв стоит в начале (загиб или подгиб, который поместился)
const skShiftS = () => (SK.base && (SK.hs || (SK.ns && skNekFits(SK.base, 's'))) ? 1 : 0);
// привязка: направление от прошлой точки шагом 15°
const skSnap = (q, p) => {
  const dx = p[0] - q[0],
    dy = p[1] - q[1],
    l = Math.hypot(dx, dy),
    h = Math.round(Math.atan2(dy, dx) / RAD / 15) * 15 * RAD;
  return [q[0] + Math.cos(h) * l, q[1] + Math.sin(h) * l];
};
// основа из вершин «по точкам»: с сеткой — мм по клеткам (до 1 мм), угол до 1°; без сетки — по пропорции
// (самая длинная = 100, шаг 5), углы шагом 15°. После правок чисел масштаб без сетки замораживается (SK.k)
function skFromPts() {
  const V = SK.v.map(([x, y]) => [x, -y]);
  if (V.length < 2) return null;
  const G = V.slice(1).map((p, i) => ({
    l: Math.hypot(p[0] - V[i][0], p[1] - V[i][1]),
    h: Math.atan2(p[1] - V[i][1], p[0] - V[i][0]),
  }));
  const gr = skG(),
    st = gr ? 1 : 15;
  if (!gr && skNoEd()) SK.k = Math.max(...G.map(g => g.l)) / 100 || 1;
  const segs = [],
    bends = [];
  G.forEach((g, i) => {
    segs.push(gr ? Math.max(1, Math.round(g.l / SK.z)) : Math.max(5, Math.round(g.l / SK.k / 5) * 5));
    if (i < G.length - 1) {
      let tt = (G[i + 1].h - g.h) / RAD;
      while (tt > 180) tt -= 360;
      while (tt < -180) tt += 360;
      tt = Math.round(tt / st) * st;
      bends.push({ a: 180 - Math.abs(tt), d: tt >= 0 ? 1 : -1 });
    }
  });
  return {
    key: '',
    name: '',
    segs,
    bends,
    paint: -1,
    rot: (((Math.round(G[0].h / RAD / st) * st) % 360) + 360) % 360,
    _h: G.map(g => g.h / RAD),
  };
}
// лицевая (окрашенная) сторона — та, что смотрит вверх: сумма длин × «вверх-составляющая» левой нормали
function skUpPaint(b) {
  const g = geom({ ...b, segs: b.segs.map(v => num(v)), bends: b.bends });
  let up = 0;
  g.G.forEach(s => (up += s.L * Math.cos(s.h)));
  return up >= 0 ? 1 : -1;
}
// подгиб 165° берёт 10 мм из крайней стороны (развёртка та же), ставится, если сторона не короче 20 мм (19 — нельзя)
// подгиб берёт свою полосу из крайней стороны (размер снаружи не меняется); сторона должна остаться не короче 10 мм
const skNekFits = (b, i) =>
  !b || nekOk(b.segs[i === 'e' ? b.segs.length - 1 : 0], SK.el[i] != null ? SK.el[i] : EDGE.w); // правило — nekOk в util.js
// полоса (SK.el) и угол (SK.ea) края правятся в карточке края, как поля стороны в 1.19; по умолчанию 10 мм и 0° / 165°
function skHems(b) {
  const p = clone(b),
    L = e => (SK.el[e] != null ? SK.el[e] : EDGE.w),
    A = (e, a) => (SK.ea[e] != null ? SK.ea[e] : a);
  if (SK.hs) {
    p.segs.unshift(L('s'));
    p.bends.unshift({ a: A('s', 0), d: SK.hs });
    p.rot = (p.rot + 180) % 360;
  } else if (SK.ns && skNekFits(b, 's')) {
    p.segs[0] = num(p.segs[0]) - L('s');
    p.segs.unshift(L('s'));
    p.bends.unshift({ a: A('s', EDGE.nekA), d: SK.ns });
    p.rot = (((p.rot - (180 - EDGE.nekA) * SK.ns) % 360) + 360) % 360;
  }
  if (SK.he) {
    p.segs.push(L('e'));
    p.bends.push({ a: A('e', 0), d: SK.he });
  } else if (SK.ne && skNekFits(b, 'e')) {
    const m = p.segs.length - 1;
    p.segs[m] = num(p.segs[m]) - L('e');
    p.segs.push(L('e'));
    p.bends.push({ a: A('e', EDGE.nekA), d: SK.ne });
  }
  return p;
}
// j — сторона основы, которая остаётся на месте (по умолчанию самая длинная)
function skBuild(j) {
  let b = null;
  if (skPts()) b = skFromPts();
  else if (SK.fb) b = clone(SK.fb);
  if (b) {
    const h = b._h;
    delete b._h;
    for (const i in SK.ed.s) if (+i < b.segs.length) b.segs[+i] = Math.max(0, num(SK.ed.s[i]));
    for (const i in SK.ed.a) if (+i < b.bends.length) b.bends[+i].a = Math.min(180, Math.max(0, num(SK.ed.a[i], 90)));
    for (const i in SK.ed.d) if (+i < b.bends.length) b.bends[+i].d = SK.ed.d[i];
    // на месте остаётся сторона j: по точкам — как нарисована, от руки — как распознана
    if (!skPts()) j = SK.fj;
    else if (j == null || j >= b.segs.length) j = longIdx(b);
    const want = skPts() ? (h ? h[j] : null) : SK.fd;
    if (want != null) {
      const r = b.rot + want - dirOf(b, j);
      b.rot = (Math.round((((r % 360) + 360) % 360) * 100) / 100) % 360;
    }
    b.paint = skUpPaint(b) * SK.pf;
  }
  SK.base = b;
  SK.prof = b ? skHems(b) : null;
  if (SK.prof) {
    const [a, z] = mainRange(SK.prof);
    SK.sel = Math.min(z, Math.max(a, SK.sel));
  }
  skMode();
  skPaint();
  skShow();
}
// по точкам после правки чисел: вершины переставляются по новой форме, сторона j остаётся на месте
function skPlace(j) {
  const b = SK.base;
  if (!skPts() || !b || SK.v.length < 2) return;
  const k = skKpx(),
    P = vtx(b);
  if (P.length !== SK.v.length) return;
  const A = SK.v[j],
    Q = P[j];
  SK.v = P.map(([x, y]) => [A[0] + (x - Q[0]) * k, A[1] - (y - Q[1]) * k]);
}
// правка из карточки: что ввёл — то и стоит; «вперёд» в истории сбрасывается
function skEdit(fn) {
  const j = SK.keepJ != null ? SK.keepJ : SK.base ? longIdx(SK.base) : 0;
  fn();
  SK.re = [];
  skBuild(j);
  if (skPts() && SK.v.length > 1) {
    skPlace(j);
    skBuild();
    const r = skc.getBoundingClientRect();
    if (SK.v.some(([x, y]) => x < 4 || y < 4 || x > r.width - 4 || y > r.height - 4)) skViewFit();
  }
}
function skSetMode(m) {
  SK.photo = false;
  if (S.skMode !== m) {
    S.skMode = m;
    persist();
    skReset();
    SK.un = [];
    SK.re = [];
    skBuild();
  }
  skMode();
  skHelpAuto();
}
function skReset() {
  SK.z = 20 / (S.skGrid || 10);
  SK.o = [0, 0];
  SK.pts = [];
  SK.prof = null;
  SK.base = null;
  SK.fb = null;
  SK.fa = null;
  SK.v = [];
  SK.cur = null;
  SK.hs = SK.he = SK.ns = SK.ne = 0;
  SK.pf = 1;
  SK.ed = { s: {}, a: {}, d: {} };
  SK.bad = null;
  SK.el = {};
  SK.ea = {};
  SK.sel = 0;
  SK.edge = null;
}
function skMode() {
  const pts = skPts(),
    ph = SK.photo;
  $('#skMF').setAttribute('aria-pressed', String(!ph && !pts));
  $('#skMP').setAttribute('aria-pressed', String(!ph && pts));
  $('#skMPh').setAttribute('aria-pressed', String(ph));
  $('#skPhoto').hidden = !ph;
  $('#v-draw .dside').hidden = ph;
  $('#v-draw .sktools').hidden = ph;
  $('#skPh').textContent = t(pts ? (skG() ? 'skHintGrid' : 'skHintPts') : 'skHint');
  const vw = $('#skVw');
  vw.hidden = ph || !(pts || SK.prof);
  vw.querySelectorAll('[data-act=skZin],[data-act=skZout],[data-act=skVFit],[data-act=skPanT]').forEach(
    b => (b.hidden = !pts)
  );
  $('#skLv').hidden = !SK.prof;
  $('#skLv').classList.toggle('warn', !!SK.prof && needLevel(SK.prof));
  $('#skPan').setAttribute('aria-pressed', String(SK.pan));
  skc.classList.toggle('pan', pts && SK.pan);
  const cb = $('#skCell');
  cb.hidden = ph || !pts;
  cb.textContent = (S.skGrid ? t('skCellB', { n: S.skGrid }) : t('skNoGrid')) + ' ▾';
  $('#skUn').disabled = !SK.un.length;
  $('#skRe').disabled = !SK.re.length;
  $('#skHelpT').textContent = t(pts ? 'skHelpPts' : 'skHelpFree');
}
function skSetGrid(n) {
  if (!SK_GRIDS.includes(n) || n === S.skGrid) return;
  const o = S.skGrid;
  S.skGrid = n;
  persist();
  // пустой холст — клетка 20 px; с рисунком масштаб тот же (рисунок стоит на месте), только если клетка не слишком мелкая/крупная
  if (!SK.v.length) SK.z = 20 / (n || 10);
  else {
    const c = skCell();
    if (c < SK_CMIN || c > SK_CMAX) {
      SK.z *= Math.min(SK_CMAX, Math.max(SK_CMIN, c)) / c;
      SK.o = SK.v[0];
      skViewFit();
    }
    if (!o && n) SK.v = SK.v.map(skNode);
  }
  skBuild();
}
// края: e — 's' начало / 'e' конец, k — '' нет / 'hem' загиб / 'nek' подгиб; новый край — на изнанку
function skEdgeSet(e, k) {
  const H = 'h' + e,
    N = 'n' + e,
    was = skShiftS(),
    d = SK[H] || SK[N] || (SK.base ? -SK.base.paint : 1);
  if (k === 'nek' && !SK[N] && SK.base && !nekOk(SK.base.segs[e === 'e' ? SK.base.segs.length - 1 : 0])) {
    toast(t('nekShort', nekTip()));
    return;
  }
  SK[H] = SK[N] = 0;
  delete SK.el[e];
  delete SK.ea[e];
  if (k === 'hem') SK[H] = d;
  else if (k === 'nek') SK[N] = d;
  if (e === 's') SK.sel += skShiftS() - was;
  skBuild();
}
const skEdgeK = e => (SK['h' + e] ? 'hem' : SK['n' + e] && skNekFits(SK.base, e) ? 'nek' : '');
// история холста: точка ('add'), линия от руки и «Очистить» (снимок 'set'); не больше SK_HIST шагов
const skSnap0 = () => ({
  v: SK.v.map(p => p.slice()),
  pts: SK.pts.slice(),
  fb: SK.fb && clone(SK.fb),
  fj: SK.fj,
  fd: SK.fd,
  fa: SK.fa,
  hs: SK.hs,
  he: SK.he,
  ns: SK.ns,
  ne: SK.ne,
  pf: SK.pf,
  ed: clone(SK.ed),
  el: clone(SK.el),
  ea: clone(SK.ea),
  k: SK.k,
  z: SK.z,
  o: SK.o.slice(),
});
function skRestore(s) {
  Object.assign(SK, clone(s));
  SK.cur = null;
  SK.edge = null;
}
function skRec(op) {
  SK.un.push(op);
  if (SK.un.length > SK_HIST) SK.un.shift();
  SK.re = [];
}
function skHasAny() {
  return SK.v.length || SK.pts.length;
}
// подсказка «?»: при первом открытии способа показывается сама, «Понятно» прячет навсегда
function skHelpShow(on) {
  $('#skHelp').hidden = !on;
  $('#skHelpB').setAttribute('aria-expanded', String(on));
}
function skHelpAuto() {
  let seen = false;
  try {
    seen = localStorage.getItem(KEY + '.skhelp') === '1';
  } catch (e) {}
  if (!seen && !SK.photo) skHelpShow(true);
}
function skShow() {
  const p = SK.prof,
    res = $('#skRes');
  res.hidden = !p;
  $('#skMsg').textContent = p ? '' : SK.photo ? '' : !skPts() && SK.pts.length ? t('skFail') : t('skNoSides');
  if (p) {
    skChain();
    skCard();
    skPrev();
  }
  renderBar();
}
function skEdgeChip(e) {
  const k = skEdgeK(e),
    v = k === 'hem' ? t('hem') : k === 'nek' ? t('nek') : '—';
  return `<button class="ch end${SK.edge === e ? ' on' : ''}" data-act="skEdgeSel" data-e="${e}" aria-label="${esc(t(e === 's' ? 'edgeTS' : 'edgeTE'))}: ${esc(k ? v : t('edgeNo'))}"><small>${esc(t(e === 's' ? 'edgeS' : 'edgeE'))}</small>${esc(v)}</button>`;
}
function skChain() {
  const p = SK.prof,
    [a, b] = mainRange(p);
  let h = skEdgeChip('s');
  for (let i = a; i <= b; i++) {
    const L = fmtD(num(p.segs[i]));
    h += `<button class="ch${!SK.edge && SK.sel === i ? ' on' : ''}" data-act="skSel" data-i="${i}" aria-label="${esc(t('side', { i: i + 1 }))}: ${esc(L)} ${esc(t('mm'))}"><small>${i + 1}</small>${esc(L)}</button>`;
    if (i < b) {
      const bd = p.bends[i];
      h += `<span class="ang">${isHem(bd.a) ? esc(t('hem')) : esc(fmtD(num(bd.a))) + '°'}${bd.d > 0 ? '↶' : '↷'}</span>`;
    }
  }
  $('#skChain').innerHTML = h + skEdgeChip('e');
}
// карточка как в «Профиле»: сторона (длина, угол после неё, куда гнуть) или край (нет / загиб / подгиб, ⇅)
function skCard() {
  const p = SK.prof,
    [a, b] = mainRange(p),
    c = $('#skCard'),
    ae = document.activeElement;
  if (c.contains(ae) && ae.tagName === 'INPUT') return;
  if (SK.edge) {
    const e = SK.edge,
      k = skEdgeK(e);
    c.innerHTML =
      `<div class="ctop"><h3>${esc(t(e === 's' ? 'edgeTS' : 'edgeTE'))}</h3><div class="nav"><button class="btn" data-act="skCX" aria-label="${esc(t('close'))}">✕</button></div></div>
    <div class="f"><span>${esc(t('edgeK'))}</span><div class="pills">${[
      ['', t('edgeNo')],
      ['hem', t('hemTag')],
      ['nek', t('edgeNek')],
    ]
      .map(
        ([v, l]) =>
          `<button class="pill${v === 'nek' && k !== 'nek' && !skNekFits(SK.base, e) ? ' dim' : ''}" data-act="skEdgeSet" data-k="${v}" aria-pressed="${k === v}">${esc(l)}</button>`
      )
      .join('')}</div></div>` +
      (k
        ? `<div class="f"><label for="skEL">${esc(t('edgeStrip'))}</label><div class="in"><input id="skEL" data-sk="EL" inputmode="decimal" autocomplete="off" value="${esc(p.segs[e === 's' ? 0 : p.segs.length - 1])}"><span>${esc(t('mm'))}</span></div></div>
    <div class="f"><label for="skEA">${esc(t('edgeAng'))}</label><div class="in"><input id="skEA" data-sk="EA" inputmode="decimal" list="angs" autocomplete="off" value="${esc(p.bends[e === 's' ? 0 : p.bends.length - 1].a)}"><span>°</span></div></div>`
        : '') +
      (k
        ? `<div class="f"><span>${esc(t('edgeFlipL'))}</span><div class="pills"><button class="pill" data-act="skEdgeFlip">${esc(t('edgeFlip'))}</button></div></div>`
        : '') +
      `<p class="hint">${esc(t(k === 'nek' ? 'edgeHNek' : k === 'hem' ? 'edgeHHem' : 'edgeHNone', nekTip()))}</p>`;
    return;
  }
  const i = Math.min(b, Math.max(a, SK.sel)),
    bd = i < b ? p.bends[i] : null;
  SK.sel = i;
  let h = `<div class="ctop"><h3>${esc(t('side', { i: i + 1 }))}</h3><div class="nav"><button class="btn" data-act="skCPrev" aria-label="${esc(t('sPrev'))}"${i > a ? '' : ' disabled'}>‹</button><button class="btn" data-act="skCNext" aria-label="${esc(t('sNext'))}"${i < b ? '' : ' disabled'}>›</button></div></div>
  <div class="f"><label for="skL">${esc(t('cLen'))}</label><div class="in"><input id="skL" data-sk="L" data-i="${i - skShiftS()}" inputmode="decimal" autocomplete="off" value="${esc(p.segs[i])}"><span>${esc(t('mm'))}</span></div></div>`;
  if (bd) {
    const A = num(bd.a);
    h += `<div class="f"><label for="skA">${esc(t('cBend', { i: i + 1, j: i + 2 }))}</label><div class="in"><input id="skA" data-sk="A" data-i="${i}" inputmode="decimal" list="angs" autocomplete="off" value="${esc(bd.a)}" aria-label="${esc(t('angleAria', { i: i + 1, j: i + 2 }))}"><span>°</span></div></div>
    <div class="f"><span></span><div class="pills">${ANGS.map(v => `<button class="pill" data-act="skAng" data-a="${v}" aria-pressed="${A === v}">${v}°</button>`).join('')}<button class="pill" data-act="skAng" data-a="0" aria-pressed="${A < 1}">${esc(t('hem'))}</button></div></div>
    <div class="f"><span>${esc(t('cDir'))}</span><div class="pills"><button class="pill" data-act="skDir" data-d="1" aria-pressed="${bd.d > 0}">${esc(t('left'))}</button><button class="pill" data-act="skDir" data-d="-1" aria-pressed="${bd.d < 0}">${esc(t('right'))}</button></div></div>`;
  }
  c.innerHTML = h;
}
function skPrev() {
  const f = $('#skPrev'),
    W = f.clientWidth,
    H = f.clientHeight;
  if (!SK.prof || !W) return;
  f.innerHTML = svgProfile(SK.prof, W, H, { ...scrSvg, fs: 12 });
}
// полоса подгиба, заданного на краю e (и когда он временно не помещается); нет подгиба — 0
const skNekW = e => (!SK['h' + e] && SK['n' + e] ? (SK.el[e] != null ? SK.el[e] : EDGE.w) : 0);
// длина из карточки: bi — номер стороны основы (без краёв: пока набирают «8» из «80», подгиб пропадает и номера сдвигаются).
// Подгиб берёт свою полосу из крайней стороны — прибавить её, чтобы в профиле стояло введённое; короче EDGE.rest — без подгиба
function skSetLen(bi, v) {
  const L = rndMm(v),
    nek = L >= EDGE.rest,
    was = skShiftS(),
    add = (bi === 0 ? skNekW('s') : 0) + (bi === SK.base.segs.length - 1 ? skNekW('e') : 0);
  skEdit(() => {
    SK.ed.s[bi] = L + (nek ? add : 0);
    if (bi === 0 && SK.ns && !SK.hs) SK.sel += (nek ? 1 : 0) - was; // выбранной остаётся та же сторона
  });
}
function skSetAng(i, v) {
  const bi = i - skShiftS();
  skEdit(() => {
    SK.ed.a[bi] = rndA(v);
  });
}
// неверное значение в поле карточки ещё не показано заново — сказать о нём, а не брать эскиз до правки
function skBadField() {
  const el = $('#skCard .bad'),
    h = el ? skFieldHint(el.dataset.sk, el.value) : SK.bad;
  if (!h) return false;
  SK.bad = null;
  toast(h);
  return true;
}
// чистый профиль для «В профиль» и «В шаблоны»
function skOut() {
  if (!SK.prof) return null;
  const p = clone(SK.prof);
  p.segs = p.segs.map(v => Math.max(0, num(v)));
  p.bends = p.bends.map(b => ({ a: Math.min(180, Math.max(0, num(b.a, 90))), d: b.d < 0 ? -1 : 1 }));
  return p;
}
const skXY = e => {
  const r = skc.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
// «по точкам»: первое касание — начало; дальше нажал (или протянул) и отпустил — новая вершина, линия ровная
// два пальца (или «✋» и один палец / мышь) — двигать и масштабировать вид; колесо мыши — масштаб
const skPin = () => {
  const P = [...SK.tp.values()];
  return {
    m: P.length > 1 ? [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2] : P[0],
    d: P.length > 1 ? Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]) : 0,
  };
};
skc.addEventListener('pointerdown', e => {
  if (SK.photo) return;
  e.preventDefault();
  skc.setPointerCapture(e.pointerId);
  SK.tp.set(e.pointerId, skXY(e));
  if (skPts() && (SK.pan || SK.tp.size > 1)) {
    // второй палец: начатая точка отменяется
    if (SK.draw) {
      SK.draw = false;
      SK.cur = null;
      if (SK.first) {
        SK.v.pop();
        SK.un.pop();
        SK.first = false;
        skBuild();
      } else skPaint();
    }
    SK.pin = skPin();
    return;
  }
  if (SK.tp.size > 1) return;
  SK.draw = true;
  if (skPts()) {
    const p = skG() ? skNode(skXY(e)) : skXY(e);
    if (!SK.v.length) {
      SK.v.push(p);
      skRec({ t: 'add' });
      SK.cur = null;
      skBuild();
      SK.first = true;
    } else {
      SK.first = false;
      SK.cur = skG() ? p : skSnap(SK.v[SK.v.length - 1], p);
      skPaint();
    }
    return;
  }
  SK.fsnap = skSnap0();
  SK.prof = null;
  SK.base = null;
  SK.fb = null;
  SK.fa = null;
  SK.pts = [skXY(e)];
  skPaint();
  $('#skRes').hidden = true;
  $('#skMsg').textContent = '';
});
skc.addEventListener('pointermove', e => {
  if (SK.tp.has(e.pointerId)) SK.tp.set(e.pointerId, skXY(e));
  if (SK.pin) {
    const n = skPin(),
      o = SK.pin,
      f = o.d && n.d ? n.d / o.d : 1;
    skView(f, o.m[0], o.m[1], n.m[0] - o.m[0], n.m[1] - o.m[1]);
    SK.pin = skPin();
    return;
  }
  if (!SK.draw) return;
  const p = skXY(e);
  if (skPts()) {
    if (SK.v.length && !(SK.first && Math.hypot(p[0] - SK.v[0][0], p[1] - SK.v[0][1]) < 8)) {
      SK.cur = skG() ? skNode(p) : skSnap(SK.v[SK.v.length - 1], p);
      skPaint();
    }
    return;
  }
  const q = SK.pts[SK.pts.length - 1];
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 2) {
    SK.pts.push(p);
    skPaint();
  }
});
const skEnd = () => {
  if (!SK.draw) return;
  SK.draw = false;
  if (skPts()) {
    const q = SK.v[SK.v.length - 1],
      c = SK.cur;
    SK.cur = null;
    if (c && Math.hypot(c[0] - q[0], c[1] - q[1]) >= (skG() ? 1 : 8)) {
      SK.v.push(c);
      skRec({ t: 'add' });
    }
    skBuild();
    return;
  }
  // от руки: распознанные загибы отделяем от основы, дальше ими управляют фишки краёв
  const r = sketchRecognize(SK.pts);
  SK.ed = { s: {}, a: {}, d: {} };
  SK.bad = null;
  SK.hs = SK.he = SK.ns = SK.ne = 0;
  SK.pf = 1;
  SK.sel = 0;
  SK.edge = null;
  if (r) {
    SK.hs = r._hs;
    SK.he = r._he;
    if (r._hs) {
      r.segs.shift();
      r.bends.shift();
      r.rot = (r.rot + 180) % 360;
    }
    if (r._he) {
      r.segs.pop();
      r.bends.pop();
    }
    delete r._pts;
    delete r._hs;
    delete r._he;
    SK.fb = r;
    SK.fj = longIdx(r);
    SK.fd = dirOf(r, SK.fj);
    // масштаб и середина — как у линии на холсте
    const xs = SK.pts.map(p => p[0]),
      ys = SK.pts.map(p => p[1]),
      V = vtx(skHems(r)),
      mx = V.map(v => v[0]),
      my = V.map(v => v[1]);
    const bw = Math.max(...xs) - Math.min(...xs),
      bh = Math.max(...ys) - Math.min(...ys),
      mw = Math.max(...mx) - Math.min(...mx),
      mh = Math.max(...my) - Math.min(...my);
    SK.fa = {
      k: Math.min(mw > 1e-6 ? bw / mw : 1 / 0, mh > 1e-6 ? bh / mh : 1 / 0),
      cx: (Math.max(...xs) + Math.min(...xs)) / 2,
      cy: (Math.max(...ys) + Math.min(...ys)) / 2,
    };
    if (!isFinite(SK.fa.k)) SK.fa.k = 1;
  }
  skRec({ t: 'set', s: SK.fsnap });
  SK.fsnap = null;
  skBuild();
};
const skUp = e => {
  const was = SK.pin;
  SK.tp.delete(e.pointerId);
  if (was) {
    SK.pin = SK.tp.size && (SK.pan || SK.tp.size > 1) ? skPin() : null;
    return;
  }
  skEnd();
};
skc.addEventListener('pointerup', skUp);
skc.addEventListener('pointercancel', skUp);
skc.addEventListener(
  'wheel',
  e => {
    if (!skPts()) return;
    e.preventDefault();
    const p = skXY(e);
    skView(Math.exp(-e.deltaY * 0.0015), p[0], p[1], 0, 0);
  },
  { passive: false }
);
// карточка: длина и угол пишутся сразу; на время ввода на месте остаётся одна и та же сторона
$('#skCard').addEventListener('focusin', e => {
  const k = e.target.dataset.sk;
  if ((k === 'L' || k === 'A') && SK.base) SK.keepJ = longIdx(SK.base);
});
$('#skCard').addEventListener('focusout', e => {
  if (!e.target.dataset.sk) return;
  SK.keepJ = null;
  setTimeout(() => {
    if (!$('#skCard').contains(document.activeElement)) skCard();
  }, 0);
});
// поля карточки (2.1.5): в эскиз — только допустимое число; неверное или пустое — эскиз как до правки поля
// (снимок SKF), поле красное; при уходе из поля — подсказка, и следующее «В профиль» / «В шаблоны» отказывает с ней
const SKF = new WeakMap();
// снимок всего эскиза (как для «Отменить»): по точкам правка стороны двигает и сами точки
const skEdSnap = () => JSON.stringify({ ...skSnap0(), sel: SK.sel });
function skApply(k, i, n) {
  if (k === 'EL' || k === 'EA') {
    if (k === 'EL') SK.el[SK.edge] = rndMm(n);
    else SK.ea[SK.edge] = rndA(n);
    skBuild();
  } else if (k === 'L') skSetLen(i, n);
  else skSetAng(i, n);
}
const skFieldOk = (k, v) => numOk(v, 0, k === 'L' || k === 'EL' ? LIM.seg : 180);
const skFieldHint = (k, v) =>
  isNaN(strictNum(v))
    ? t('numBad', { v: valShort(v) })
    : k === 'L' || k === 'EL'
      ? t('maxSeg', { n: LIM.seg })
      : t('maxAng');
$('#skCard').addEventListener('input', e => {
  const k = e.target.dataset.sk;
  if (!k || !SK.prof) return;
  const el = e.target,
    v = el.value,
    ok = skFieldOk(k, v);
  if (!SKF.has(el)) SKF.set(el, skEdSnap());
  el.classList.toggle('bad', !!v.trim() && !ok);
  if (ok) {
    SK.bad = null;
    skApply(k, +el.dataset.i, strictNum(v));
    return;
  }
  if (skEdSnap() === SKF.get(el)) return;
  const eg = SK.edge;
  skRestore(JSON.parse(SKF.get(el)));
  SK.edge = eg;
  skBuild();
});
$('#skCard').addEventListener('change', e => {
  const k = e.target.dataset.sk;
  if (!k) return;
  SKF.delete(e.target);
  const v = e.target.value;
  if (!v.trim()) return;
  if (skFieldOk(k, v)) {
    e.target.value = (k === 'L' || k === 'EL' ? rndMm : rndA)(v); // дробное в поле — целым
    return;
  }
  SK.bad = skFieldHint(k, v);
  toast(SK.bad);
  // сторона и угол — в поле значение эскиза (как в карточке «Профиля»); края — покажутся при уходе из карточки
  const i = +e.target.dataset.i;
  if (SK.prof && (k === 'L' || k === 'A')) {
    e.target.value = k === 'L' ? SK.prof.segs[i + skShiftS()] : SK.prof.bends[i].a;
    e.target.classList.remove('bad');
  }
});
new ResizeObserver(() => {
  if (!$('#v-draw').hidden) {
    skFit();
    skPrev();
  }
}).observe(skc);
Object.assign(A, {
  skFree() {
    skSetMode('free');
  },
  skPts() {
    skSetMode('pts');
  },
  skPhoto() {
    SK.photo = true;
    skHelpShow(false);
    skMode();
    skShow();
  },
  skHelp() {
    skHelpShow($('#skHelp').hidden);
  },
  skHelpOk() {
    skHelpShow(false);
    try {
      localStorage.setItem(KEY + '.skhelp', '1');
    } catch (e) {}
  },
  skGrid(_, b) {
    skSetGrid(+b.dataset.n);
  },
  skCellOpen() {
    openBs(
      'bsMenu',
      t('skGridT'),
      `<div class="menu">${SK_GRIDS.map(n => `<button class="btn" data-act="skGrid" data-n="${n}" data-close="1" aria-pressed="${S.skGrid === n}">${esc(n ? t('skCellB', { n }) : t('skNoGrid'))}</button>`).join('')}</div>`,
      'skgrid'
    );
  },
  skZin() {
    const r = skc.getBoundingClientRect();
    skView(1.4, r.width / 2, r.height / 2, 0, 0);
  },
  skZout() {
    const r = skc.getBoundingClientRect();
    skView(1 / 1.4, r.width / 2, r.height / 2, 0, 0);
  },
  skPanT() {
    SK.pan = !SK.pan;
    SK.pin = null;
    skMode();
    toast(t(SK.pan ? 'skPanOn' : 'skPanOff'));
  },
  skVFit() {
    skViewFit();
  },
  // «Выровнять» как в «Профиле»: по точкам поворачиваются вершины, от руки — распознанная форма
  skLevel() {
    const p = SK.prof;
    if (!p) return;
    let d = levelRot(p) - num(p.rot);
    d = (((d % 360) + 540) % 360) - 180;
    if (Math.abs(d) < 0.01) {
      toast(t('leveled'));
      return;
    }
    if (skPts()) {
      const V = SK.v,
        xs = V.map(v => v[0]),
        ys = V.map(v => v[1]),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2,
        c = Math.cos(d * RAD),
        s = Math.sin(d * RAD);
      SK.v = V.map(([x, y]) => [cx + (x - cx) * c + (y - cy) * s, cy - (x - cx) * s + (y - cy) * c]);
    } else SK.fd += d;
    SK.re = [];
    skBuild();
    toast(t('leveled'));
  },
  skUndo() {
    const op = SK.un.pop();
    if (!op) return;
    if (op.t === 'add') {
      const p = SK.v.pop();
      SK.re.push({ t: 'add', p });
    } else {
      SK.re.push({ t: 'set', s: skSnap0() });
      skRestore(op.s);
    }
    skBuild();
  },
  skRedo() {
    const op = SK.re.pop();
    if (!op) return;
    if (op.t === 'add') {
      SK.v.push(op.p);
      SK.un.push({ t: 'add' });
    } else {
      SK.un.push({ t: 'set', s: skSnap0() });
      skRestore(op.s);
    }
    skBuild();
  },
  skClear() {
    if (!skHasAny()) return;
    const s = skSnap0();
    skReset();
    skRec({ t: 'set', s });
    skBuild();
    toast(t('skCleared'));
  },
  skMore() {
    openBs(
      'bsMenu',
      t('more'),
      menuHtml([
        ['skFlipP', 'flipPaint'],
        ['skSaveLib', 'saveLib'],
      ]),
      'skmore'
    );
  },
  skFlipP() {
    if (!SK.prof) {
      toast(t('skNeedDraw'));
      return;
    }
    SK.pf *= -1;
    skBuild();
  },
  skSaveLib() {
    if (skBadField()) return;
    const p = skOut();
    if (!p) {
      toast(t('skNeedDraw'));
      return;
    }
    tsOpen(p, 'sk');
  },
  skSel(i) {
    SK.sel = i;
    SK.edge = null;
    skShow();
    skPaint();
  },
  skEdgeSel(i, b) {
    SK.edge = b.dataset.e;
    skShow();
    skPaint();
  },
  skCX() {
    SK.edge = null;
    skShow();
    skPaint();
  },
  skCPrev() {
    SK.sel--;
    skShow();
    skPaint();
  },
  skCNext() {
    SK.sel++;
    skShow();
    skPaint();
  },
  skEdgeSet(i, b) {
    skEdgeSet(SK.edge, b.dataset.k);
  },
  skEdgeFlip() {
    const e = SK.edge;
    SK['h' + e] *= -1;
    SK['n' + e] *= -1;
    skBuild();
  },
  skAng(i, b) {
    skSetAng(SK.sel, b.dataset.a);
  },
  skDir(i, b) {
    const bi = SK.sel - skShiftS();
    skEdit(() => {
      SK.ed.d[bi] = +b.dataset.d;
    });
  },
  skUse() {
    if (skBadField()) return;
    const p = skOut();
    if (!p) {
      toast(t('skNeedDraw'));
      return;
    }
    const bad = profIssues(JSON.parse(JSON.stringify(p)));
    if (bad.length) {
      toast(t('skBad', { r: issuesText(bad) }));
      return;
    }
    push();
    S.prof = p;
    editEnd();
    PS.sel = 0;
    PS.edge = null;
    profChanged(true);
    location.hash = 'profile';
    dimFlash();
  },
});
// нижняя полоса «Эскиза»: сколько сторон и развёртка, или подсказка
function barDrawHtml() {
  const p = SK.prof;
  return p
    ? `<b>${esc(t('skSidesN', { n: p.segs.length }))}</b> · ${esc(t('blankW'))} ${esc(fmtD(blankD(p)))} ${esc(t('mm'))}`
    : `<b>${esc(t('skEmpty'))}</b><br>${esc(t('skEmptyH'))}`;
}
