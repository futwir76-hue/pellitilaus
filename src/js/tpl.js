/* Свои шаблоны (решение 46, блок 4), без DOM: правило совпадений, проверка сохранения, план импорта, подписи кнопок,
   совместимость файла с откатом 2.1.5.
   Совпадение не зависит от языка экрана: сравниваются только свои названия — точно, после обрезки пробелов, с учётом
   регистра (как в 2.1.5); безымянный совпадает с безымянным того же key; при импорте — ещё по непустому id.
   Неоднозначная замена (несколько целей, у цели двойник по названию или id, два входящих на одну цель) — отказ.
   Данные шаблонов здесь не меняются: подписи и планы считаются по копиям. */
const tplOwn = p => (isObj(p) && typeof p.name === 'string' ? p.name.trim() : '');
const tplKey = p => (isObj(p) && typeof p.key === 'string' ? p.key : '');
const tplId = p => (isObj(p) && typeof p.id === 'string' ? p.id : '');
function tplSame(a, b) {
  const x = tplOwn(a),
    y = tplOwn(b);
  return x || y ? x === y : tplKey(a) === tplKey(b);
}
// у записи j библиотеки есть двойник: то же своё название (или безымянный того же key) или тот же непустой id
const tplTwin = (lib, j) =>
  lib.some((q, k) => k !== j && (tplSame(q, lib[j]) || (tplId(q) !== '' && tplId(q) === tplId(lib[j]))));
/* сохранение p в библиотеку lib (из «Профиля» или «Эскиза», id не учитывается): name — нет своего названия;
   new — сохранить новым; rep (j) — только после явного «Заменить»; many (js) — совпадает с несколькими записями;
   twin (j) — у единственной цели есть двойник: замена неоднозначна */
function tplSaveCheck(lib, p) {
  if (!tplOwn(p)) return { k: 'name' };
  const js = [];
  lib.forEach((q, j) => tplSame(q, p) && js.push(j));
  if (!js.length) return { k: 'new' };
  if (js.length > 1) return { k: 'many', js };
  return tplTwin(lib, js[0]) ? { k: 'twin', j: js[0] } : { k: 'rep', j: js[0] };
}
/* План импорта: list — шаблоны файла, уже проверенные tplFileIssues (в файле нет повторов названий и id). Для каждого
   входящего цели — записи библиотеки, совпавшие по своему названию (безымянный — по key) или по id. 0 — новый,
   1 — замена, 2 и больше — отказ; отказ и тогда, когда у цели двойник, или на одну цель идут два входящих.
   Возвращает { bad } (проблемы для issuesText, библиотека не меняется) или { lib, add, rep }: lib — новая библиотека
   (замена — на месте цели, новые — в конце), add — номера новых в ней, rep — [{ j, old }] (old — прежняя запись).
   Даты и id — по решению 42 (tplDates). Библиотека и list не меняются. */
function tplImportPlan(lib, list) {
  const next = lib.map(clone),
    bad = [],
    used = new Map(),
    add = [],
    rep = [],
    lb = tplLabels(lib),
    inLb = tplLabels(list);
  list.forEach((raw, i) => {
    const p = sanitizeProf(raw);
    if (!p) throw new Error('tpl'); // tplFileIssues пропустил бы только объект
    const js = [];
    lib.forEach((q, j) => (tplSame(q, p) || (tplId(p) !== '' && tplId(q) === tplId(p))) && js.push(j));
    const tp = inLb[i];
    if (js.length > 1) return bad.push({ f: 'tpl', k: 'many', tp, v: js.map(j => lb[j]).join(', ') });
    if (!js.length) return add.push(next.push(tplDates(p, raw, null)) - 1);
    const j = js[0];
    if (tplTwin(lib, j)) return bad.push({ f: 'tpl', k: 'twin', tp, v: lb[j] });
    if (used.has(j)) return bad.push({ f: 'tpl', k: 'two', tp, v: lb[j], m: inLb[used.get(j)] });
    used.set(j, i);
    next[j] = tplDates(p, raw, lib[j]);
    rep.push({ j, old: lib[j] });
  });
  return bad.length ? { bad } : { lib: next, add, rep };
}
// подпись, как её видно на экране: пробелы подряд (и внутри названия) показываются одним
const tplSp = s => s.replace(/\s+/g, ' ');
/* Подписи кнопок своих шаблонов (данные не меняются): своё название как введено; у безымянного — название встроенного
   и фактические стороны («Kulmalista · 70/80»), больше 4 сторон — развёртка; если подписи совпадают (на экране —
   с точностью до пробелов: «A B» и «A  B» выглядят одинаково) — у безымянного дата создания, а если всё равно
   совпадают (у любых записей) — номер «(n)» (не хранится): наименьший, при котором подпись не совпадает ни с одной
   другой окончательной подписью — в том числе со своим названием вида «X (1)» (аудит блока 4). */
