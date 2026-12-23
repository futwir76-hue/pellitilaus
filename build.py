#!/usr/bin/env python3
"""Сборка приложения в docs/ (GitHub Pages).
Склеивает исходники в ОДИН docs/index.html: разметка src/index.html + стили src/css/ + модули src/js/
(в порядке JS ниже, все в одном блоке { } — общая область видимости, как в прежнем едином файле),
встраивает шрифты и jsPDF (страница работает без сети и даже как один файл),
ставит версию из VERSION в страницу и в имя кэша service worker."""
import base64, os, re, shutil, sys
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
    'js/sheetlay.js',                  # раскладка листа заказа по страницам (без DOM)
    'js/sketch.js',                    # распознавание наброска
    'js/rules.js',                     # правила ввода и импорта: пределы, проверки (2.1.5)
    'js/storage.js',                   # Store, формат данных, apply()
    'js/tpl.js',                       # свои шаблоны: совпадения, импорт, подписи, совместимость с 2.1.5 (без DOM)
    'js/ui/lang.js',                   # тема, язык интерфейса
    'js/ui/editor.js',                 # вкладка «Профиль»
    'js/ui/order.js',                  # вкладка «Заказ»
    'js/ui/sheet.js',                  # вкладка «Лист заказа»
    'js/ui/fields.js',                 # поля ввода: ошибки, живая правка, возврат прежнего
    'js/ui/panels.js',                 # toast, нижние панели, запрет / предупреждение перед документом
    'js/ui/tplsave.js',                # сохранение в шаблоны: панель, проверка, запись
    'js/ui/actions.js',                # кнопки data-act, status
    'js/ui/groups.js',                 # группы: «Добавить в», окно группы, проёмы
    'js/pdf.js',                       # лист заказа: текст, данные листа, рисование страниц
    'js/pdffile.js',                   # файл PDF / PNG: данные заказа внутри, «Открыть из PDF», сборка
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

# «Старый вид (1.x)» — только просмотр (решение 45): 1.19.1 при загрузке урезает группы (sanitizeGroups) и не знает
# защиту записи 2.1.4, поэтому её копия не пишет в общий pellitilaus.v1. Структура архива сверяется целиком: всё, что
# в нём обращается к localStorage, должно быть ровно этим списком, иначе сборка падает (незащищённая копия не выйдет).
RO_STORE = ['getItem(KEY)', "getItem(KEY+'.inst')", 'setItem(KEY,', "setItem(KEY+'.inst',"]
RO_SAVE = ('save(d){try{localStorage.setItem(KEY,JSON.stringify(d))}catch(e){}}',
           'save(d){window.__arcRO&&window.__arcRO()}')
# сообщения 1.x, из которых следует, что работа сохранена (ru, en, fi): в копии — «не сохранено»
RO_MSG = [
    ("tplSaved:'Шаблон «{n}» сохранён'", "tplSaved:'Шаблон «{n}» добавлен, но не сохранён (старый вид)'"),
    ("tplSaved:'Template “{n}” saved'", "tplSaved:'Template “{n}” added, but not saved (old look)'"),
    ("tplSaved:'Malli ”{n}” tallennettu'", "tplSaved:'Malli ”{n}” lisätty, mutta ei tallennettu (vanha näkymä)'"),
    ("tplImported:'Добавлено шаблонов: {n}'", "tplImported:'Добавлено шаблонов: {n} — не сохранены (старый вид)'"),
    ("tplImported:'Templates added: {n}'", "tplImported:'Templates added: {n} — not saved (old look)'"),
    ("tplImported:'Malleja lisätty: {n}'", "tplImported:'Malleja lisätty: {n} — ei tallennettu (vanha näkymä)'"),
    ("pdfLoaded:'Заказ загружен из PDF, позиций: {n}'",
     "pdfLoaded:'Заказ из PDF открыт только для просмотра, позиций: {n} — не сохранён'"),
    ("pdfLoaded:'Order loaded from PDF, items: {n}'", "pdfLoaded:'Order from PDF opened for viewing only, items: {n} — not saved'"),
    ("pdfLoaded:'Tilaus ladattu PDF:stä, rivejä: {n}'",
     "pdfLoaded:'PDF:n tilaus avattu vain katseltavaksi, rivejä: {n} — ei tallennettu'"),
    ("localOnly:'Все данные хранятся только на этом устройстве'", "localOnly:'Старый вид: изменения не сохраняются'"),
    ("localOnly:'All data stays on this device only'", "localOnly:'Old look: changes are not saved'"),
    ("localOnly:'Kaikki tiedot tallentuvat vain tähän laitteeseen'", "localOnly:'Vanha näkymä: muutoksia ei tallenneta'"),
]
# импорт PDF удался — заказ в памяти по правилам 1.x (может быть неполным): вывод наружу до перезагрузки отключается
RO_IMPORT = ("S.editIdx=-1;persist();renderAll();if(location.hash!=='#order')location.hash='order';toast(t('pdfLoaded',",
             "S.editIdx=-1;window.__arcImported&&window.__arcImported();persist();renderAll();"
             "if(location.hash!=='#order')location.hash='order';toast(t('pdfLoaded',")
