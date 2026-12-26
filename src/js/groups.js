/* Группы деталей в заказе (без DOM): группа «Проёмы» (двери, окна: проём → детали по сторонам V/O/Y/A)
   или простая группа (детали по номерам). Хранение — необязательные поля: order.groups и у позиции g / o / side.
   Метка детали: код группы + номер проёма + сторона («A12V»); в простой группе — код или название + номер («Kulmat 3»). */
const SIDES = ['V', 'O', 'Y', 'A'];
const grpList = () => S.order.groups || (S.order.groups = []);
const grpById = id => (id ? (S.order.groups || []).find(g => g.id === id) || null : null);
const grpItems = id => S.order.items.filter(it => it.g === id);
// следующий номер проёма / детали в группе
const grpNext = id => grpItems(id).reduce((m, it) => Math.max(m, num(it.o)), 0) + 1;
// то же для подстановки в поле: 99999 занят — следующего нет, поле пустое
const grpFree = id => (grpNext(id) <= MAXN.o ? grpNext(id) : '');
// одна сторона проёма из нескольких деталей (например 600 + 2000) — части: PE1Y/1, PE1Y/2 по порядку добавления
const sameSide = it =>
  it.side ? S.order.items.filter(x => x.g === it.g && num(x.o) === num(it.o) && x.side === it.side) : [];
function itemLabel(it) {
  const g = grpById(it.g);
  if (!g || !(num(it.o) > 0)) return '';
  if (g.kind !== 'open') return `${g.code || g.name} ${num(it.o)}`;
  const base = `${g.code || ''}${num(it.o)}${it.side || ''}`,
    ss = sameSide(it);
  return ss.length > 1 ? `${base}/${ss.indexOf(it) + 1}` : base;
}
// обозначение позиции — одно на экране, в документах, раскрое и сообщениях (решение 52): метка группы или «#N»,
// N — место позиции i в заказе (S.order.items), а не в листе по группам
const itemRef = (it, i = S.order.items.indexOf(it)) => itemLabel(it) || '#' + (i + 1);
// позиции в порядке групп: группы по порядку создания, внутри — по номеру и стороне V O Y A; без группы — в конце
function orderedItems() {
  const gs = S.order.groups || [],
    gi = id => {
      const k = gs.findIndex(g => g.id === id);
      return k < 0 ? 1e9 : k;
    };
  return S.order.items
    .map((it, i) => ({ it, i, g: grpById(it.g) }))
    .sort(
      (a, b) =>
        gi(a.it.g) - gi(b.it.g) ||
        (a.g && b.g ? num(a.it.o) - num(b.it.o) || SIDES.indexOf(a.it.side) - SIDES.indexOf(b.it.side) : 0) ||
        a.i - b.i
    );
}
// одинаковая форма: стороны, углы, направления и окрашенная сторона совпадают точно (размеры кратны 10, допуск не нужен)
const sameProf = (a, b) =>
  a.segs.length === b.segs.length &&
  a.segs.every((v, k) => num(v) === num(b.segs[k])) &&
  a.bends.every((x, k) => b.bends[k] && num(x.a) === num(b.bends[k].a) && x.d === b.bends[k].d) &&
  a.paint < 0 === b.paint < 0;
function sameAs(prof, skipId) {
  const f = S.order.items.find(it => it.id !== skipId && sameProf(it.prof, prof));
  return f ? itemRef(f) : '';
}
function sanitizeGroups(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw
    .slice(0, MAXN.groups)
    .map(g =>
      g && typeof g.id === 'string' && g.id.length <= TXT.id && !seen.has(g.id) && (seen.add(g.id), true)
        ? {
            id: g.id,
            createdAt: typeof g.createdAt === 'string' ? g.createdAt.slice(0, TXT.date) : now(),
            name: String(g.name ?? '').slice(0, TXT.gname),
            code: String(g.code ?? '')
              .replace(/\s+/g, '')
              .slice(0, TXT.gcode),
            kind: g.kind === 'open' ? 'open' : 'plain',
          }
        : null
    )
    .filter(Boolean);
}
// поля позиции, которые относятся к группе (к уже проверенной позиции it из сырых данных raw)
function itemGroupFields(it, raw) {
  if (raw && typeof raw.g === 'string' && raw.g && raw.g.length <= TXT.id) {
    it.g = raw.g;
    const o = Math.round(num(raw.o));
    if (o > 0) it.o = Math.min(o, MAXN.o);
    if (SIDES.includes(raw.side)) it.side = raw.side;
  }
  return it;
}
/* Лист заказа по формам (решение 24): одинаковое сечение + цвет + толщина — один чертёж, под ним все детали этой формы.
   shapeList() → [{no, prof, items:[{it, i, ref, c}]}] в порядке заказа; ref — метка или «#N», как в «Заказе» (itemRef). */
const shapeKey = it =>
  JSON.stringify([
    it.prof.segs.map(v => num(v)),
    it.prof.bends.slice(0, it.prof.segs.length - 1).map(b => [num(b.a), b.d < 0 ? -1 : 1]),
    it.prof.paint < 0 ? -1 : 1,
    String(it.color || '')
      .trim()
      .toUpperCase(),
    num(it.t, 0.5),
    matKey(it.mat),
  ]);
function shapeList() {
  const map = new Map(),
    out = [];
  orderedItems().forEach(e => {
    const key = shapeKey(e.it);
    let sh = map.get(key);
    if (!sh) {
      sh = { no: out.length + 1, prof: e.it.prof, it: e.it, items: [] };
      map.set(key, sh);
      out.push(sh);
    }
    sh.items.push({ it: e.it, i: e.i, g: e.g, ref: itemRef(e.it, e.i), c: itemCalc(e.it) });
  });
  return out;
}
const shapeNo = it => {
  const k = shapeKey(it);
  return shapeList().findIndex(s => shapeKey(s.it) === k) + 1;
};
