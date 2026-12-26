/* Хранение: адаптер Store, формат данных (DATA_V), миграция apply(), проверка входящих профилей и позиций. */
/* Storage adapter. Today: this device only (localStorage). The server version will add a
   second adapter with the same load/save shape plus sync, so the rest of the app stays as is. */
/* 2.1.4: read() различает: none — ключа нет (первое открытие), ok — данные этой версии (v:1 или DATA_V),
   newer — из более новой версии, bad — повреждены или формат неизвестен (в т. ч. пустая строка и JSON null),
   noread — хранилище не читается (это не первое открытие). Не ok и не none → lock: запись запрещена до конца сеанса,
   прочитанное (raw) не перезаписывается. err — последняя запись не удалась; ui — показать состояние (ui/actions.js) */
const Store = {
  lock: '',
  err: false,
  raw: null,
  ui() {},
  read() {
    let raw;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      return { st: 'noread' };
    }
    if (raw === null) return { st: 'none' };
    this.raw = raw;
    let d;
    try {
      d = JSON.parse(raw);
    } catch (e) {
      return { st: 'bad' };
    }
    const st = storeCheck(d);
    return st ? { st } : { st: 'ok', d };
  },
  save(d) {
    if (this.lock) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) {
      return false;
    }
  }, // сообщает, удалось ли
  /* исходная строка как есть — в новый ключ KEY.backup-<время> (существующие копии не трогаются), копия перечитана и
     совпала; иначе '' */
  copyRaw() {
    try {
      const b = KEY + '.backup-' + now().replace(/[:.]/g, '-');
      let bk = b;
      for (let i = 2; localStorage.getItem(bk) !== null; i++) bk = b + '-' + i;
      localStorage.setItem(bk, this.raw);
      return localStorage.getItem(bk) === this.raw ? bk : '';
    } catch (e) {
      return '';
    }
  },
  /* перед первой записью округлённых данных (решение 53): '' — копия есть, можно писать; иначе — причина запрета записи
     (nobackup — копия не сохранилась, stale — данные изменила другая вкладка). Такая же копия уже есть — вторая не нужна */
  backup() {
    try {
      const has = Object.keys(localStorage).some(
        k => k.startsWith(KEY + '.backup-') && localStorage.getItem(k) === this.raw
      );
      if (!has && !this.copyRaw()) return 'nobackup';
      return localStorage.getItem(KEY) === this.raw ? '' : 'stale';
    } catch {
      return 'nobackup';
    }
  },
  /* «Начать заново» — только для повреждённых (bad). Исходная строка как есть — в новый ключ KEY.backup-<время>
     (существующие копии не трогаются), копия перечитана и совпала → записываются данные d. Не вышло на любом шаге —
     основной ключ не тронут (заранее не удаляется), запись снова запрещена. Возвращает имя копии или ''.
     Основной ключ перечитывается перед копией и прямо перед записью: изменился с запуска (другая вкладка уже начала
     заново и сохранила заказ) или исчез → lock 'stale', не читается → 'noread'; ничего не пишется, нужно открыть заново */
  reset(d) {
    if (this.lock !== 'bad' || this.raw == null) return '';
    const same = () => {
      let cur;
      try {
        cur = localStorage.getItem(KEY);
      } catch (e) {
        this.lock = 'noread';
        return false;
      }
      if (cur !== this.raw) {
        this.lock = 'stale';
        return false;
      }
      return true;
    };
    if (!same()) return '';
    const bk = this.copyRaw();
    if (!bk || !same()) return '';
    this.lock = '';
    if (this.save(d)) {
      this.raw = null;
      this.err = false;
      return bk;
    }
    this.lock = 'bad';
    return '';
  },
};
/* формат сохранённого: '' — можно открыть; 'newer' — v новее DATA_V; 'bad' — не то, что пишет приложение, или то, на чём
   запуск упадёт (не объект, нет v, позиция без профиля, профиль без сторон…). Только форма, не пределы LIM и не тексты:
   необязательные поля (группы, материал, лист, цена, шаблоны, даты, id) могут отсутствовать. Частично плохое — bad целиком.
   order.sample — нет или boolean: apply() заменяет заказ примером при истинном sample, строка "false" стёрла бы заказ.
   Группы — у каждой непустой строковый id без повторов (позиции ссылаются на группу по id); число групп и длина
   названия не ограничены — интерфейс их не ограничивает */
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const profOk = p =>
  isObj(p) &&
  Array.isArray(p.segs) &&
  p.segs.length > 0 &&
  Array.isArray(p.bends) &&
  p.bends.every(isObj) &&
  (p.dims == null || (Array.isArray(p.dims) && p.dims.every(isObj)));
