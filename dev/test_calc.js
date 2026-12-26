#!/usr/bin/env node
/* Проверка расчётов без браузера: node dev/test_calc.js
   Загружает модули без DOM (от js/util.js до js/tpl.js по списку JS в build.py) в одну область видимости,
   как в собранной странице, и проверяет: тексты на трёх языках, развёртку, детали из листа, гибы от края,
   габаритные размеры, геометрию и чертёж, распознавание наброска, хранение и миграцию. Нужен только Node. */
'use strict';
const fs = require('fs'),
  path = require('path');
const ROOT = path.dirname(__dirname),
  SRC = path.join(ROOT, 'src');

const order = [...fs.readFileSync(path.join(ROOT, 'build.py'), 'utf8').matchAll(/'(js\/[\w/.-]+\.js)'/g)].map(
  m => m[1]
);
const last = order.indexOf('js/tpl.js');
if (last < 0) throw new Error('в build.py нет js/tpl.js');
const PURE = order.slice(0, last + 1);
const code = PURE.map(f => `// ==== ${f} ====\n` + fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
const NAMES_OUT = [
  'S',
  'storeCheck',
  'isoDate',
  'tplDates',
  'editPos',
  'UI_RU',
  'UI_EN',
  'UI_FI',
  'SH',
  'NAMES',
  'pname',
  'PRESETS',
  'preset',
  'presetLabel',
  'num',
  'fmtD',
  'geom',
  'isSym',
  'levelRot',
  'vtx',
  'svgProfile',
  'pageSvg',
  'blank',
  'perSheet',
  'itemCalc',
  'totals',
  'bendMarks',
  'marksText',
  'sidesText',
  'angText',
  'fixDims',
  'dimVal',
  'dimSolve',
  'dimShown',
  'dimApply',
  'dimOff',
  'rndMm',
  'rndA',
  'intData',
  'dimShift',
  'sketchRecognize',
  'apply',
  'dataObj',
  'sanitizeProf',
  'sanitizeItem',
  'fixProf',
  'DATA_V',
  'KEY',
  'itemLabel',
  'orderedItems',
  'grpNext',
  'sameProf',
  'sameAs',
  'sanitizeGroups',
  'withIds',
  'splitLen',
  'partLabels',
  'sheetOf',
  'shapeList',
  'shapeSheets',
  'nestOrder',
  'nestPack',
  'matKey',
  'matName',
  'MATS',
  'sanitizeItem',
  'dirOf',
  'longIdx',
  'keepLong',
  'scrSvg',
  'sample',
  'strictNum',
  'profIssues',
  'itemIssues',
  'groupsIssues',
  'orderFileIssues',
  'tplFileIssues',
  'newIssues',
  'txtOk',
  'numOk',
  'issueText',
  'issuesText',
  'docIssues',
  'valShort',
  'HEADK',
  'TXT',
  'MAXN',
  'LIM',
  'cutPartsText',
  'exclLines',
  'qtyT',
  'qtyR',
  'LAY',
  'LAYF',
  'layWrap',
  'layList',
  'layTitle',
  'layTile',
  'layPager',
  'layFlow',
  'laySheet',
];
// в браузере всё лежит в одном блоке { }; здесь — тело одной функции, область видимости та же
// имена, которых может ещё не быть (новые функции под XFAIL): undefined вместо ReferenceError
const NAMES_OPT = ['tplSaveCheck', 'tplImportPlan', 'tplLabels', 'tpl215Issues', 'TPL215'];
const M = new Function(
  code +
    `\nreturn {${NAMES_OUT.join(',')}, ${NAMES_OPT.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(',')}};`
)();

let fails = 0,
  oks = 0,
  xfails = 0;
const ok = (cond, name, detail) => {
  if (cond) oks++;
  else {
    fails++;
    console.log('FAIL ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : ''));
  }
};
/* Временное ожидаемое падение (XFAIL) — только для подтверждённого бага bug, проверка выполняется всегда.
   Падает — XFAIL (не ошибка); прошла — XPASS: баг исправлен, отметку снять (считается ошибкой, как в smoke_test.py). */
const xfail = (cond, name, bug, detail) => {
  if (cond) {
    fails++;
    console.log('XPASS ' + name + '  [проверка прошла — снять отметку XFAIL: ' + bug + ']');
  } else {
    xfails++;
    console.log(
      'XFAIL ' +
        name +
        '  [известный баг: ' +
        bug +
        ']' +
        (detail !== undefined ? '  [' + JSON.stringify(detail).slice(0, 300) + ']' : '')
    );
  }
};
const near = (a, b, e = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= e;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const P = key => {
  const i = M.PRESETS.findIndex(p => p.key === key);
  return M.preset(i);
};
const section = s => console.log('— ' + s);
const { S } = M;

section('тексты: три языка');
const keys = o => Object.keys(o).sort().join();
ok(
  keys(M.UI_RU) === keys(M.UI_EN) && keys(M.UI_RU) === keys(M.UI_FI),
  'UI: одинаковые ключи ru/en/fi',
  ['ru', 'en', 'fi'].map(l => Object.keys({ ru: M.UI_RU, en: M.UI_EN, fi: M.UI_FI }[l]).length)
);
ok(keys(M.SH.ru) === keys(M.SH.en) && keys(M.SH.ru) === keys(M.SH.fi), 'SH: одинаковые ключи ru/en/fi');
for (const k of [...M.PRESETS.map(p => p.key), 'sSill', 'sCorner', 'sCap'])
  ok(
    M.NAMES[k] && ['ru', 'en', 'fi'].every(l => typeof M.NAMES[k][l] === 'string' && M.NAMES[k][l]),
    'NAMES: есть ' + k + ' на трёх языках'
  );
/* Названия встроенных профилей (решение 46, блок 3, критерий 17): автоматическое название — без размеров (после правки
   сторон в нём не остаётся устаревших «50×50»); на кнопке исходного встроенного шаблона — как в 2.1.5, с размером;
   своё название — как введено; данные профиля (key, name) не меняются. */
section('названия встроенных профилей (решение 46, блок 3)');
const LG = ['ru', 'en', 'fi'];
// подписи кнопок встроенных шаблонов в 2.1.5 — должны остаться побайтно те же
const BTN215 = {
  angle: ['Уголок 50×50', 'Angle 50×50', 'Kulmalista 50×50'],
  corner: ['Наружный угол с загибами', 'Outside corner, hemmed', 'Ulkonurkkalista taitteilla'],
  ucap: ['Нащельник П', 'U joint cover', 'U-saumalista'],
  z: ['Z-профиль', 'Z flashing', 'Z-lista'],
  sill: ['Отлив с капельником', 'Sill flashing with drip', 'Vesipelti tippanokalla'],
  stepDrip: ['Г-отлив с загибом и капельником', 'L flashing, hem and drip', 'L-pelti taitteella ja tippanokalla'],
  hat: ['Шляпный профиль', 'Hat profile', 'Hattuprofiili'],
};
{
  const withDim = [];
  for (const k in M.NAMES)
    for (const l of LG) if (/\d|×/.test(M.NAMES[k][l])) withDim.push(`${k}/${l}: ${M.NAMES[k][l]}`);
  ok(!withDim.length, 'NAMES: автоматические названия без размеров (все ключи, ru/en/fi)', withDim);
  const stale = [];
  for (const segs of [
    [70, 80],
    [50, 80],
    [50, 50],
    [50, 50, 30],
  ])
    for (const l of LG) {
      const n = M.pname({ ...P('angle'), segs }, l);
      if (n.includes('50×50') || /\d/.test(n)) stale.push(`${segs.join('/')} ${l}: ${n}`);
    }
  ok(!stale.length, 'pname: безымянный уголок 70/80, 50/80, 50/50, 3 стороны — без «50×50» (ru/en/fi)', stale);
  let own = true;
  for (const nm of ['Kulmalista 50×50', 'Уголок 50×50', 'Angle 50×50', 'Oma 70×80'])
    for (const l of LG) own = own && M.pname({ ...P('angle'), segs: [70, 80], name: nm }, l) === nm;
  ok(own, 'pname: своё название (в том числе «Kulmalista 50×50») — как введено, на любом языке');
  ok(
    M.pname({ ...P('hat'), segs: [10, 20, 30, 40, 50] }, 'fi') === 'Hattuprofiili' &&
      M.pname({ ...P('hat'), name: '' }, 'ru') === 'Шляпный профиль',
    'pname: остальные встроенные — прежние названия и после правки сторон'
  );
  const lbl = typeof M.presetLabel === 'function',
    btn = [];
  if (lbl)
    M.PRESETS.forEach((p, i) =>
      LG.forEach((l, j) => {
        if (M.presetLabel(p, l) !== BTN215[p.key][j]) btn.push(`${p.key}/${l}: ${M.presetLabel(p, l)}`);
      })
    );
  ok(
    lbl && !btn.length && M.PRESETS.length === Object.keys(BTN215).length,
    'presetLabel: кнопки встроенных шаблонов — как в 2.1.5 («… 50×50» у уголка), ru/en/fi',
    lbl ? btn : 'presetLabel нет'
  );
  ok(
    M.PRESETS.every(p => Object.keys(p).join() === 'key,name,segs,bends,paint,rot' && p.name === '') &&
      eq(P('angle').segs, [50, 50]),
    'PRESETS: данные профиля прежние (key, name пустое, без новых полей), уголок 50/50'
  );
}

for (const [l, w] of [
  ['fi', '3 levyä'],
  ['en', '3 sheets'],
  ['ru', '3 листа'],
])
  ok(M.SH[l].sheetsWord(3) === w, 'склонение листов ' + l);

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
ok(
  c.per === 5 &&
    c.sheets === 2 &&
    near(c.jm, 10.8) &&
    near(c.m2, 2.376) &&
    near(c.kg, 2.376 * 0.5 * 7.85) &&
    !c.noLen &&
    !c.tooLong,
  'позиция: отлив 1800 × 6 → 2 листа, 2,376 м²',
  c
);
c = M.itemCalc({ prof: P('stepDrip'), len: 3000, qty: 2, t: 0.6 });
ok(
  !c.tooLong && c.n === 2 && c.pl === 1600 && c.ov === 200 && c.per === 3 && c.sheets === 2 && near(c.jm, 6.4),
  'длиннее листа: 3000 → 2 × 1600 (нахлёст 200), 4 части → 2 листа, пог. м с нахлёстом',
  c
);
for (const [L, n, pl] of [
  [2500, 1, 2500],
  [3400, 2, 1800],
  [4800, 2, 2500],
  [4801, 3, 1734],
  [6000, 3, 2134],
]) {
  const sp = M.splitLen(L);
  ok(sp && sp.n === n && sp.pl === pl && sp.pl <= 2500, `деление ${L} → ${n} × ${pl}`, sp);
}
ok(
  M.splitLen(2400, 2).n === 2 && M.splitLen(2400, 2).pl === 1300,
  'вручную 2 части: 2400 → 2 × 1300 (влезает в лист, но делим)'
);
ok(
  M.splitLen(6000, 2).n === 3 && M.splitLen(2400, '').n === 1 && M.splitLen(2400, 1).n === 1,
  'вручную меньше нужного — берётся нужное; пусто или 1 — авто'
);
c = M.itemCalc({ prof: P('angle'), len: 2400, qty: 3, parts: 2 });
ok(
  c.n === 2 && c.pl === 1300 && near(c.jm, 7.8) && c.sheets === Math.ceil(6 / M.perSheet(100, 1300)),
  'позиция «Частей 2»: 3 шт → 6 частей по 1300',
  c
);
const sp2 = M.sanitizeItem({ prof: P('angle'), len: 1, qty: 1, parts: '3' }),
  sp3 = M.sanitizeItem({ prof: P('angle'), len: 1, qty: 1, parts: 12 });
ok(sp2.parts === 3 && !('parts' in sp3), 'sanitizeItem: «Частей» 2–9');
S.sheet = { w: 1250, l: 2500, ov: 100 };
ok(M.splitLen(3400).pl === 1750, 'свой нахлёст 100: 3400 → 2 × 1750');
S.sheet = { w: 1250, l: 2500, ov: 1300 };
ok(
  M.splitLen(3400) === null && M.itemCalc({ prof: P('angle'), len: 3400, qty: 1 }).tooLong,
  'нахлёст ≥ половины листа → «нельзя разделить», без деления'
);
S.sheet = { w: 1250, l: 2500 };
ok(M.itemCalc({ prof: P('angle'), len: '', qty: 1 }).noLen, 'позиция без длины');
S.order = {
  items: [
    { prof: P('sill'), len: 1800, qty: 6, t: 0.5 },
    { prof: P('angle'), len: 2500, qty: 10, t: 0.5 },
    { prof: P('stepDrip'), len: 3000, qty: 2, t: 0.5 },
  ],
};
let tt = M.totals();
ok(
  tt.q === 18 &&
    tt.sheets === 3 &&
    near(tt.waste, (1 - tt.m2 / (3 * 3.125)) * 100) &&
    !tt.unknown &&
    near(tt.jm, 10.8 + 25 + 6.4),
  'итоги: штуки, листы по общему раскрою (6,9 м² → 3 листа), отход, пог. м',
  tt
);
S.sheet = { w: 1000, l: 2000 };
ok(M.perSheet(220, 1800) === 4, 'другой лист 1000×2000 → 4 шт', M.perSheet(220, 1800));
S.sheet = { w: 1250, l: 2500 };

section('гибы от края');
ok(
  eq(M.bendMarks(P('sill')), [
    { pos: 30, A: 95, up: true },
    { pos: 180, A: 75, up: false },
    { pos: 210, A: 0, up: false },
  ]),
  'отлив: места, углы, направление',
  M.bendMarks(P('sill'))
);
ok(
  M.marksText(P('sill'), 'taite', 'fi', 'taivutus') ===
    '30 ↑ taivutus 85° (95°)  ·  180 ↓ taivutus 105° (75°)  ·  210 ↓ taite',
  'отлив: гиб на станке, внутренний в скобках, загиб через пробел (fi)',
  M.marksText(P('sill'), 'taite', 'fi', 'taivutus')
);
ok(
  M.marksText(P('angle'), 'hem', 'en', 'bend') === '50 ↓ bend 90°',
  'уголок: окраска снаружи → ↓',
  M.marksText(P('angle'), 'hem', 'en', 'bend')
);
ok(
  eq(
    M.bendMarks(P('stepDrip')).map(m => [m.pos, m.A, m.up]),
    [
      [10, 0, false],
      [30, 150, true],
      [40, 150, false],
      [160, 90, false],
      [290, 90, true],
      [310, 150, false],
    ]
  ),
  'Г-отлив: шесть гибов',
  M.bendMarks(P('stepDrip'))
);
ok(
  eq(
    M.bendMarks(P('hat')).map(m => m.pos),
    [30, 70, 120, 160]
  ),
  'шляпа: 30 / 70 / 120 / 160'
);
ok(
  eq(
    M.bendMarks({
      segs: [50, 50, 50],
      bends: [
        { a: 180, d: 1 },
        { a: 90, d: 1 },
      ],
      paint: 1,
    }).map(m => m.pos),
    [100]
  ),
  'угол 180° — не гиб'
);
ok(M.marksText({ segs: [80], bends: [], paint: 1 }, 'hem', 'en', 'bend') === '—', 'без гибов — прочерк');
ok(
  M.marksText({ segs: [12.5, 40], bends: [{ a: 90, d: 1 }], paint: 1 }, 'hem', 'ru', 'гиб') === '12,5 ↑ гиб 90°',
  'дробные мм с запятой, 90° без скобок (ru)'
);
{
  const t = M.marksText(
    {
      segs: [70, 50, 40, 30, 10],
      bends: [
        { a: 120, d: 1 },
        { a: 90, d: 1 },
        { a: 45, d: -1 },
        { a: 0, d: 1 },
      ],
      paint: 1,
    },
    'загиб',
    'ru',
    'гиб'
  );
  ok(
    t === '70 ↑ гиб 60° (120°)  ·  120 ↑ гиб 90°  ·  160 ↓ гиб 135° (45°)  ·  190 ↑ загиб',
    '120° / 90° / 45° / загиб',
    t
  );
}
{
  const t = M.marksText(
    {
      segs: [10, 60, 10],
      bends: [
        { a: 165, d: 1 },
        { a: 165, d: -1 },
      ],
      paint: 1,
    },
    'hem',
    'en',
    'bend'
  );
  ok(t === '10 ↑ bend 15° (165°)  ·  70 ↓ bend 15° (165°)', 'подгиб 165° — гиб 15°, внутренний в скобках', t);
}

section('геометрия и чертёж');
const V = M.vtx(P('angle'));
ok(V.length === 3 && near(V[2][0], 50) && near(V[2][1], 50), 'уголок: вершины (0,0) (50,0) (50,50)', V);
ok(M.isSym(P('hat')) && M.isSym(P('ucap')) && !M.isSym(P('sill')), 'симметрия: шляпа и П да, отлив нет');
const lv = (M.geom({ ...P('sill'), rot: M.levelRot(P('sill')) }).G[1].h * 180) / Math.PI;
ok(
  near(((lv % 180) + 180) % 180, 0, 0.01) || near(((lv % 180) + 180) % 180, 180, 0.01),
  'выровнять отлив: длинная сторона (2-я) горизонтально',
  lv
);
for (const lang of ['fi', 'en', 'ru'])
  for (const p of M.PRESETS) {
    const svg = M.svgProfile({ ...p, dims: [{ a: 0, b: p.segs.length, ax: 'h' }] }, 400, 300, { ...M.pageSvg, lang });
    ok(
      svg.startsWith('<svg') &&
        svg.endsWith('</svg>') &&
        !/NaN|undefined|Infinity/.test(svg) &&
        svg.includes('>' + M.fmtD(p.segs[1], lang) + '<'),
      `чертёж ${p.key} (${lang}): SVG без NaN, с размерами`
    );
  }

section('габаритные размеры');
const ang = () => ({ ...P('angle'), dims: [] });
let p = ang();
ok(
  near(M.dimVal(p, { a: 0, b: 2, ax: 'h' }), 50) &&
    near(M.dimVal(p, { a: 0, b: 2, ax: 'v' }), 50) &&
    near(M.dimVal(p, { a: 0, b: 2, ax: 'd' }), Math.SQRT2 * 50),
  'уголок 50×50: ↔ 50, ↕ 50, ↗ 70,7'
);
const applyR = (p, r) => {
  const q = JSON.parse(JSON.stringify(p));
  if (r.j != null) q.segs[r.j] = r.L;
  if (r.k != null) {
    if (r.k < 0) q.rot = r.A;
    else q.bends[r.k].a = r.A;
  }
  return q;
};
let r = M.dimSolve(p, { a: 0, b: 2, ax: 'h' }, 60);
ok(eq(r, { j: 0, L: 60, x: { L: 60 } }), 'ввод ↔ 60: меняется сторона 1 (сторона 2 на ↔ не влияет)', r);
r = M.dimSolve(p, { a: 0, b: 2, ax: 'd' }, 100);
ok(
  r && r.L === 87 && near(M.dimVal(applyR(p, r), { a: 0, b: 2, ax: 'd' }), 100, 0.5),
  'ввод ↗ 100: сторона 87 (целая), размер 100',
  r
);
r = M.dimSolve(p, { a: 0, b: 2, ax: 'v', s: 1 }, 35);
ok(eq(r, { j: 1, L: 35, x: { L: 35 } }), 'ввод ↕ 35, выбрана сторона 2', r);
ok(M.dimSolve(p, { a: 1, b: 2, ax: 'h' }, 30) === null, 'невозможно: ↔ на вертикальной стороне → null');
ok(M.dimSolve(p, { a: 0, b: 2, ax: 'h' }, -1) === null, 'отрицательное число → null');
r = M.dimSolve(p, { a: 0, b: 2, ax: 'h', k: 0 }, 25);
ok(
  r && r.k === 0 && r.j == null && r.A === 60 && near(M.dimVal(applyR(p, r), { a: 0, b: 2, ax: 'h' }), 25, 0.1),
  '«Меняется: угол» — ↔ 25 углом гиба, длины те же',
  r
);
p = {
  ...ang(),
  dims: [
    { a: 0, b: 2, ax: 'h' },
    { a: 0, b: 2, ax: 'v' },
  ],
};
r = M.dimSolve(p, p.dims[0], 20);
ok(
  r &&
    r.j === 1 &&
    r.k === 0 &&
    r.L === 58 &&
    r.A === 59 &&
    near(M.dimVal(applyR(p, r), p.dims[0]), 20, 0.5) &&
    near(M.dimVal(applyR(p, r), p.dims[1]), 50, 0.5),
  'пара ↔+↕: ↔ 20 при ↕ 50 → сторона 58 и угол 59° (целые), габариты 20 и 50',
  r
);
p = {
  segs: [20, 30],
  bends: [{ a: 90, d: 1 }],
  paint: 1,
  rot: 0,
  dims: [
    { a: 0, b: 1, ax: 'h' },
    { a: 0, b: 1, ax: 'v' },
  ],
};
r = M.dimSolve(p, p.dims[1], 20);
ok(
  r && r.j === 0 && r.k === -1 && r.L === 28 && near(r.A, 45, 0.001),
  'пара на первой стороне: 20 × 20 → 28 мм, вид 45°',
  r
);
p = {
  segs: [10, 20, 30],
  bends: [
    { a: 90, d: 1 },
    { a: 90, d: 1 },
  ],
  dims: [
    { a: 3, b: 1, ax: 'x' },
    { a: 0, b: 9, ax: 'h' },
    { a: 1, b: 1, ax: 'v' },
    null,
    { a: 0, b: 3, ax: 'd', s: 2 },
  ],
};
M.fixDims(p);
ok(
  eq(p.dims, [
    { a: 1, b: 3, ax: 'h' },
    { a: 0, b: 3, ax: 'd', s: 2 },
  ]),
  'fixDims: точки по порядку, неверные убраны',
  p.dims
);
M.dimShift(p, (k, ty) => (ty >= 2 ? (k === 1 ? null : k > 1 ? k - 1 : k) : k > 1 ? k - 1 : k));
ok(
  eq(p.dims, [
    { a: 1, b: 2, ax: 'h' },
    { a: 0, b: 2, ax: 'd', s: 1 },
  ]),
  'dimShift: удалили сторону 2 — номера сдвинулись',
  p.dims
);

section('целые мм и градусы (решение 53)');
ok(eq([70.6, 106.3, 106.5, '106,5', 0.4, 2500].map(M.rndMm), [71, 106, 107, 107, 0, 2500]), 'мм — обычное округление');
ok(
  eq([134.6, 134.4, 0.6, 1, '92,5', 0].map(M.rndA), [135, 134, 0, 1, 93, 0]),
  'градусы; меньше 1° — загиб, а не гиб 1°'
);
{
  const bn = (a, d) => a.map((x, i) => ({ a: x, d: d[i] })),
    d = {
      prof: { segs: [70.6, 50], bends: bn([134.6], [1]), rot: 12.34 },
      item: { len: '106,5', t: 0.45, qty: 2 },
      order: {
        items: [{ id: 'i', len: 416.66, qty: 2.5, t: 0.55, prof: { segs: ['12abc', 20], bends: bn([0.5], [1]) } }],
      },
      lib: [{ id: 'l', segs: [10, 33.3], bends: bn([90], [1]) }],
      sheet: { w: 1250.5, l: 2500, ov: 100.4 },
    },
    n = M.intData(d);
  ok(
    n === 8 &&
      eq(d.prof, { segs: [71, 50], bends: bn([135], [1]), rot: 12.34 }) &&
      eq(d.item, { len: 107, t: 0.45, qty: 2 }) &&
      eq(d.order.items[0], {
        id: 'i',
        len: 417,
        qty: 2.5,
        t: 0.55,
        prof: { segs: ['12abc', 20], bends: bn([0], [1]) },
      }) &&
      eq(d.lib[0].segs, [10, 33]) &&
      eq(d.sheet, { w: 1251, l: 2500, ov: 100 }),
    'intData: мм и градусы целые; толщина, вид, количество и «12abc» не тронуты',
    [n, d]
  );
  ok(M.intData(d) === 0, 'intData: второй раз менять нечего');

  // габариты на профилях из практики: откос, отлив, конёк, крышка, пологая и почти вертикальная стороны, крупный и мелкий
  const PR = {
    откос: [
      [40, 120, 60],
      [110, 110],
      [1, -1],
    ],
    отлив: [
      [15, 180, 30, 12],
      [95, 135, 90],
      [1, -1, 1],
    ],
    конёк: [
      [20, 200, 200, 20],
      [135, 145, 135],
      [1, -1, 1],
    ],
    крышка: [
      [10, 25, 60, 300, 60, 25, 10],
      [170, 135, 93, 93, 135, 170],
      [1, 1, 1, 1, 1, 1],
    ],
    пологая: [
      [30, 500, 80, 20],
      [178, 92, 120],
      [1, 1, -1],
    ],
    вертикальная: [
      [50, 500, 40],
      [92, 90],
      [1, -1],
    ],
    крупный: [
      [100, 1200, 400, 60],
      [100, 160, 90],
      [1, -1, 1],
    ],
    мелкий: [
      [8, 12, 20, 9],
      [135, 120, 90],
      [1, -1, 1],
    ],
  };
  const st = {},
    bad = [];
  const run = (mode, name, p, i, T) => {
    const r = M.dimSolve(p, p.dims[i], T);
    if (!r) return;
    const q = M.dimApply(p, r, r),
      x = M.dimApply(p, r, r.x),
      off = M.dimOff(p, p.dims[i], T, r).map(o => o.d);
    const o = (st[mode] = st[mode] || { n: 0, e: 0 });
    o.n++;
    if ((r.j != null && !Number.isInteger(r.L)) || (r.k >= 0 && !Number.isInteger(r.A)))
      bad.push(['не целое', name, r]);
    p.dims.forEach((d, k) => {
      const want = k === i ? T : mode === 'пара' ? M.dimVal(p, d) : M.dimVal(x, d),
        e = Math.abs(M.dimVal(q, d) - want);
      o.e = Math.max(o.e, e);
      // отличие больше 1 мм — обязательно в сообщении
      if (e > 1.01 && !off.includes(d)) bad.push(['молча', mode, name, i, T, e]);
    });
  };
  for (const [name, [segs, a, dd]] of Object.entries(PR)) {
    const p0 = { segs, bends: bn(a, dd), paint: 1, rot: 0 },
      N = segs.length;
    for (let a1 = 0; a1 < N; a1++)
      for (let b1 = a1 + 1; b1 <= N; b1++)
        for (const ax of ['h', 'v', 'd']) {
          const v = M.dimVal(p0, { a: a1, b: b1, ax });
          for (const dT of [-50, -7, -1, 1, 7, 50]) {
            const T = Math.round(v) + dT;
            if (v < 2 || T < 1) continue;
            const all = { a: 0, b: N, ax: 'd' };
            for (let s = a1; s < b1; s++) run('сторона', name, { ...p0, dims: [{ a: a1, b: b1, ax, s }, all] }, 0, T);
            for (let k = a1; k < b1 - 1; k++) run('угол', name, { ...p0, dims: [{ a: a1, b: b1, ax, k }, all] }, 0, T);
            if (ax !== 'd') {
              const dims = ['h', 'v'].map(x => ({ a: a1, b: b1, ax: x }));
              run('пара', name, { ...p0, dims }, ax === 'h' ? 0 : 1, T);
            }
          }
        }
  }
  ok(!bad.length, 'габариты: стороны и углы целые; отличие больше 1 мм всегда в сообщении', bad.slice(0, 3));
  ok(
    st['сторона'].n > 2000 && st['сторона'].e <= 0.5 + 1e-6,
    'габариты, меняется сторона: отличие не больше 0,5 мм',
    st
  );
  // 0,5° на стороне 1200 мм — до 10 мм: свойство целых градусов, поэтому и сообщение
  ok(
    st['угол'].n > 1000 && st['угол'].e < 15 && st['пара'].n > 700 && st['пара'].e < 10,
    'габариты, угол и пара ↔+↕: без скачков',
    st
  );
  // почти вертикальная 50×500, ↔ 67 → 47: до решения 53 сторона 500 молча становилась 30,2 (ложное решение), ↕ 500 → 30
  const pv = {
      segs: [50, 500, 40],
      bends: bn([92, 90], [1, -1]),
      paint: 1,
      rot: 0,
      dims: ['h', 'v'].map(ax => ({ a: 0, b: 2, ax })),
    },
    rv = M.dimSolve(pv, pv.dims[0], 47),
    qv = M.dimApply(pv, rv, rv);
  ok(
    eq(
      pv.dims.map(d => M.dimShown(qv, d)),
      [47, 500]
    ) &&
      rv.L === 509 &&
      rv.A === 79,
    'пара у почти вертикальной стороны: ↔ 47 при ↕ 500',
    rv
  );
  // у 10×500 угол 88,85° → целые: ↕ держится, а не уходит на десятки мм
  const pw = {
      segs: [10, 500],
      bends: bn([90], [1]),
      paint: 1,
      rot: 0,
      dims: ['h', 'v'].map(ax => ({ a: 0, b: 2, ax })),
    },
    rw = M.dimSolve(pw, pw.dims[0], 20),
    qw = M.dimApply(pw, rw, rw);
  ok(
    rw.L === 500 && near(M.dimVal(qw, pw.dims[1]), 500, 1) && near(M.dimVal(qw, pw.dims[0]), 20, 2),
    'пара 10×500: ↕ 500 держится',
    rw
  );
}

section('набросок пальцем');
const L = [];
for (let i = 0; i <= 50; i++) L.push([i * 4, 0]);
for (let i = 1; i <= 50; i++) L.push([200, i * 4]);
const sk = M.sketchRecognize(L);
ok(
  sk && eq(sk.segs, [100, 100]) && eq(sk.bends, [{ a: 90, d: -1 }]) && sk.rot === 0,
  'Г-линия → 2 стороны по 100, угол 90°',
  sk && [sk.segs, sk.bends, sk.rot]
);
ok(
  M.sketchRecognize([
    [0, 0],
    [5, 5],
  ]) === null,
  'слишком мелкий набросок → null'
);

section('хранение и старые данные');
ok(M.DATA_V === 2 && M.KEY === 'pellitilaus.v1', 'формат v2, ключ pellitilaus.v1');
S.sheet = { w: 1250, l: 2500 };
M.apply({
  v: 1,
  coil: 1000,
  lang: 'ru',
  order: { head: { site: 'A' }, items: [{ prof: P('angle'), len: 1000, qty: 2 }] },
});
ok(
  S.sheet.w === 1000 &&
    S.lang === 'ru' &&
    S.order.id &&
    S.order.createdAt &&
    S.order.items[0].id &&
    S.order.items[0].createdAt,
  'миграция v1: coil → ширина листа, id и createdAt',
  S.sheet
);
const keep = {
  id: 'o1',
  createdAt: '2026-01-01T00:00:00Z',
  head: {},
  items: [{ id: 'i1', createdAt: '2026-01-02T00:00:00Z', prof: P('z'), len: 1, qty: 1 }],
};
M.apply({ v: 2, order: keep, sheet: { w: 1500, l: 3000 } });
ok(
  S.order.id === 'o1' &&
    S.order.items[0].id === 'i1' &&
    S.order.items[0].createdAt === '2026-01-02T00:00:00Z' &&
    S.sheet.l === 3000,
  'v2: id и createdAt сохраняются'
);
const before = JSON.stringify(S.order);
M.apply({ v: 99, order: { items: [] } });
M.apply(null);
ok(JSON.stringify(S.order) === before, 'неизвестная версия и пустые данные не трогают заказ');
ok(M.dataObj().v === 2 && 'order' in M.dataObj() && 'lib' in M.dataObj(), 'dataObj: v 2, заказ и шаблоны');
const sp = M.sanitizeProf({
  segs: [-5, '20', 'x'],
  bends: [{ a: 300, d: -3 }, null],
  paint: 0,
  rot: 400,
  id: 'p',
  dims: [
    { a: 0, b: 3, ax: 'v' },
    { a: 0, b: 7 },
  ],
});
ok(
  eq(sp, {
    key: '',
    name: '',
    segs: [0, 20, 0],
    bends: [
      { a: 180, d: -1 },
      { a: 90, d: 1 },
    ],
    paint: 1,
    rot: 40,
    dims: [{ a: 0, b: 3, ax: 'v' }],
    id: 'p',
  }),
  'sanitizeProf: мусор приводится к допустимому',
  sp
);
ok(M.sanitizeProf({ segs: [] }) === null && M.sanitizeItem({}) === null, 'пустой профиль или позиция → null');
const si = M.sanitizeItem({
  prof: P('angle'),
  len: '1200',
  qty: 0,
  color: 'RR 23',
  t: 'x',
  note: 'n'.repeat(300),
  id: 'i',
  createdAt: 'c',
});
ok(
  si.len === 1200 && si.qty === 1 && si.t === 0.5 && si.note.length === 200 && si.id === 'i' && si.createdAt === 'c',
  'sanitizeItem: длина, мин. 1 шт, толщина по умолчанию, обрезка',
  si
);

section('группы деталей');
{
  const pa = P('angle'),
    pb = P('z');
  S.order = {
    id: 'g0',
    createdAt: 'c',
    head: {},
    groups: [
      { id: 'gB', name: 'Ovet B', code: 'B', kind: 'open' },
      { id: 'gK', name: 'Kulmat', code: '', kind: 'plain' },
    ],
    items: [
      { id: 'x1', prof: pb, len: 2000, qty: 1 },
      { id: 'x2', prof: pa, len: 980, qty: 1, g: 'gB', o: 12, side: 'Y' },
      { id: 'x3', prof: pa, len: 2100, qty: 1, g: 'gB', o: 12, side: 'V' },
      { id: 'x4', prof: pb, len: 2500, qty: 1, g: 'gK', o: 2 },
      { id: 'x5', prof: pa, len: 2100, qty: 1, g: 'gB', o: 3, side: 'O' },
      { id: 'x6', prof: pa, len: 1, qty: 1, g: 'нет такой', o: 1 },
    ],
  };
  const ord = M.orderedItems().map(e => e.it.id);
  ok(
    eq(ord, ['x5', 'x3', 'x2', 'x4', 'x1', 'x6']),
    'порядок: группы по порядку, проём, сторона V O Y A; без группы в конце',
    ord
  );
  const it = id => S.order.items.find(x => x.id === id);
  ok(
    M.itemLabel(it('x3')) === 'B12V' &&
      M.itemLabel(it('x4')) === 'Kulmat 2' &&
      M.itemLabel(it('x1')) === '' &&
      M.itemLabel(it('x6')) === '',
    'метки: B12V, Kulmat 2; без группы и с потерянной группой — пусто'
  );
  ok(M.grpNext('gB') === 13 && M.grpNext('gK') === 3 && M.grpNext('пусто') === 1, 'следующий номер проёма / детали');
  ok(M.sameProf(pa, JSON.parse(JSON.stringify(pa))) && !M.sameProf(pa, pb), 'одинаковая форма — точное сравнение');
  const pa2 = JSON.parse(JSON.stringify(pa));
  pa2.segs = pa2.segs.map(String);
  ok(M.sameProf(pa, pa2), 'одинаковая форма: число и строка «50» — одно и то же');
  ok(M.sameAs(pa, 'x5') === 'B12Y', 'подсказка «такой профиль уже есть»: первая метка в заказе', M.sameAs(pa, 'x5'));
  const sg = M.sanitizeGroups([
    { id: 'a', name: 'n'.repeat(80), code: ' A 1 2 3', kind: 'open' },
    { id: 'a' },
    null,
    { id: 5 },
    { id: 'b', kind: 'x' },
  ]);
  ok(
    sg.length === 2 &&
      sg[0].name.length === 60 &&
      sg[0].code === 'A12' &&
      sg[0].kind === 'open' &&
      sg[1].kind === 'plain' &&
      sg[1].createdAt,
    'sanitizeGroups: дубли и мусор убраны, код ≤ 3 без пробелов',
    sg
  );
  const si2 = M.sanitizeItem({ prof: pa, len: 1, qty: 1, g: 'gB', o: '7', side: 'O' }),
    si3 = M.sanitizeItem({ prof: pa, len: 1, qty: 1, g: '', o: 3, side: 'Q' });
  ok(
    si2.g === 'gB' && si2.o === 7 && si2.side === 'O' && !('g' in si3) && !('o' in si3) && !('side' in si3),
    'sanitizeItem: группа, проём и сторона сохраняются'
  );
  M.apply({ v: 2, order: JSON.parse(JSON.stringify(S.order)) });
  ok(
    S.order.groups.length === 2 && it('x3').side === 'V' && it('x3').o === 12,
    'apply: группы и метки переживают сохранение (без смены DATA_V)'
  );
  M.apply({
    v: 2,
    order: { id: 'old', createdAt: 'c', head: {}, items: [{ id: 'q', createdAt: 'c', prof: pa, len: 1, qty: 1 }] },
  });
  ok(
    !S.order.groups && M.orderedItems().length === 1 && M.itemLabel(S.order.items[0]) === '',
    'старый заказ без групп открывается как раньше'
  );
}

section('стык длинной детали в группе');
S.order = {
  id: 'j',
  createdAt: 'c',
  head: {},
  groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }],
  items: [{ id: 'j1', prof: P('angle'), len: 3400, qty: 1, g: 'g', o: 12, side: 'V' }],
};
ok(M.partLabels(S.order.items[0], 2) === 'A12V/1, A12V/2', 'метки частей A12V/1, A12V/2');
S.order.items.push({ id: 'j2', prof: P('angle'), len: 600, qty: 1, g: 'g', o: 12, side: 'V' });
ok(
  M.itemLabel(S.order.items[0]) === 'A12V/1' && M.itemLabel(S.order.items[1]) === 'A12V/2',
  'одна сторона двумя деталями: A12V/1, A12V/2'
);
ok(M.partLabels(S.order.items[0], 2) === 'A12V/1.1, A12V/1.2', 'часть стороны, ещё и поделённая: A12V/1.1, A12V/1.2');
ok(
  M.sheetOf({ w: 1250, l: 2500, ov: 150 }).ov === 150 &&
    !('ov' in M.sheetOf({ w: 1250, l: 2500 })) &&
    !('ov' in M.sheetOf({ w: 1, l: 1, ov: -5 })),
  'sheetOf: нахлёст сохраняется, мусор — нет'
);
M.apply({ v: 2, sheet: { w: 1250, l: 2500, ov: 250 } });
ok(S.sheet.ov === 250, 'apply: нахлёст из сохранённого');
S.sheet = { w: 1250, l: 2500 };

section('лист заказа по формам');
{
  const a = P('angle'),
    z = P('z');
  S.order = {
    id: 's',
    createdAt: 'c',
    head: {},
    groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }],
    items: [
      { id: 's1', prof: a, len: 2100, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'V' },
      { id: 's2', prof: z, len: 980, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'Y' },
      {
        id: 's3',
        prof: JSON.parse(JSON.stringify(a)),
        len: 2080,
        qty: 1,
        color: 'ral 9010 ',
        t: 0.5,
        g: 'g',
        o: 2,
        side: 'V',
      },
      { id: 's4', prof: a, len: 2100, qty: 1, color: 'RAL 9006', t: 0.5, g: 'g', o: 2, side: 'O' },
      { id: 's5', prof: a, len: 2500, qty: 3, color: 'RAL 9010', t: 0.5 },
    ],
  };
  const sl = M.shapeList();
  ok(
    sl.length === 3 &&
      eq(
        sl[0].items.map(e => e.ref),
        ['A1V', 'A2V', '#5']
      ) &&
      eq(
        sl[1].items.map(e => e.ref),
        ['A1Y']
      ) &&
      eq(
        sl[2].items.map(e => e.ref),
        ['A2O']
      ),
    'одинаковые сечение + цвет + толщина — одна форма; другой цвет — своя форма; без метки — #№',
    sl.map(s => s.items.map(e => e.ref))
  );
  ok(
    M.shapeSheets(sl[0]) === Math.ceil(2 / 12 + 3 / 12 - 1e-9) && M.totals().sheets === 2,
    'листы по форме: доли складываются; итог — раскрой (RAL 9010 и 9006 — 2 листа)',
    M.totals()
  );
}

