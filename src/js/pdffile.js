/* Файл PDF / PNG: данные заказа внутри PDF, «Открыть из PDF», сборка файла (buildFile). */
/* the order travels inside every PDF (document keywords), so a PDF can be opened again here or imported into a database later */
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(v) {
  v = v.replace(/-/g, '+').replace(/_/g, '/');
  while (v.length % 4) v += '=';
  const bin = atob(v),
    bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
const orderPayload = () => ({
  app: 'pellitilaus',
  kind: 'order',
  v: DATA_V,
  appVersion: APP_VERSION,
  exportedAt: now(),
  sheetLang: S.sheetLang,
  sheet: S.sheet,
  order: {
    id: S.order.id,
    createdAt: S.order.createdAt,
    head: S.order.head,
    groups: S.order.groups || [],
    items: S.order.items,
  },
});
// импорт (2.1.5, решение 44): всё или ничего — файл проверяется по rules.js целиком; сначала записывается
// проверенный заказ, и только после удачной записи он показывается. Отказ — заказ и хранилище прежние
$('#pdfFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (Store.lock) {
    toast(t('pdfLock'));
    return;
  }
  let d, m;
  try {
    const txt = new TextDecoder('latin1').decode(await f.arrayBuffer());
    m = txt.match(/pellitilaus-data:v(\d+):([A-Za-z0-9_-]+)/);
    if (!m) throw 0;
    d = JSON.parse(b64urlDecode(m[2]));
  } catch (err) {
    toast(t('pdfBad'));
    return;
  }
  // проверка и чистка повреждённого файла не должны бросить исключение мимо отказа: любая ошибка — «PDF не открыт»
  let order, sheet, sheetLang, item, n, rnd;
  try {
    const bad = orderFileIssues(d, m[1]);
    if (bad.length) {
      toast(bad[0].f === 'file' ? t('pdfBad') : t('pdfNo', { r: issuesText(bad) }));
      return;
    }
    rnd = intData({ order: d.order, sheet: d.sheet }); // дробные мм и градусы — целые; сам файл не меняется
    const items = d.order.items.map(sanitizeItem),
      h = d.order.head || {},
      head = {};
    if (items.some(x => !x)) {
      toast(t('pdfBad'));
      return;
    }
    for (const k of HEAD.map(x => x[0])) head[k] = str(h[k], TXT.head);
    const groups = sanitizeGroups(d.order.groups);
    // проверка прошла — чистка ничего не должна отбросить; отбросила — отказ, а не молчаливая потеря
    if (groups.length !== (Array.isArray(d.order.groups) ? d.order.groups.length : 0)) {
      toast(t('pdfBad'));
      return;
    }
    order = withIds({
      id: typeof d.order.id === 'string' ? d.order.id : uid(),
      createdAt: typeof d.order.createdAt === 'string' ? d.order.createdAt : now(),
      head,
      groups,
      items,
    });
    sheet = isNone(d.sheet) ? S.sheet : sheetOf(d.sheet);
    sheetLang = LANGS.includes(d.sheetLang) ? d.sheetLang : S.sheetLang;
    item = { ...(S.editId ? itemDone(S.item) : S.item), g: '', o: '' }; // открытая правка завершается
    n = items.length;
  } catch {
    toast(t('pdfBad'));
    return;
  }
  if (!persist({ order, sheet, sheetLang, item })) {
    toast(t('pdfNoSave'));
    return;
  }
  S.order = order;
  S.sheet = sheet;
  S.sheetLang = sheetLang;
  S.item = item;
  S.editId = null;
  renderAll();
  if (location.hash !== '#order') location.hash = 'order';
  toast(t('pdfLoaded', { n }) + (rnd ? '. ' + t('rndNote', { n: rnd }) : ''), true, rnd ? 9000 : undefined);
});
async function buildFile(kind) {
  const pages = await renderPages();
  if (kind === 'pdf') {
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    doc.setDocumentProperties({
      title: 'Pellitilaus ' + new Date().toISOString().slice(0, 10),
      subject: 'Pellitilaus order',
      creator: 'Pellitilaus ' + APP_VERSION,
      keywords: `pellitilaus-data:v${DATA_V}:` + b64urlEncode(JSON.stringify(orderPayload())),
    });
    pages.forEach((c, i) => {
      if (i) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    });
    return doc.output('blob');
  }
  const all = document.createElement('canvas');
  all.width = 1240;
  all.height = 1754 * pages.length;
  const x = all.getContext('2d');
  pages.forEach((c, i) => x.drawImage(c, 0, i * 1754));
  return await new Promise(r => all.toBlob(r, 'image/png'));
}
