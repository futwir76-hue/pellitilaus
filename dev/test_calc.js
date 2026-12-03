#!/usr/bin/env node
/* Проверка расчётов без браузера: node dev/test_calc.js
   Загружает модули без DOM (от js/util.js до js/storage.js по списку JS в build.py) в одну область видимости,
   как в собранной странице, и проверяет: тексты на трёх языках, развёртку, детали из листа, гибы от края,
   габаритные размеры, геометрию и чертёж, распознавание наброска, хранение и миграцию. Нужен только Node. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.dirname(__dirname), SRC = path.join(ROOT, 'src');

const order = [...fs.readFileSync(path.join(ROOT, 'build.py'), 'utf8').matchAll(/'(js\/[\w/.-]+\.js)'/g)].map(m => m[1]);
const last = order.indexOf('js/storage.js');
if (last < 0) throw new Error('в build.py нет js/storage.js');
const PURE = order.slice(0, last + 1);
const code = PURE.map(f => `// ==== ${f} ====\n` + fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
const NAMES_OUT = ['S', 'UI_RU', 'UI_EN', 'UI_FI', 'SH', 'NAMES', 'PRESETS', 'preset', 'num', 'fmtD', 'geom', 'isSym', 'levelRot', 'vtx',
  'svgProfile', 'pageSvg', 'blank', 'perSheet', 'itemCalc', 'totals', 'bendMarks', 'marksText', 'sidesText', 'angText', 'fixDims',
  'dimVal', 'dimSolve', 'dimShift', 'sketchRecognize', 'apply', 'dataObj', 'sanitizeProf', 'sanitizeItem', 'fixProf', 'DATA_V', 'KEY',
  'itemLabel', 'orderedItems', 'grpNext', 'sameProf', 'sameAs', 'sanitizeGroups', 'withIds', 'splitLen', 'partLabels', 'sheetOf', 'shapeList', 'shapeSheets'];
// в браузере всё лежит в одном блоке { }; здесь — тело одной функции, область видимости та же
const M = new Function(code + `\nreturn {${NAMES_OUT.join(',')}};`)();

let fails = 0, oks = 0;
const ok = (cond, name, detail) => {
  if (cond) oks++; else { fails++; console.log('FAIL ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : '')); }
};
const near = (a, b, e = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= e;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const P = key => { const i = M.PRESETS.findIndex(p => p.key === key); return M.preset(i); };
const section = s => console.log('— ' + s);
const { S } = M;

section('тексты: три языка');
const keys = o => Object.keys(o).sort().join();
ok(keys(M.UI_RU) === keys(M.UI_EN) && keys(M.UI_RU) === keys(M.UI_FI), 'UI: одинаковые ключи ru/en/fi',
  ['ru', 'en', 'fi'].map(l => Object.keys({ ru: M.UI_RU, en: M.UI_EN, fi: M.UI_FI }[l]).length));
ok(keys(M.SH.ru) === keys(M.SH.en) && keys(M.SH.ru) === keys(M.SH.fi), 'SH: одинаковые ключи ru/en/fi');
for (const k of [...M.PRESETS.map(p => p.key), 'sSill', 'sCorner', 'sCap'])
  ok(M.NAMES[k] && ['ru', 'en', 'fi'].every(l => typeof M.NAMES[k][l] === 'string' && M.NAMES[k][l]), 'NAMES: есть ' + k + ' на трёх языках');
for (const [l, w] of [['fi', '3 levyä'], ['en', '3 sheets'], ['ru', '3 листа']]) ok(M.SH[l].sheetsWord(3) === w, 'склонение листов ' + l);

section('развёртка');
const BL = { angle: 100, corner: 220, ucap: 110, z: 100, sill: 220, stepDrip: 320, hat: 190 };
for (const [k, v] of Object.entries(BL)) ok(M.blank(P(k)) === v, 'развёртка ' + k + ' = ' + v, M.blank(P(k)));
ok(M.blank({ segs: ['10', '-5', 20.5, 'x'] }) === 30.5, 'развёртка: строки, минус и мусор');

section('детали из листа');
S.sheet = { w: 1250, l: 2500 };
ok(M.perSheet(220, 1800) === 5, 'лист 1250×2500, 220×1800 → 5 шт', M.perSheet(220, 1800));
ok(M.perSheet(100, 2500) === 12, '100×2500 → 12 шт (полосы вдоль)', M.perSheet(100, 2500));
ok(M.perSheet(110, 1000) === 22, '110×1000 → 22 шт', M.perSheet(110, 1000));
ok(M.perSheet(200, 1200) === 12, '200×1200 → 12 шт (полосы поперёк выгоднее)', M.perSheet(200, 1200));
ok(M.perSheet(320, 3000) === 0 && M.perSheet(0, 100) === 0 && M.perSheet(100, 0) === 0, 'длиннее листа или ноль → 0');
let c = M.itemCalc({ prof: P('sill'), len: 1800, qty: 6, t: 0.5 });
ok(c.per === 5 && c.sheets === 2 && near(c.jm, 10.8) && near(c.m2, 2.376) && near(c.kg, 2.376 * 0.5 * 7.85) && !c.noLen && !c.tooLong,
  'позиция: отлив 1800 × 6 → 2 листа, 2,376 м²', c);
c = M.itemCalc({ prof: P('stepDrip'), len: 3000, qty: 2, t: 0.6 });
ok(!c.tooLong && c.n === 2 && c.pl === 1600 && c.ov === 200 && c.per === 3 && c.sheets === 2 && near(c.jm, 6.4),
  'длиннее листа: 3000 → 2 × 1600 (нахлёст 200), 4 части → 2 листа, пог. м с нахлёстом', c);
for (const [L, n, pl] of [[2500, 1, 2500], [3400, 2, 1800], [4800, 2, 2500], [4801, 3, 1734], [6000, 3, 2134]]) {
  const sp = M.splitLen(L); ok(sp && sp.n === n && sp.pl === pl && sp.pl <= 2500, `деление ${L} → ${n} × ${pl}`, sp); }
ok(M.splitLen(2400, 2).n === 2 && M.splitLen(2400, 2).pl === 1300, 'вручную 2 части: 2400 → 2 × 1300 (влезает в лист, но делим)');
ok(M.splitLen(6000, 2).n === 3 && M.splitLen(2400, '').n === 1 && M.splitLen(2400, 1).n === 1, 'вручную меньше нужного — берётся нужное; пусто или 1 — авто');
c = M.itemCalc({ prof: P('angle'), len: 2400, qty: 3, parts: 2 });
ok(c.n === 2 && c.pl === 1300 && near(c.jm, 7.8) && c.sheets === Math.ceil(6 / M.perSheet(100, 1300)), 'позиция «Частей 2»: 3 шт → 6 частей по 1300', c);
const sp2 = M.sanitizeItem({ prof: P('angle'), len: 1, qty: 1, parts: '3' }), sp3 = M.sanitizeItem({ prof: P('angle'), len: 1, qty: 1, parts: 12 });
ok(sp2.parts === 3 && !('parts' in sp3), 'sanitizeItem: «Частей» 2–9');
S.sheet = { w: 1250, l: 2500, ov: 100 }; ok(M.splitLen(3400).pl === 1750, 'свой нахлёст 100: 3400 → 2 × 1750');
S.sheet = { w: 1250, l: 2500, ov: 1300 }; ok(M.splitLen(3400) === null && M.itemCalc({ prof: P('angle'), len: 3400, qty: 1 }).tooLong, 'нахлёст ≥ половины листа → «нужен стык», без деления');
S.sheet = { w: 1250, l: 2500 };
ok(M.itemCalc({ prof: P('angle'), len: '', qty: 1 }).noLen, 'позиция без длины');
S.order = { items: [{ prof: P('sill'), len: 1800, qty: 6, t: 0.5 }, { prof: P('angle'), len: 2500, qty: 10, t: 0.5 }, { prof: P('stepDrip'), len: 3000, qty: 2, t: 0.5 }] };
let tt = M.totals();
ok(tt.q === 18 && tt.sheets === 2 + 1 + 2 && !tt.unknown && near(tt.jm, 10.8 + 25 + 6.4), 'итоги: штуки, листы (с деталями на стык), пог. м', tt);
S.sheet = { w: 1000, l: 2000 };
ok(M.perSheet(220, 1800) === 4, 'другой лист 1000×2000 → 4 шт', M.perSheet(220, 1800));
S.sheet = { w: 1250, l: 2500 };

section('гибы от края');
ok(eq(M.bendMarks(P('sill')), [{ pos: 30, A: 95, up: true }, { pos: 180, A: 75, up: false }, { pos: 210, A: 0, up: false }]), 'отлив: места, углы, направление', M.bendMarks(P('sill')));
ok(M.marksText(P('sill'), 'taite', 'fi') === '30 ↑95°  ·  180 ↓75°  ·  210 ↓taite', 'отлив: текст (fi)', M.marksText(P('sill'), 'taite', 'fi'));
ok(M.marksText(P('angle'), 'hem', 'en') === '50 ↓90°', 'уголок: окраска снаружи → ↓', M.marksText(P('angle'), 'hem', 'en'));
ok(eq(M.bendMarks(P('stepDrip')).map(m => [m.pos, m.A, m.up]), [[10, 0, false], [30, 150, true], [40, 150, false], [160, 90, false], [290, 90, true], [310, 150, false]]),
  'Г-отлив: шесть гибов', M.bendMarks(P('stepDrip')));
ok(eq(M.bendMarks(P('hat')).map(m => m.pos), [30, 70, 120, 160]), 'шляпа: 30 / 70 / 120 / 160');
ok(eq(M.bendMarks({ segs: [50, 50, 50], bends: [{ a: 180, d: 1 }, { a: 90, d: 1 }], paint: 1 }).map(m => m.pos), [100]), 'угол 180° — не гиб');
ok(M.marksText({ segs: [80], bends: [], paint: 1 }, 'hem', 'en') === '—', 'без гибов — прочерк');
ok(M.marksText({ segs: [12.5, 40], bends: [{ a: 90, d: 1 }], paint: 1 }, 'hem', 'ru') === '12,5 ↑90°', 'дробные мм с запятой (ru)');

section('геометрия и чертёж');
const V = M.vtx(P('angle'));
ok(V.length === 3 && near(V[2][0], 50) && near(V[2][1], 50), 'уголок: вершины (0,0) (50,0) (50,50)', V);
ok(M.isSym(P('hat')) && M.isSym(P('ucap')) && !M.isSym(P('sill')), 'симметрия: шляпа и П да, отлив нет');
const lv = M.geom({ ...P('sill'), rot: M.levelRot(P('sill')) }).G[1].h * 180 / Math.PI;
ok(near(((lv % 180) + 180) % 180, 0, .01) || near(((lv % 180) + 180) % 180, 180, .01), 'выровнять отлив: длинная сторона (2-я) горизонтально', lv);
for (const lang of ['fi', 'en', 'ru']) for (const p of M.PRESETS) {
  const svg = M.svgProfile({ ...p, dims: [{ a: 0, b: p.segs.length, ax: 'h' }] }, 400, 300, { ...M.pageSvg, lang });
  ok(svg.startsWith('<svg') && svg.endsWith('</svg>') && !/NaN|undefined|Infinity/.test(svg) && svg.includes('>' + M.fmtD(p.segs[1], lang) + '<'),
    `чертёж ${p.key} (${lang}): SVG без NaN, с размерами`);
}

section('габаритные размеры');
const ang = () => ({ ...P('angle'), dims: [] });
let p = ang();
ok(near(M.dimVal(p, { a: 0, b: 2, ax: 'h' }), 50) && near(M.dimVal(p, { a: 0, b: 2, ax: 'v' }), 50) && near(M.dimVal(p, { a: 0, b: 2, ax: 'd' }), Math.SQRT2 * 50),
  'уголок 50×50: ↔ 50, ↕ 50, ↗ 70,7');
const applyR = (p, r) => { const q = JSON.parse(JSON.stringify(p)); if (r.j != null) q.segs[r.j] = r.L; if (r.k != null) { if (r.k < 0) q.rot = r.A; else q.bends[r.k].a = r.A; } return q; };
let r = M.dimSolve(p, { a: 0, b: 2, ax: 'h' }, 60);
ok(eq(r, { j: 0, L: 60 }), 'ввод ↔ 60: меняется сторона 1 (сторона 2 на ↔ не влияет)', r);
r = M.dimSolve(p, { a: 0, b: 2, ax: 'd' }, 100);
ok(r && near(M.dimVal(applyR(p, r), { a: 0, b: 2, ax: 'd' }), 100, .1), 'ввод ↗ 100: размер стал 100', r);
r = M.dimSolve(p, { a: 0, b: 2, ax: 'v', s: 1 }, 35);
ok(eq(r, { j: 1, L: 35 }), 'ввод ↕ 35, выбрана сторона 2', r);
ok(M.dimSolve(p, { a: 1, b: 2, ax: 'h' }, 30) === null, 'невозможно: ↔ на вертикальной стороне → null');
ok(M.dimSolve(p, { a: 0, b: 2, ax: 'h' }, -1) === null, 'отрицательное число → null');
r = M.dimSolve(p, { a: 0, b: 2, ax: 'h', k: 0 }, 25);
ok(r && r.k === 0 && r.j == null && near(M.dimVal(applyR(p, r), { a: 0, b: 2, ax: 'h' }), 25, .1), '«Меняется: угол» — ↔ 25 углом гиба, длины те же', r);
p = { ...ang(), dims: [{ a: 0, b: 2, ax: 'h' }, { a: 0, b: 2, ax: 'v' }] };
r = M.dimSolve(p, p.dims[0], 20);
ok(r && r.j === 1 && r.k === 0 && near(r.L, 58.3, .15) && near(M.dimVal(applyR(p, r), p.dims[0]), 20, .15) && near(M.dimVal(applyR(p, r), p.dims[1]), 50, .15),
  'пара ↔+↕: ↔ 20 при ↕ 50 → сторона 58,3 и угол', r);
p = { segs: [20, 30], bends: [{ a: 90, d: 1 }], paint: 1, rot: 0, dims: [{ a: 0, b: 1, ax: 'h' }, { a: 0, b: 1, ax: 'v' }] };
r = M.dimSolve(p, p.dims[1], 20);
ok(r && r.j === 0 && r.k === -1 && near(r.L, 28.3, .001) && near(r.A, 45, .001), 'пара на первой стороне: 20 × 20 → 28,3 мм, вид 45°', r);
p = { segs: [10, 20, 30], bends: [{ a: 90, d: 1 }, { a: 90, d: 1 }], dims: [{ a: 3, b: 1, ax: 'x' }, { a: 0, b: 9, ax: 'h' }, { a: 1, b: 1, ax: 'v' }, null, { a: 0, b: 3, ax: 'd', s: 2 }] };
M.fixDims(p);
ok(eq(p.dims, [{ a: 1, b: 3, ax: 'h' }, { a: 0, b: 3, ax: 'd', s: 2 }]), 'fixDims: точки по порядку, неверные убраны', p.dims);
M.dimShift(p, (k, ty) => ty >= 2 ? (k === 1 ? null : k > 1 ? k - 1 : k) : (k > 1 ? k - 1 : k));
ok(eq(p.dims, [{ a: 1, b: 2, ax: 'h' }, { a: 0, b: 2, ax: 'd', s: 1 }]), 'dimShift: удалили сторону 2 — номера сдвинулись', p.dims);

section('набросок пальцем');
const L = []; for (let i = 0; i <= 50; i++) L.push([i * 4, 0]); for (let i = 1; i <= 50; i++) L.push([200, i * 4]);
const sk = M.sketchRecognize(L);
ok(sk && eq(sk.segs, [100, 100]) && eq(sk.bends, [{ a: 90, d: -1 }]) && sk.rot === 0, 'Г-линия → 2 стороны по 100, угол 90°', sk && [sk.segs, sk.bends, sk.rot]);
ok(M.sketchRecognize([[0, 0], [5, 5]]) === null, 'слишком мелкий набросок → null');

section('хранение и старые данные');
ok(M.DATA_V === 2 && M.KEY === 'pellitilaus.v1', 'формат v2, ключ pellitilaus.v1');
S.sheet = { w: 1250, l: 2500 };
M.apply({ v: 1, coil: 1000, lang: 'ru', order: { head: { site: 'A' }, items: [{ prof: P('angle'), len: 1000, qty: 2 }] } });
ok(S.sheet.w === 1000 && S.lang === 'ru' && S.order.id && S.order.createdAt && S.order.items[0].id && S.order.items[0].createdAt, 'миграция v1: coil → ширина листа, id и createdAt', S.sheet);
const keep = { id: 'o1', createdAt: '2026-01-01T00:00:00Z', head: {}, items: [{ id: 'i1', createdAt: '2026-01-02T00:00:00Z', prof: P('z'), len: 1, qty: 1 }] };
M.apply({ v: 2, order: keep, sheet: { w: 1500, l: 3000 } });
ok(S.order.id === 'o1' && S.order.items[0].id === 'i1' && S.order.items[0].createdAt === '2026-01-02T00:00:00Z' && S.sheet.l === 3000, 'v2: id и createdAt сохраняются');
const before = JSON.stringify(S.order);
M.apply({ v: 99, order: { items: [] } }); M.apply(null);
ok(JSON.stringify(S.order) === before, 'неизвестная версия и пустые данные не трогают заказ');
ok(M.dataObj().v === 2 && 'order' in M.dataObj() && 'lib' in M.dataObj(), 'dataObj: v 2, заказ и шаблоны');
const sp = M.sanitizeProf({ segs: [-5, '20', 'x'], bends: [{ a: 300, d: -3 }, null], paint: 0, rot: 400, id: 'p', dims: [{ a: 0, b: 3, ax: 'v' }, { a: 0, b: 7 }] });
ok(eq(sp, { key: '', name: '', segs: [0, 20, 0], bends: [{ a: 180, d: -1 }, { a: 90, d: 1 }], paint: 1, rot: 40, dims: [{ a: 0, b: 3, ax: 'v' }], id: 'p' }), 'sanitizeProf: мусор приводится к допустимому', sp);
ok(M.sanitizeProf({ segs: [] }) === null && M.sanitizeItem({}) === null, 'пустой профиль или позиция → null');
const si = M.sanitizeItem({ prof: P('angle'), len: '1200', qty: 0, color: 'RR 23', t: 'x', note: 'n'.repeat(300), id: 'i', createdAt: 'c' });
ok(si.len === 1200 && si.qty === 1 && si.t === 0.5 && si.note.length === 200 && si.id === 'i' && si.createdAt === 'c', 'sanitizeItem: длина, мин. 1 шт, толщина по умолчанию, обрезка', si);

section('группы деталей');
{
  const pa = P('angle'), pb = P('z');
  S.order = { id: 'g0', createdAt: 'c', head: {}, groups: [{ id: 'gB', name: 'Ovet B', code: 'B', kind: 'open' }, { id: 'gK', name: 'Kulmat', code: '', kind: 'plain' }],
    items: [
      { id: 'x1', prof: pb, len: 2000, qty: 1 },
      { id: 'x2', prof: pa, len: 980, qty: 1, g: 'gB', o: 12, side: 'Y' },
      { id: 'x3', prof: pa, len: 2100, qty: 1, g: 'gB', o: 12, side: 'V' },
      { id: 'x4', prof: pb, len: 2500, qty: 1, g: 'gK', o: 2 },
      { id: 'x5', prof: pa, len: 2100, qty: 1, g: 'gB', o: 3, side: 'O' },
      { id: 'x6', prof: pa, len: 1, qty: 1, g: 'нет такой', o: 1 }] };
  const ord = M.orderedItems().map(e => e.it.id);
  ok(eq(ord, ['x5', 'x3', 'x2', 'x4', 'x1', 'x6']), 'порядок: группы по порядку, проём, сторона V O Y A; без группы в конце', ord);
  const it = id => S.order.items.find(x => x.id === id);
  ok(M.itemLabel(it('x3')) === 'B12V' && M.itemLabel(it('x4')) === 'Kulmat 2' && M.itemLabel(it('x1')) === '' && M.itemLabel(it('x6')) === '',
    'метки: B12V, Kulmat 2; без группы и с потерянной группой — пусто');
  ok(M.grpNext('gB') === 13 && M.grpNext('gK') === 3 && M.grpNext('пусто') === 1, 'следующий номер проёма / детали');
  ok(M.sameProf(pa, JSON.parse(JSON.stringify(pa))) && !M.sameProf(pa, pb), 'одинаковая форма — точное сравнение');
  const pa2 = JSON.parse(JSON.stringify(pa)); pa2.segs = pa2.segs.map(String);
  ok(M.sameProf(pa, pa2), 'одинаковая форма: число и строка «50» — одно и то же');
  ok(M.sameAs(pa, 'x5') === 'B12Y', 'подсказка «такой профиль уже есть»: первая метка в заказе', M.sameAs(pa, 'x5'));
  const sg = M.sanitizeGroups([{ id: 'a', name: 'n'.repeat(80), code: ' A 1 2 3', kind: 'open' }, { id: 'a' }, null, { id: 5 }, { id: 'b', kind: 'x' }]);
  ok(sg.length === 2 && sg[0].name.length === 60 && sg[0].code === 'A12' && sg[0].kind === 'open' && sg[1].kind === 'plain' && sg[1].createdAt,
    'sanitizeGroups: дубли и мусор убраны, код ≤ 3 без пробелов', sg);
  const si2 = M.sanitizeItem({ prof: pa, len: 1, qty: 1, g: 'gB', o: '7', side: 'O' }), si3 = M.sanitizeItem({ prof: pa, len: 1, qty: 1, g: '', o: 3, side: 'Q' });
  ok(si2.g === 'gB' && si2.o === 7 && si2.side === 'O' && !('g' in si3) && !('o' in si3) && !('side' in si3), 'sanitizeItem: группа, проём и сторона сохраняются');
  M.apply({ v: 2, order: JSON.parse(JSON.stringify(S.order)) });
  ok(S.order.groups.length === 2 && it('x3').side === 'V' && it('x3').o === 12, 'apply: группы и метки переживают сохранение (без смены DATA_V)');
  M.apply({ v: 2, order: { id: 'old', createdAt: 'c', head: {}, items: [{ id: 'q', createdAt: 'c', prof: pa, len: 1, qty: 1 }] } });
  ok(!S.order.groups && M.orderedItems().length === 1 && M.itemLabel(S.order.items[0]) === '', 'старый заказ без групп открывается как раньше');
}

section('стык длинной детали в группе');
S.order = { id: 'j', createdAt: 'c', head: {}, groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }], items: [{ id: 'j1', prof: P('angle'), len: 3400, qty: 1, g: 'g', o: 12, side: 'V' }] };
ok(M.partLabels(S.order.items[0], 2) === 'A12V/1, A12V/2', 'метки частей A12V/1, A12V/2');
S.order.items.push({ id: 'j2', prof: P('angle'), len: 600, qty: 1, g: 'g', o: 12, side: 'V' });
ok(M.itemLabel(S.order.items[0]) === 'A12V/1' && M.itemLabel(S.order.items[1]) === 'A12V/2', 'одна сторона двумя деталями: A12V/1, A12V/2');
ok(M.partLabels(S.order.items[0], 2) === 'A12V/1.1, A12V/1.2', 'часть стороны, ещё и поделённая: A12V/1.1, A12V/1.2');
ok(M.sheetOf({ w: 1250, l: 2500, ov: 150 }).ov === 150 && !('ov' in M.sheetOf({ w: 1250, l: 2500 })) && !('ov' in M.sheetOf({ w: 1, l: 1, ov: -5 })), 'sheetOf: нахлёст сохраняется, мусор — нет');
M.apply({ v: 2, sheet: { w: 1250, l: 2500, ov: 250 } }); ok(S.sheet.ov === 250, 'apply: нахлёст из сохранённого');
S.sheet = { w: 1250, l: 2500 };

section('лист заказа по формам');
{
  const a = P('angle'), z = P('z');
  S.order = { id: 's', createdAt: 'c', head: {}, groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }], items: [
    { id: 's1', prof: a, len: 2100, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'V' },
    { id: 's2', prof: z, len: 980, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'Y' },
    { id: 's3', prof: JSON.parse(JSON.stringify(a)), len: 2080, qty: 1, color: 'ral 9010 ', t: 0.5, g: 'g', o: 2, side: 'V' },
    { id: 's4', prof: a, len: 2100, qty: 1, color: 'RAL 9006', t: 0.5, g: 'g', o: 2, side: 'O' },
    { id: 's5', prof: a, len: 2500, qty: 3, color: 'RAL 9010', t: 0.5 }] };
  const sl = M.shapeList();
  ok(sl.length === 3 && eq(sl[0].items.map(e => e.ref), ['A1V', 'A2V', '#5']) && eq(sl[1].items.map(e => e.ref), ['A1Y']) && eq(sl[2].items.map(e => e.ref), ['A2O']),
    'одинаковые сечение + цвет + толщина — одна форма; другой цвет — своя форма; без метки — #№', sl.map(s => s.items.map(e => e.ref)));
  ok(M.shapeSheets(sl[0]) === Math.ceil(2 / 12 + 3 / 12 - 1e-9) && M.totals().sheets === 3, 'листы по форме: доли складываются, итог по формам', M.totals());
}

console.log(fails ? `\nОШИБОК: ${fails} (проверок пройдено: ${oks})` : `\nВСЁ В ПОРЯДКЕ: ${oks} проверок`);
process.exit(fails ? 1 : 0);