section('материал');
{
  ok(
    M.matKey('Maalattu teräs') === 'paint' &&
      M.matKey(' алюминий ') === 'alu' &&
      M.matKey('Galvanised steel') === 'galv' &&
      M.matKey('Corten') === 'Corten' &&
      M.matKey('') === '',
    'материал: название на любом языке → ключ, своё — текстом'
  );
  ok(
    M.matName('aluChk', 'fi') === 'Alumiini kyynellevy' &&
      M.matName('Corten', 'ru') === 'Corten' &&
      M.matName('', 'fi') === '',
    'материал: название на языке листа'
  );
  ok(
    ['ru', 'en', 'fi'].every(l => Object.keys(M.MATS).every(k => M.MATS[k][l])),
    'материалы на трёх языках'
  );
  const si = M.sanitizeItem({ prof: P('angle'), len: 1000, qty: 1, mat: 'Alumiini' }),
    s0 = M.sanitizeItem({ prof: P('angle'), len: 1000, qty: 1 });
  ok(si.mat === 'alu' && !('mat' in s0), 'sanitizeItem: материал ключом, старые позиции без материала');
  ok(
    near(M.itemCalc({ prof: P('angle'), len: 1000, qty: 1, t: 1, mat: 'alu' }).kg, 0.1 * 1 * 2.7),
    'вес алюминия — по его плотности'
  );
}
section('раскрой листа');
{
  // проверка схемы: детали внутри листа и не налезают друг на друга
  const sane = ns =>
    ns.sheets.every(sh => {
      const r = [];
      sh.strips.forEach(st => st.pcs.forEach(p => r.push([p.x, st.y, p.x + p.len, st.y + p.h])));
      return (
        r.every(a => a[0] >= -1e-6 && a[1] >= -1e-6 && a[2] <= sh.SL + 1e-6 && a[3] <= sh.SS + 1e-6) &&
        r.every((a, i) =>
          r.every(
            (b, j) => i >= j || a[2] <= b[0] + 1e-6 || b[2] <= a[0] + 1e-6 || a[3] <= b[1] + 1e-6 || b[3] <= a[1] + 1e-6
          )
        )
      );
    });
  const cnt = ns => ns.sheets.reduce((a, sh) => a + sh.strips.reduce((b, st) => b + st.pcs.length, 0), 0);
  S.sheet = { w: 1250, l: 2500 };
  S.order = { items: [{ id: 'n1', prof: P('angle'), len: 2500, qty: 12, color: 'RAL 9002', t: 0.5 }] };
  let ns = M.nestOrder();
  ok(
    ns.sheets.length === 1 && cnt(ns) === 12 && near(ns.waste, 4) && sane(ns),
    '12 уголков 100×2500 — один лист, отход 4 %',
    ns.waste
  );
  S.order = { items: [{ id: 'n1', prof: P('angle'), len: 2500, qty: 13, color: 'RAL 9002', t: 0.5 }] };
  ok(M.nestOrder().sheets.length === 2, '13 уголков — 2 листа');
  // разные материалы / цвета / толщины не смешиваются на одном листе
  S.order = {
    items: [
      { id: 'a', prof: P('angle'), len: 1000, qty: 1, color: 'RAL 9002', t: 0.5, mat: 'paint' },
      { id: 'b', prof: P('angle'), len: 1000, qty: 1, color: 'RAL 9002', t: 0.5, mat: 'alu' },
      { id: 'c', prof: P('angle'), len: 1000, qty: 1, color: 'RAL 9006', t: 0.5, mat: 'paint' },
      { id: 'd', prof: P('angle'), len: 1000, qty: 1, color: 'ral 9002 ', t: 0.5, mat: 'paint' },
    ],
  };
  ns = M.nestOrder();
  ok(
    ns.sheets.length === 3 &&
      ns.sheets.every(
        sh =>
          new Set(sh.strips.flatMap(st => st.pcs.map(p => JSON.stringify([p.it.mat, p.it.color.trim().toUpperCase()]))))
            .size === 1
      ),
    'материал и цвет — отдельные листы (регистр и пробелы в цвете не важны)',
    ns.sheets.length
  );
  // длинная деталь — части со своими метками, обрезки идут на другие позиции
  S.order = {
    groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }],
    items: [
      { id: 'p1', prof: P('angle'), len: 3400, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'V' },
      { id: 'p2', prof: P('angle'), len: 600, qty: 1, color: 'RAL 9010', t: 0.5, g: 'g', o: 1, side: 'Y' },
    ],
  };
  ns = M.nestOrder();
  const lbs = ns.sheets.flatMap(sh => sh.strips.flatMap(st => st.pcs.map(p => p.lb))).sort();
  ok(
    ns.sheets.length === 1 && eq(lbs, ['A1V/1', 'A1V/2', 'A1Y']) && sane(ns) && eq([...ns.st[0].nos], [1]),
    'части стыка A1V/1, A1V/2 и A1Y на одном листе',
    lbs
  );
  // 40 дверей × 3 наличника: всё разложено, листов не меньше площади и заметно меньше, чем по позициям
  const it40 = [];
  for (let d = 1; d <= 40; d++)
    for (const [side, len] of [
      ['V', 2100 + (d % 3) * 10],
      ['O', 2100],
      ['Y', 980 + (d % 4) * 20],
    ])
      it40.push({
        id: 'd' + d + side,
        prof: P(side === 'Y' ? 'z' : 'angle'),
        len,
        qty: 1,
        color: 'RR20',
        t: 0.5,
        g: 'g',
        o: d,
        side,
      });
  S.order = { groups: [{ id: 'g', name: 'Ovet', code: 'A', kind: 'open' }], items: it40 };
  ns = M.nestOrder();
  const need = Math.ceil(ns.used / (1250 * 2500));
  ok(
    cnt(ns) === 120 && sane(ns) && ns.sheets.length >= need && ns.sheets.length <= need + 1,
    '40 дверей: 120 деталей, листов ≈ по площади',
    [ns.sheets.length, need, Math.round(ns.waste)]
  );
  // поворот: детали 1200 × 600 (короче ширины листа) — полосы поперёк, если так выгоднее
  const wide = { segs: [600], bends: [], paint: 1, rot: 0 };
  S.order = { items: [{ id: 'w', prof: wide, len: 1200, qty: 4, color: '', t: 0.5 }] };
  ns = M.nestOrder();
  ok(
    ns.sheets.length === 1 && cnt(ns) === 4 && sane(ns),
    '4 детали 600×1200 — один лист (2 × 2)',
    ns.sheets.map(s => s.dir)
  );
  ok(
    M.nestPack([{ b: 1300, l: 1300, lb: 'x' }], 2500, 1250) === null,
    'деталь не влезает ни так, ни повёрнутой → null'
  );
  S.order = { items: [{ id: 'e', prof: P('angle'), len: '', qty: 1 }] };
  ok(M.nestOrder().sheets.length === 0 && M.totals().unknown, 'без длины — не раскладывается, итог «≥»');
}

