/* Правила ввода и импорта (этап 1.1, шаг 4, решение 44): одни пределы для «В заказ», полей, эскиза, PDF и шаблонов.
   Без DOM. Проверка возвращает список проблем { f: поле, k: вид, v: значение, m: предел } — пустой список: можно.
   Правило файла: поля нет — совместимость со старым форматом (значение по умолчанию); поле есть, но его пришлось бы
   молча заменить или выбросить, — проблема (импорт отклоняется целиком). Исключения — служебные поля, которые
   импорт не переносит и раньше: updatedAt позиции, createdAt / updatedAt профиля внутри позиции (копия дат шаблона). */

// число из строки поля или файла: только цифры, одна запятая или точка, знак минус; «12abc», «1 500», «2,5,3» — NaN
const NUM_RE = /^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;
function strictNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.trim();
  return NUM_RE.test(s) ? parseFloat(s.replace(',', '.')) : NaN;
}
// «нет поля» — только отсутствие (совместимость со старыми файлами); явное null — это значение, и оно проверяется
// (аудит 2.1.5: qty:null не должен становиться 1). Ни одна версия не писала null в данные заказа и шаблонов
const isNone = v => v === undefined;
const HEADK = ['site', 'client', 'contact', 'phone', 'date', 'note']; // = HEAD в ui/order.js (проверяет смоук-тест)
const ITEMK = [
  'prof',
  'len',
  'qty',
  'color',
  't',
  'note',
  'mat',
  'parts',
  'g',
  'o',
  'side',
  'id',
  'createdAt',
  'updatedAt',
];
const PROFK = ['key', 'name', 'segs', 'bends', 'paint', 'rot', 'dims', 'id', 'createdAt', 'updatedAt'];
const GROUPK = ['id', 'createdAt', 'name', 'code', 'kind'];

// число поля v в пределах [lo, hi], целое при int; out — куда добавить проблему с полем f
function chkNum(out, f, v, lo, hi, int) {
  const n = strictNum(v);
  if (isNaN(n)) out.push({ f, k: 'num', v: String(v) });
  else if (int && !Number.isInteger(n)) out.push({ f, k: 'int', v: n });
  else if (n > hi) out.push({ f, k: 'max', v: n, m: hi });
  else if (n < lo) out.push({ f, k: 'min', v: n, m: lo });
  return n;
}
// текст: строка не длиннее n знаков; нет поля — можно
function chkTxt(out, f, v, n) {
  if (isNone(v)) return;
  if (typeof v !== 'string') out.push({ f, k: 'bad', v: String(v) });
  else if (v.length > n) out.push({ f, k: 'len', v: v.length, m: n });
}
const chkKeys = (out, o, keys) => {
  for (const k in o) if (!keys.includes(k)) out.push({ f: 'field', k: 'unknown', v: k });
};
// служебный id / дата: строка не длиннее предела; нет — выдадим свои (как раньше)
const chkId = (out, f, v, n) => {
  if (!isNone(v) && (typeof v !== 'string' || v === '' || v.length > n)) out.push({ f, k: 'bad', v: String(v) });
};

