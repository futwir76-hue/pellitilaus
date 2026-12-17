#!/usr/bin/env node
/* Проверка, что форматирование не изменило код (этап 1.1, шаг 3; решение 43).

   node dev/fmt_check.js <база> [--allow-added=файл,файл]   — сравнение «до» (git show <база>:файл) и рабочей копии
   node dev/fmt_check.js <база> --lint [--list]               — диагностика ESLint склеенного скрипта до и после

   Что сравнивается: каждый модуль из списка JS в build.py, dev/test_calc.js и весь скрипт приложения из
   docs/index.html вместе с внешним блоком { … }; плюс docs/index.html вне этого скрипта — побайтно.
   1) Terser без сжатия и переименования (compress: false, mangle: false, comments: false) — вывод совпадает.
   2) Дерево Acorn (sourceType: 'script', ecmaVersion: 'latest') совпадает. Не сравниваются ТОЛЬКО:
      - start, end — позиции символов у всех узлов (номера строк и столбцов Acorn не строит: locations выключены);
      - raw у Literal со строкой, числом, true / false / null — их value сравнивается всегда.
      Сравниваются полностью: TemplateElement (value.raw и value.cooked), регулярные выражения (regex.pattern,
      regex.flags, raw), BigInt (bigint, raw), директивы (directive), имена, операторы, порядок, структура.
   3) Комментарии: ни один не потерян (содержимое — с точностью до пробелов); новые — ошибка, кроме файлов
      из --allow-added (они перечисляются); перемещения (порядок; Terser с comments: all) и изменения пробелов — отдельным списком (NOTE).
   Расхождение — FAIL и код выхода 1. Инструменты — точные версии через npx, без package.json: если библиотеки
   не найдены, скрипт сам перезапускается через npx. Сборка приложения (build.py) от них не зависит.
   Переводы строк CRLF в рабочей копии (Windows) читаются как LF: в git файлы хранятся с LF. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const V = { terser: '5.51.4', acorn: '8.19.2', eslint: '10.17.0' };
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const base = args.find(a => !a.startsWith('--'));
const lint = args.includes('--lint');
const allow = (args.find(a => a.startsWith('--allow-added=')) || '=').split('=')[1].split(',').filter(Boolean);
if (!base) {
  console.error('нужна база: node dev/fmt_check.js <коммит> [--lint] [--allow-added=файл]');
  process.exit(2);
}
const shell = cmd => spawnSync(cmd, { cwd: ROOT, shell: true, encoding: 'utf8', maxBuffer: 1 << 28, stdio: 'pipe' });

// библиотеки из каталога, который npx добавил в PATH (…/node_modules/.bin)
function lib(name) {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const dir = path.join(d, '..', name);
    if (path.basename(d) === '.bin' && fs.existsSync(path.join(dir, 'package.json'))) {
      const v = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
      if (v === V[name]) return require(dir);
    }
  }
  return null;
}
let terser = null;
let acorn = null;
if (!lint) {
  terser = lib('terser');
  acorn = lib('acorn');
  if (!terser || !acorn) {
    if (process.env.FMT_CHECK_NPX) {
      console.error(`не найдены terser@${V.terser} / acorn@${V.acorn}`);
      process.exit(2);
    }
    if (!args.every(a => /^[\w.\/=,~^@{}-]+$/.test(a))) {
      console.error('недопустимые символы в аргументах');
      process.exit(2);
    }
    const cmd = `npx --yes -p terser@${V.terser} -p acorn@${V.acorn} -c "node dev/fmt_check.js ${args.join(' ')}"`;
    const r = spawnSync(cmd, { cwd: ROOT, shell: true, stdio: 'inherit', env: { ...process.env, FMT_CHECK_NPX: '1' } });
    process.exit(r.status === null ? 2 : r.status);
  }
}

const sha = execFileSync('git', ['rev-parse', base], { cwd: ROOT, encoding: 'utf8' }).trim();
const before = rel =>
  execFileSync('git', ['show', `${sha}:${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
const after = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const modules = py => [...py.matchAll(/'(js\/[\w/.-]+\.js)'/g)].map(m => 'src/' + m[1]);
const SCRIPT = /<script>\n(\{\n[\s\S]*?\n\}\n)<\/script>/g;
function script(html, where) {
  const m = [...html.matchAll(SCRIPT)];
  if (m.length !== 1) throw new Error(`${where}: скрипт приложения найден ${m.length} раз`);
  return { code: m[0][1], outside: html.replace(m[0][1], '<<SCRIPT>>') };
}

let fails = 0;
const fail = (what, msg) => {
  fails++;
  console.log(`FAIL ${what}: ${msg}`);
};
const lineOf = (text, pos) => text.slice(0, pos).split('\n').length;

if (lint) runLint();
else runCompare();

async function runCompare() {
  console.log(`база ${sha}; terser ${V.terser}, acorn ${V.acorn}, node ${process.version}`);
  const listB = modules(before('build.py'));
  const listA = modules(after('build.py'));
  if (listB.join() !== listA.join()) fail('build.py', 'список модулей JS изменился');
  const htmlB = script(before('docs/index.html'), 'до');
  const htmlA = script(after('docs/index.html'), 'после');
  if (htmlB.outside !== htmlA.outside) fail('docs/index.html', 'страница вне скрипта приложения изменилась');
  else console.log('OK   docs/index.html вне скрипта — побайтно');
  const items = listA.map(f => [f, before(f), after(f)]);
  items.push(['dev/test_calc.js', before('dev/test_calc.js'), after('dev/test_calc.js')]);
  items.push(['скрипт приложения (docs/index.html)', htmlB.code, htmlA.code]);
  const notes = [];
  for (const [name, b, a] of items) {
    const ok = [await viaTerser(name, b, a, notes), viaAcorn(name, b, a), comments(name, b, a, notes)];
    if (ok.every(Boolean)) console.log(`OK   ${name}${b === a ? ' (без изменений)' : ''}`);
  }
  for (const n of notes) console.log(n);
  console.log(fails ? `ИТОГ: FAIL ${fails}` : 'ИТОГ: OK — Terser, Acorn и комментарии совпадают');
  process.exit(fails ? 1 : 0);
}

async function viaTerser(name, b, a, notes) {
  const opt = c => ({ compress: false, mangle: false, module: false, format: { ascii_only: true, comments: c } });
  const [tb, ta] = [(await terser.minify(b, opt(false))).code, (await terser.minify(a, opt(false))).code];
  if (tb !== ta) {
    let i = 0;
    while (tb[i] === ta[i]) i++;
    fail(name, `Terser: различие с позиции ${i}: «${tb.slice(i, i + 60)}» / «${ta.slice(i, i + 60)}»`);
    return false;
  }
  // тот же вывод с комментариями: различие — комментарий сместился относительно кода (не ошибка, просмотреть)
  const [cb, ca] = [(await terser.minify(b, opt('all'))).code, (await terser.minify(a, opt('all'))).code];
  if (cb !== ca) notes.push(`NOTE ${name}: комментарии сместились относительно кода (Terser comments: all)`);
  return true;
}

// Сравнение деревьев Acorn; игнорируемые поля — в шапке файла, других исключений нет.
function viaAcorn(name, b, a) {
  const parse = s => acorn.parse(s, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
  const ignored = (node, k) =>
    k === 'start' ||
    k === 'end' ||
    (k === 'raw' &&
      node.type === 'Literal' &&
      !node.regex &&
      node.bigint === undefined &&
      (node.value === null || ['string', 'number', 'boolean'].includes(typeof node.value)));
  let diff = null;
  const same = (x, y, at, nx, ny) => {
    if (diff) return false;
    const bad = why => (
      (diff = `${at}: ${why} (строка ${lineOf(b, nx.start)} до / ${lineOf(a, ny.start)} после)`),
      false
    );
    if (x instanceof RegExp || y instanceof RegExp) return String(x) === String(y) || bad('регулярное выражение');
    if (typeof x !== 'object' || typeof y !== 'object' || x === null || y === null)
      return Object.is(x, y) || bad(`${JSON.stringify(String(x))} ≠ ${JSON.stringify(String(y))}`);
    if (Array.isArray(x) !== Array.isArray(y)) return bad('массив / не массив');
    if (Array.isArray(x)) {
      if (x.length !== y.length) return bad(`длина ${x.length} ≠ ${y.length}`);
      return x.every((v, i) => same(v, y[i], `${at}[${i}]`, nx, ny));
    }
    const [n1, n2] = x.type ? [x, y] : [nx, ny];
    const kx = Object.keys(x).filter(k => !ignored(x, k));
    const ky = Object.keys(y).filter(k => !ignored(y, k));
    if (kx.join() !== ky.join()) return bad(`поля ${kx} ≠ ${ky}`);
    return kx.every(k => same(x[k], y[k], `${at}.${x.type ? x.type + '.' : ''}${k}`, n1, n2));
  };
  const [pb, pa] = [parse(b), parse(a)];
  if (!same(pb, pa, 'Program', pb, pa)) {
    fail(name, `Acorn: ${diff}`);
    return false;
  }
  return true;
}

function comments(name, b, a, notes) {
  const get = s => {
    const out = [];
    acorn.parse(s, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, onComment: out });
    return out.map(c => ({ exact: c.type + ':' + c.value, norm: c.type + ':' + c.value.replace(/\s+/g, ' ').trim() }));
  };
  const [cb, ca] = [get(b), get(a)];
  const count = (list, key) => list.reduce((m, c) => m.set(c[key], (m.get(c[key]) || 0) + 1), new Map());
  const minus = (x, y) =>
    [...x].filter(([k, n]) => n > (y.get(k) || 0)).map(([k, n]) => `${n - (y.get(k) || 0)}× ${k}`);
  const [mb, ma] = [count(cb, 'norm'), count(ca, 'norm')];
  const lost = minus(mb, ma);
  const added = minus(ma, mb);
  let ok = true;
  if (lost.length) ok = !!fail(name, `потеряны комментарии: ${lost.join(' | ').slice(0, 400)}`);
  if (added.length && !allow.some(f => name === f || name.startsWith('скрипт'))) {
    ok = !!fail(name, `новые комментарии: ${added.join(' | ').slice(0, 400)}`);
  } else if (added.length) notes.push(`NOTE ${name}: новые комментарии (разрешены --allow-added): ${added.length}`);
  const order = (l, other) =>
    l
      .filter(c => other.has(c.norm))
      .map(c => c.norm)
      .join('\n');
  if (!lost.length && order(cb, ma) !== order(ca, mb)) notes.push(`NOTE ${name}: изменился порядок комментариев`);
  const ws = cb.length === ca.length ? cb.filter((c, i) => c.exact !== ca[i].exact && c.norm === ca[i].norm).length : 0;
  if (ws) notes.push(`NOTE ${name}: пробелы внутри комментариев изменились у ${ws} шт. (содержимое то же)`);
  return ok;
}

// ESLint: склеенный скрипт до и после; сравниваются количества одинаковых сообщений (без номеров строк).
function runLint() {
  const where = (code, line) => {
    let mod = '?';
    code
      .split('\n')
      .slice(0, line)
      .forEach(l => {
        const m = l.match(/^\/\/ ==== (js\/[\w/.-]+\.js) ====$/);
        if (m) mod = m[1];
      });
    return mod;
  };
  const run = (code, label) => {
    const r = spawnSync(
      `npx --yes eslint@${V.eslint} --no-warn-ignored -c dev/eslint.config.mjs --stdin --stdin-filename app-script.js -f json`,
      { cwd: ROOT, shell: true, encoding: 'utf8', input: code, maxBuffer: 1 << 28 }
    );
    let res;
    try {
      res = JSON.parse(r.stdout);
    } catch (e) {
      console.error(`${label}: ESLint не запустился\n${r.stderr}`);
      process.exit(2);
    }
    const m = new Map();
    for (const x of res[0].messages) {
      if (x.fatal) fail(label, `ESLint не разобрал скрипт: ${x.message}`);
      // номер строки в тексте сообщения (no-shadow) — позиция: заменяется модулем, где стоит объявление
      const msg = x.message.replace(/ on line (\d+) column \d+/, (_, l) => ` (${where(code, +l)})`);
      const k = `${where(code, x.line)} | ${x.ruleId} | ${msg}`;
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  };
  console.log(
    `база ${sha}; eslint ${shell(`npx --yes eslint@${V.eslint} --version`).stdout.trim()}, node ${process.version}`
  );
  const mb = run(script(before('docs/index.html'), 'до').code, 'до');
  const ma = run(script(after('docs/index.html'), 'после').code, 'после');
  const rules = new Map();
  for (const [m, i] of [
    [mb, 0],
    [ma, 1],
  ])
    for (const [k, n] of m) {
      const r = k.split(' | ')[1];
      rules.set(r, rules.get(r) || [0, 0]);
      rules.get(r)[i] += n;
    }
  for (const [r, [x, y]] of [...rules].sort()) console.log(`${r}: до ${x}, после ${y}`);
  for (const k of new Set([...mb.keys(), ...ma.keys()]))
    if ((mb.get(k) || 0) !== (ma.get(k) || 0)) fail('ESLint', `${k}: до ${mb.get(k) || 0}, после ${ma.get(k) || 0}`);
  if (args.includes('--list')) for (const [k, n] of [...ma].sort()) console.log(`${n}× ${k}`);
  console.log(fails ? `ИТОГ: FAIL ${fails}` : 'ИТОГ: OK — сообщения ESLint до и после совпадают (с количеством)');
  process.exit(fails ? 1 : 0);
}