section('раскрой: полнота (решение 46, блок 1)');
{
  /* Регрессия шага 5 (2.1.6): невлезающая деталь не убирает группу, лимит 5000 — только по подходящим,
     у каждой физической детали одна судьба, итог позиции, дробное количество. До исправления — XFAIL. */
  const BUG = 'раскрой неполный молча (решение 46, блок 1)';
  const placed = ns => ns.sheets.reduce((a, sh) => a + sh.strips.reduce((b, st) => b + st.pcs.length, 0), 0);
  const rec = (ns, id) => (ns.st && ns.st.find(r => r && r.it.id === id)) || null;
  const small = { segs: [100], bends: [], paint: 1, rot: 0 }, // деталь 100 × 100 — 300 на листе 1250 × 2500
    wide = { segs: [1300], bends: [], paint: 1, rot: 0 }; // развёртка 1300 — длина 2000 не помещается ни так, ни повёрнутой
  const I = (id, prof, len, qty, x = {}) => ({ id, prof, len, qty, color: 'RAL 9002', t: 0.5, ...x });
  S.sheet = { w: 1250, l: 2500 };

  // критерий 4: невлезающая позиция не убирает другие детали группы
  S.order = { items: [I('a', P('angle'), 2500, 5), I('w', wide, 2000, 1)] };
  let ns = M.nestOrder();
  const rw = rec(ns, 'w');
  ok(
    placed(ns) === 5 && ns.sheets.length === 1 && !!rw && rw.why === 'noFit' && rw.total === 1 && rw.placed === 0,
    'критерий 4: невлезающая деталь исключена одна, 5 уголков той же группы разложены',
    [placed(ns), ns.sheets.length, rw]
  );
  ok(M.totals().unknown === true, 'критерий 4: итог листов с «≥»');

  // критерий 5: ровно 5000 подходящих — без предупреждения; 5001 — «≥»; неподходящие в лимит не идут
  const fill = n => Array.from({ length: 10 }, (_, k) => I('s' + k, small, 100, k < 9 ? 500 : n - 4500));
  S.order = { items: fill(5000) };
  ns = M.nestOrder();
  ok(placed(ns) === 5000 && !M.totals().unknown, 'критерий 5: ровно 5000 деталей — все разложены, без «≥»', placed(ns));
  ok(!ns.excl || ns.excl.length === 0, 'критерий 5: 5000 — исключённых нет');
  S.order = { items: fill(5001) };
  ns = M.nestOrder();
  const r9 = rec(ns, 's9');
  ok(
    placed(ns) === 5000 &&
      M.totals().unknown === true &&
      !!r9 &&
      r9.why === 'limit' &&
      r9.total === 501 &&
      r9.placed === 500 &&
      ns.excl.length === 1,
    'критерий 5: 5001 — одна деталь сверх лимита, «≥»',
    [placed(ns), M.totals().unknown, r9]
  );
  S.order = { items: [I('w', wide, 2000, 10), ...fill(5000)] };
  ns = M.nestOrder();
  ok(
    placed(ns) === 5000 && ns.excl && ns.excl.length === 1 && ns.excl[0].why === 'noFit' && ns.excl[0].total === 10,
    'критерий 5: 10 невлезающих впереди не расходуют лимит — 5000 подходящих разложены',
    placed(ns)
  );

  /* критерии 6, 8, 27: лимит и неподходящие детали одновременно; 2,5 × 2 части при частичном превышении лимита.
     Порядок заказа: группа F (простая), затем проёмы A, затем без группы. F 1 — 4996 деталей, A1V — 2,5 → 3 × 2 части:
     в лимит входят 4: A1V/1 ×3, A1V/2 ×1; не входят 2: A1V/2 ×2. */
  S.order = {
    groups: [
      { id: 'gf', name: 'Filler', code: 'F', kind: 'plain' },
      { id: 'ga', name: 'Ovet', code: 'A', kind: 'open' },
    ],
    items: [
      I('f', small, 100, 4996, { g: 'gf', o: 1 }),
      I('v', P('angle'), 2400, 2.5, { g: 'ga', o: 1, side: 'V', parts: 2 }),
      I('nl', P('angle'), '', 3),
      I('ns', P('angle'), 40000, 2),
      I('nb', { segs: [0], bends: [], paint: 1, rot: 0 }, 1000, 1),
      I('q0', P('angle'), 1000, 0.4),
      I('nf', wide, 2000, 2),
    ],
  };
  ns = M.nestOrder();
  const why = {};
  let tot = 0,
    inn = 0,
    one = true;
  for (const r of ns.st || []) {
    tot += r.total;
    inn += r.placed;
    if (r.placed < r.total || r.why) {
      why[r.why] = (why[r.why] || 0) + (r.total - r.placed);
      one = one && typeof r.why === 'string' && r.why !== '';
    }
  }
  ok(
    !!ns.st &&
      tot === 4996 + 6 + 3 + 2 + 1 + 0 + 2 &&
      inn === placed(ns) &&
      inn === 5000 &&
      ns.pcs === tot &&
      ns.placed === inn &&
      one &&
      eq(why, { limit: 2, noLen: 3, noSplit: 2, noBlank: 1, qty0: 0, noFit: 2 }),
    'критерий 6: разложено + исключено по причинам = все детали, у детали одна причина',
    [tot, inn, placed(ns), why]
  );
  const rv = rec(ns, 'v');
  ok(
    !!rv &&
      rv.q === 2.5 &&
      rv.qr === 3 &&
      rv.n === 2 &&
      rv.total === 6 &&
      rv.placed === 4 &&
      rv.why === 'limit' &&
      eq(rv.pin, [3, 1]) &&
      rv.lb === 'A1V',
    'критерий 27: 2,5 → 3 × 2 части, вошли A1V/1 ×3 и A1V/2 ×1',
    rv
  );
  const rq = rec(ns, 'q0');
  ok(!!rq && rq.why === 'qty0' && rq.total === 0, 'критерий 8: 0,4 → 0 деталей — исключение «меньше 0,5»', rq);
  ok(
    ns.excl &&
      eq(
        ns.excl.map(r => r.it.id),
        ['v', 'nl', 'ns', 'nb', 'q0', 'nf']
      ),
    'перечень исключённых — по позициям, в порядке заказа',
    ns.excl && ns.excl.map(r => r.it.id)
  );
  const pt = typeof M.cutPartsText === 'function' && rv ? M.cutPartsText(rv, 'fi') : '';
  ok(
    pt === 'mukana 4: A1V/1 ×3, A1V/2 ×1; ei mukana 2: A1V/2 ×2',
    'критерий 27: вошедшие и исключённые части по номерам',
    pt
  );
  const ex = typeof M.exclLines === 'function' ? M.exclLines(ns, 'fi') : [];
  ok(
    ex.length === 6 &&
      /^A1V\b.*2,5 kpl \(pyör\. 3\).*mukana 4: A1V\/1 ×3, A1V\/2 ×1; ei mukana 2: A1V\/2 ×2 — yli rajan 5000$/.test(
        ex[0]
      ) &&
      ex.some(l => /0,4 kpl.*määrä alle 0,5$/.test(l)) &&
      ex.some(l => / 2 kpl — ei mahdu levylle$/.test(l)),
    'перечень исключённых: метка, размеры, количество как сохранено, причина',
    ex
  );
  // перечень на трёх языках: у каждой причины свой текст, без «undefined»
  for (const l of ['fi', 'en', 'ru']) {
    const ls = M.exclLines(ns, l);
    ok(
      ls.length === 6 &&
        ls.every(x => !/undefined|NaN/.test(x)) &&
        new Set(ls.map(x => x.split(' — ').pop())).size === 6,
      'перечень исключённых ' + l + ': шесть причин, разные тексты',
      ls
    );
  }
  ok(M.qtyT(2.5, 'fi') === '2,5' && M.qtyT(3, 'en') === '3' && M.qtyT(0.4, 'ru') === '0,4', 'количество как сохранено');
  ok(
    M.qtyR(2.5, 'fi') === '2,5 kpl (pyör. 3)' &&
      M.qtyR(3, 'ru') === '3 шт' &&
      M.qtyR(0.4, 'en') === '0.4 pcs (rounded 0)' &&
      M.qtyR(5, 'fi', 6) === '5 kpl (pyör. 6)',
    'пометка округления; у суммы формы — сумма округлённых (2,5 + 2,5 → 6)'
  );
  // нельзя разделить: нахлёст ≥ половины листа — та же причина, что длина больше 30 м
  S.sheet = { w: 1250, l: 2500, ov: 1300 };
  S.order = { items: [I('o', P('angle'), 3000, 1), I('k', P('angle'), 2000, 1)] };
  ns = M.nestOrder();
  const ro = rec(ns, 'o');
  ok(
    !!ro && ro.why === 'noSplit' && placed(ns) === 1,
    'нахлёст ≥ половины листа — «нельзя разделить», остальное разложено',
    ro
  );
  // критерий 10: seed.json — листов и отход как в 2.1.5 (5 листов, 62,55… %)
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'dev/fixtures/seed.json'), 'utf8'));
  S.sheet = seed.sheet;
  S.order = seed.order;
  ns = M.nestOrder();
  ok(
    ns.sheets.length === 5 && near(ns.waste, 62.55232, 1e-6) && !M.totals().unknown,
    'критерий 10: seed.json — 5 листов, отход 62,55 % (как в 2.1.5)',
    [ns.sheets.length, ns.waste]
  );
  S.sheet = { w: 1250, l: 2500 };
}

