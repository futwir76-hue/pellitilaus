/* Расчёты: развёртка, гибы от края, расход листов (S.sheet), итоги заказа (S.order). Без DOM. */
const blank = p => p.segs.reduce((a, v) => a + Math.max(0, num(v)), 0);
// развёртка для показа (первых n сторон — расстояние до гиба): точная сумма показанных сторон; в расчёте — blank
const blankD = (p, n = p.segs.length) => sumD(p.segs.slice(0, n).map(v => Math.max(0, num(v))));
const angText = (p, hem, lang) =>
  p.bends
    .slice(0, p.segs.length - 1)
    .map(b => (isHem(b.a) ? hem : fmtD(num(b.a), lang) + '°'))
    .join(' / ') || '—';
const sidesText = (p, lang) => p.segs.map(v => fmtD(num(v), lang)).join(' / ');
/* sheet use: strips are cut along either side of the sheet, whichever gives more pieces */
const shW = () => num(S.sheet.w, SHEET_DEF.w) || SHEET_DEF.w,
  shL = () => num(S.sheet.l, SHEET_DEF.l) || SHEET_DEF.l;
const shT = L => `${mmL(shW(), L)}×${mmL(shL(), L)}`; // размер листа для показа
function perSheet(b, len) {
  if (!(b > 0 && len > 0)) return 0;
  const W = shW(),
    Lg = shL();
  return Math.max(Math.floor(W / b) * Math.floor(Lg / len), Math.floor(Lg / b) * Math.floor(W / len));
}
/* деталь длиннее листа делится на n равных частей со стыком внахлёст (S.sheet.ov, по умолчанию 200 мм):
   длина части = (L + (n − 1)·нахлёст) / n, n — наименьшее, при котором часть влезает в лист. 3400 → 2 × 1800 */
const shOv = () => {
  const v = num(S.sheet.ov, 200);
  return v >= 0 ? v : 200;
};
// parts — «Частей» у позиции: 2…9 вручную (даже если влезает в лист), иначе авто; меньше нужного не бывает
function splitLen(L, parts) {
  if (L > LIM.len) return null;
  const M = Math.max(shW(), shL()),
    ov = shOv(),
    k = Math.round(num(parts));
  if (!(L > M)) {
    if (k >= 2 && L > 0) {
      const pl = Math.ceil((L + (k - 1) * ov) / k);
      if (pl > ov) return { n: k, pl, ov };
    }
    return { n: 1, pl: L, ov: 0 };
  }
  if (ov >= M / 2) return null;
  const n = Math.max(Math.ceil((L - ov) / (M - ov)), k >= 2 ? k : 1);
  return { n, pl: Math.ceil((L + (n - 1) * ov) / n), ov };
}
function itemCalc(it) {
  const b = blank(it.prof),
    L = num(it.len),
    q = num(it.qty),
    th = num(it.t, 0.5),
    sp = splitLen(L, it.parts) || { n: 1, pl: L, ov: 0 },
    n = sp.n,
    pl = sp.pl,
    m2 = (b * pl * n * q) / 1e6,
    per = perSheet(b, pl);
  return {
    b,
    L,
    n,
    pl,
    ov: sp.ov,
    jm: (pl * n * q) / 1000,
    m2,
    kg: m2 * th * matDens(it.mat),
    q,
    per,
    sheets: per > 0 ? Math.ceil((q * n) / per) : null,
    noLen: !(L > 0),
    tooLong: !splitLen(L, it.parts),
  };
}
/* количество как сохранено (решение 46): дробное из старых данных — «2,5», не «3», и «0,4999», не «0,5»: все знаки
   (кратчайшая запись числа), математика не меняется. qSum — сумма количеств для показа: без хвоста сложения дробей
   (0,1 + 0,2 → 0,3, не 0,30000000000000004). qtyR — с пометкой округления на языке листа: «2,5 kpl (pyör. 3)»;
   в раскрой идёт Math.round (nest.js) */
const qtyT = (q, lang = S.lang) =>
  Number(q || 0).toLocaleString(LOCALE[lang] || 'fi-FI', { maximumFractionDigits: 20 });
const qSum = l => +l.reduce((a, v) => a + v, 0).toPrecision(15);
const qRnd = q => Math.max(0, Math.round(q));
// r — сколько изделий идёт в раскрой; у суммы по форме — сумма округлённых по позициям (2,5 + 2,5 → 6, не 5)
const qtyR = (q, L, r = qRnd(q)) => `${qtyT(q, L)} ${SH[L].pcs}${r === q ? '' : ` (${SH[L].qRound(r)})`}`;
// метки частей: A12V/1, A12V/2 (без метки — /1, /2)
const partLabels = (it, n) => {
  const lb = itemLabel(it),
    sep = lb.includes('/') ? '.' : '/';
  return Array.from({ length: n }, (_, k) => `${lb}${sep}${k + 1}`).join(', ');
};
/* листы — по общему раскрою всего заказа (nest.js, решение 26): детали всех позиций одного материала, цвета и толщины
   раскладываются вместе. waste — доля отхода листов, %; unknown — раскрой неполный (решение 46): листов не меньше
   указанного, общий отход не показывается. */
function totals() {
  const a = { q: 0, jm: 0, m2: 0, kg: 0, sheets: 0, waste: 0, unknown: false };
  const qs = [];
  S.order.items.forEach(it => {
    const c = itemCalc(it);
    qs.push(c.q);
    a.jm += c.jm;
    a.m2 += c.m2;
    a.kg += c.kg;
  });
  a.q = qSum(qs);
  const ns = nestOrder();
  a.sheets = ns.sheets.length;
  a.waste = ns.waste;
  a.unknown = !ns.full;
  return a;
}
const shapeSheets = sh =>
  Math.ceil(sh.items.reduce((a, e) => a + (e.c.per > 0 ? (e.c.q * e.c.n) / e.c.per : 0), 0) - 1e-9);
/* bend lines measured from the start edge (the dot), with direction relative to the painted side;
   A — внутренний угол (как на чертеже) */
function bendMarks(p) {
  const out = [];
  const n = p.segs.length,
    ps = p.paint < 0 ? -1 : 1;
  for (let i = 0; i < n - 1; i++) {
    const b = p.bends[i];
    if (!b) continue;
    const A = Math.min(180, Math.max(0, num(b.a, 90)));
    if (A > 179.5) continue;
    out.push({ pos: blankD(p, i + 1), A, up: (b.d < 0 ? -1 : 1) === ps });
  }
  return out;
}
/* «Гибы от края» (решение 33): главное число — угол гиба на станке 180 − A, внутренний в скобках (при 90° без скобок).
   Подгиб 165° — тоже «гиб 15° (165°)»: шкалы 165 на станке нет. Загиб (A = 0) — «↓ загиб».
   bw — слово «гиб» на языке экрана или листа. */
const markText = (m, hem, lang, bw) =>
  m.A < 1 ? hem : `${bw} ${fmtD(sumD([180, -m.A]), lang)}°${m.A === 90 ? '' : ` (${fmtD(m.A, lang)}°)`}`;
const marksText = (p, hem, lang, bw) =>
  bendMarks(p)
    .map(m => `${fmtD(m.pos, lang)} ${m.up ? '↑' : '↓'} ${markText(m, hem, lang, bw)}`)
    .join('  ·  ') || '—';
