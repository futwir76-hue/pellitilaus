/* Тексты: словари собираются из i18n/ru.js, en.js, fi.js. UI — интерфейс, SH — лист заказа, NAMES — встроенные шаблоны.
   t() — строка интерфейса на текущем языке, pname() — название профиля, strips / sheetsWord — склонения. */
const UI = { ru: UI_RU, en: UI_EN, fi: UI_FI };
const SH = { fi: SH_FI, en: SH_EN, ru: SH_RU };
// автоматические названия встроенных профилей — без размеров: после правки сторон название не врёт (решение 46, блок 3);
// размер исходного профиля — только на кнопке шаблона (presetLabel в presets.js)
const NAMES = {};
for (const k in NAMES_RU) NAMES[k] = { ru: NAMES_RU[k], en: NAMES_EN[k], fi: NAMES_FI[k] };
const t = (k, v) => fill((UI[S.lang] || UI.en)[k] ?? UI.en[k] ?? k, v);
const pname = (p, lang = S.lang) => (p.name || '').trim() || (NAMES[p.key] && NAMES[p.key][lang]) || '';
function strips(n, lang) {
  if (lang === 'ru') {
    const a = n % 10,
      b = n % 100;
    return `${n} ${a === 1 && b !== 11 ? 'полоса' : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 'полосы' : 'полос'}`;
  }
  if (lang === 'fi') return `${n} ${n === 1 ? 'kaista' : 'kaistaa'}`;
  return `${n} ${n === 1 ? 'strip' : 'strips'}`;
}
function sheetsWord(n, lang) {
  if (lang === 'ru') {
    const a = n % 10,
      b = n % 100;
    return `${n} ${a === 1 && b !== 11 ? 'лист' : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 'листа' : 'листов'}`;
  }
  if (lang === 'fi') return `${n} ${n === 1 ? 'levy' : 'levyä'}`;
  return `${n} ${n === 1 ? 'sheet' : 'sheets'}`;
}
/* Материал позиции (решение 25): известный материал хранится ключом (paint, galv, alu…), своё — текстом.
   matKey() — из введённого текста (название на любом языке → ключ), matName() — название на нужном языке. */
const MATS = {};
for (const k in MATS_RU) MATS[k] = { ru: MATS_RU[k], en: MATS_EN[k], fi: MATS_FI[k] };
function matKey(v) {
  const s = String(v ?? '')
      .trim()
      .slice(0, TXT.mat),
    l = s.toLowerCase();
  if (!s) return '';
  if (MATS[s]) return s;
  for (const k in MATS) if (LANGS.some(g => MATS[k][g].toLowerCase() === l)) return k;
  return s;
}
const matName = (v, lang = S.lang) => (v && MATS[v] ? MATS[v][lang] : String(v || ''));
// плотность, г/см³ — для веса (известные материалы; своё и пустое — как сталь)
const matDens = v => ({ alu: 2.7, aluChk: 2.7, cu: 8.96, inox: 7.9 })[v] || 7.85;
