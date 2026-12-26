/* ---------- частые углы (▼ у поля угла) ----------
   Приложение само считает, какие углы ставятся (S.angFreq), и кладёт 5 самых частых в <datalist id="angs">:
   самый частый первым (так же и подсказки над клавиатурой). Пока истории нет — 90/135/45/120/0. */
const ANG_DEF = [90, 135, 45, 120, 0];
function angTop() {
  const f = S.angFreq,
    k = Object.keys(f)
      .map(Number)
      .sort((a, b) => f[b] - f[a] || a - b)
      .slice(0, 5);
  for (const a of ANG_DEF) if (k.length < 5 && !k.includes(a)) k.push(a);
  return k;
}
function angList() {
  const dl = $('#angs');
  if (dl)
    dl.innerHTML = angTop()
      .map(a => `<option value="${a}">`)
      .join('');
}
function angUse(v) {
  const a = num(v, -1);
  if (a < 0 || a > 180) return;
  const k = String(rndA(a));
  S.angFreq[k] = (S.angFreq[k] || 0) + 1;
  persist();
  angList();
}
// считаем угол, когда его ввели
document.addEventListener('change', e => {
  const tg = e.target;
  if (tg.dataset && (tg.dataset.k === 'A' || tg.dataset.ska != null)) angUse(tg.value);
});
