/* Состояние приложения S: всё, что на экране и сохраняется. */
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
// позиция в правке — по id, не по номеру (2.1.4): номер сдвигается от «Копии» и удаления. Индекс или −1:
// такой позиции нет или id повторяется — тогда правка не перезаписывает ничего, а добавляется новой позицией
function editPos() {
  const id = S.editId,
    l = S.order.items;
  if (!id) return -1;
  const i = l.findIndex(x => x.id === id);
  return i >= 0 && !l.some((x, k) => k > i && x.id === id) ? i : -1;
}
