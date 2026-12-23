/* Поля ввода: ошибка у поля, живая правка (в состояние — только допустимое), возврат прежнего значения. */
function fieldErr(id) {
  const el = $('#' + id);
  el.closest('label').classList.add('err');
  el.focus();
  // после сообщения (toast идёт следом): строка в заголовке панели меняет его высоту и прокрутку
  requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}
/* Поля с автосохранением (2.1.5, решение 44): в состояние — а значит, и в хранилище при любом persist() — попадает
   только допустимое значение. Пока человек печатает недопустимое, поле красное, а в состоянии остаётся значение до
   начала правки поля (не промежуточное); при уходе из поля недопустимое заменяется этим значением с подсказкой.
   F0 — значение в состоянии до начала правки поля. */
const F0 = new WeakMap();
// при вводе: good — можно записать; возвращает, что положить в состояние
function liveIn(el, cur, good) {
  if (!F0.has(el)) F0.set(el, cur);
  el.classList.toggle('bad', !good);
  const l = el.closest('label');
  if (l) l.classList.remove('err');
  return good;
}
// при уходе из поля (change): good — всё в порядке; иначе — прежнее значение в поле и подсказка; возвращает прежнее
function liveOut(el, good, hint) {
  const had = F0.has(el),
    v0 = F0.get(el);
  F0.delete(el);
  el.classList.remove('bad');
  if (good) return undefined;
  if (had) el.value = v0 ?? '';
  if (hint) toast(hint);
  liveRev = { el, hint: hint || '' };
  return v0;
}
/* Неверное значение, которое вернуло к прежнему это же нажатие (аудит 2.1.5, замечание 7): касание «Добавить»
   прямо из неверного поля сначала уводит из него фокус (change раньше click). Такое нажатие не должно молча
   добавить позицию с прежним значением — add() отказывает один раз. Сбрасывается в начале каждого нажатия и
   клавиши: уход из поля раньше (Tab, другое поле) прежнее значение уже показал — повторное «Добавить» работает. */
let liveRev = null;
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => (liveRev = null), true);
// для add(): неверное поле ещё в фокусе (уход из него не случился) — уйти из него, как при касании кнопки;
// значение вернулось к прежнему этим нажатием — подсказка (в строке панели), поле в фокусе с красной подписью,
// true (ничего не делать)
function liveStop(msg) {
  const ae = document.activeElement;
  if (ae && ae.classList && ae.classList.contains('bad')) ae.blur();
  const r = liveRev;
  liveRev = null;
  if (!r) return false;
  toast(t(msg, { r: r.hint }));
  if (document.contains(r.el)) {
    const l = r.el.closest('label');
    if (l) l.classList.add('err');
    r.el.focus();
    r.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  return true;
}
// поле заново заполнено из состояния — правка закончена
function liveReset(el) {
  F0.delete(el);
  el.classList.remove('bad');
}
// профиль после изменения q (было before): новые или выросшие проблемы — подсказка и false
function profWorse(q, before, msg) {
  const l = newIssues(profIssues(q), profIssues(before));
  if (!l.length) return false;
  toast(msg ? t(msg, { r: issuesText(l) }) : issuesText(l));
  return true;
}