// профиль: стороны, гибы, окраска, поворот, размеры — то, что импорт сохранил бы без изменений
function profIssues(p) {
  const out = [];
  if (!isObj(p) || !Array.isArray(p.segs) || !p.segs.length) return [{ f: 'prof', k: 'none' }];
  chkKeys(out, p, PROFK);
  const n = p.segs.length;
  if (n > MAXN.segs) out.push({ f: 'segs', k: 'max', v: n, m: MAXN.segs });
  p.segs.forEach(v => chkNum(out, 'seg', v, 0, LIM.seg));
  if (!Array.isArray(p.bends) || p.bends.length !== n - 1)
    out.push({ f: 'bends', k: 'bad', v: (p.bends || []).length });
  else
    p.bends.forEach(b => {
      if (!isObj(b)) return out.push({ f: 'ang', k: 'bad', v: String(b) });
      chkKeys(out, b, ['a', 'd']);
      chkNum(out, 'ang', b.a, 0, 180);
      if (b.d !== 1 && b.d !== -1) out.push({ f: 'dir', k: 'bad', v: String(b.d) });
    });
  if (!isNone(p.paint) && p.paint !== 1 && p.paint !== -1) out.push({ f: 'paint', k: 'bad', v: String(p.paint) });
  if (!isNone(p.rot)) {
    const r = strictNum(p.rot);
    if (!(Math.abs(r) < 360)) out.push({ f: 'rot', k: 'bad', v: String(p.rot) });
  }
  chkTxt(out, 'key', p.key, TXT.key);
  chkTxt(out, 'name', p.name, TXT.name);
  chkId(out, 'id', p.id, TXT.id);
  if (!isNone(p.dims)) {
    if (!Array.isArray(p.dims)) out.push({ f: 'dims', k: 'bad', v: typeof p.dims });
    else {
      if (p.dims.length > MAXN.dims) out.push({ f: 'dims', k: 'max', v: p.dims.length, m: MAXN.dims });
      // размер, который fixDims исправил бы или выбросил, — проблема (fixDims сам ничего не обрезает молча)
      const q = { segs: p.segs, dims: clone(p.dims) };
      fixDims(q);
      const ok =
        (q.dims || []).length === p.dims.length &&
        p.dims.every((d, i) => {
          const e = q.dims[i];
          return (
            isObj(d) &&
            Object.keys(d).every(k => ['a', 'b', 'ax', 's', 'k'].includes(k)) &&
            d.a === e.a &&
            d.b === e.b &&
            d.ax === e.ax &&
            (isNone(d.s) ? !('s' in e) : d.s === e.s) &&
            (isNone(d.k) ? !('k' in e) : d.k === e.k)
          );
        });
      if (!ok) out.push({ f: 'dims', k: 'bad', v: p.dims.length });
    }
  }
  return out;
}

// позиция заказа (из PDF или собранная «В заказ»)
function itemIssues(it) {
  if (!isObj(it)) return [{ f: 'prof', k: 'none' }];
  const out = profIssues(it.prof);
  chkKeys(out, it, ITEMK);
  if (!isNone(it.len)) chkNum(out, 'len', it.len, 0, LIM.len);
  if (!isNone(it.qty)) chkNum(out, 'qty', it.qty, 1, LIM.qty, true);
  if (!isNone(it.t)) chkNum(out, 't', it.t, LIM.t0, LIM.t1);
  chkTxt(out, 'color', it.color, TXT.color);
  chkTxt(out, 'note', it.note, TXT.note);
  if (!isNone(it.mat) && (typeof it.mat !== 'string' || it.mat.trim().length > TXT.mat))
    out.push(
      typeof it.mat === 'string'
        ? { f: 'mat', k: 'len', v: it.mat.trim().length, m: TXT.mat }
        : { f: 'mat', k: 'bad', v: String(it.mat) }
    );
  if (!isNone(it.parts) && it.parts !== '') chkNum(out, 'parts', it.parts, 2, MAXN.parts, true);
  const hasG = !isNone(it.g) && it.g !== '';
  if (hasG) chkId(out, 'g', it.g, TXT.id);
  if (!isNone(it.o) && it.o !== '') {
    if (hasG) chkNum(out, 'o', it.o, 1, MAXN.o, true);
    else out.push({ f: 'o', k: 'bad', v: String(it.o) });
  }
  if (!isNone(it.side) && it.side !== '' && !(hasG && SIDES.includes(it.side)))
    out.push({ f: 'side', k: 'bad', v: String(it.side) });
  chkId(out, 'id', it.id, TXT.id);
  chkId(out, 'date', it.createdAt, TXT.date);
  return out;
}