function storeCheck(d) {
  if (!isObj(d) || typeof d.v !== 'number') return 'bad';
  if (Number.isInteger(d.v) && d.v > DATA_V) return 'newer';
  if (d.v !== 1 && d.v !== DATA_V) return 'bad';
  const o = d.order;
  if (
    o != null &&
    !(
      isObj(o) &&
      isObj(o.head) &&
      (!('sample' in o) || typeof o.sample === 'boolean') &&
      Array.isArray(o.items) &&
      o.items.every(it => isObj(it) && profOk(it.prof)) &&
      (o.groups == null ||
        (Array.isArray(o.groups) &&
          o.groups.every(g => isObj(g) && typeof g.id === 'string' && g.id !== '') &&
          new Set(o.groups.map(g => g.id)).size === o.groups.length))
    )
  )
    return 'bad';
  if (d.lib != null && !(Array.isArray(d.lib) && d.lib.every(profOk))) return 'bad';
  if (d.prof != null && !profOk(d.prof)) return 'bad';
  for (const k of ['item', 'price', 'sheet', 'angFreq']) if (d[k] != null && !isObj(d[k])) return 'bad';
  return '';
}
// открыта правка — поля «В заказ» пишутся уже сброшенными (решение 52): editId не хранится, и после перезагрузки поля
// правленой позиции выглядели бы новой деталью (дубль). Правка при перезагрузке отменяется, позиция — как сохранена
// over — подстановка (импорт 2.1.5: сначала записать проверенное, потом показать): поля поверх состояния
const dataObj = (over = {}) => ({
  v: DATA_V,
  app: APP_VERSION,
  ts: S.ts,
  lang: S.lang,
  theme: S.theme,
  skMode: S.skMode,
  skGrid: S.skGrid,
  angFreq: S.angFreq,
  sheetLang: S.sheetLang,
  prof: S.prof,
  item: S.editId ? itemDone(S.item) : S.item,
  order: S.order,
  lib: S.lib,
  sheet: S.sheet,
  price: S.price,
  ...over,
});
/* every saved template, order and order line carries an id and timestamps, ready for a server database.
   Группы не чистятся (2.1.4): для своих данных sanitizeGroups молча отбрасывала группы (без id, повтор, сверх 200)
   и обрезала названия; импорт PDF чистит их сам до withIds. Здесь только дата создания, если её нет */
function withIds(o) {
  const t0 = now();
  o.id = o.id || uid();
  o.createdAt = o.createdAt || t0;
  if (Array.isArray(o.groups))
    o.groups.forEach(g => {
      if (g && typeof g === 'object') g.createdAt = g.createdAt || t0;
    });
  (o.items || []).forEach(it => {
    it.id = it.id || uid();
    it.createdAt = it.createdAt || t0;
  });
  return o;
}
function tplIds(p) {
  const t0 = now();
  p.id = p.id || uid();
  p.createdAt = p.createdAt || t0;
  p.updatedAt = p.updatedAt || p.createdAt;
  return p;
}
/* Старые дробные мм и градусы → целые (решение 53) прямо в d: профиль, поля позиции, заказ, шаблоны, лист и нахлёст.
   Возвращает, сколько значений изменено. Толщина, поворот вида, количество и всё остальное не трогаются; не число
   («12abc») остаётся как есть — о нём скажет проверка */
