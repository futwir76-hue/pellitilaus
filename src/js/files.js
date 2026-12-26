/* Файлы: сохранить или поделиться, экспорт и импорт шаблонов. */
/* имя файла: дата и время до секунды по местному времени — каждый файл со своим именем, телефон не предлагает заменить */
const stamp = () => {
  const d = new Date(),
    z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
};
const fname = ext => `${SH[S.sheetLang].file}-${stamp()}.${ext}`;
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 5000);
}
const canShareFiles = () => {
  try {
    return !!(
      navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })
    );
  } catch (e) {
    return false;
  }
};
// поделиться файлом: true — отправлено, 'cancel' — человек отменил (2.1.4: не «Отправлено»), false — так нельзя
// (тогда скачивание); другая ошибка (например, NotAllowedError) — исключение
async function shareBlob(blob, name, type) {
  const f = new File([blob], name, { type });
  if (!(navigator.canShare && navigator.canShare({ files: [f] }))) return false;
  try {
    await navigator.share({ files: [f], title: name });
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancel';
    throw e;
  }
  return true;
}
async function exportFile(kind, share) {
  status(t('preparing'));
  let blob, name;
  try {
    blob = await buildFile(kind);
    name = fname(kind);
  } catch (e) {
    status(t('saveFail') + (kind === 'pdf' && !window.jspdf ? t('pdfLib') : ''));
    return;
  }
  // отправка: отмена — «Отправка отменена», ошибка — «Не получилось отправить»; в обоих случаях без скачивания
  if (share) {
    let r;
    try {
      r = await shareBlob(blob, name, kind === 'pdf' ? 'application/pdf' : 'image/png');
    } catch (e) {
      status(t('sendFail'));
      return;
    }
    if (r === 'cancel') {
      status(t('sendCancel'));
      return;
    }
    if (r) {
      status(t('sentTo', { f: name }));
      return;
    }
  }
  try {
    saveBlob(blob, name);
    status(t('savedTo', { f: name }));
  } catch (e) {
    status(t('saveFail'));
  }
}
async function tplExport() {
  if (!S.lib.length) {
    toast(t('tplNone'));
    return;
  }
  const blob = new Blob(
      [
        JSON.stringify(
          {
            app: 'pellitilaus',
            kind: 'templates',
            v: DATA_V,
            appVersion: APP_VERSION,
            exportedAt: now(),
            templates: S.lib,
          },
          null,
          1
        ),
      ],
      { type: 'application/json' }
    ),
    name = `pellitilaus-templates-${stamp()}.json`;
  try {
    const r = await shareBlob(blob, name, 'application/json');
    if (r === 'cancel') {
      toast(t('sendCancel'), true);
      return;
    }
    if (r) return;
  } catch (e) {}
  saveBlob(blob, name);
}
/* Импорт шаблонов (2.1.5, решение 44; решение 46, блок 4): всё или ничего — файл проверяется по rules.js целиком (повтор
   названия или id в файле, новая версия, неверное или сверх пределов — отказ); затем план tplImportPlan: несколько
   целей, двойник цели, два входящих на одну цель — отказ с причиной; без совпадений — импорт сразу; замены — только
   после подтверждения перечнем «Новые / Заменят ваши» (при разных подписях — обе). Даты — по решению 42 (tplDates).
   Сначала записывается новая библиотека, показывается после удачной записи; при отмене и ошибке — прежняя */
