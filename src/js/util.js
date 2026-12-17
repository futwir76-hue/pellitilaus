/* Утилиты и константы: короткие помощники, id, время, числа и форматирование. Без DOM, кроме $. */
const $ = s => document.querySelector(s);
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// пределы чисел (dev/SECURITY.md, раздел 0): защита от зависания на огромных числах из PDF или с клавиатуры
const LIM = { len: 30000, qty: 999, seg: 3000, t0: 0.3, t1: 5 };
// длины текстов (знаков) и количества — одни для ввода и импорта (этап 1.1, шаг 4); id и даты — служебные поля
const TXT = { name: 80, key: 20, color: 40, mat: 40, note: 200, head: 300, gname: 60, gcode: 3, id: 64, date: 40 };
const MAXN = { items: 500, groups: 200, segs: 40, dims: 12, o: 99999, parts: 9 };
const num = (v, d = 0) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return isFinite(n) ? n : d;
};
const clone = o => JSON.parse(JSON.stringify(o));
/* Правила гибки и значения по умолчанию — ОДНО место для редактора, эскиза, расчёта и подсказок.
   Поменял здесь — поменялось везде (и в текстах подсказок: они берут числа отсюда). */
const EDGE = { w: 10, nekA: 165, rest: 10 }; // полоса загиба/подгиба 10 мм; угол подгиба 165°; после подгиба от стороны остаётся ≥ 10 мм
const NEK_MIN = EDGE.w + EDGE.rest; // подгиб можно, если крайняя сторона ≥ 20 мм (19 — нельзя)
const nekOk = (side, w = EDGE.w) => num(side) >= w + EDGE.rest - 1e-9; // хватит ли стороны на подгиб полосой w
const isHem = a => num(a) < 1; // загиб 180° хранится как угол 0
const SHEET_DEF = { w: 1250, l: 2500 },
  T_DEF = 0.5; // лист и толщина по умолчанию
const nekTip = () => ({ w: EDGE.w, min: NEK_MIN }); // числа для подсказок про подгиб
const PREV = '__PREV__',
  OLD1 = '__OLD1__'; // OLD1 — последняя 1.x («Старый вид»), пока 2.x обкатывается
const RAD = Math.PI / 180,
  KEY = 'pellitilaus.v1',
  ALV = 0.255,
  LANGS = ['fi', 'en', 'ru'],
  APP_VERSION = '__VERSION__',
  DATA_V = 2;
const uid = () => {
  try {
    return crypto.randomUUID();
  } catch (e) {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
};
const now = () => new Date().toISOString();
const LOCALE = { ru: 'ru-RU', en: 'en-GB', fi: 'fi-FI' };
// введённое человеком — в сообщение не целиком (2.1.5, аудит №9): вставка в 1500 знаков в строке панели закрывала форму.
// Пробелы и переводы строк — один пробел; длиннее n знаков — начало и «…». Значение в поле и данных не трогается
const valShort = (v, n = 20) => {
  if (v == null) return v;
  const a = Array.from(String(v).replace(/\s+/g, ' ').trim());
  return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join('');
};
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
const fmt = (n, dec = 0, lang = S.lang) =>
  Number(n || 0).toLocaleString(LOCALE[lang] || 'fi-FI', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtD = (n, lang) => fmt(n, n % 1 ? 1 : 0, lang);
// длина в мм без разделителя тысяч: «2100», а не «2 100» — чтобы не читалось как «2 шт по 100»
const mmL = v => String(Math.round(num(v)));