function tplLabels(lib, lang = S.lang) {
  const tx = k => fill((UI[lang] || UI.en)[k], {}),
    unnamed = lib.map(p => !tplOwn(p)),
    lb = lib.map((p, i) => {
      if (!unnamed[i]) return tplOwn(p);
      const segs = Array.isArray(p.segs) ? p.segs : [],
        base = pname({ key: tplKey(p) }, lang) || tx('untitled');
      return (
        base +
        ' · ' +
        (segs.length <= 4 ? segs.map(v => fmtD(num(v), lang)).join('/') : tx('blank') + ' ' + fmtD(blankD(p), lang))
      );
    }),
    dups = () => {
      const n = new Map();
      lb.forEach(s => n.set(tplSp(s), (n.get(tplSp(s)) || 0) + 1));
      return lb.map(s => n.get(tplSp(s)) > 1);
    };
  let d = dups();
  lb.forEach((s, i) => {
    const c = isoDate(lib[i] && lib[i].createdAt);
    if (d[i] && unnamed[i] && c) lb[i] = s + ' · ' + c.slice(8, 10) + '.' + c.slice(5, 7) + '.' + c.slice(0, 4);
  });
  d = dups();
  const taken = new Set(lb.filter((s, i) => !d[i]).map(tplSp));
  return lb.map((s, i) => {
    if (!d[i]) return s;
    let n = 1;
    while (taken.has(tplSp(s + ' (' + n + ')'))) n++;
    taken.add(tplSp(s + ' (' + n + ')'));
    return s + ' (' + n + ')';
  });
}
/* Совместимость файла шаблонов с откатом 2.1.5 (решение 46, уточнение 2026-12-21). 2.1.5 отказывает в импорте целиком,
   если два шаблона файла показаны на языке экрана одинаково: своё название без пробелов по краям, иначе название
   встроенного по key (30 строк 2.1.5, уголок — «… 50×50»), иначе «Без названия» / «Untitled» / «Nimetön». Таблица
   заморожена: это названия выпуска 2.1.5, а не текущие. Порядок языков в массивах — ru, en, fi. */
const TPL215 = {
  names: {
    angle: ['Уголок 50×50', 'Angle 50×50', 'Kulmalista 50×50'],
    corner: ['Наружный угол с загибами', 'Outside corner, hemmed', 'Ulkonurkkalista taitteilla'],
    ucap: ['Нащельник П', 'U joint cover', 'U-saumalista'],
    z: ['Z-профиль', 'Z flashing', 'Z-lista'],
    sill: ['Отлив с капельником', 'Sill flashing with drip', 'Vesipelti tippanokalla'],
    stepDrip: ['Г-отлив с загибом и капельником', 'L flashing, hem and drip', 'L-pelti taitteella ja tippanokalla'],
    hat: ['Шляпный профиль', 'Hat profile', 'Hattuprofiili'],
    sSill: ['Отлив окна', 'Window sill flashing', 'Ikkunan vesipelti'],
    sCorner: ['Наружный угол', 'Outside corner', 'Ulkonurkkalista'],
    sCap: ['Нащельник стыка', 'Joint cover', 'Saumalista'],
  },
  untitled: ['Без названия', 'Untitled', 'Nimetön'],
};
// показанное в 2.1.5 название шаблона на языке lang (j — номер языка в TPL215)
function tpl215Name(p, j) {
  const own = isObj(p) && typeof p.name === 'string' ? p.name.trim() : '',
    k = tplKey(p);
  return own || (Object.prototype.hasOwnProperty.call(TPL215.names, k) ? TPL215.names[k][j] : '') || TPL215.untitled[j];
}
// проблемы для предупреждения при экспорте: на каком языке 2.1.5 откажет и какое название повторяется (по порядку FI, EN, RU)
function tpl215Issues(lib) {
  const out = [];
  for (const L of ['fi', 'en', 'ru']) {
    const j = ['ru', 'en', 'fi'].indexOf(L),
      seen = new Set(),
      rep = new Set();
    lib.forEach(p => {
      const n = tpl215Name(p, j);
      if (seen.has(n)) rep.add(n);
      seen.add(n);
    });
    rep.forEach(n => out.push({ f: 'name', k: 'v215', v: n, m: L.toUpperCase() }));
  }
  return out;
}