const TI = { pl: null, n: 0, was: '', k: 0, rnd: 0 }; // rnd — сколько дробных мм и градусов округлено
$('#tplFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (Store.lock) {
    toast(t('tplLock'));
    return;
  }
  let d;
  try {
    d = JSON.parse(await f.text());
  } catch (err) {
    toast(t('tplBad'));
    return;
  }
  // повреждённый файл не должен бросить исключение мимо отказа: любая ошибка — «файл не подходит», библиотека прежняя
  let list, pl, rnd;
  try {
    const bad = tplFileIssues(d);
    if (bad.length) {
      toast(bad[0].f === 'file' && bad[0].k === 'none' ? t('tplBad') : t('tplNo', { r: issuesText(bad) }));
      return;
    }
    list = Array.isArray(d) ? d : d.templates;
    rnd = intData({ lib: list });
    pl = tplImportPlan(S.lib, list);
  } catch {
    toast(t('tplBad'));
    return;
  }
  if (pl.bad) {
    toast(t('tplNo', { r: issuesText(pl.bad) }));
    return;
  }
  if (!pl.rep.length) {
    tiCommit(pl, list.length, rnd);
    return;
  }
  Object.assign(TI, { pl, n: list.length, was: JSON.stringify(S.lib), rnd });
  openBs('bsMenu', t('tplImport'), tiHtml(), 'timp');
  tiArm();
});
/* Перечень подтверждения. Обе подписи («ваша ← из файла») — если совпадение не по названию (только по id) или подписи
   разные; решает основание совпадения (tplSame), а не вид подписи (повторный аудит блока 4). Подписи, различимые
   только пробелами («A B» и «A  B»), показываются с отмеченными пробелами (.sp) — иначе на экране они одинаковы. */
const tiSp = s => esc(s).replace(/\s/g, '<span class="sp"> </span>');
// строка словаря с уже готовым HTML в подстановках: текст словаря экранируется, подстановки — нет
function tiT(k, v) {
  const z = {};
  for (const n in v) z[n] = '\u0001' + n + '\u0002';
  return esc(t(k, z)).replace(/\u0001(\w+)\u0002/g, (m, n) => v[n]);
}
function tiHtml() {
  const a = tplLabels(S.lib),
    b = tplLabels(TI.pl.lib),
    rep = TI.pl.rep.map(r => {
      const x = a[r.j],
        y = b[r.j],
        ws = x !== y && tplSp(x) === tplSp(y),
        lb = s => (ws ? tiSp(s) : esc(s));
      return x !== y || !tplSame(r.old, TI.pl.lib[r.j])
        ? tiT('tiFrom', { a: lb(x), b: lb(y) })
        : tiT('tiQ', { n: esc(x) });
    }),
    add = TI.pl.add.map(i => t('tiQ', { n: b[i] }));
  return (
    `<p class="hint">${esc(t('tiH'))}</p><p class="warnt">${tiT('tiRep', { n: rep.length, l: rep.join(', ') })}</p>` +
    (add.length ? `<p class="hint">${esc(t('tiNew', { n: add.length, l: add.join(', ') }))}</p>` : '') +
    `<div class="acts"><button class="btn" data-act="bsClose">${esc(t('cancel'))}</button>` +
    `<button class="btn pri" data-act="tiGo" disabled>${esc(t('tiGo'))}</button></div>`
  );
}
// «Заменить и добавить» — через 400 мс после показа перечня
function tiArm() {
  const k = ++TI.k;
  setTimeout(() => {
    const b = BS.cur === 'timp' && TI.k === k && $('#bsMenuB [data-act=tiGo]');
    if (b) b.disabled = false;
  }, 400);
}
function tiRender() {
  if (BS.cur !== 'timp' || !TI.pl) return;
  $('#bsMenuT').textContent = t('tplImport');
  $('#bsMenuB').innerHTML = tiHtml();
  tiArm();
}
function tiCommit(pl, n, rnd) {
  if (Store.lock) return toast(t('tplLock'));
  if (!persist({ lib: pl.lib })) return toast(t('tplImpNoSave'));
  S.lib = pl.lib;
  TI.pl = null;
  if (BS.cur === 'timp') closeBs();
  renderChips();
  toast(t('tplImported', { n }) + (rnd ? '. ' + t('rndNote', { n: rnd }) : ''), true, rnd ? 9000 : undefined);
}
A.tiGo = () => {
  if (BS.cur !== 'timp' || !TI.pl) return;
  // библиотека изменилась после показа перечня — план устарел
  if (JSON.stringify(S.lib) !== TI.was) return toast(t('tiStale'));
  tiCommit(TI.pl, TI.n, TI.rnd);
};