# все пути вывода заказа наружу в 1.x (их перехватывает readonly.js): PDF, PNG, «Отправить PDF» — exportFile;
# «Копировать текст» — orderText → буфер обмена; лист на экране — картинки (долгое нажатие). Число вхождений —
# чтобы не появился неизвестный путь.
RO_OUT = {'exportFile(': 4, 'orderText()': 2, 'clipboard': 1, '.share(': 1, 'saveBlob(': 3, 'renderPages(': 3,
          'execCommand': 0, 'window.print': 0, 'data-act="pdf"': 1, 'data-act="png"': 1, 'data-act="sharePdf"': 1,
          'data-act="copy"': 1, 'id="pages"': 1}
# Проверки защиты — явным исключением, не assert: python -O и PYTHONOPTIMIZE не должны собрать незащищённую копию.
class ArchiveGuard(Exception):
    pass
def need(ok, msg):
    if not ok:
        raise ArchiveGuard(msg)
def read_only(old, pv):
    need(old.count("KEY='pellitilaus.v1'") == 1, f'{pv}: нет ключа pellitilaus.v1')
    calls = sorted(re.findall(r"localStorage\.((?:get|set)Item\(KEY(?:\+'[^']*')?[,)])", old))
    need(calls == sorted(RO_STORE) and old.count('localStorage') == len(RO_STORE) + 1,
         f'{pv}: обращения к localStorage не совпадают с ожидаемыми — копия «только просмотр» не собрана: {calls}')
    for a in ('sessionStorage', 'indexedDB', 'Storage.prototype'):
        need(a not in old, f'{pv}: {a}')
    for a, n in RO_OUT.items():
        need(old.count(a) == n, f'{pv}: путь вывода заказа «{a}» — {old.count(a)} вместо {n}')
    for a, b in [RO_SAVE, RO_IMPORT] + RO_MSG:
        need(old.count(a) == 1, f'{pv}: не найдено ровно один раз: {a}')
        old = old.replace(a, b)
    need(old.count('localStorage.setItem(KEY,') == 0 and old.count('__arcImported()') == 1,
         f'{pv}: запись в основной ключ осталась')
    return old
# копии архивов — до очистки docs/: структура архива не совпала → сборка падает, прежний docs/ не тронут
arc_html, ro_js = {}, src('archive/readonly.js')
try:
    need('</script' not in ro_js, 'archive/readonly.js: </script')
    for pv in sorted({v for v in (prev, old1) if v}):
        old = open(os.path.join(ARC, pv + '.html'), encoding='utf-8').read()
        arc_html[pv] = read_only(old, pv) if pv == old1 else old
        # полоса и readonly.js (блокировка вывода) встают после <body> — без него копия собралась бы без блокировки
        need(pv != old1 or old.count('<body>') == 1, f'{pv}: <body> не найден ровно один раз')
except ArchiveGuard as e:
    sys.exit('ОШИБКА сборки, docs/ не тронут: ' + str(e))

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
    old = arc_html[pv]
    reg = "navigator.serviceWorker.register('sw.js')"
    assert old.count(reg) == 1
    if pv == old1:
        ro = ro_js.replace('__ARC__', pv).replace('__VERSION__', version)
        bar = ('<div id="arcBar" role="region" aria-label="v' + pv + '" style="position:sticky;top:0;z-index:99;'
               'background:#d2341a;color:#fff;font:600 14px/1.35 Arial,sans-serif;padding:8px 12px">'
               '<div style="display:flex;gap:12px;justify-content:space-between;align-items:center">'
               f'<span class="t">v{pv} · vain katselu · view only · только просмотр</span>'
               '<a href="../../" style="color:#fff;font-weight:700;white-space:nowrap">→ v' + version + '</a></div>'
               '<div class="ro" style="font-weight:400"></div>'
               '<div class="w" hidden style="margin-top:6px;padding:4px 8px;background:#fff;color:#a01800;border-radius:4px">'
               '</div></div>\n<script>\n' + ro + '</script>\n')
    else:
        bar = ('<div style="position:sticky;top:0;z-index:99;background:#d2341a;color:#fff;font:600 15px Arial,sans-serif;'
               'padding:10px 14px;display:flex;gap:12px;justify-content:space-between;align-items:center">'
               f'<span>v{pv} · vanha versio · old version · старая версия</span>'
               '<a href="../../" style="color:#fff;font-weight:700;white-space:nowrap">→ v' + version + '</a></div>')
    assert old.count('<body>') == 1
    old = (old.replace(reg, 'Promise.resolve()').replace('href="manifest.webmanifest"', 'href="../../manifest.webmanifest"')
           .replace('href="icons/', 'href="../../icons/').replace('<body>', '<body>' + bar, 1))
    os.makedirs(os.path.join(OUT, 'v', pv))
    open(os.path.join(OUT, 'v', pv, 'index.html'), 'w', encoding='utf-8').write(old)
shutil.copy(os.path.join(VEN, 'fonts', 'OFL.txt'), os.path.join(OUT, 'LICENSE-fonts-OFL.txt'))
open(os.path.join(OUT, '.nojekyll'), 'w').close()
print(f'previous version for rollback: v{prev or "—"}' + (f'; old look (1.x): v{old1}' if old1 else ''))
print(f'built v{version}: docs/index.html {os.path.getsize(os.path.join(OUT, "index.html"))} bytes')