// группы заказа: нет поля — старый формат (до групп); есть — каждая с уникальным id, название и код в пределах
function groupsIssues(gs) {
  const out = [];
  if (isNone(gs)) return out;
  if (!Array.isArray(gs)) return [{ f: 'groups', k: 'bad', v: typeof gs }];
  if (gs.length > MAXN.groups) out.push({ f: 'groups', k: 'max', v: gs.length, m: MAXN.groups });
  const seen = new Set();
  gs.forEach((g, i) => {
    const at = { g: i + 1 },
      x = [];
    if (!isObj(g)) x.push({ f: 'group', k: 'bad', v: String(g) });
    else {
      chkKeys(x, g, GROUPK);
      if (typeof g.id !== 'string' || !g.id || g.id.length > TXT.id) x.push({ f: 'id', k: 'bad', v: String(g.id) });
      else if (seen.has(g.id)) x.push({ f: 'id', k: 'dup', v: g.id });
      else seen.add(g.id);
      chkId(x, 'date', g.createdAt, TXT.date);
      chkTxt(x, 'gname', g.name, TXT.gname);
      if (!isNone(g.code)) {
        if (typeof g.code !== 'string' || /\s/.test(g.code)) x.push({ f: 'gcode', k: 'bad', v: String(g.code) });
        else if (g.code.length > TXT.gcode) x.push({ f: 'gcode', k: 'len', v: g.code.length, m: TXT.gcode });
      }
      if (!isNone(g.kind) && g.kind !== 'open' && g.kind !== 'plain')
        x.push({ f: 'kind', k: 'bad', v: String(g.kind) });
    }
    x.forEach(p => out.push(Object.assign(p, at)));
  });
  return out;
}

// версия данных файла: маркер PDF и v внутри должны совпадать; новее DATA_V — «обновите приложение»
function verIssues(v, mark) {
  const vs = [v, mark].filter(x => !isNone(x));
  if (vs.some(x => Number.isInteger(+x) && +x > DATA_V))
    return [{ f: 'ver', k: 'newer', v: Math.max(...vs.map(Number)) }];
  if (vs.some(x => +x !== DATA_V) || (vs.length === 2 && +vs[0] !== +vs[1]))
    return [{ f: 'ver', k: 'bad', v: vs.join(' / ') }];
  return [];
}

// данные заказа из PDF (d — разобранный JSON, mark — номер версии из маркера pellitilaus-data:v<N>)
function orderFileIssues(d, mark) {
  if (!isObj(d) || d.kind !== 'order' || !isObj(d.order) || !Array.isArray(d.order.items))
    return [{ f: 'file', k: 'none' }];
  // из PDF (есть маркер): версия внутри данных обязательна и числом — её писали все версии с 1.1.0
  if (mark !== undefined && typeof d.v !== 'number') return [{ f: 'ver', k: 'bad', v: String(d.v) }];
  const out = verIssues(d.v, mark);
  if (out.length) return out;
  chkKeys(out, d, ['app', 'kind', 'v', 'appVersion', 'exportedAt', 'sheetLang', 'sheet', 'order']);
  const o = d.order;
  chkKeys(out, o, ['id', 'createdAt', 'head', 'groups', 'items']);
  chkId(out, 'id', o.id, TXT.id);
  chkId(out, 'date', o.createdAt, TXT.date);
  if (!isNone(o.head)) {
    if (!isObj(o.head)) out.push({ f: 'head', k: 'bad', v: typeof o.head });
    else {
      chkKeys(out, o.head, HEADK);
      HEADK.forEach(k => chkTxt(out, 'head', o.head[k], TXT.head));
    }
  }
  if (!isNone(d.sheet)) {
    const s = d.sheet;
    if (!isObj(s)) out.push({ f: 'sheet', k: 'bad', v: typeof s });
    else {
      chkKeys(out, s, ['w', 'l', 'ov']);
      ['w', 'l'].forEach(k => {
        if (!(strictNum(s[k]) > 0)) out.push({ f: 'sheet', k: 'bad', v: String(s[k]) });
      });
      if (!isNone(s.ov)) chkNum(out, 'ov', s.ov, 0, 1000);
    }
  }
  if (!isNone(d.sheetLang) && !LANGS.includes(d.sheetLang)) out.push({ f: 'lang', k: 'bad', v: String(d.sheetLang) });
  out.push(...groupsIssues(o.groups));
  if (o.items.length > MAXN.items) out.push({ f: 'items', k: 'max', v: o.items.length, m: MAXN.items });
  o.items.forEach((it, i) => itemIssues(it).forEach(p => out.push(Object.assign(p, { i: i + 1 }))));
  return out;
}

