#!/usr/bin/env python3
"""Builds the app into docs/ (served by GitHub Pages).
Inlines the bundled fonts and jsPDF into index.html so the page also works as a single file,
and stamps the version from VERSION into the page and the service worker cache name."""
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

html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
assert html.count('/*FONTS*/') == 1
# предыдущая версия для отката: archive/X.Y.Z.html — собранная страница прошлого выпуска (одна, самая новая).
# Публикуется как docs/v/X.Y.Z/ без service worker, со ссылкой в подвале и полосой «старая версия».
ARC = os.path.join(ROOT, 'archive')
def vkey(n): return tuple(int(x) for x in n[:-5].split('.'))
prev = sorted([n for n in os.listdir(ARC) if re.fullmatch(r'\d+\.\d+\.\d+\.html', n) and vkey(n) < vkey(version + '.html')], key=vkey) if os.path.isdir(ARC) else []
prev = prev[-1][:-5] if prev else ''
html = html.replace('/*FONTS*/', '\n'.join(css)).replace('__VERSION__', version).replace('__PREV__', prev)
jspdf = open(os.path.join(VEN, 'jspdf.umd.min.js'), encoding='utf-8').read()
assert '</script' not in jspdf
marker = '<script>\n{\nconst $=s=>'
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
if prev:
    old = open(os.path.join(ARC, prev + '.html'), encoding='utf-8').read()
    reg = "navigator.serviceWorker.register('sw.js')"
    assert old.count(reg) == 1
    bar = ('<div style="position:sticky;top:0;z-index:99;background:#d2341a;color:#fff;font:600 15px Arial,sans-serif;'
           'padding:10px 14px;display:flex;gap:12px;justify-content:space-between;align-items:center">'
           f'<span>v{prev} · vanha versio · old version · старая версия</span>'
           '<a href="../../" style="color:#fff;font-weight:700;white-space:nowrap">→ v' + version + '</a></div>')
    old = (old.replace(reg, 'Promise.resolve()').replace('href="manifest.webmanifest"', 'href="../../manifest.webmanifest"')
           .replace('href="icons/', 'href="../../icons/').replace('<body>', '<body>' + bar, 1))
    os.makedirs(os.path.join(OUT, 'v', prev))
    open(os.path.join(OUT, 'v', prev, 'index.html'), 'w', encoding='utf-8').write(old)
shutil.copy(os.path.join(VEN, 'fonts', 'OFL.txt'), os.path.join(OUT, 'LICENSE-fonts-OFL.txt'))
open(os.path.join(OUT, '.nojekyll'), 'w').close()
print(f'previous version for rollback: v{prev or "—"}')
print(f'built v{version}: docs/index.html {os.path.getsize(os.path.join(OUT, "index.html"))} bytes')