section('раскрой: замечания аудита блока 1 (Codex)');
{
  const wide = { segs: [1300], bends: [], paint: 1, rot: 0 },
    clone = o => JSON.parse(JSON.stringify(o));
  const W = (id, len, x = {}) => ({
    id,
    prof: clone(wide),
    len,
    qty: 1,
    color: 'RAL 9002',
    t: 0.5,
    mat: 'paint',
    ...x,
  });
  S.sheet = { w: 1250, l: 2500 };
  // №1: две позиции с одинаковым id — у каждой свой итог (данные не меняются, id остаются как есть)
  S.order = { items: [W('x', 2000), W('x', 1000)] };
  let ns = M.nestOrder();
  ok(
    ns.pcs === 2 &&
      ns.placed === 1 &&
      ns.full === false &&
      M.totals().unknown === true &&
      ns.excl.length === 1 &&
      ns.excl[0].lb === '#1' &&
      ns.excl[0].why === 'noFit',
    '№1: одинаковый id, 2000 (не помещается) и 1000 — исключена первая, раскрой неполный',
    [ns.pcs, ns.placed, ns.full, ns.excl.map(r => r.lb + ':' + r.why)]
  );
  S.order = { items: [W('x', 1000), W('x', 2000)] };
  ns = M.nestOrder();
  ok(
    ns.pcs === 2 && ns.placed === 1 && ns.excl.length === 1 && ns.excl[0].lb === '#2' && ns.sheets.length === 1,
    '№1: обратный порядок — исключена только вторая, первая разложена',
    [ns.pcs, ns.placed, ns.excl.map(r => r.lb + ':' + r.why)]
  );
  S.order = { items: [W('x', 2000), W('x', 1000)] };
  ok(
    eq(
      S.order.items.map(i => i.id),
      ['x', 'x']
    ),
    '№1: id позиций не меняются'
  );
  // №2: заказ заменён новыми объектами с тем же содержимым (повторное «Открыть из PDF») — перечень по новым объектам
  S.order = { items: [W('a', 2000), W('b', 1000)] };
  const e1 = M.exclLines(M.nestOrder(), 'fi');
  S.order = { items: clone(S.order.items) };
  ns = M.nestOrder();
  const e2 = M.exclLines(ns, 'fi');
  ok(
    e1.length === 1 && eq(e1, e2) && /^#1 — muoto 1 · /.test(e2[0]) && ns.excl[0].it === S.order.items[0],
    '№2: тот же заказ новыми объектами — «muoto 1», не «undefined»; итог ссылается на текущие позиции',
    [e1, e2]
  );
  // тот же массив, позиция заменена копией — кэш тоже не годится; те же объекты — годится
  const ns2 = M.nestOrder();
  S.order.items[1] = clone([S.order.items[1]])[0];
  const ns3 = M.nestOrder();
  ok(ns2 === ns && ns3 !== ns && ns3.st[1].it === S.order.items[1], '№2: кэш раскроя — по тем же объектам позиций');
  // №4: количество как сохранено, без округления до 3 знаков; раскрой — Math.round, как раньше
  const vals = [
    [0.4999, '0,4999', 0],
    [0.49999, '0,49999', 0],
    [0.5, '0,5', 1],
    [2.4999, '2,4999', 2],
    [2.5, '2,5', 3],
    [2.5001, '2,5001', 3],
    [0.49999999999999994, '0,49999999999999994', 0],
  ];
  ok(
    vals.every(([q, s]) => M.qtyT(q, 'fi') === s) && M.qtyT(2.4999, 'en') === '2.4999',
    '№4: дробное количество — как сохранено (0,4999, 2,4999, 2,5001)',
    vals.map(([q]) => M.qtyT(q, 'fi'))
  );
  ok(
    M.qtyR(0.4999, 'fi') === '0,4999 kpl (pyör. 0)' && M.qtyR(2.4999, 'ru') === '2,4999 шт (округл. 2)',
    '№4: пометка округления не противоречит значению',
    [M.qtyR(0.4999, 'fi'), M.qtyR(2.4999, 'ru')]
  );
  // суммы для показа — без хвоста сложения дробей; целые и большие — как раньше
  S.order = { items: [0.1, 0.2].map((q, k) => ({ ...W('s' + k, 1000, { qty: q }), prof: P('angle') })) };
  ok(
    M.totals().q === 0.3 &&
      M.qtyT(M.totals().q, 'fi') === '0,3' &&
      M.qtyT(1234, 'fi') === '1\u00a0234' &&
      M.qtyT(7, 'en') === '7',
    '№4: сумма 0,1 + 0,2 показана «0,3»; целые — как раньше',
    [M.totals().q, M.qtyT(1234, 'fi')]
  );
  S.order = { items: vals.map(([q], k) => ({ ...W('v' + k, 1000, { qty: q }), prof: P('angle') })) };
  ns = M.nestOrder();
  ok(
    eq(
      ns.excl.map(r => r.it.id),
      ['v0', 'v1', 'v6']
    ) && ns.placed === 0 + 0 + 1 + 2 + 3 + 3 + 0,
    '№4: в раскрой — Math.round, как раньше (0,4999 → 0, 0,5 → 1, 2,4999 → 2, 2,5001 → 3)',
    [ns.placed, ns.excl.map(r => r.it.id)]
  );
  S.sheet = { w: 1250, l: 2500 };
}

section('2.0.0: самая длинная сторона на месте при смене угла');
{
  const B = (a, d) => a.map((x, i) => ({ a: x, d: d[i] }));
  // порог 40 / 160 / 40, rot 45 — длинная сторона (160) идёт под 45° + поворот первого гиба
  const p = { segs: [40, 160, 40], bends: B([135, 135], [-1, -1]), paint: 1, rot: 45 };
  ok(M.longIdx(p) === 1 && near(M.dirOf(p, 1), 0), 'направление длинной стороны: 45 − 45 = 0°', M.dirOf(p, 1));
  M.keepLong(p, () => {
    p.bends[0].a = 90;
  });
  ok(
    near(M.dirOf(p, 1), 0) && near(p.rot, 90),
    'угол 135 → 90: длинная сторона та же, поворачивается короткая (rot 90)',
    p.rot
  );
  M.keepLong(p, () => {
    p.bends[1].a = 120;
  });
  ok(near(p.rot, 90), 'угол после длинной стороны: rot не меняется', p.rot);
  M.keepLong(p, () => {
    p.bends[0].d *= -1;
  });
  ok(
    near(((M.dirOf(p, 1) % 360) + 360) % 360, 0) && near(p.rot, 270),
    'направление гиба ↶/↷: длинная сторона та же',
    p.rot
  );
  const q = { segs: [100, 20], bends: B([90], [1]), paint: 1, rot: 10 };
  M.keepLong(q, () => {
    q.bends[0].a = 45;
  });
  ok(near(q.rot, 10), 'длинная сторона первая — rot как был', q.rot);
  const r = { segs: [50, 50], bends: B([90], [1]), paint: 1, rot: 0 };
  ok(M.longIdx(r) === 0, 'при равных — первая');
  M.keepLong(r, () => {
    r.segs[1] = 80;
  });
  ok(near(r.rot, 0), 'длина стороны вид не крутит', r.rot);
  // загиб в начале: при перевороте ⇅ основная часть не прыгает
  const h = { segs: [10, 100, 30], bends: B([0, 90], [1, 1]), paint: 1, rot: 180 };
  const d0 = M.dirOf(h, 1);
  M.keepLong(h, () => {
    h.bends[0].d *= -1;
  });
  ok(near((((M.dirOf(h, 1) - d0) % 360) + 360) % 360, 0), 'загиб ⇅: длинная сторона та же', h.rot);
}

section('2.0.0: чертёж на экране — выделение, тонкая окраска, заданный масштаб');
{
  const p = {
    segs: [50, 100, 50],
    bends: [
      { a: 90, d: 1 },
      { a: 90, d: 1 },
    ],
    paint: 1,
    rot: 0,
  };
  const o = {};
  const s1 = M.svgProfile(p, 300, 200, { ...M.scrSvg, hl: 1, out: o });
  ok(
    s1.includes('stroke:var(--sel);stroke-width:16') &&
      s1.includes('stroke:var(--sel);stroke-width:3') &&
      s1.includes('stroke-width:1.8;stroke-linecap'),
    'выделение синее (ореол + линия), окраска 1,8 px'
  );
  ok(o.S && o.S.length === 3 && o.V.length === 4, 'out: вершины и отрезки сторон на экране');
  const f = {},
    s2 = M.svgProfile(p, 300, 200, { ...M.pageSvg, fix: { k: 2, ox: 10, oy: 150 }, out: f });
  ok(
    near(f.V[0][0], 10) && near(f.V[0][1], 150) && near(f.V[1][0], 110) && near(f.V[2][1], -50),
    'fix: масштаб и начало заданы снаружи',
    f.V
  );
  const s3 = M.svgProfile(p, 300, 200, { ...M.pageSvg, hl: 1 });
  ok(
    s3.includes('stroke:var(--hv);stroke-width:12') && !s3.includes('--sel'),
    'без selc — прежний вид (лист заказа не меняется)'
  );
}

// пределы чисел (dev/SECURITY.md): огромные числа из PDF не подвешивают приложение
{
  const big = M.sanitizeItem({ prof: { segs: [1e9, 50], bends: [{ a: 90, d: 1 }] }, len: 1e15, qty: 1e9, t: 99 });
  ok(
    big.len === 30000 && big.qty === 999 && big.t === 5 && big.prof.segs[0] === 3000,
    'sanitizeItem: пределы длины, шт, толщины, стороны'
  );
  ok(M.sanitizeItem({ prof: P('angle'), len: 1000, qty: 1, t: 0 }).t === 0.5, 'толщина 0 → 0,5');
  ok(M.splitLen(40000) === null && M.splitLen(30000) !== null, 'splitLen: длиннее 30 м — не считается');
  const t0 = Date.now();
  M.itemCalc && M.itemCalc({ prof: P('angle'), len: 1e15, qty: 1 });
  ok(Date.now() - t0 < 200, 'itemCalc с огромной длиной не зависает');
}