// заказ в приложении (для предупреждения перед PDF): то же, что проверит импорт этого PDF
const orderIssues = () =>
  orderFileIssues(
    JSON.parse(
      JSON.stringify({
        kind: 'order',
        v: DATA_V,
        sheetLang: S.sheetLang,
        sheet: S.sheet,
        order: {
          id: S.order.id,
          createdAt: S.order.createdAt,
          head: S.order.head,
          groups: S.order.groups || [],
          items: S.order.items,
        },
      })
    ),
    DATA_V
  );

/* Перед документом (решение 47): проблемы orderIssues() делятся на fix — значения, которые человек исправит сам
   (количество, длина, толщина, тексты, стороны и углы, номер в группе, число позиций и групп): PDF, отправка,
   картинка и текст не создаются, пока они есть; svc — служебные (id, даты, неизвестные поля, разметка профиля),
   их через интерфейс не исправить: прежнее предупреждение решения 44. Длину 0 и позицию без длины импорт принимает
   (старые PDF открываются), но документ без длины не создаётся. Заказ не меняется.
   У проблемы позиции lb — как её видно во вкладке «Заказ» (метка группы или #номер), sh — номер формы листа;
   fix — по порядку позиций листа, сначала заказ и группы. */
const FIXF = ['len', 'qty', 't', 'color', 'note', 'mat', 'parts', 'o', 'seg', 'segs', 'ang', 'name', 'head', 'ov'];
const FIXF0 = ['gname', 'gcode', 'groups', 'items']; // заказ и группы
const FIXK = ['num', 'int', 'max', 'min', 'len', 'zero', 'none'];
function docIssues() {
  const all = orderIssues(),
    its = S.order.items;
  its.forEach((it, k) => {
    if (!isObj(it) || all.some(x => x.i === k + 1 && x.f === 'len')) return;
    if (isNone(it.len)) all.push({ f: 'len', k: 'none', i: k + 1 });
    else if (strictNum(it.len) === 0) all.push({ f: 'len', k: 'zero', v: 0, i: k + 1 });
  });
  const fix = [],
    svc = [];
  all.forEach(x => ([...FIXF, ...FIXF0].includes(x.f) && FIXK.includes(x.k) ? fix : svc).push(x));
  if (!fix.length) return { fix, svc };
  // подписи позиций; данные, на которых порядок или формы не считаются, — без номера формы
  const ord = new Map(),
    shp = new Map();
  try {
    orderedItems().forEach((e, k) => ord.set(e.i, k));
    shapeList().forEach(sh => sh.items.forEach(e => shp.set(e.i, sh.no)));
  } catch (e) {}
  fix.forEach(x => {
    const it = x.i && its[x.i - 1];
    if (!isObj(it)) return;
    let lb = '#' + x.i;
    try {
      lb = itemRef(it, x.i - 1);
    } catch (e) {}
    if ([...lb].length > 70) lb = [...lb].slice(0, 69).join('') + '…'; // старое название группы сверх пределов
    x.lb = lb;
    if (shp.has(x.i - 1)) x.sh = shp.get(x.i - 1);
  });
  const rank = x => (x.i ? 1 + (ord.has(x.i - 1) ? ord.get(x.i - 1) : x.i + its.length) : 0);
  fix.sort((a, b) => rank(a) - rank(b));
  return { fix, svc };
}

