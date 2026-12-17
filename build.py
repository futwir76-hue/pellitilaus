#!/usr/bin/env python3
"""Сборка приложения в docs/ (GitHub Pages).
Склеивает исходники в ОДИН docs/index.html: разметка src/index.html + стили src/css/ + модули src/js/
(в порядке JS ниже, все в одном блоке { } — общая область видимости, как в прежнем едином файле),
встраивает шрифты и jsPDF (страница работает без сети и даже как один файл),
ставит версию из VERSION в страницу и в имя кэша service worker."""
import base64, os, re, shutil
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC, OUT, VEN = (os.path.join(ROOT, d) for d in ('src', 'docs', 'vendor'))
version = open(os.path.join(ROOT, 'VERSION')).read().strip()

RANGES = {
    'latin': 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    'cyrillic': 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
}
FONTS = [('Fira Sans', 400, 'fira-sans-{}-400-normal.woff2'),
         ('Fira Sans', 600, 'fira-sans-{}-600-normal.woff2'),
         ('Fira Sans Condensed', 700, 'fira-sans-condensed-{}-700-normal.woff2')]

css = []
for fam, weight, pattern in FONTS:
    for subset, rng in RANGES.items():
        with open(os.path.join(VEN, 'fonts', pattern.format(subset)), 'rb') as f:
            b64 = base64.b64encode(f.read()).decode()
        css.append(f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{weight};font-display:swap;"
                   f"src:url(data:font/woff2;base64,{b64}) format('woff2');unicode-range:{rng}}}")

# Стили — по порядку, в один <style>.
CSS = ['css/app.css']
# Модули скрипта — порядок важен: константы (const) должны быть объявлены раньше, чем их используют
# при загрузке страницы. Функции (function) видны во всём блоке, их порядок не важен.
# Сначала чистые расчёты без DOM (их же проверяет dev/test_calc.js), потом интерфейс, последним — запуск.
JS = [
    'js/util.js',                      # утилиты, константы, числа и форматирование
    'js/i18n/ru.js', 'js/i18n/en.js', 'js/i18n/fi.js',  # словари по языкам
    'js/i18n/i18n.js',                 # сборка UI / SH / NAMES, t(), склонения
    'js/presets.js',                   # встроенные шаблоны, пример заказа
    'js/state.js',                     # состояние S
    'js/geometry.js',                  # геометрия, SVG-чертёж
    'js/dims.js',                      # габаритные размеры
    'js/calc.js',                      # развёртка, гибы от края, листы, итоги
    'js/groups.js',                    # группы деталей: проёмы, метки, порядок
    'js/nest.js',                      # раскрой листа для всего заказа
    'js/sketch.js',                    # распознавание наброска
    'js/rules.js',                     # правила ввода и импорта: пределы, проверки (2.1.5)
    'js/storage.js',                   # Store, формат данных, apply()
    'js/ui/lang.js',                   # тема, язык интерфейса
    'js/ui/editor.js',                 # вкладка «Профиль»
    'js/ui/order.js',                  # вкладка «Заказ»
    'js/ui/sheet.js',                  # вкладка «Лист заказа»
    'js/ui/actions.js',                # кнопки data-act, toast / status
    'js/ui/groups.js',                 # группы: «Добавить в», окно группы, проёмы
    'js/pdf.js',                       # лист заказа, PDF / PNG, данные в PDF, импорт
    'js/files.js',                     # сохранить / поделиться, файлы шаблонов
    'js/ui/tabs.js',                   # вкладки по #hash
    'js/ui/sketch.js',                 # вкладка «Эскиз»
    'js/ui/angles.js',                 # частые углы
    'js/main.js',                      # запуск
]
def src(rel):
    return open(os.path.join(SRC, rel), encoding='utf-8').read()
used = {os.path.relpath(os.path.join(d, n), SRC).replace(os.sep, '/')
        for d, _, ns in os.walk(os.path.join(SRC, 'js')) for n in ns if n.endswith('.js')}
assert used == set(JS), f'модули не в списке JS или списка нет на диске: {sorted(used ^ set(JS))}'