// 2.1.4 (этап 1.1, шаг 2): защита от потери данных — формат хранилища, даты шаблонов, позиция в правке
section('2.1.4: storeCheck, isoDate, tplDates, editPos');
{
  const FX = path.join(ROOT, 'dev', 'fixtures'),
    fx = n => JSON.parse(fs.readFileSync(path.join(FX, n), 'utf8'));
  // постоянные образцы старых данных (v:1 и v:2, записанные 1.19.1) открываются без блокировки
  for (const n of ['seed.json', 'storage-v2-1.19.1.json', 'storage-v1.json'])
    ok(M.storeCheck(fx(n)) === '', 'storeCheck: образец открывается — ' + n);
  const P2 = { segs: [50, 50], bends: [{ a: 90, d: 1 }] };
  const base = () => ({ v: 2, order: { head: {}, items: [{ prof: { ...P2 }, len: 1000 }] } });
  ok(M.storeCheck({ v: 2 }) === '', 'storeCheck: без необязательных полей — можно');
  ok(M.storeCheck(base()) === '', 'storeCheck: заказ без групп, id, дат, материала — можно');
  ok(
    M.storeCheck({ v: 3 }) === 'newer' && M.storeCheck({ v: 99, x: 1 }) === 'newer',
    'storeCheck: v новее DATA_V → newer'
  );
  const bad = [
    null,
    [],
    'x',
    5,
    {},
    { v: '2' },
    { v: 0 },
    { v: 2.5 },
    { v: -1 },
    { v: 2, order: 'x' },
    { v: 2, order: { items: [] } },
    { v: 2, order: { head: {}, items: {} } },
    { v: 2, order: { head: {}, items: [null] } },
    { v: 2, order: { head: {}, items: [{ len: 1 }] } },
    { v: 2, order: { head: {}, items: [{ prof: { segs: [], bends: [] } }] } },
    { v: 2, order: { head: {}, items: [{ prof: { segs: [50] } }] } },
    { v: 2, order: { head: {}, items: [{ prof: { segs: [50, 50], bends: [null] } }] } },
    { v: 2, order: { head: {}, items: [], groups: [null] } },
    { v: 2, lib: [null] },
    { v: 2, lib: {} },
    { v: 2, prof: { segs: 'x' } },
    { v: 2, item: [] },
    { v: 2, price: 'x' },
  ];
  bad.forEach((d, i) => ok(M.storeCheck(d) === 'bad', 'storeCheck: повреждено → bad #' + i, d));
  // одна плохая позиция среди хороших — плохо всё (без молчаливого удаления)
  const mix = base();
  mix.order.items.push(null);
  ok(M.storeCheck(mix) === 'bad', 'storeCheck: частично повреждённое — bad целиком');

  ok(
    M.isoDate('2026-01-02T03:04:05.000Z') === '2026-01-02T03:04:05.000Z' && M.isoDate('2026-01-02T03:04+02:00') !== '',
    'isoDate: ISO с поясом — как есть'
  );
  for (const v of [
    '',
    'eilen',
    '2026-01-02',
    '2026-13-45T99:99:99Z',
    12345,
    null,
    undefined,
    {},
    '2026-01-02T03:04:05.000Z'.padEnd(41, 'Z'),
  ])
    ok(M.isoDate(v) === '', 'isoDate: не дата → пусто', v);

  const C = '2025-01-01T00:00:00.000Z',
    U = '2025-02-02T00:00:00.000Z',
    old = { id: 'o', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z' };
  const t0 = new Date().toISOString();
  let p = M.tplDates({ id: 'n' }, { createdAt: C, updatedAt: U }, null);
  ok(p.id === 'n' && p.createdAt === C && p.updatedAt === U, 'tplDates: id и даты из файла', p);
  p = M.tplDates({ id: 'n' }, { createdAt: C }, null);
  ok(p.createdAt === C && p.updatedAt === C, 'tplDates: нет updatedAt — createdAt', p);
  p = M.tplDates({ id: 'n' }, { createdAt: 'eilen', updatedAt: 5 }, null);
  ok(p.createdAt >= t0 && p.updatedAt === p.createdAt, 'tplDates: неверные даты — время импорта', p);
  p = M.tplDates({}, {}, old);
  ok(
    p.id === 'o' && p.createdAt === old.createdAt && p.updatedAt >= t0,
    'tplDates: замена файлом без id и дат — id и createdAt прежнего',
    p
  );
  p = M.tplDates({ id: 'f' }, { createdAt: C, updatedAt: U }, old);
  ok(p.id === 'f' && p.createdAt === C && p.updatedAt === U, 'tplDates: замена файлом с id и датами — всё из файла', p);
  p = M.tplDates({ id: 'f' }, {}, old);
  ok(p.id === 'f' && p.createdAt >= t0, 'tplDates: другой id без дат — createdAt не берётся у чужого шаблона', p);

  const keep = { o: S.order, e: S.editId };
  S.order = { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  S.editId = 'b';
  ok(M.editPos() === 1, 'editPos: по id');
  S.order.items.unshift({ id: 'z' });
  ok(M.editPos() === 2, 'editPos: копия перед — номер сдвинулся, id тот же');
  S.editId = 'q';
  ok(M.editPos() === -1, 'editPos: нет такой позиции → −1');
  S.order.items.push({ id: 'a' });
  S.editId = 'a';
  ok(M.editPos() === -1, 'editPos: id повторяется → −1 (ничего не перезаписывать)');
  S.editId = null;
  ok(M.editPos() === -1, 'editPos: не в правке → −1');
  S.order = keep.o;
  S.editId = keep.e;
}

// замечания аудита шага 2: календарные даты, order.sample, группы при загрузке своих данных
section('2.1.4: аудит — isoDate по календарю, order.sample, группы без потерь');
{
  for (const v of [
    '2026-02-31T12:00:00Z',
    '2025-02-29T00:00:00Z',
    '2026-04-31T00:00:00Z',
    '2026-00-10T00:00:00Z',
    '2026-01-10T24:00:00Z',
    '2026-01-10T23:60:00Z',
    '2026-01-10T23:59:60Z',
    '2026-01-10T10:00:00+24:00',
    '2026-01-10T10:00:00+05:60',
  ])
    ok(M.isoDate(v) === '', 'isoDate: невозможная дата или время → пусто', v);
  for (const v of [
    '2024-02-29T12:00:00Z',
    '2000-02-29T00:00:00.000Z',
    '2026-12-31T23:59:59.999Z',
    '2026-06-15T08:30:00+03:00',
    '2026-06-15T08:30-05:30',
    new Date(Date.UTC(2026, 1, 28, 23, 59, 59, 999)).toISOString(),
    new Date().toISOString(),
  ])
    ok(M.isoDate(v) === v, 'isoDate: корректная дата — как есть', v);
  ok(
    M.isoDate('1900-02-29T00:00:00Z') === '' && M.isoDate('2100-02-28T00:00:00Z') !== '',
    'isoDate: 1900 и 2100 не високосные'
  );

  const o = (extra, groups) => ({ v: 2, order: { head: {}, items: [], ...(groups ? { groups } : {}), ...extra } });
  for (const v of [true, false]) ok(M.storeCheck(o({ sample: v })) === '', 'storeCheck: sample — boolean', v);
  ok(M.storeCheck(o({})) === '', 'storeCheck: без sample');
  for (const v of ['false', 'true', 0, 1, null, {}, []])
    ok(M.storeCheck(o({ sample: v })) === 'bad', 'storeCheck: sample не boolean → bad', v);
  const g = i => ({ id: 'g' + i, createdAt: 'c', name: 'G' + i, code: '', kind: 'plain' });
  ok(M.storeCheck(o({}, [g(1), g(2)])) === '', 'storeCheck: группы с разными id');
  ok(M.storeCheck(o({}, [g(1), { name: 'без id' }])) === 'bad', 'storeCheck: группа без id → bad');
  ok(
    M.storeCheck(o({}, [g(1), { ...g(2), id: '' }])) === 'bad' &&
      M.storeCheck(o({}, [g(1), { ...g(2), id: 5 }])) === 'bad',
    'storeCheck: id группы пустой или не строка → bad'
  );
  ok(M.storeCheck(o({}, [g(1), g(1)])) === 'bad', 'storeCheck: повторяющийся id группы → bad');
  const many = Array.from({ length: 201 }, (_, i) => g(i));
  ok(M.storeCheck(o({}, many)) === '', 'storeCheck: 201 группа — можно (интерфейс не ограничивает)');

  // apply() своих данных: группы целиком — не обрезаются до 200, длинное название не укорачивается, ничего не дописывается в имя
  const keep = S.order;
  const long = { id: 'L', createdAt: 'c', name: 'n'.repeat(90), code: 'AB', kind: 'open', extra: 1 };
  M.apply({
    v: 2,
    order: {
      id: 'o',
      createdAt: 'c',
      head: {},
      items: [{ id: 'i', createdAt: 'c', prof: { segs: [50, 50], bends: [{ a: 90, d: 1 }] }, len: 1, qty: 1, g: 'L' }],
      groups: [long, ...many],
    },
  });
  ok(
    S.order.groups.length === 202 &&
      S.order.groups[0].name.length === 90 &&
      S.order.groups[0].extra === 1 &&
      S.order.groups[201].id === 'g200',
    'apply: 202 группы и длинное название сохраняются полностью',
    S.order.groups.length
  );
  M.apply({ v: 2, order: { head: {}, items: [], groups: [{ id: 'x', name: 'N' }] } });
  ok(
    S.order.groups[0].id === 'x' &&
      typeof S.order.groups[0].createdAt === 'string' &&
      S.order.groups[0].createdAt.length > 0,
    'apply: группе без даты выдаётся createdAt'
  );
  // импорт PDF по-прежнему чистит группы (sanitizeGroups не менялся)
  ok(M.sanitizeGroups(many).length === 200, 'sanitizeGroups (импорт PDF): не больше 200, как было');
  S.order = keep;
}

section('правила ввода и импорта (rules.js, этап 1.1, шаг 4)');
{
  const sn = M.strictNum;
  ok(
    sn('12') === 12 && sn('12,5') === 12.5 && sn(' 7 ') === 7 && sn('12,') === 12 && sn(',5') === 0.5 && sn(3) === 3,
    'strictNum: целые, запятая и точка, пробелы по краям'
  );
  ok(
    ['12abc', '1 500', '2,5,3', '', null, undefined, 'abc', '1e3', NaN, Infinity].every(v => isNaN(sn(v))),
    'strictNum: «12abc», «1 500», «2,5,3», пусто, не строка — не число'
  );
  ok(sn('12,') === 12 && sn(',5') === 0.5, 'strictNum: промежуточный набор «12,» — 12, «,5» — 0,5');
  const pa = P('angle');
  const it0 = { prof: pa, len: 1000, qty: 2, color: 'RAL 9002', t: 0.5, note: '' };
  const fs_ = l => l.map(x => x.f + ':' + x.k).join(',');
  ok(M.itemIssues(it0).length === 0, 'позиция в пределах — без проблем');
  const smp = M.sample();
  ok(
    smp.items.every(it => M.itemIssues(JSON.parse(JSON.stringify(it))).length === 0),
    'пример заказа — без проблем'
  );
  ok(
    M.PRESETS.every(p => M.profIssues(JSON.parse(JSON.stringify(p))).length === 0),
    'встроенные шаблоны — без проблем'
  );
  // верхние границы проходят, и sanitizeItem их не меняет (ввод = импорт)
  const big = {
    prof: {
      key: 'k'.repeat(20),
      name: 'n'.repeat(80),
      segs: Array.from({ length: 40 }, (_, i) => (i ? 3000 : 0)),
      bends: Array.from({ length: 39 }, (_, i) => ({ a: i % 2 ? 180 : 0, d: i % 2 ? 1 : -1 })),
      paint: -1,
      rot: 359,
      id: 'i'.repeat(64),
    },
    len: 30000,
    qty: 999,
    color: 'c'.repeat(40),
    t: 5,
    note: 'm'.repeat(200),
    mat: 'x'.repeat(40),
    parts: 9,
    g: 'g'.repeat(64),
    o: 99999,
    side: 'A',
    id: 'j'.repeat(64),
    createdAt: 'd'.repeat(40),
  };
  ok(M.itemIssues(big).length === 0, 'позиция на всех верхних границах — без проблем', fs_(M.itemIssues(big)));
  const sb = M.sanitizeItem(JSON.parse(JSON.stringify(big)));
  // сравнение без порядка ключей: sanitizeItem строит объект в своём порядке
  const srt = v =>
    Array.isArray(v)
      ? v.map(srt)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map(k => [k, srt(v[k])])
          )
        : v;
  ok(eq(srt(sb), srt(big)), 'sanitizeItem не меняет позицию на верхних границах', JSON.stringify(sb).slice(0, 120));
  ok(
    M.itemIssues(Object.assign({}, it0, { t: 0.3, len: 0 })).length === 0,
    'толщина 0,3 и длина 0 (позиция без длины) — можно'
  );
  // каждое превышение на единицу — ровно одна проблема
  const one = (patch, f, k) => {
    const x = JSON.parse(JSON.stringify(Object.assign({}, it0, patch)));
    const l = M.itemIssues(x);
    ok(l.length === 1 && l[0].f === f && l[0].k === k, `${f}: ${JSON.stringify(patch).slice(0, 50)} → ${k}`, fs_(l));
  };
  one({ qty: 1000 }, 'qty', 'max');
  one({ qty: 0 }, 'qty', 'min');
  one({ qty: 2.5 }, 'qty', 'int');
  one({ qty: '2,5' }, 'qty', 'int');
  one({ qty: '' }, 'qty', 'num');
  one({ qty: '12abc' }, 'qty', 'num');
  one({ len: 30001 }, 'len', 'max');
  one({ len: '' }, 'len', 'num');
  one({ t: 5.1 }, 't', 'max');
  one({ t: 0.29 }, 't', 'min');
  one({ t: 0 }, 't', 'min');
  one({ color: 'c'.repeat(41) }, 'color', 'len');
  one({ note: 'm'.repeat(201) }, 'note', 'len');
  one({ mat: 'x'.repeat(41) }, 'mat', 'len');
  one({ parts: 10 }, 'parts', 'max');
  one({ parts: 1 }, 'parts', 'min');
  one({ g: 'gA', o: 100000 }, 'o', 'max');
  one({ g: 'gA', o: 2.5 }, 'o', 'int');
  one({ o: 3 }, 'o', 'bad');
  one({ g: 'gA', side: 'Q' }, 'side', 'bad');
  one({ g: 'g'.repeat(65) }, 'g', 'bad');
  one({ id: 'j'.repeat(65) }, 'id', 'bad');
  one({ createdAt: 5 }, 'date', 'bad');
  one({ extra: 1 }, 'field', 'unknown');
  one({ prof: Object.assign(P('angle'), { segs: [3001, 50] }) }, 'seg', 'max');
  one({ prof: Object.assign(P('angle'), { segs: [-1, 50] }) }, 'seg', 'min');
  one({ prof: Object.assign(P('angle'), { segs: ['12abc', 50] }) }, 'seg', 'num');
  one({ prof: Object.assign(P('angle'), { bends: [{ a: 181, d: 1 }] }) }, 'ang', 'max');
  one({ prof: Object.assign(P('angle'), { bends: [{ a: 90, d: 0 }] }) }, 'dir', 'bad');
  one({ prof: Object.assign(P('angle'), { bends: [] }) }, 'bends', 'bad');
  one(
    {
      prof: Object.assign(P('angle'), {
        bends: [
          { a: 90, d: 1 },
          { a: 90, d: 1 },
        ],
      }),
    },
    'bends',
    'bad'
  );
  one({ prof: Object.assign(P('angle'), { paint: 0 }) }, 'paint', 'bad');
  one({ prof: Object.assign(P('angle'), { rot: 400 }) }, 'rot', 'bad');
  one({ prof: Object.assign(P('angle'), { name: 'n'.repeat(81) }) }, 'name', 'len');
  one({ prof: Object.assign(P('angle'), { key: 'k'.repeat(21) }) }, 'key', 'len');
  one({ prof: Object.assign(P('angle'), { dims: [{ a: 0, b: 2, ax: 'h', s: 1, k: 0 }] }) }, 'dims', 'bad');
  one({ prof: Object.assign(P('angle'), { dims: [{ a: 0, b: 9, ax: 'h' }] }) }, 'dims', 'bad');
  const s41 = Object.assign(P('angle'), {
    segs: Array(41).fill(50),
    bends: Array.from({ length: 40 }, () => ({ a: 90, d: 1 })),
  });
  ok(fs_(M.itemIssues(Object.assign({}, it0, { prof: s41 }))) === 'segs:max', '41 сторона — проблема');
  // старый формат: необязательных полей нет — можно; служебные даты профиля и updatedAt позиции — можно
  ok(
    M.itemIssues({ prof: { segs: [50, 50], bends: [{ a: 90, d: 1 }] }, len: 1000 }).length === 0 &&
      M.itemIssues(
        Object.assign({}, it0, { updatedAt: 'x', prof: Object.assign(P('angle'), { createdAt: 'a', updatedAt: 'b' }) })
      ).length === 0,
    'нет необязательных полей / служебные даты — без проблем'
  );
  ok(fs_(M.itemIssues({ len: 1 })) === 'prof:none', 'позиция без профиля — проблема');
  // группы
  const G = n =>
    Array.from({ length: n }, (_, i) => ({ id: 'g' + i, createdAt: 'x', name: 'R' + i, code: '', kind: 'plain' }));
  ok(M.groupsIssues(G(200)).length === 0 && M.groupsIssues(undefined).length === 0, 'групп 200 и без групп — можно');
  ok(fs_(M.groupsIssues(G(201))) === 'groups:max', '201 группа — проблема');
  const g1 = (patch, f, k) => {
    const l = M.groupsIssues([Object.assign(G(1)[0], patch)]);
    ok(
      l.length === 1 && l[0].f === f && l[0].k === k && l[0].g === 1,
      `группа ${JSON.stringify(patch)} → ${f}:${k}`,
      fs_(l)
    );
  };
  g1({ name: 'n'.repeat(61) }, 'gname', 'len');
  g1({ code: 'A B' }, 'gcode', 'bad');
  g1({ code: 'ABCD' }, 'gcode', 'len');
  g1({ kind: 'x' }, 'kind', 'bad');
  g1({ id: '' }, 'id', 'bad');
  g1({ x: 1 }, 'field', 'unknown');
  ok(M.groupsIssues([{ id: 'a', name: 'A' }]).length === 0, 'группа без kind и кода — можно (простая)');
  ok(fs_(M.groupsIssues([G(1)[0], G(1)[0]])) === 'id:dup', 'повтор id группы — проблема');
  ok(
    M.groupsIssues([Object.assign(G(1)[0], { name: 'n'.repeat(60), code: 'ABC' })]).length === 0,
    'название 60, код 3 — можно'
  );
  // данные заказа из PDF
  const F = (patch, v = 2, mark = '2') =>
    M.orderFileIssues(
      Object.assign(
        {
          app: 'pellitilaus',
          kind: 'order',
          v,
          sheetLang: 'fi',
          sheet: { w: 1250, l: 2500 },
          order: { id: 'o', createdAt: 'x', head: { site: '' }, groups: [], items: [it0] },
        },
        patch
      ),
      mark
    );
  ok(F({}).length === 0, 'данные PDF в пределах — без проблем');
  ok(
    fs_(F({}, 3, '3')) === 'ver:newer' && fs_(F({}, 2, '3')) === 'ver:newer',
    'версия новее (в данных или маркере) — обновить'
  );
  ok(fs_(F({}, 2, '1')) === 'ver:bad' && fs_(F({}, 1, '1')) === 'ver:bad', 'версии не совпадают / старше — проблема');
  ok(
    fs_(F({ v: undefined }, 2, '2')) === 'ver:bad' && fs_(F({}, '2', '2')) === 'ver:bad',
    'PDF: v в данных обязательна и числом (аудит 2.1.5)'
  );
  ok(F({}, 2, undefined).length === 0, 'текущий заказ (без маркера) — версия по данным');
  const fo = o => F({ order: Object.assign({ id: 'o', items: [it0] }, o) });
  ok(
    fo({ items: Array(500).fill(it0) }).length === 0 && fs_(fo({ items: Array(501).fill(it0) })) === 'items:max',
    '500 позиций — можно, 501 — нет'
  );
  ok(
    fs_(fo({ head: { note: 'h'.repeat(301) } })) === 'head:len' && fo({ head: { note: 'h'.repeat(300) } }).length === 0,
    'шапка 300 знаков'
  );
  ok(fs_(fo({ head: { boss: '' } })) === 'field:unknown', 'неизвестное поле шапки — проблема');
  ok(
    fs_(F({ sheet: { w: 0, l: 2500 } })) === 'sheet:bad' && fs_(F({ sheet: { w: '12abc', l: 2500 } })) === 'sheet:bad',
    'лист: 0 и «12abc» — проблема'
  );
  ok(
    fs_(F({ sheet: { w: 1250, l: 2500, ov: 1001 } })) === 'ov:max' &&
      F({ sheet: { w: 99999, l: 2500, ov: 1000 } }).length === 0,
    'нахлёст 0…1000, размер листа без верхнего предела'
  );
  ok(
    fs_(F({ sheetLang: 'de' })) === 'lang:bad' && F({ sheetLang: undefined }).length === 0,
    'язык листа: неверный — проблема, нет — можно'
  );
  ok(
    fo({ items: [Object.assign({}, it0, { g: 'nogroup', o: 1 })] }).length === 0,
    'ссылка на отсутствующую группу — можно (сохраняется как есть)'
  );
  const fi = fo({ items: [it0, it0, Object.assign({}, it0, { qty: 1000 })] });
  ok(fi.length === 1 && fi[0].i === 3, 'проблема позиции — с её номером', fi);
  ok(fs_(M.orderFileIssues({ kind: 'templates' }, '2')) === 'file:none', 'не заказ — проблема');
  // аудит 2.1.5: явное null — значение (отказ), отсутствие поля — совместимость
  const fn = o => fs_(fo({ items: [Object.assign({}, it0, o)] }));
  ok(fn({ qty: null }) === 'qty:num' && fn({ t: null }) === 't:num', 'qty:null и t:null — проблема, не 1 и 0,5', [
    fn({ qty: null }),
    fn({ t: null }),
  ]);
  ok(
    ['len', 'mat', 'color', 'note', 'parts', 'g', 'o', 'side', 'id'].every(k => fn({ [k]: null }) !== ''),
    'null в остальных полях позиции — проблема'
  );
  ok(
    F({ sheet: null }).length > 0 && F({ sheetLang: null }).length > 0 && fo({ head: null }).length > 0,
    'null у листа, языка листа, шапки — проблема'
  );
  // повреждённые файлы: проверка не бросает исключение, а даёт проблему
  const junk = [null, 42, 'x', [], [null], [1, 2], { name: 42 }, { name: {} }, { segs: null }, { segs: [1, 'a'] }];
  const noThrow = f => {
    try {
      return f().length > 0;
    } catch (e) {
      return false;
    }
  };
  ok(
    junk.every(j => noThrow(() => M.tplFileIssues({ kind: 'templates', v: 2, templates: [j] }))) &&
      noThrow(() => M.tplFileIssues([{ name: 42, segs: [50] }])),
    'шаблоны: name:42 и мусор — проблема без исключения'
  );
  ok(
    junk.every(
      j =>
        noThrow(() => fo({ items: [j] })) &&
        noThrow(() => fo({ items: [Object.assign({}, it0, { prof: j })] })) &&
        noThrow(() => fo({ groups: [j] })) &&
        noThrow(() => fo({ head: j })) &&
        noThrow(() => F({ sheet: j }))
    ),
    'заказ: мусор в позициях, профиле, группах, шапке, листе — проблема без исключения'
  );
  // контрольные образцы проходят полностью (совместимость старых PDF и файла шаблонов)
  const FXD = path.join(ROOT, 'dev', 'fixtures');
  for (const f of ['order-1.19.1.pdf', 'order-2.1.3.pdf']) {
    const txt = fs.readFileSync(path.join(FXD, f)).toString('latin1'),
      m = txt.match(/pellitilaus-data:v(\d+):([A-Za-z0-9_-]+)/),
      d = JSON.parse(Buffer.from(m[2], 'base64url').toString('utf8'));
    ok(M.orderFileIssues(d, m[1]).length === 0, `образец ${f}: без проблем`, M.orderFileIssues(d, m[1]));
  }
  const tfx = JSON.parse(fs.readFileSync(path.join(FXD, 'templates-1.19.1.json'), 'utf8'));
  ok(
    M.tplFileIssues(tfx).length === 0 && M.tplFileIssues(tfx.templates).length === 0,
    'образец шаблонов 1.19.1 (и как массив): без проблем'
  );
  // файл шаблонов
  const tp = n => Object.assign(P('angle'), { name: n });
  ok(
    fs_(M.tplFileIssues({ kind: 'templates', v: 3, templates: [tp('a')] })) === 'ver:newer',
    'шаблоны из новой версии — обновить'
  );
  ok(fs_(M.tplFileIssues([tp('a'), tp('a')])) === 'name:dup', 'два одноимённых шаблона в файле — проблема');
  ok(
    fs_(M.tplFileIssues([])) === 'file:none' &&
      fs_(M.tplFileIssues({ kind: 'order', templates: [tp('a')] })) === 'file:bad',
    'пустой и чужой файл'
  );
  ok(
    fs_(M.tplFileIssues([Object.assign(tp('a'), { segs: [3001, 50] })])) === 'seg:max',
    'шаблон со стороной 3001 — проблема'
  );
  // «не хуже прежнего»
  const segI = segs =>
    M.profIssues(Object.assign(P('angle'), { segs, bends: segs.slice(1).map(() => ({ a: 90, d: 1 })) }));
  ok(M.newIssues(segI([4000, 50]), segI([5000, 50])).length === 0, 'сторона 5000 → 4000: не хуже');
  ok(M.newIssues(segI([5100, 50]), segI([5000, 50])).length === 1, 'сторона 5000 → 5100: хуже');
  ok(M.newIssues(segI([5000, 4000]), segI([5000, 50])).length === 1, 'к стороне 5000 добавить 4000: хуже');
  ok(M.newIssues(segI([5000, 3000]), segI([5000, 50])).length === 0, 'остальные в пределах: не хуже');
  const qI = q => M.itemIssues(Object.assign({}, it0, { qty: q }));
  ok(
    M.newIssues(qI(2.5), qI(2.5)).length === 0 && M.newIssues(qI(3.5), qI(2.5)).length === 1,
    'дробное количество: то же — можно, другое — нет'
  );
  ok(
    M.newIssues(qI(1400), qI(1500)).length === 0 && M.newIssues(qI(1600), qI(1500)).length === 1,
    '1500 шт → 1400 можно, → 1600 нет'
  );
  ok(
    M.txtOk('a'.repeat(240), 200, 'b'.repeat(250)) &&
      !M.txtOk('a'.repeat(260), 200, 'b'.repeat(250)) &&
      M.txtOk('a'.repeat(200), 200, ''),
    'текст: в пределе или не длиннее прежнего'
  );
  ok(
    M.numOk('3000', 0, 3000) &&
      !M.numOk('3001', 0, 3000) &&
      M.numOk('4000', 0, 3000, false, 5000) &&
      !M.numOk('5100', 0, 3000, false, 5000) &&
      !M.numOk('12abc', 0, 3000) &&
      !M.numOk('2,5', 1, 999, true) &&
      !M.numOk('-1', 0, 3000),
    'numOk: предел, старое сверх предела, формат, целое'
  );
  S.lang = 'ru';
  const tx = M.issueText({ f: 'seg', k: 'max', v: 5000, m: 3000, i: 3 });
  ok(tx === 'позиция 3: сторона: 5000, максимум 3000', 'текст проблемы', tx);
  const lt = M.issuesText([1, 2, 3, 4, 5].map(i => ({ f: 'qty', k: 'int', v: 2.5, i })));
  ok(lt.endsWith('и ещё 2') && lt.split(';').length === 4, 'несколько проблем: первые три и «и ещё»', lt);
  // аудит №9: введённое — в сообщение не целиком
  const long = 'x'.repeat(1500);
  ok(
    M.valShort('12abc') === '12abc' &&
      M.valShort(long) === 'x'.repeat(19) + '…' &&
      M.valShort(' a\n\n b ') === 'a b' &&
      M.valShort('😀'.repeat(30)).length === 19 * 2 + 1 &&
      M.valShort(5000) === '5000' &&
      M.valShort(undefined) === undefined,
    'valShort: короткое как есть, длинное — 20 знаков с «…», пробелы — один, эмодзи целиком'
  );
  const tl = M.issueText({ f: 'len', k: 'num', v: long, i: 1 }),
    tg = M.issueText({ f: 'gname', k: 'bad', v: long, g: 'G'.repeat(500) });
  ok(tl.length < 60 && tg.length < 100 && tl.includes('…'), 'текст проблемы: длинное значение и имя — фрагментом', [
    tl,
    tg,
  ]);
  ok(M.issueText({ f: 'items', k: 'none' }) === 'позиций: нет данных', 'текст проблемы без значения — без «undefined»');
  ok(
    ['ru', 'en', 'fi'].every(
      // 47: rk_zero — длина 0 перед документом (решение 47); 52: rf_tpl, rk_many / twin / two / v215 (решение 46, блок 4)
      l => Object.keys({ ru: M.UI_RU, en: M.UI_EN, fi: M.UI_FI }[l]).filter(k => /^r[fk]_/.test(k)).length === 52
    ),
    'тексты проблем есть на трёх языках'
  );
}

section('раскладка листа заказа (sheetlay.js, решение 46, блок 2)');
/* Раскладка листа заказа (решение 46, блок 2): переносы, плитки, поток записей, страницы — без DOM.
   Ширина строки в Node — оценка: число знаков (кодовых точек) × половина кегля шрифта. */
{
  const px = f => +/(\d+)px/.exec(f)[1],
    mw = (f, s) => [...String(s)].length * px(f) * 0.5,
    F = M.LAYF.td, // 19 px: 9,5 px на знак
    nrm = s => String(s).replace(/[\s·]/g, ''),
    wide = (ls, w, f = F) => ls.every(l => mw(f, l) <= w + 1e-9);
  // перенос: по пробелам, по «  ·  », слово без пробелов — по знакам; ничего не теряется и не добавляется
  const w = 200; // 21 знак
  ok(M.layWrap('коротко', w, mw, F).join('|') === 'коротко', 'перенос: короткое — одна строка');
  const words = 'раз два три четыре пять шесть семь восемь девять десять',
    lw = M.layWrap(words, w, mw, F);
  ok(lw.length > 1 && wide(lw, w) && lw.join(' ') === words, 'перенос по пробелам: строки не шире, текст тот же', lw);
  // служебная строка — массив полей и разделитель; строка без массива — текст человека (Codex 7.2)
  const bendA = ['10 ↑ taivutus 90°', '57 ↓ taivutus 135° (45°)', '120 ↑ taite', '200 ↓ taivutus 90°'],
    bends = bendA.join('  ·  '),
    lb = M.layWrap(bendA, 300, mw, F, '  ·  ');
  ok(
    lb.length > 1 && wide(lb, 300) && lb.join('  ·  ') === bends,
    'перенос между гибами по «  ·  », гиб не разрывается',
    lb
  );
  const l3 = M.layWrap(['Maalattu teräs', 'RAL 9010', 'Paksuus 0,5 mm'], 200, mw, F, '   ·   ');
  ok(l3.join('|') === 'Maalattu teräs|RAL 9010|Paksuus 0,5 mm', 'перенос по «   ·   » — строки без отступа', l3);
  const lf = M.layWrap(['Maalattu teräs', 'RR  ·  23 erikois', 'Paksuus 0,5 mm'], 200, mw, F, '   ·   ');
  ok(
    lf.join('|') === 'Maalattu teräs|RR  ·  23 erikois|Paksuus 0,5 mm',
    'поле служебной строки с «  ·  » человека — точка на месте',
    lf
  );
  const word = 'Pitkäsanailmanvälilyöntejä'.repeat(8),
    lc = M.layWrap('Kohde ' + word + ' loppu', w, mw, F);
  ok(
    wide(lc, w) && nrm(lc.join('')) === nrm('Kohde ' + word + ' loppu') && !lc.join('').includes('-'),
    'слово без пробелов — по знакам, без дефиса и без потерь',
    lc.length
  );
  const lw2 = M.layWrap('Muoto 3 · ' + 'N'.repeat(80), w, mw, F);
  ok(
    lw2.length === 5 && lw2[0] === 'Muoto 3 · ' + 'N'.repeat(11) && wide(lw2, w),
    'длинное слово продолжает строку, а не начинается с новой (без пустот)',
    lw2
  );
  const emo = '😀'.repeat(50),
    le = M.layWrap(emo, w, mw, F);
  ok(
    le.length > 1 && le.join('') === emo && le.every(l => [...l].every(c => c === '😀')),
    'перенос по знакам не разрывает пару суррогатов'
  );
  ok(M.layWrap('a\nb\r\nc', w, mw, F).join('|') === 'a|b|c', 'перенос: новая строка в тексте — новая строка');
  ok(M.layWrap('', w, mw, F).join('|') === '' && M.layWrap('', w, mw, F).length === 1, 'перенос: пусто — одна пустая');
  // случайные тексты: каждая строка не шире, знаки те же (переносы убирают только пробелы и «·»)
  let seed = 7,
    bad = 0;
  const rnd = n => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n),
    parts = ['A', 'bb', 'Ä', 'жж', ' ', '  ·  ', 'Q'.repeat(40), '1 500', '—', '°', '(45°)'];
  for (let k = 0; k < 300; k++) {
    let s = '';
    for (let j = rnd(60); j >= 0; j--) s += parts[rnd(parts.length)];
    const ww = 60 + rnd(400),
      ls = M.layWrap(s, ww, mw, F);
    if (!wide(ls, ww) || nrm(ls.join('')) !== nrm(s)) bad++;
  }
  ok(!bad, 'перенос 300 случайных текстов: не шире строки, без потерь', bad);
  // Codex 7.2: пользовательский текст — «·» и двойные пробелы его, не служебный разделитель; строка — кусок исходного
  const nsp = s => String(s).replace(/\s/g, ''),
    piece = (ls, s) => ls.every(l => l === '' || s.includes(l)),
    nm72 = 'AAA  ·  BBBBBBBBBBBB',
    nt72 = 'W'.repeat(53) + '  ·  ' + 'TEST-CODE-2',
    ln72 = M.layWrap(nm72, 184, mw, F),
    lt72 = [300, 520, 988].map(ww => M.layWrap(nt72, ww, mw, F));
  ok(
    ln72.length > 1 && wide(ln72, 184) && nsp(ln72.join('')) === 'AAA·BBBBBBBBBBBB' && piece(ln72, nm72),
    'перенос названия «AAA  ·  BBBBBBBBBBBB»: точка на месте',
    ln72
  );
  ok(
    lt72.every(
      (ls, k) =>
        wide(ls, [300, 520, 988][k]) &&
        nsp(ls.join('')) === nsp(nt72) &&
        ls.join('').split('-').length === 3 &&
        piece(ls, nt72)
    ),
    'перенос примечания «W×53  ·  TEST-CODE-2»: точка на месте, дефисов не добавилось',
    lt72
  );
  seed = 11;
  bad = 0;
  for (let k = 0; k < 300; k++) {
    let s = '';
    for (let j = rnd(60); j >= 0; j--) s += parts[rnd(parts.length)];
    const ww = 60 + rnd(400),
      ls = M.layWrap(s, ww, mw, F);
    if (!wide(ls, ww) || nsp(ls.join('')) !== nsp(s) || !piece(ls, s)) bad++;
  }
  ok(!bad, 'перенос 300 случайных текстов: каждая строка — кусок исходного, теряются только пробелы', bad);
  const t0 = Date.now(),
    big = M.layWrap(('Erittäin pitkä huomautus. '.repeat(400) + 'Q'.repeat(5000)).trim(), 1000, mw, F);
  ok(Date.now() - t0 < 2000 && wide(big, 1000) && big.length > 100, 'перенос 15 000 знаков — быстро', Date.now() - t0);

  // «Osat»: не больше max строк, дальше «+N»; запись шире строки переносится
  const more = n => `+ ${n} muuta – ks. yhteenveto`,
    ents = Array.from({ length: 40 }, (_, k) => `A${k + 1}V: 2 400 mm, 2 kpl`),
    ll = M.layList(ents, 500, 4, more, mw, F),
    shown = ll
      .join('  ·  ')
      .split('  ·  ')
      .filter(e => e.startsWith('A')).length,
    nm = +/\+ (\d+) muuta/.exec(ll[ll.length - 1])[1];
  ok(ll.length <= 4 && wide(ll, 500) && shown + nm === 40, '«Osat»: 4 строки, показанные + «+N» = все записи', ll);
  ok(M.layList(ents.slice(0, 2), 500, 4, more, mw, F).length === 1, '«Osat»: короткий список — как есть');
  const lx = M.layList(['X'.repeat(120), 'B 1: 100 mm'], 500, 4, more, mw, F);
  ok(
    wide(lx, 500) && !lx.join('').includes('…') && lx.join('').includes('B 1'),
    '«Osat»: длинная запись — перенос',
    lx
  );

  // заголовок плитки: не больше двух строк, «+N»; первое название не помещается — ok: false
  const tt = names => ({ no: 1, title: 'Muoto 1', names, more, seeSum: 'ks. yhteenveto' }),
    t1 = M.layTitle(tt(['Kulmalista']), 460, mw),
    t6 = M.layTitle(tt(Array.from({ length: 6 }, (_, k) => `Nimi numero ${k} joka on melko pitkä`)), 460, mw),
    tl = M.layTitle(tt(['N'.repeat(200)]), 460, mw),
    tf = mw(M.LAYF.tt, 'x');
  ok(t1.ok && t1.lines.length === 1, 'название формы: одно — одна строка');
  ok(
    t6.ok && t6.lines.length === 2 && /\+ \d muuta/.test(t6.lines[1]) && t6.lines.every(l => l.length * tf <= 460),
    'название формы: шесть — две строки и «+N muuta»',
    t6.lines
  );
  ok(
    !tl.ok && tl.lines.length === 2 && tl.lines[1].endsWith('… ks. yhteenveto'),
    'название длиннее двух строк — ok: false'
  );

  // плитка: значение в одну строку — подпись слева, иначе подпись над значением
  const tile = M.layTile(
    {
      ...tt(['Kulmalista']),
      rows: [
        { k: 'Levennys', v: '100 mm · 2 kpl', b: true },
        { k: 'Taivutukset reunasta', v: Array(6).fill('120 ↑ taivutus 90°'), b: true, sep: '  ·  ' },
        { k: 'Osat', v: ents, b: true, list: true },
      ],
      foot: '* = huomautus',
    },
    538,
    mw
  );
  ok(
    tile.lines[0].length === 2 &&
      tile.lines[0][0].m &&
      tile.lines[1].length === 1 &&
      tile.lines[1][0].s === 'Taivutukset reunasta' &&
      tile.lines[2][0].x === 0 &&
      tile.minH === tile.head + M.LAY.img + M.LAY.LH * tile.lines.length + 26,
    'плитка: подпись слева у однострочного, над значением у многострочного',
    tile.lines.map(l => l.map(x => x.s).join(' | '))
  );
  const osat = tile.lines.slice(tile.lines.findIndex(l => l[0].s === 'Osat') + 1, -1);
  ok(
    osat.length <= 4 && tile.lines[tile.lines.length - 1][0].s === '* = huomautus',
    'плитка: «Osat» до 4 строк, пояснение «*»'
  );
  const bendL = tile.lines
    .slice(
      2,
      tile.lines.findIndex(l => l[0].s === 'Osat')
    )
    .map(l => l[0].s);
  ok(
    bendL.length > 1 && bendL.every(l => l.split('  ·  ').every(b => b === '120 ↑ taivutus 90°')),
    'плитка: служебный разделитель строки (sep) — перенос только между гибами',
    bendL
  );

  // поток записей: целиком на новую страницу, если помещается; длиннее страницы — по строкам с продолжением
  const P = M.layPager(['подвал'], mw),
    unit = (n, extra = {}) => ({ k: 'u', d: {}, top: 0, ctop: 26, hs: Array(n).fill(24), bot: 10, ...extra });
  P.page('sum', { h: 90, put: y => [{ k: 'pro', y }] });
  const fresh = P.fresh(90),
    units = [unit(Math.floor((fresh - 40) / 24)), unit(5), unit(130), unit(1, { next: true }), unit(3)];
  M.layFlow(P, units);
  const bl = P.pages.flatMap((pg, k) => pg.blocks.filter(b => b.k === 'u').map(b => ({ ...b, pg: k })));
  ok(
    P.pages.every(pg => pg.blocks.every(b => b.y + (b.h || 0) <= P.bot + 1e-9)) &&
      P.pages.every(pg => pg.blocks[0].k === 'pro'),
    'поток: ничего ниже текста страницы, шапка раздела на каждой странице'
  );
  const u2 = bl.filter(b => b.n === 5),
    u3 = bl.filter(b => b.n === 130);
  ok(u2.length === 1 && u2[0].pg === 1 && u2[0].a === 0, 'поток: запись не рвётся — целиком на новой странице', u2);
  ok(
    u3.length >= 2 &&
      u3.every((b, i) => (i ? b.a === u3[i - 1].b : b.a === 0)) &&
      u3[u3.length - 1].b === 130 &&
      u3.slice(1).every(b => b.ys[0] === b.y + 26),
    'поток: запись длиннее страницы — по строкам, каждая строка один раз, у продолжения место под метку',
    u3.map(b => [b.pg, b.a, b.b])
  );
  const hd = bl.find(b => b.n === 1),
    nx = bl.find(b => b.n === 3);
  ok(hd.pg === nx.pg, 'поток: заголовок группы на одной странице со следующей строкой', [hd.pg, nx.pg]);
  // Codex 7.1: заголовок группы не остаётся последним, когда первая запись (позиция с примечанием) переносится целиком
  const flowPg = (list, pre) => {
      const Q = M.layPager(['подвал'], mw);
      Q.page('sum', { h: 90, put: y => [{ k: 'pro', y }] });
      if (pre) M.layFlow(Q, [unit(0, { hs: [Q.room() - pre - 10] })]);
      M.layFlow(Q, list);
      return Q.pages.flatMap((pg, k) => pg.blocks.filter(b => b.k !== 'pro').map(b => ({ ...b, pg: k })));
    },
    fl1 = flowPg([unit(1, { next: true, k: 'h' }), unit(4, { k: 'v' })], 88),
    h1 = fl1.find(b => b.k === 'h'),
    v1 = fl1.filter(b => b.k === 'v');
  ok(
    v1.length === 1 && h1.pg === v1[0].pg,
    'поток: заголовок переносится вместе с записью, которая целиком уходит на новую страницу',
    [h1.pg, v1.map(b => [b.pg, b.a, b.b])]
  );
  // заголовок первым на странице: следующая запись не уходит целиком на новую страницу, а начинается под ним
  const Q2 = M.layPager(['подвал'], mw);
  Q2.page('sum', { h: 90, put: y => [{ k: 'pro', y }] });
  Q2.page(); // вторая страница: места столько же, сколько на любой следующей
  // запись на строку не помещается под заголовком, но целиком помещается на новой странице
  M.layFlow(Q2, [unit(1, { next: true, k: 'h' }), unit(Math.floor((Q2.room() - 44) / 24) + 1, { k: 'v' })]);
  const fl2 = Q2.pages.flatMap((pg, k) => pg.blocks.filter(b => b.k !== 'pro').map(b => ({ ...b, pg: k })));
  ok(
    fl2[0].k === 'h' && fl2[0].pg === 1 && fl2[1].k === 'v' && fl2[1].pg === 1 && fl2[1].a === 0,
    'поток: заголовок в начале страницы — запись начинается под ним, а не на следующей странице',
    fl2.map(b => [b.k, b.pg, b.a, b.b])
  );
  const fl3 = flowPg([unit(1, { next: true, k: 'h' }), unit(400, { k: 'v' })]),
    v3 = fl3.filter(b => b.k === 'v');
  ok(
    fl3[0].k === 'h' && v3[0].pg === fl3[0].pg && v3[v3.length - 1].b === 400,
    'поток: заголовок и запись длиннее страницы — запись начинается под заголовком',
    v3.map(b => [b.pg, b.a, b.b])
  );

  // весь лист: 8 простых форм — 4 на странице; сводка и раскрой с новой страницы; 3 схемы на странице раскроя
  const simple = k => ({
      ...tt([`Profiili ${k}`]),
      no: k + 1,
      title: `Muoto ${k + 1}`,
      rows: [
        { k: 'Levennys', v: '100 mm · 2 kpl', b: true },
        { k: 'Materiaali', v: 'Maalattu teräs · RAL 9010 · Paksuus 0,5 mm' },
        { k: 'Mitat', v: '50 / 50 mm' },
        { k: 'Taivutukset reunasta', v: '50 ↑ taivutus 90°', b: true },
        { k: 'Levyt 1250×2500', v: 'nro 1 (ks. leikkauskaava)' },
        { k: 'Osat', v: ['A1V: 2 400 mm, 2 kpl'], b: true, list: true },
      ],
    }),
    cols = [
      ['Merkintä', 120],
      ['Muoto', 72],
      ['Nimi', 202],
      ['Pituus, mm', 96],
      ['Jatkos', 190],
      ['kpl', 80],
      ['Materiaali', 140],
      ['Väri', 140],
      ['mm', 60],
    ],
    row = k => ({
      cells: [`A${k}V`, '1', 'Kulmalista 50×50', '2 400', '—', '2', 'Maalattu teräs', 'RAL 9010', '0,5'],
      note: k % 5 ? '' : 'Huom.: ' + 'pitkä huomautus '.repeat(10),
      cont: `A${k}V (muoto 1) – jatkuu`,
    }),
    doc = n => ({
      head: {
        cells: [
          ['Työmaa', 'Kohde'],
          ['Toimitus', ''],
          ['Tilaaja', 'Asiakas'],
          ['Yhteyshenkilö', ''],
          ['Puhelin', ''],
          ['Yhteensä', '≥ 3 levyä'],
        ],
        warn: '',
        note: ['Lisätiedot', 'Toimitus aamulla.'],
        cont: 'jatkuu',
      },
      tiles: Array.from({ length: n }, (_, k) => simple(k)),
      sum: {
        title: 'Yhteenveto',
        cols,
        rows: [{ head: 'Ikkunat (A)' }, ...Array.from({ length: 60 }, (_, k) => row(k))],
      },
      cut: {
        title: 'Leikkauskaava',
        note: 'Levyt leikataan ensin kaistoiksi.',
        warn: '',
        sheets: Array.from({ length: 7 }, (_, k) => ({ head: `Levy ${k + 1}/7 · RAL 9010 · hukka 10 %`, d: k })),
        exTitle: 'Ei mukana leikkauskaavassa',
        excl: [],
      },
      foot: ['Mitat ovat ulkomittoja.', 'Taivutus = taivutuskulma koneella.'],
    }),
    sh = M.laySheet(doc(8), mw),
    bySec = k => sh.pages.filter(p => p.sec === k),
    tilesOn = sh.pages.map(p => p.blocks.filter(b => b.k === 'tile').length),
    inside = sh.pages.every(p =>
      p.blocks.every(
        b =>
          b.y + (b.h || 0) <= sh.bot + 1e-9 &&
          (b.k !== 'tile' || (b.x >= M.LAY.M && b.x + b.w <= M.LAY.W - M.LAY.M + 1e-9 && b.img.h >= M.LAY.img))
      )
    );
  ok(tilesOn[0] === 4 && tilesOn[1] === 4 && inside, 'лист: 8 простых форм — по 4 на странице, всё в полях', tilesOn);
  const sums = bySec('sum'),
    rowsCov = sums.flatMap(p => p.blocks.filter(b => b.k === 'srow')).reduce((a, b) => a + (b.b - b.a), 0),
    need = doc(8).sum.rows.reduce((a, r) => a + (r.cells ? 1 : 0), 0);
  ok(
    sums.length >= 2 &&
      sums.every(p => p.blocks[0].k === 'sec' && p.blocks[1].k === 'thead') &&
      rowsCov >= need &&
      sh.pages.indexOf(sums[0]) === 2,
    'лист: сводка с новой страницы, на каждой странице — название и заголовки колонок',
    [sums.length, rowsCov]
  );
  const cuts = bySec('cut'),
    sheetsOn = cuts.map(p => p.blocks.filter(b => b.k === 'sheet').length);
  ok(sheetsOn.join() === '3,3,1', 'лист: схемы раскроя по 3 на странице', sheetsOn);
  const noSheets = M.laySheet(
    {
      ...doc(1),
      cut: { ...doc(1).cut, sheets: [], note: '', excl: [{ s: '#1 — pituus puuttuu', cont: '#1 – jatkuu' }] },
    },
    mw
  );
  ok(
    noSheets.pages.some(p => p.blocks.some(b => b.k === 'xhead')) &&
      noSheets.pages.some(p => p.blocks.some(b => b.k === 'xrow')),
    'лист: перечень исключённых есть и без единого листа'
  );
  // Codex 7.1 на всём листе: заголовок группы сводки и «Ei mukana leikkauskaavassa» — не последние на странице
  const orphans = (pages, head) => {
      const fl = pages.flatMap((p, k) =>
        p.blocks.filter(b => !['sec', 'thead', 'cnote'].includes(b.k)).map(b => ({ k: b.k, pg: k }))
      );
      return fl.filter((b, j) => b.k === head && (!fl[j + 1] || fl[j + 1].pg !== b.pg)).length;
    },
    plain = k => ({ ...row(k), note: '' });
  let orS = 0,
    orX = 0;
  for (let n = 15; n <= 55; n++) {
    const d = doc(1);
    d.sum.rows = [
      { head: 'Ikkunat (A)' },
      ...Array.from({ length: n }, (_, k) => plain(k)),
      { head: 'Ovet (B)' },
      { ...plain(n), note: 'W'.repeat(200) },
    ];
    orS += orphans(M.laySheet(d, mw).pages, 'shead');
  }
  for (let n = 1; n <= 45; n++) {
    const d = doc(1);
    d.cut = {
      ...d.cut,
      sheets: d.cut.sheets.slice(0, 2),
      excl: [
        { s: Array.from({ length: n }, (_, k) => `rivi ${k + 1}`).join('\n'), cont: '#1 – jatkuu' },
        { s: '#2 — ei mahdu levylle', cont: '#2 – jatkuu' },
      ],
    };
    orX += orphans(M.laySheet(d, mw).pages, 'xhead');
  }
  ok(!orS, 'лист: заголовок группы сводки не последний на странице (41 вариант длины группы)', orS);
  ok(!orX, 'лист: «Ei mukana leikkauskaavassa» не последний на странице (45 вариантов записи)', orX);
  // плитка выше страницы — во всю ширину, текст продолжается; шапка длиннее страницы — продолжается
  const huge = {
      ...simple(0),
      rows: [
        {
          k: 'Levyt 1250×2500',
          v: Array.from({ length: 1500 }, (_, k) => `#${k + 1}`).join(', ') + ' — pituus puuttuu',
        },
      ],
    },
    hdoc = doc(0);
  hdoc.tiles = [huge, simple(1)];
  hdoc.head.note[1] = 'Erittäin pitkä huomautus. '.repeat(500);
  const hs = M.laySheet(hdoc, mw),
    tfb = hs.pages.flatMap(p => p.blocks.filter(b => b.k === 'tileF')),
    hn = hs.pages.flatMap(p => p.blocks.filter(b => b.k === 'hnote'));
  ok(
    tfb.length >= 1 &&
      tfb.every((b, i) => (i ? b.a === tfb[i - 1].b : b.a === 0)) &&
      tfb[tfb.length - 1].b === tfb[0].n &&
      hn.length >= 2 &&
      hn[hn.length - 1].b === hn[0].n &&
      hs.pages.every(p => p.blocks.every(b => b.y + (b.h || 0) <= hs.bot + 1e-9)),
    'лист: шапка и плитка длиннее страницы — продолжаются, каждая строка один раз, ничего ниже текста страницы',
    [tfb.map(b => [b.a, b.b]), hn.map(b => [b.a, b.b])]
  );
}

