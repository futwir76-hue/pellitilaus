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
// импорт шаблонов (2.1.5, решение 44): всё или ничего — файл проверяется по rules.js целиком (два одноимённых
// в файле, новая версия, неверное или сверх пределов — отказ); одноимённый из библиотеки заменяется, даты — по
// решению 42 (tplDates). Сначала записывается новая библиотека, показывается после удачной записи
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
  let list, lib;
  try {
    const bad = tplFileIssues(d);
    if (bad.length) {
      toast(bad[0].f === 'file' && bad[0].k === 'none' ? t('tplBad') : t('tplNo', { r: issuesText(bad) }));
      return;
    }
    list = Array.isArray(d) ? d : d.templates;
    lib = S.lib.slice();
    for (const raw of list) {
      const p = sanitizeProf(raw);
      if (!p) {
        toast(t('tplBad'));
        return;
      }
      const nm = pname(p) || t('untitled'),
        j = lib.findIndex(x => pname(x) === nm);
      if (j >= 0) lib[j] = tplDates(p, raw, lib[j]);
      else lib.push(tplDates(p, raw, null));
    }
  } catch {
    toast(t('tplBad'));
    return;
  }
  if (!persist({ lib })) {
    toast(t('tplImpNoSave'));
    return;
  }
  S.lib = lib;
  renderChips();
  toast(t('tplImported', { n: list.length }), true);
});