html = src('index.html')
assert html.count('/*FONTS*/') == 1 and html.count('/*CSS*/') == 1 and html.count('/*JS*/\n') == 1
html = html.replace('/*CSS*/', '\n' + ''.join(src(c) for c in CSS))
js = ''
for rel in JS:
    code = src(rel)
    assert '</script' not in code, rel
    js += f'// ==== {rel} ====\n' + code
html = html.replace('/*JS*/\n', js)
# предыдущая версия для отката: archive/X.Y.Z.html — собранная страница прошлого выпуска (самая новая из archive/).
# Публикуется как docs/v/X.Y.Z/ без service worker, со ссылкой в подвале и полосой «старая версия».
# С 2.0.0 в archive/ лежит и последняя 1.x — постоянная ссылка «Старый вид (1.x)» в подвале (решение 30).
ARC = os.path.join(ROOT, 'archive')
def vkey(n): return tuple(int(x) for x in n[:-5].split('.'))
prev = sorted([n for n in os.listdir(ARC) if re.fullmatch(r'\d+\.\d+\.\d+\.html', n) and vkey(n) < vkey(version + '.html')], key=vkey) if os.path.isdir(ARC) else []
old1 = [n[:-5] for n in prev if n.startswith('1.')] if not version.startswith('1.') else []
old1 = old1[-1] if old1 else ''
prev = prev[-1][:-5] if prev else ''
html = (html.replace('/*FONTS*/', '\n'.join(css)).replace('__VERSION__', version).replace('__PREV__', prev)
        .replace('__OLD1__', old1))
jspdf = open(os.path.join(VEN, 'jspdf.umd.min.js'), encoding='utf-8').read()
assert '</script' not in jspdf
marker = '<script>\n{\n// ==== js/util.js ====\n'
assert html.count(marker) == 1
html = html.replace(marker, '<script>/* jsPDF 4.2.1, MIT licence, see LICENSE-jsPDF.txt */\n' + jspdf + '\n</script>\n' + marker)

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(os.path.join(OUT, 'icons'))
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
sw = open(os.path.join(SRC, 'sw.js'), encoding='utf-8').read().replace('__VERSION__', version)
open(os.path.join(OUT, 'sw.js'), 'w', encoding='utf-8').write(sw)
shutil.copy(os.path.join(SRC, 'manifest.webmanifest'), OUT)
for name in os.listdir(os.path.join(SRC, 'icons')):
    shutil.copy(os.path.join(SRC, 'icons', name), os.path.join(OUT, 'icons', name))
shutil.copy(os.path.join(VEN, 'LICENSE-jsPDF.txt'), OUT)
for pv in sorted({v for v in (prev, old1) if v}):
    old = open(os.path.join(ARC, pv + '.html'), encoding='utf-8').read()
    reg = "navigator.serviceWorker.register('sw.js')"
    assert old.count(reg) == 1
    bar = ('<div style="position:sticky;top:0;z-index:99;background:#d2341a;color:#fff;font:600 15px Arial,sans-serif;'
           'padding:10px 14px;display:flex;gap:12px;justify-content:space-between;align-items:center">'
           f'<span>v{pv} · vanha versio · old version · старая версия</span>'
           '<a href="../../" style="color:#fff;font-weight:700;white-space:nowrap">→ v' + version + '</a></div>')
    old = (old.replace(reg, 'Promise.resolve()').replace('href="manifest.webmanifest"', 'href="../../manifest.webmanifest"')
           .replace('href="icons/', 'href="../../icons/').replace('<body>', '<body>' + bar, 1))
    os.makedirs(os.path.join(OUT, 'v', pv))
    open(os.path.join(OUT, 'v', pv, 'index.html'), 'w', encoding='utf-8').write(old)
shutil.copy(os.path.join(VEN, 'fonts', 'OFL.txt'), os.path.join(OUT, 'LICENSE-fonts-OFL.txt'))
open(os.path.join(OUT, '.nojekyll'), 'w').close()
print(f'previous version for rollback: v{prev or "—"}' + (f'; old look (1.x): v{old1}' if old1 else ''))
print(f'built v{version}: docs/index.html {os.path.getsize(os.path.join(OUT, "index.html"))} bytes')