section('запрет документов при исправимых значениях (решение 47)');
/* PDF, картинка и текст не создаются, пока в заказе есть значения, которые человек может исправить сам (fix);
   служебные (svc) — прежнее предупреждение решения 44. Сообщение называет позицию так, как её видно во вкладке
   «Заказ», и номер формы листа. */
{
  const pa = P('angle'),
    base = { prof: pa, len: 1000, qty: 1, t: 0.5 },
    fk = l => l.map(x => x.f + ':' + x.k + (x.i ? '@' + x.i : '')).join(',');
  S.lang = 'ru';
  S.order = {
    id: 'd0',
    createdAt: 'c',
    head: {},
    groups: [{ id: 'gA', name: 'Ikkunat', code: 'A', kind: 'open' }],
    items: [
      { id: 'd1', ...base, g: 'gA', o: 1, side: 'V', qty: 2.5 },
      { id: 'd2', ...base, len: 0 },
      { id: 'd3', ...base, prof: P('z'), note: 'n'.repeat(250) },
      { id: 'd4', ...base, zz: 1 },
      { id: 'd5', ...base },
      { id: 'd6', prof: pa, qty: 1 },
    ],
  };
  const before = JSON.stringify(S.order),
    di = M.docIssues(),
    tx = di.fix.map(x => M.issueText(x));
  ok(
    fk(di.fix) === 'qty:int@1,len:zero@2,note:len@3,len:none@6' && fk(di.svc) === 'field:unknown@4',
    'дробное количество, длина 0, длинное примечание, нет длины — исправить; неизвестное поле — служебное',
    [fk(di.fix), fk(di.svc)]
  );
  ok(
    tx.length === 4 &&
      tx[0].startsWith('A1V (форма 1): ') &&
      tx[0].includes('количество') &&
      tx[1].startsWith('#2 (форма 1): длина') &&
      tx[2].startsWith('#3 (форма 2): примечание: 250') &&
      tx[3].startsWith('#6 (форма 1): длина'),
    'сообщение: позиция как во вкладке «Заказ», номер формы, поле, значение',
    tx
  );
  ok(
    ['en', 'fi'].every(l => {
      S.lang = l;
      return di.fix.length && M.issueText(di.fix[1]).startsWith(l === 'fi' ? '#2 (muoto 1)' : '#2 (shape 1)');
    }),
    'сообщение на en и fi'
  );
  S.lang = 'ru';
  ok(JSON.stringify(S.order) === before, 'проверка перед документом ничего не меняет в заказе');
  S.order.items = [{ id: 'e1', ...base }];
  const d0 = M.docIssues();
  ok(d0 && !d0.fix.length && !d0.svc.length, 'заказ в пределах — ни запрета, ни предупреждения', d0);
}

