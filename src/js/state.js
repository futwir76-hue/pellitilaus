/* Состояние приложения S: всё, что на экране и сохраняется. */

/* Основные структуры данных (JSDoc, только описание — код не проверяет типы). Формат хранилища целиком —
   dev/ARCHITECTURE.md, «Сохранённые данные»; пределы при импорте — sanitizeItem / sanitizeProf / sanitizeGroups. */
/**
 * Профиль (сечение детали): стороны и гибы между ними.
 * @typedef {Object} Profile
 * @property {string} key встроенный шаблон (presets.js) или '' — своё
 * @property {string} name своё название ('' — по key)
 * @property {Array<number|string>} segs стороны, мм (в редакторе может быть строкой ввода)
 * @property {Array<{a: number, d: number}>} bends гибы между сторонами (segs.length − 1): a — угол в градусах
 *   (загиб 180° хранится как 0, isHem), d — направление 1 / −1
 * @property {number} paint окрашенная сторона: 1 / −1
 * @property {number} rot поворот чертежа, градусы
 * @property {Array<Object>} [dims] габаритные размеры между точками (dims.js)
 */
/**
 * Шаблон (S.lib): профиль, сохранённый пользователем, с id и датами.
 * @typedef {Profile & {id: string, createdAt: string, updatedAt: string}} Template
 */
/**
 * Позиция заказа.
 * @typedef {Object} Item
 * @property {string} id
 * @property {string} createdAt дата ISO 8601
 * @property {string} [updatedAt]
 * @property {Profile} prof
 * @property {number|string} len длина, мм
 * @property {number|string} qty количество, шт
 * @property {string} [mat] ключ материала (paint, galv, alu…) или свой текст
 * @property {string} color
 * @property {number|string} t толщина, мм
 * @property {string} note
 * @property {string} [g] id группы
 * @property {number} [o] № проёма или детали в группе
 * @property {string} [side] сторона проёма: V | O | Y | A
 * @property {number} [parts] «Частей» 2–9 для длинной детали
 */
/**
 * Группа деталей заказа (решение 22).
 * @typedef {Object} Group
 * @property {string} id
 * @property {string} createdAt
 * @property {string} name
 * @property {string} code код метки, до 3 знаков
 * @property {'open'|'plain'} kind open — проёмы, plain — обычная группа
 */
/**
 * Заказ (S.order).
 * @typedef {Object} Order
 * @property {string} id
 * @property {string} createdAt
 * @property {boolean} [sample] пример заказа (2.1.4): правки в нём не сохраняются
 * @property {{site: string, client: string, contact: string, phone: string, date: string, note: string}} head
 * @property {Group[]} [groups]
 * @property {Item[]} items
 */

// по умолчанию финский: приложение для работы в Финляндии
const S = {
  lang: 'fi',
  theme: '',
  skMode: 'free',
  skGrid: 10,
  angFreq: {},
  sheetLang: 'fi',
  prof: { ...preset(4), key: 'sSill' },
  item: { len: '', qty: 1, mat: 'paint', color: 'RAL 9002', t: T_DEF, note: '', g: '', o: '' },
  order: sample(),
  lib: [],
  sheet: { ...SHEET_DEF },
  price: { mode: 'm2', val: '', alv: false },
  editId: null,
  hl: -1,
  dhl: -1,
  dpick: null,
  hist: [],
  ts: 0,
  gf: null,
  gShut: {},
};
/* Поля «В заказ» после правки позиции (решение 52): длина, количество, примечание и «Частей» — чужие для следующей
   детали и сбрасываются; толщина, материал и цвет остаются; в простой группе — следующий свободный номер */
function itemDone(it) {
  const g = grpById(it.g),
    r = { ...it, len: '', qty: 1, note: '', parts: '' };
  if (g && g.kind !== 'open') r.o = grpFree(g.id);
  return r;
}
// позиция в правке — по id, не по номеру (2.1.4): номер сдвигается от «Копии» и удаления. Индекс или −1:
// такой позиции нет или id повторяется — тогда правка не перезаписывает ничего, а добавляется новой позицией
function editPos() {
  const id = S.editId,
    l = S.order.items;
  if (!id) return -1;
  const i = l.findIndex(x => x.id === id);
  return i >= 0 && !l.some((x, k) => k > i && x.id === id) ? i : -1;
}
