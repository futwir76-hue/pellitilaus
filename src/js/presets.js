/* Встроенные шаблоны профилей и пример заказа. */
const P = (key, segs, bends, paint, rot) => ({
  key,
  name: '',
  segs,
  bends: bends.map(([a, d]) => ({ a, d })),
  paint,
  rot,
});
const PRESETS = [
  P('angle', [50, 50], [[90, 1]], -1, 0),
  P(
    'corner',
    [10, 100, 100, 10],
    [
      [0, 1],
      [90, 1],
      [0, 1],
    ],
    -1,
    0
  ),
  P(
    'ucap',
    [25, 60, 25],
    [
      [90, -1],
      [90, -1],
    ],
    1,
    90
  ),
  P(
    'z',
    [30, 40, 30],
    [
      [90, 1],
      [90, -1],
    ],
    -1,
    0
  ),
  P(
    'sill',
    [30, 150, 30, 10],
    [
      [95, 1],
      [75, -1],
      [0, -1],
    ],
    1,
    270
  ),
  P(
    'stepDrip',
    [10, 20, 10, 120, 130, 20, 10],
    [
      [0, -1],
      [150, 1],
      [150, -1],
      [90, -1],
      [90, 1],
      [150, -1],
    ],
    1,
    180
  ),
  P(
    'hat',
    [30, 40, 50, 40, 30],
    [
      [90, 1],
      [90, -1],
      [90, -1],
      [90, 1],
    ],
    1,
    0
  ),
];
const preset = i => clone(PRESETS[i]);
/* Подпись кнопки исходного встроенного шаблона (решение 46, блок 3): название из NAMES (без размеров) и, если размер
   был частью привычного названия, размер исходного профиля — кнопка создаёт именно его. Подписи — как в 2.1.5.
   В данных не хранится: у профиля по-прежнему только key и пустое name. */
const PRESET_DIM = ['angle'];
const presetLabel = (p, lang = S.lang) =>
  NAMES[p.key][lang] + (PRESET_DIM.includes(p.key) ? ' ' + p.segs.join('×') : '');
const sample = () =>
  withIds({
    id: uid(),
    createdAt: now(),
    head: { site: 'Halli B', client: 'Esimerkki Oy', contact: '', phone: '', date: '', note: '' },
    sample: true,
    items: [
      { prof: { ...preset(4), key: 'sSill' }, len: 1800, qty: 6, mat: 'paint', color: 'RAL 9002', t: 0.5, note: '' },
      { prof: { ...preset(1), key: 'sCorner' }, len: 3000, qty: 4, mat: 'paint', color: 'RAL 9002', t: 0.5, note: '' },
      { prof: { ...preset(2), key: 'sCap' }, len: 2500, qty: 10, mat: 'paint', color: 'RAL 9006', t: 0.5, note: '' },
    ],
  });