// файл шаблонов: старый формат — массив без версии; новый — { kind: 'templates', v, templates }.
// Даты шаблонов — по решению 42 (tplDates: неверная дата → время импорта), здесь не проверяются
function tplFileIssues(d) {
  const list = Array.isArray(d) ? d : isObj(d) && Array.isArray(d.templates) ? d.templates : null;
  if (!list || !list.length) return [{ f: 'file', k: 'none' }];
  const out = [];
  if (!Array.isArray(d)) {
    out.push(...verIssues(d.v));
    if (out.length) return out;
    if (!isNone(d.kind) && d.kind !== 'templates') out.push({ f: 'file', k: 'bad', v: String(d.kind) });
    chkKeys(out, d, ['app', 'kind', 'v', 'appVersion', 'exportedAt', 'templates']);
  }
  // повторы в файле — без зависимости от языка (решение 46, блок 4): своё название (после обрезки пробелов, с учётом
  // регистра), безымянный — по key, непустой id; шаблон без id повтором не считается
  const names = new Set(),
    ids = new Set();
  list.forEach((p, i) => {
    // имя — только у объекта со строковым (или отсутствующим) name: pname на числе бросил бы исключение
    const nm =
      isObj(p) && (p.name === undefined || typeof p.name === 'string') ? pname(p) || t('untitled') : String(i + 1);
    profIssues(p).forEach(x => out.push(Object.assign(x, { tp: nm })));
    if (isObj(p)) {
      const own = typeof p.name === 'string' ? p.name.trim() : '',
        k = own ? 'n:' + own : 'k:' + (typeof p.key === 'string' ? p.key : '');
      if (names.has(k)) out.push({ f: 'name', k: 'dup', v: nm, tp: nm });
      names.add(k);
      if (typeof p.id === 'string' && p.id !== '') {
        if (ids.has(p.id)) out.push({ f: 'id', k: 'dup', v: p.id, tp: nm });
        ids.add(p.id);
      }
    }
  });
  return out;
}

/* «Не хуже прежнего» (старые данные сверх пределов): правка заменяет запись before на cur — можно, если у cur нет
   проблем, которых не было у before, и прежние не выросли. Внутри одного вида (поле + вид) значения сравниваются
   попарно по убыванию: сторона 5000 → 4000 можно, 5000 → 5100 нельзя, к одной стороне 5000 добавить вторую 4000 нельзя;
   текст 250 знаков → 240 можно. Проблемы без величины (не число, неверное значение) — только те же самые.
   Возвращает проблемы cur, которых нет у before. */
function newIssues(cur, before) {
  const key = x => x.f + '|' + x.k,
    mag = x => x.k === 'max' || x.k === 'len' || x.k === 'min',
    by = l => l.reduce((m, x) => ((m[key(x)] = (m[key(x)] || []).concat([x])), m), {}),
    B = by(before),
    out = [];
  for (const [k, xs] of Object.entries(by(cur))) {
    const ys = (B[k] || []).slice();
    if (mag(xs[0])) {
      const sgn = xs[0].k === 'min' ? -1 : 1,
        a = xs.slice().sort((p, q) => sgn * (q.v - p.v)),
        b = ys.map(y => y.v).sort((p, q) => sgn * (q - p));
      a.forEach((x, i) => {
        if (!(i < b.length && sgn * b[i] >= sgn * x.v)) out.push(x);
      });
    } else
      xs.forEach(x => {
        const j = ys.findIndex(y => String(y.v) === String(x.v));
        if (j < 0) out.push(x);
        else ys.splice(j, 1);
      });
  }
  return out;
}
// текст поля можно записать: в пределе или не длиннее прежнего значения
const txtOk = (v, n, old) => String(v ?? '').length <= Math.max(n, String(old ?? '').length);
// число поля можно записать: строго число в [lo, hi] (целое при int) или не хуже прежнего, уже сверх предела
function numOk(v, lo, hi, int, old) {
  const n = strictNum(v);
  if (isNaN(n) || (int && !Number.isInteger(n)) || n < lo) return false;
  if (n <= hi) return true;
  const o = strictNum(old);
  return !isNaN(o) && o > hi && n <= o;
}

// текст проблемы для человека: «позиция 3: сторона 5000, максимум 3000»
function issueText(x) {
  const f = t('rf_' + x.f),
    s = t('rk_' + x.k, { f, v: valShort(x.v), m: x.m });
  const at = x.lb
    ? x.sh
      ? t('rAtPos', { lb: x.lb, s: x.sh })
      : x.lb
    : x.i
      ? t('rAtItem', { n: x.i })
      : x.g
        ? t('rAtGroup', { n: valShort(x.g) })
        : x.tp
          ? t('rAtTpl', { n: valShort(x.tp) })
          : '';
  return at ? at + ': ' + s : s;
}
// несколько проблем одной строкой: первые n и «и ещё k»
function issuesText(list, n = 3) {
  const s = list.slice(0, n).map(issueText).join('; ');
  return list.length > n ? s + '; ' + t('rMore', { n: list.length - n }) : s;
}