/* Защита своих шаблонов (решение 46, блок 4; критерии 18, 20, 21, 24–26, 28). Совпадение — только по своим названиям
   (точно, после обрезки пробелов, с учётом регистра), безымянный — с безымянным того же key; при импорте ещё по id;
   от языка экрана не зависит. Неоднозначная замена (несколько целей, у цели двойник по названию или id, два входящих
   на одну цель, повтор id в файле) — отказ; подписи кнопок различимы без изменения данных; при экспорте — проверка
   правилом отображаемого имени 2.1.5 (30 встроенных названий и три запасных) на ru/en/fi. */
section('защита шаблонов (решение 46, блок 4)');
{
  const fx = ok; // до исправления — xfail (коммит с проверками XFAIL)
  const has = f => typeof M[f] === 'function';
  const TP = o => ({ key: '', name: '', segs: [50, 50], bends: [{ a: 90, d: 1 }], paint: -1, rot: 0, ...o });
  const LT = (id, o, c = '2026-01-02T03:04:05.000Z') => ({ ...TP(o), id, createdAt: c, updatedAt: c });
  const A70 = { key: 'angle', segs: [70, 80] };
  const keepLang = S.lang;
  const inLangs = f => LG.map(l => ((S.lang = l), JSON.stringify(f()))).every((v, i, a) => v === a[0]);
  const plan = (lib, list) => (has('tplImportPlan') ? M.tplImportPlan(lib, list) : null);
  const badK = r => (r && r.bad ? r.bad.map(x => x.k).join() : 'нет отказа');

  // файл: повторы — без зависимости от языка; повтор id — отказ; отсутствующий id повтором не считается
  const fk = l => M.tplFileIssues(l).map(x => x.f + ':' + x.k);
  fx(
    LG.every(
      l => ((S.lang = l), !fk([TP(A70), TP({ name: { ru: 'Уголок', en: 'Angle', fi: 'Kulmalista' }[l] })]).length)
    ),
    'файл: безымянный уголок и своё «Kulmalista» / «Angle» / «Уголок» на своём языке — не повтор',
    LG.map(l => ((S.lang = l), fk([TP(A70), TP({ name: M.NAMES.angle[l] })])))
  );
  ok(
    LG.every(l => ((S.lang = l), !fk([TP(A70), TP({ name: 'Kulmalista 50×50' })]).length)),
    'файл: безымянный уголок и своё «Kulmalista 50×50» — принимается на ru/en/fi (критерий 24)'
  );
  ok(
    LG.every(l => ((S.lang = l), fk([TP({ name: 'X' }), TP({ name: ' X ' })]).join() === 'name:dup')),
    'файл: два своих «X» (после обрезки пробелов) — повтор на любом языке'
  );
  ok(
    LG.every(l => ((S.lang = l), fk([TP(A70), TP({ key: 'angle', segs: [60, 90] })]).join() === 'name:dup')),
    'файл: два безымянных уголка — повтор на любом языке'
  );
  fx(
    LG.every(
      l =>
        ((S.lang = l), fk([LT('a', { name: 'X' }), LT('a', { name: 'Y' })]).join() === 'id:dup') &&
        !fk([TP({ name: 'X' }), TP({ name: 'Y' }), TP({ key: 'z' }), TP({ key: 'foo' })]).length
    ),
    'файл: повтор id — отказ; шаблоны без id и безымянные с разными ключами — не повтор',
    fk([LT('a', { name: 'X' }), LT('a', { name: 'Y' })])
  );
  fx(
    LG.every(l => ((S.lang = l), !fk([TP({}), TP({ key: 'foo' }), TP({ name: 'Nimetön' })]).length)),
    'файл: безымянные с пустым и неизвестным ключом и своё «Nimetön» — не повтор на любом языке'
  );

  // сохранение (критерии 18, 25)
  const sc = (lib, p) => (has('tplSaveCheck') ? M.tplSaveCheck(lib, p) : { k: 'нет tplSaveCheck' });
  const own = { ru: 'Уголок', en: 'Angle', fi: 'Kulmalista' };
  fx(
    LG.every(l => ((S.lang = l), sc([LT('o', { name: own[l], segs: [110, 120] })], TP(A70)).k === 'name')),
    'сохранение: безымянный уголок 70/80 при своём «Kulmalista» (fi) / «Angle» / «Уголок» — просит название, не замена',
    LG.map(l => ((S.lang = l), sc([LT('o', { name: own[l] })], TP(A70))))
  );
  const L1 = [LT('o', { name: 'Kulmalista', segs: [110, 120] })];
  fx(
    sc(L1, TP({ ...A70, name: 'Kulmalista' })).k === 'rep' &&
      sc(L1, TP({ ...A70, name: ' Kulmalista ' })).j === 0 &&
      sc(L1, TP({ ...A70, name: 'kulmalista' })).k === 'new' &&
      sc(L1, TP({ ...A70, name: 'Oma' })).k === 'new' &&
      inLangs(() => sc(L1, TP({ ...A70, name: 'Kulmalista' }))),
    'сохранение: своё название — замена только одноимённого (обрезка пробелов, регистр), одинаково на ru/en/fi'
  );
  const L2 = [LT('a', { name: 'X' }), LT('b', { name: 'X' }), LT('c', { name: 'Y' }), LT('c', { name: 'Z' })];
  fx(
    sc(L2, TP({ name: 'X' })).k === 'many' &&
      sc(L2, TP({ name: 'Y' })).k === 'twin' &&
      sc(L2, TP({ name: 'Z' })).k === 'twin' &&
      sc(L2, TP({ name: 'W' })).k === 'new',
    'сохранение: два «X» — замена невозможна; у цели двойник по id — невозможна; новое название — сохраняется (критерий 25)',
    ['X', 'Y', 'W'].map(n => sc(L2, TP({ name: n })).k)
  );

  // импорт (критерий 20)
  const PL = [LT('101', { name: 'Pielilista' }), LT('102', { name: 'Nurkkalista' })];
  const PL0 = JSON.stringify(PL);
  fx(
    badK(plan(PL, [LT('101', { name: 'Nurkkalista' })])) === 'many',
    'импорт: 101 «Nurkkalista» при 101 / 102 — отказ, две цели'
  );
  fx(
    badK(plan(PL, [LT('101', { name: 'Uusi' }), TP({ name: 'Pielilista' })])) === 'two',
    'импорт: два входящих на одну запись — отказ'
  );
  fx(
    badK(plan(L2, [TP({ name: 'Y' })])) === 'twin' &&
      badK(plan(L2, [LT('c', { name: 'Q' })])) === 'many' &&
      badK(plan(L2, [LT('a', { name: 'Q' })])) === 'twin',
    'импорт: цель с двойником по id — отказ; id совпадает у двух записей — отказ (критерий 25)'
  );
  ok(JSON.stringify(PL) === PL0, 'импорт: план не меняет библиотеку');
  const r1 = plan(PL, [LT('555', { name: 'Pielilista', segs: [10, 20] }), TP({ name: 'Uusi' })]);
  fx(
    r1 &&
      !r1.bad &&
      r1.rep.length === 1 &&
      r1.rep[0].j === 0 &&
      r1.add.join() === '2' &&
      r1.lib.length === 3 &&
      eq(r1.lib[0].segs, [10, 20]) &&
      eq(r1.lib[1], PL[1]) &&
      new Set(r1.lib.map(p => p.id)).size === 3 &&
      inLangs(() => plan(PL, [LT('555', { name: 'Pielilista' }), TP({ name: 'Uusi' })]).rep),
    'импорт: обычная замена по названию и новый — перечень, id без повторов, одинаково на ru/en/fi',
    r1
  );
  const r2 = plan(PL, [LT('102', { name: 'Kulma' })]);
  fx(
    r2 && !r2.bad && r2.rep.length === 1 && r2.rep[0].j === 1 && r2.rep[0].old.name === 'Nurkkalista',
    'импорт: совпадение только по id — замена с прежней записью для показа обеих подписей',
    r2
  );
  const OK = [LT('o', { name: 'Kulmalista', segs: [110, 120] })];
  const r3 = LG.map(l => ((S.lang = l), plan([LT('o', { name: own[l], segs: [110, 120] })], [LT('n', A70)])));
  fx(
    r3.every(r => r && !r.bad && !r.rep.length && r.lib.length === 2 && eq(r.lib[0].segs, [110, 120])),
    'импорт: безымянный уголок 70/80 не заменяет своё «Kulmalista» / «Angle» / «Уголок» — добавляется новым',
    r3
  );
  const r4 = plan([LT('u', { ...A70, segs: [60, 90] })], [LT('n', A70)]);
  fx(r4 && !r4.bad && r4.rep.length === 1, 'импорт: безымянный уголок заменяет безымянный уголок (тот же key)');
  const r5 = plan(OK, [TP({ name: 'A' }), TP({ name: 'B' })]);
  fx(r5 && !r5.bad && !r5.rep.length && r5.lib.length === 3, 'импорт: без совпадений и без id — новые, без повторов');

  // подписи (критерии 21, 26)
  const lab = (lib, l = 'fi') => (has('tplLabels') ? M.tplLabels(lib, l) : lib.map(p => M.pname(p, l) || 'Nimetön'));
  const uniq = a => new Set(a).size === a.length;
  const LB = [
    LT('1', A70),
    LT('2', { key: 'angle', segs: [60, 90] }),
    LT('3', { ...A70, bends: [{ a: 45, d: 1 }] }, '2026-02-03T10:00:00.000Z'),
    LT('4', { ...A70, bends: [{ a: 90, d: -1 }] }),
    LT('5', { ...A70, paint: 1 }),
    LT('6', { name: 'Kulmalista' }),
    LT('7', { name: 'Kulmalista' }),
    LT('8', { key: 'hat', segs: [35, 45, 55, 45, 35], bends: [0, 0, 0, 0].map(() => ({ a: 90, d: 1 })) }),
  ];
  const LB0 = JSON.stringify(LB);
  fx(
    LG.every(l => uniq(lab(LB, l))),
    'подписи: безымянные одного вида (стороны, угол, направление, окраска) и два своих «Kulmalista» различимы на ru/en/fi',
    lab(LB)
  );
  fx(
    has('tplLabels') &&
      lab(LB)[0].startsWith('Kulmalista') &&
      lab(LB)[0].includes('70/80') &&
      lab(LB)[1].includes('60/90'),
    'подписи: у безымянного — фактические стороны',
    lab(LB)
  );
  ok(JSON.stringify(LB) === LB0, 'подписи: данные шаблонов не меняются');
  // аудит блока 4: номер «(n)» не совпадает со своим названием вида «X (1)»; названия, различимые только числом пробелов
  // внутри (на экране выглядят одинаково), получают номер; своё название — как введено
  // до исправления — xfail (коммит с проверками XFAIL)
  const sp = s => s.replace(/\s+/g, ' ');
  const LX = [LT('a', { name: 'X' }), LT('b', { name: 'X' }), LT('c', { name: 'X (1)' })];
  const LS = [LT('d', { name: 'A B' }), LT('e', { name: 'A  B' }), LT('f', { name: 'A B (1)' })];
  const LX0 = JSON.stringify([LX, LS]);
  ok(
    LG.every(l => uniq(lab(LX, l)) && lab(LX, l)[2] === 'X (1)'),
    'подписи: два «X» и своё «X (1)» — окончательные подписи разные, у своего «X (1)» номера нет',
    lab(LX)
  );
  ok(
    LG.every(l => uniq(lab(LS, l).map(sp)) && lab(LS, l)[2] === 'A B (1)'),
    'подписи: «A B» и «A  B» (два пробела) на экране различимы, своё «A B (1)» — без номера',
    lab(LS)
  );
  ok(JSON.stringify([LX, LS]) === LX0, 'подписи (аудит): данные шаблонов не меняются');

  // совместимость экспорта с 2.1.5 (критерий 24 и уточнение решения 46)
  const v215 = lib =>
    has('tpl215Issues')
      ? M.tpl215Issues(lib)
          .map(x => x.m)
          .sort()
          .join()
      : 'нет tpl215Issues';
  const C = [
    [[TP(A70), TP({ name: 'Kulmalista 50×50' })], 'FI'],
    [[TP(A70), TP({ name: 'Angle 50×50' })], 'EN'],
    [[TP(A70), TP({ name: 'Уголок 50×50' })], 'RU'],
    [[TP({}), TP({ name: 'Nimetön' })], 'FI'],
    [[TP({ key: 'foo' }), TP({ name: 'Untitled' })], 'EN'],
    [[TP({}), TP({ name: 'Без названия' })], 'RU'],
    [[TP({}), TP({ key: 'foo' })], 'EN,FI,RU'],
    [[TP({ key: 'z' }), TP({ name: 'Z-lista' })], 'FI'],
    [[TP({ key: 'sCap' }), TP({ name: 'Joint cover' })], 'EN'],
    [[TP({ key: 'constructor' }), TP({ name: 'Nimetön' })], 'FI'],
    [[TP(A70), TP({ name: 'Kulmalista' }), TP({ name: 'Oma' })], ''],
  ];
  const cv = C.map(([l]) => v215(l));
  fx(
    C.every(([, w], i) => cv[i] === w) && inLangs(() => C.map(([l]) => v215(l))),
    'экспорт: правило имени 2.1.5 (30 встроенных и «Nimetön» / «Untitled» / «Без названия») на ru/en/fi',
    cv
  );
  const T215 = M.TPL215;
  fx(
    !!T215 &&
      Object.keys(M.NAMES).every(k =>
        LG.every((l, j) => T215.names[k][j] === (k === 'angle' ? BTN215.angle[j] : M.NAMES[k][l]))
      ) &&
      Object.keys(T215.names).length === 10 &&
      LG.every((l, j) => T215.untitled[j] === { ru: 'Без названия', en: 'Untitled', fi: 'Nimetön' }[l]),
    'экспорт: таблица названий 2.1.5 — 30 встроенных (уголок с «50×50») и три запасных'
  );
  S.lang = keepLang;
}