function intData(d) {
  let n = 0;
  const go = (o, k, f = rndMm) => {
      const v = strictNum(o[k]);
      if (isNaN(v) || Number.isInteger(v)) return;
      o[k] = f(v);
      n++;
    },
    pf = p => {
      p.segs.forEach((v, i) => go(p.segs, i));
      p.bends.forEach(b => go(b, 'a', rndA));
    };
  if (d.prof) pf(d.prof);
  if (d.item) go(d.item, 'len');
  if (d.order)
    d.order.items.forEach(it => {
      go(it, 'len');
      pf(it.prof);
    });
  (d.lib || []).forEach(pf);
  if (d.sheet) ['w', 'l', 'ov'].forEach(k => go(d.sheet, k));
  return n;
}
// возвращает, сколько дробных мм и градусов округлено (intData)
function apply(d) {
  if (!d || !(d.v === 1 || d.v === DATA_V)) return 0;
  for (const k of ['prof', 'item', 'order', 'lib', 'price']) if (d[k] != null) S[k] = clone(d[k]);
  if (d.sheet && num(d.sheet.w) > 0 && num(d.sheet.l) > 0) S.sheet = sheetOf(d.sheet);
  else if (num(d.coil) > 0) S.sheet.w = num(d.coil);
  if (LANGS.includes(d.lang)) S.lang = d.lang;
  if (d.theme === 'light' || d.theme === 'dark') S.theme = d.theme;
  if (d.skMode === 'pts') S.skMode = 'pts';
  if ([0, 5, 10, 20, 50].includes(d.skGrid)) S.skGrid = d.skGrid;
  if (d.angFreq && typeof d.angFreq === 'object')
    for (const k in d.angFreq) {
      const a = num(k, -1),
        c = num(d.angFreq[k]);
      if (a >= 0 && a <= 180 && c > 0) S.angFreq[String(rndA(a))] = (S.angFreq[String(rndA(a))] || 0) + c;
    }
  if (LANGS.includes(d.sheetLang)) S.sheetLang = d.sheetLang;
  if (S.item && S.item.mat == null) S.item.mat = 'paint';
  if (S.order.sample) S.order = sample();
  withIds(S.order);
  S.lib.forEach(tplIds);
  S.ts = d.ts || 0;
  return intData(S);
}
// размер листа и нахлёст стыка (ov — необязательное поле, с 1.13)
function sheetOf(r) {
  const o = { w: num(r.w), l: num(r.l) },
    ov = num(r.ov, -1);
  if (r.ov != null && ov >= 0 && ov <= 1000) o.ov = ov;
  return o;
}
// сохранить; true — записано. Запись не удалась — полоса-предупреждение, пока следующая запись не пройдёт (2.1.4)
// over (импорт, 2.1.5): записать состояние с этими полями, само состояние не меняя; S.ts — только если записано
function persist(over) {
  const ts = Date.now();
  if (!over) S.ts = ts;
  const ok = Store.save(dataObj(over ? { ...over, ts } : {}));
  if (over && ok) S.ts = ts;
  if (!Store.lock && Store.err === ok) {
    Store.err = !ok;
    Store.ui();
  }
  return ok;
}
function fixProf(p) {
  if (!Array.isArray(p.segs) || !p.segs.length) p.segs = [50];
  if (!Array.isArray(p.bends)) p.bends = [];
  p.bends = p.bends.slice(0, p.segs.length - 1);
  while (p.bends.length < p.segs.length - 1) p.bends.push({ a: 90, d: 1 });
  p.paint = p.paint < 0 ? -1 : 1;
  fixDims(p);
}
const str = (v, n) => String(v ?? '').slice(0, n);
function sanitizeProf(raw) {
  if (!raw || !Array.isArray(raw.segs) || !raw.segs.length) return null;
  const p = {
    key: typeof raw.key === 'string' ? raw.key.slice(0, TXT.key) : '',
    name: str(raw.name, TXT.name),
    segs: raw.segs.slice(0, MAXN.segs).map(v => Math.min(LIM.seg, Math.max(0, num(v)))),
    bends: (Array.isArray(raw.bends) ? raw.bends : [])
      .slice(0, MAXN.segs - 1)
      .map(b => ({ a: Math.min(180, Math.max(0, num(b && b.a, 90))), d: b && b.d < 0 ? -1 : 1 })),
    paint: raw.paint < 0 ? -1 : 1,
    rot: num(raw.rot) % 360,
  };
  if (Array.isArray(raw.dims))
    p.dims = raw.dims
      .slice(0, MAXN.dims)
      .map(d => ({ a: d && d.a, b: d && d.b, ax: d && d.ax, s: d && d.s, k: d && d.k }));
  fixProf(p);
  if (typeof raw.id === 'string' && raw.id.length <= TXT.id) p.id = raw.id;
  return p;
}
function sanitizeItem(raw) {
  const prof = raw && sanitizeProf(raw.prof);
  if (!prof) return null;
  const it = {
    prof,
    len: Math.min(LIM.len, Math.max(0, num(raw.len))),
    qty: Math.min(LIM.qty, Math.max(1, Math.round(num(raw.qty, 1)))),
    color: str(raw.color, TXT.color),
    t: Math.min(LIM.t1, Math.max(LIM.t0, num(raw.t, T_DEF) || T_DEF)),
    note: str(raw.note, TXT.note),
  };
  const mt = matKey(raw.mat);
  if (mt) it.mat = mt;
  if (typeof raw.id === 'string' && raw.id.length <= TXT.id) it.id = raw.id;
  if (typeof raw.createdAt === 'string') it.createdAt = raw.createdAt.slice(0, TXT.date);
  const pt = Math.round(num(raw.parts));
  if (pt >= 2 && pt <= MAXN.parts) it.parts = pt;
  return itemGroupFields(it, raw);
}
// дата из файла: строка ISO 8601 с часовым поясом (как пишет toISOString), иначе '' (2.1.4). Поля сверяются с календарём:
// Date.parse сам переводит невозможное (31 февраля → 3 марта), поэтому месяц, дни месяца (с високосными), часы и пояс — здесь
const isoDate = v => {
  const m =
    typeof v === 'string' &&
    v.length <= 40 &&
    /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?(Z|[+-](\d\d):(\d\d))$/.exec(v);
  if (!m) return '';
  const [y, mo, d, h, mi, s] = [1, 2, 3, 4, 5, 6].map(i => +(m[i] || 0)),
    e = new Date(0);
  e.setUTCFullYear(y, mo, 0); // e — последний день месяца mo
  return mo >= 1 &&
    mo <= 12 &&
    d >= 1 &&
    d <= e.getUTCDate() &&
    h <= 23 &&
    mi <= 59 &&
    s <= 59 &&
    (m[8] === 'Z' || (+m[9] <= 23 && +m[10] <= 59)) &&
    isFinite(Date.parse(v))
    ? v
    : '';
};
/* шаблон из файла (2.1.4): id (его переносит sanitizeProf), createdAt и updatedAt — из файла, если корректны; нет updatedAt —
   createdAt. Заменяет одноимённый old: файл без id — id прежнего; нет createdAt и id тот же — createdAt прежнего;
   нет дат — updatedAt = время замены. Неверные даты не переносятся (время импорта) */
function tplDates(p, raw, old) {
  const c = isoDate(raw && raw.createdAt),
    u = isoDate(raw && raw.updatedAt);
  if (!p.id && old && old.id) p.id = old.id;
  if (c) p.createdAt = c;
  else if (old && old.id === p.id && old.createdAt) p.createdAt = old.createdAt;
  if (u || c) p.updatedAt = u || c;
  else if (old) p.updatedAt = now();
  return tplIds(p);
}