section('числа на документах как в расчёте (итоговый аудит шага 5: A — длина, B — толщина, C — стороны и гибы)');
{
  // ожидаемые строки заданы вручную, а не функциями приложения; пробелы (в том числе разделитель тысяч) убираются
  const keepLang = S.lang,
    keepOrder = S.order,
    keepSheet = S.sheet;
  const ns = s => String(s).replace(/\s/g, ''),
    LG = ['ru', 'fi', 'en'],
    loc = (s, l) => (l === 'en' ? s.replace(/,/g, '.') : s);
  const pr = (segs, angs, x = {}) => ({
    key: '',
    name: '',
    segs,
    bends: angs.map(a => ({ a, d: 1 })),
    paint: 1,
    rot: 0,
    ...x,
  });
  const IT = (id, len, prof, x = {}) => ({
    id,
    prof,
    len,
    qty: 1,
    mat: 'paint',
    color: 'RAL 9002',
    t: 0.5,
    note: '',
    ...x,
  });
  const ord = items => {
    S.order = { id: 'n', createdAt: '', head: {}, groups: [], items };
    S.sheet = { w: 1250, l: 2500 };
  };
  const svgTx = (p, lang, o = {}) =>
    [...M.svgProfile(p, 600, 400, { ...M.pageSvg, fs: 14, lang, ...o }).matchAll(/<text[^>]*>([^<]*)</g)].map(m =>
      ns(m[1])
    );
  S.lang = 'ru';

  // C: 416,66 × 3 — стороны, развёртка, гибы, чертёж на трёх языках
  const c3 = pr([416.66, 416.66, 416.66], [90, 90]);
  const c3s = LG.map(l => [ns(M.sidesText(c3, l)), ns(M.marksText(c3, 'x', l, 'g'))]);
  ok(
    LG.every((l, i) => c3s[i][0] === loc('416,66/416,66/416,66', l)),
    'C: стороны 416,66 / 416,66 / 416,66 на ru/fi/en',
    c3s
  );
  ok(
    LG.every((l, i) => c3s[i][1].startsWith(loc('416,66', l)) && c3s[i][1].includes('·' + loc('833,32', l))),
    'C: гибы от края 416,66 и 833,32 на ru/fi/en',
    c3s
  );
  ok(
    LG.every(l => svgTx(c3, l).filter(s => s === loc('416,66', l)).length === 3),
    'C: на чертеже три подписи 416,66',
    svgTx(c3, 'ru')
  );
  ok(
    near(M.blank(c3), 1249.98) && near(M.bendMarks(c3)[1].pos, 833.32),
    'C: расчёт развёртки и гибов — 1249,98 и 833,32'
  );
  // габарит — фактический размер до целого мм (решение 53); дробных сторон в новых данных нет
  ok(
    svgTx({ ...c3, dims: [{ a: 0, b: 1, ax: 'h' }] }, 'ru').filter(s => s === '417').length === 1,
    'C: габарит вдоль стороны 416,66 — 417',
    svgTx({ ...c3, dims: [{ a: 0, b: 1, ax: 'h' }] }, 'ru')
  );
  ok(
    svgTx(pr([50, 50], [135], { dims: [{ a: 0, b: 2, ax: 'h' }] }), 'ru').includes('85'),
    'габарит с наклонной стороной (85,3553…) — 85',
    svgTx(pr([50, 50], [135], { dims: [{ a: 0, b: 2, ax: 'h' }] }), 'ru')
  );

  // углы: дробный угол не округляется ни на чертеже, ни в гибах
  const a2 = pr([50, 50], [92.55]);
  ok(
    ns(M.angText(a2, 'x', 'ru')) === '92,55°' &&
      ns(M.marksText(a2, 'x', 'ru', 'g')).endsWith('g87,45°(92,55°)') &&
      svgTx(a2, 'ru').includes('92,55°'),
    'угол 92,55° — на чертеже, в углах и гибах (87,45°)',
    [M.angText(a2, 'x', 'ru'), M.marksText(a2, 'x', 'ru', 'g')]
  );
  const a1 = pr([50, 50], [92.5]);
  ok(
    ns(M.angText(a1, 'x', 'ru')) === '92,5°' && ns(M.marksText(a1, 'x', 'ru', 'g')).endsWith('g87,5°(92,5°)'),
    'угол 92,5° — 92,5° и гиб 87,5°'
  );

  // A: перечень исключённых — длина и развёртка
  ord([IT('x', 416.6, pr([2800], []))]);
  const ex = LG.map(l => ns(M.exclLines(M.nestOrder(), l)[0]));
  ok(
    ex[0].includes('2800×416,6мм') && ex[1].includes('2800×416,6mm') && ex[2].includes('2,800×416.6mm'),
    'A: перечень исключённых — 2800 × 416,6 мм на ru/fi/en',
    ex
  );
  // A: расчёт — шесть деталей 416,6 в одной полосе 2499,6 мм
  ord([IT('a', 416.6, pr([30, 150, 30, 10], [90, 90, 90]), { qty: 6 })]);
  const st = M.nestOrder().sheets[0].strips;
  ok(
    st.length === 1 && st[0].pcs.length === 6 && st[0].pcs.every(p => p.l === 416.6) && near(st[0].used, 2499.6),
    'A: расчёт — 6 деталей по 416,6 мм в одной полосе (2499,6 мм)'
  );
  // B: 0,45 и 0,5 — разные группы раскроя и формы
  ord([IT('p', 1000, pr([50, 50], [90]), { t: 0.45 }), IT('q', 1000, pr([50, 50], [90]))]);
  ok(
    M.nestOrder()
      .sheets.map(s => s.t)
      .join() === '0.45,0.5' && M.shapeList().length === 2,
    'B: расчёт — 0,45 и 0,5 на разных листах и в разных формах'
  );

  // целые остаются простыми
  const i3 = pr([50, 160, 2500], [90, 135]);
  ok(
    LG.every(
      l =>
        ns(M.sidesText(i3, l)) === (l === 'en' ? '50/160/2,500' : '50/160/2500') &&
        ns(M.angText(i3, 'x', l)) === '90°/135°' &&
        !/[.,]\d*0(\D|$)/.test(ns(M.marksText(i3, 'x', l, 'g')))
    ),
    'целые стороны и углы — без десятичных знаков и лишних нулей'
  );
  const z = pr(['50,0', '50.50', '50,25'], ['90,0', 90]);
  ok(
    ns(M.sidesText(z, 'ru')) === '50/50,5/50,25',
    '«50,0» → 50, «50.50» → 50,5, «50,25» → 50,25',
    M.sidesText(z, 'ru')
  );

  // двоичные хвосты: 0,1 + 0,2 и 40 сторон; развёртка — по подписи безымянного шаблона (больше 4 сторон)
  const lbl = segs => {
    const p = pr(
      segs,
      segs.slice(1).map(() => 90),
      { id: 'l', createdAt: '' }
    );
    return ns(M.tplLabels([p], 'ru')[0]);
  };
  ok(
    /300,3$/.test(lbl([0.1, 0.2, 100, 100, 100])),
    '0,1 + 0,2 + 300 → 300,3 без хвоста',
    lbl([0.1, 0.2, 100, 100, 100])
  );
  ok(
    ns(M.marksText(pr([0.1, 0.2, 5], [90, 90]), 'x', 'ru', 'g')).includes('·0,3↑') ||
      ns(M.marksText(pr([0.1, 0.2, 5], [90, 90]), 'x', 'ru', 'g')).includes('·0,3↓'),
    'гиб на 0,1 + 0,2 → 0,3 без хвоста'
  );
  // случайные стороны с 0–4 знаками после запятой: напечатанные стороны складываются в напечатанные гибы и развёртку
  let sd = 7,
    bad = null;
  const rnd = n => (sd = (sd * 48271) % 2147483647) % n;
  const big = (s, k = 6) => {
    const [a, b = ''] = s.split(',');
    return BigInt(a + b.padEnd(k, '0'));
  };
  for (let k = 0; k < 400 && !bad; k++) {
    const n = 5 + rnd(36),
      segs = Array.from({ length: n }, () => +(rnd(3000) + '.' + String(rnd(10000)).padStart(4, '0').slice(0, rnd(5)))),
      p = pr(
        segs,
        segs.slice(1).map(() => 90),
        { id: 'l', createdAt: '' }
      ),
      ss = ns(M.sidesText(p, 'ru')).split('/'),
      ms = ns(M.marksText(p, 'x', 'ru', 'g'))
        .split('·')
        .map(s => s.split(/[↑↓]/)[0]);
    let sum = 0n;
    ss.forEach((s, i) => {
      if (big(s) !== big(String(segs[i]).replace('.', ','))) bad = bad || ['сторона', segs[i], s];
      sum += big(s);
      const shown = i < n - 1 ? ms[i] : lbl(segs).match(/[\d,]+$/)[0];
      if (big(shown) !== sum) bad = bad || [i < n - 1 ? 'гиб' : 'развёртка', segs, shown];
    });
  }
  ok(!bad, '400 случайных профилей: стороны, гибы от края и развёртка на бумаге складываются точно', bad);
  // перенос не рвёт число на разделителе тысяч: «2 500» — не «2» и «500»
  const wr = M.layWrap(
    M.sidesText(pr([1250, 2500, 3000, 1100], [90, 90, 90]), 'fi') + ' mm',
    95,
    (f, s) => s.length * 10,
    ''
  );
  ok(
    eq(
      wr.map(s => s.replace(/\u00a0/g, '_')),
      ['1_250 /', '2_500 /', '3_000 /', '1_100 mm']
    ),
    'перенос строки не разрывает число на разделителе тысяч',
    wr
  );
  // форматирование не меняет данные
  const j0 = JSON.stringify([c3, a2, z, i3]);
  [c3, a2, z, i3].forEach(p => [M.sidesText(p), M.marksText(p, 'x', 'ru', 'g'), M.svgProfile(p, 300, 200, M.pageSvg)]);
  ok(JSON.stringify([c3, a2, z, i3]) === j0, 'подписи не меняют профиль');
  S.lang = keepLang;
  S.order = keepOrder;
  S.sheet = keepSheet;
}

console.log(
  fails
    ? `\nОШИБОК: ${fails} (проверок пройдено: ${oks}, XFAIL: ${xfails})`
    : `\nВСЁ В ПОРЯДКЕ: ${oks} проверок` + (xfails ? ` (XFAIL — известных багов: ${xfails})` : '')
);
process.exit(fails ? 1 : 0);
