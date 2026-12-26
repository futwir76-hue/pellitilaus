#!/usr/bin/env python3
"""Смоук-тест собранного приложения (docs/).

Проверяет: синтаксис скрипта, загрузку без ошибок, service worker, jsPDF и шрифты,
остатки текстов чужого языка на всех вкладках, обязательную длину, расход листов,
PDF с зашитым заказом и обратную загрузку, работу без сети;
контрольные образцы старых данных из dev/fixtures/ (PDF 1.19.1 и 2.1.3, localStorage v:1 и v:2, файл шаблонов):
открываются и дают те же позиции, профили, шапку, группы, id и даты (ожидаемое — исходные данные образцов);
защиту от потери данных (dev/smoke_safety.py): правка по id, демо-заказ, ошибки записи и чтения хранилища,
«Начать заново», отмена отправки, даты шаблонов;
подвал не перекрыт нижней панелью (dev/smoke_footer.py): все вкладки, размеры окна, языки, имитация безопасной области.
правила ввода (dev/smoke_rules.py): строгие числа, длинный текст, пределы 500 / 99999, копия проёма, отсутствующая группа.
архивы в подвале (dev/smoke_archive.py): «Старый вид (1.x)» не пишет в pellitilaus.v1, PDF при неполном заказе, откат 2.1.4.
полнота раскроя (dev/smoke_cut.py): исключённые детали с причинами, «≥», отход, дробное количество — в тексте и на экране.
компоновка листа заказа (dev/smoke_pdf.py): ничего производственного не обрезано, подвал и поля, «Sivu X/N», плитки, сводка,
продолжения, неполный раскрой и исключённые в PDF.
названия встроенных профилей (dev/smoke_names.py): без устаревших размеров после правки сторон, кнопки шаблонов как в 2.1.5.
защита своих шаблонов (dev/smoke_tpl.py): без тихой замены при сохранении и импорте, сбой записи, подписи, экспорт и 2.1.5.
числа на экране и в документах (dev/smoke_num.py): дробные длина, толщина, стороны, гибы — те же, что в расчёте.
поле «Толщина» (dev/smoke_thk.py): показывает толщину, с которой позиция сохранится, в том числе не из списка.
правка позиции, обозначения и обновление (dev/smoke_order.py): завершение правки, «#N» на экране и в документах, кэш новой версии.

Нужно: pip install playwright, браузер Chrome/Chromium
(путь можно задать переменной CHROME_PATH, иначе используется браузер Playwright).
Запуск из корня репозитория:  python3 build.py && python3 dev/smoke_test.py
"""
import asyncio, functools, hashlib, json, http.server, os, re, socketserver, subprocess, sys, tempfile, threading
from smoke_safety import MSG, safety
from smoke_footer import footer
from smoke_rules import rules
from smoke_archive import archive
from smoke_cut import cut
from smoke_pdf import pdf_layout
from smoke_names import names
from smoke_tpl import tpl
from smoke_num import num_docs
from smoke_thk import thk
from smoke_order import order7
from smoke_int import whole_numbers

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, 'docs')
failures = []
passed = []
xfails = []


def check(cond, name, detail=''):
    print(('ok   ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))
    (passed if cond else failures).append(name)


def xfail(cond, known, name, bug, detail=''):
    """Временное ожидаемое падение (XFAIL) — только для подтверждённого бага bug, проверка выполняется всегда.
    cond — сама проверка; known — провал ровно такой, как у известного бага. Проверка прошла → XPASS и прогон
    падает: баг исправлен, отметку XFAIL снять. Провал другого вида → обычный FAIL."""
    if cond:
        print(f'XPASS {name}  [проверка прошла — снять отметку XFAIL: {bug}]')
        failures.append(name + ' — XPASS, снять отметку XFAIL')
    elif known:
        print(f'XFAIL {name}  [известный баг: {bug}]' + (f'  [{detail}]' if detail else ''))
        xfails.append(f'{name} — {bug}')
    else:
        check(False, name, detail)


def syntax_check():
    # каждый модуль src/js отдельно (ошибка сразу с именем файла) и собранный скрипт целиком
    try:
        bad = []
        for d, _, names in os.walk(os.path.join(ROOT, 'src', 'js')):
            for n in sorted(names):
                r = subprocess.run(['node', '--check', os.path.join(d, n)], capture_output=True, text=True)
                if r.returncode:
                    bad.append(n + ': ' + r.stderr.strip()[:200])
        check(not bad, 'синтаксис модулей src/js (node --check)', '; '.join(bad))
        html = open(os.path.join(DOCS, 'index.html'), encoding='utf-8').read()
        m = re.search(r'<script>\n\{\n([\s\S]*?)</script>', html)
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
            f.write('{\n' + m.group(1))
            path = f.name
        try:
            r = subprocess.run(['node', '--check', path], capture_output=True, text=True)
            check(r.returncode == 0, 'синтаксис собранного скрипта (node --check)', r.stderr.strip()[:200])
        finally:
            os.unlink(path)
    except FileNotFoundError:
        print('skip синтаксис: node не найден')


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass
    handler = functools.partial(Quiet, directory=DOCS)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


async def run(url):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        kw = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME_PATH') or os.path.exists('/usr/bin/google-chrome'):
            kw['executable_path'] = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
        browser = await p.chromium.launch(**kw)
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU',
                                        accept_downloads=True, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(1500)
        ev = page.evaluate

        check(await ev("typeof window.jspdf?.jsPDF") == 'function', 'jsPDF встроен')
        check(await ev("document.fonts.load('700 20px \"Fira Sans Condensed\"','Ж').then(f=>f.length>0)"), 'шрифты загружены')
        check(await ev("navigator.serviceWorker.getRegistration().then(r=>!!r)"), 'service worker')
        check(await ev("document.querySelector('#ver').textContent") ==
              open(os.path.join(ROOT, 'VERSION')).read().strip(), 'версия в подвале')

        # язык по умолчанию и тема
        check(await ev("document.documentElement.lang") == 'fi', 'по умолчанию финский (браузер ru-RU)')
        check(await ev("[...document.querySelectorAll('.lang button')].map(b=>b.dataset.lang).join()") == 'fi,en,ru',
              'порядок языков FI EN RU')
        t0 = await ev("document.documentElement.dataset.theme||''")
        await page.click('#bTheme')
        t1 = await ev("document.documentElement.dataset.theme")
        await page.click('#bTheme')
        t2 = await ev("document.documentElement.dataset.theme")
        saved = await ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).theme")
        check(t0 == '' and t1 in ('light', 'dark') and t2 != t1 and saved == t2, 'переключатель темы', f'{t0}/{t1}/{t2}/{saved}')
        await page.reload()
        await page.wait_for_timeout(800)
        check(await ev("document.documentElement.dataset.theme") == t2, 'тема запоминается')

        # шаблоны свёрнуты, открываются, после выбора закрываются
        snap = await ev("localStorage.getItem('pellitilaus.v1')")
        closed = await ev("document.querySelector('#bsMenu').hidden")
        await page.click('#bTpl')
        opened = not await ev("document.querySelector('#bsMenu').hidden")
        io = await ev("[...document.querySelectorAll('.tplio .btn')].map(b=>b.textContent+'|'+b.getAttribute('aria-label')).join()")
        await page.click('#bsMenu [data-act="preset"][data-i="0"]')
        shut = await ev("document.querySelector('#bsMenu').hidden && document.querySelector('#shade').hidden")
        check(closed and opened and shut and 'tuo|Tuo mallit' in io and 'vie|Vie mallit' in io,
              'шаблоны: свёрнуты, открываются, закрываются после выбора; tuo/vie', io)
        await page.evaluate("s=>localStorage.setItem('pellitilaus.v1',s)", snap)
        await page.reload()
        await page.wait_for_timeout(800)

        # обязательная длина (панель «В заказ» снизу)
        await page.click('#bToOrder')
        await page.click('#bAdd')
        check(await ev("document.querySelector('#ilen').closest('label').classList.contains('err')"),
              'без длины позиция не добавляется')
        await page.fill('#ilen', '40000'); await page.click('#bAdd')
        check(await ev("document.querySelector('#ilen').value") == '40000' and '30' in await ev(MSG),
              'длина больше 30 м не добавляется, подсказка с пределом')
        await page.fill('#ilen', '1000')
        await page.fill('#iqty', '12')
        strips = await ev("document.querySelector('#rStrips').textContent")
        check(strips.startswith('11'), 'деталей из листа 1250×2500 (отлив 220 × 1000 → 11)', strips)
        marks = await ev("document.querySelector('#rMarks').textContent")
        mk = marks.replace('\u00a0', ' ')  # внутри гиба — неразрывные пробелы
        check('30 ↑ taivutus 85° (95°)' in mk and '180 ↓ taivutus 105° (75°)' in mk and '210 ↓ taite' in mk and '\u00a0' in marks,
              'гибы от края: угол гиба, внутренний в скобках', mk)
        await page.click('#bAdd')
        check(await ev("document.querySelector('#ilen').value") == '' and await ev("document.querySelector('#bsOrder').hidden"),
              'длина сброшена после добавления, панель «В заказ» закрыта')

        # PDF с данными и обратная загрузка
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await ev("document.querySelector('#oHead').open=true")
        await page.fill('#hSite', 'Smoke test')
        check(await ev("document.querySelector('#oHeadS').textContent") == 'Smoke test', 'заказ: объект в заголовке свёрнутого блока')
        await ev("location.hash='sheet'")
        await page.wait_for_timeout(1500)
        async with page.expect_download() as dl:
            await page.click('#bLsMore'); await page.click('#bPdf')
        pdf_path = await (await dl.value).path()
        fn = (await dl.value).suggested_filename
        check(re.fullmatch(r'[\w-]+-\d{4}-\d\d-\d\d-\d{6}\.pdf', fn) is not None, 'имя PDF: дата и время до секунды', fn)
        await page.wait_for_timeout(200)
        check(fn in await ev("document.querySelector('#status').textContent"), 'лист: строка «Сохранено: файл → Загрузки»', await ev("document.querySelector('#status').textContent"))
        # язык листа — по кругу FI → EN → RU → FI; «?» раскрывает пояснение; страница — во весь экран и обратно
        l0 = await ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).sheetLang")
        langs = []
        for _ in range(3):
            await page.click('#bLsLang'); langs.append(await ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).sheetLang"))
        check(langs[-1] == l0 and len(set(langs)) == 3, 'лист: язык листа по кругу', ','.join([l0] + langs))
        await page.click('#bLsHelp')
        check(not await ev("document.querySelector('#lsHelp').hidden"), 'лист: «?» показывает пояснение')
        await page.click('#bLsHelp')
        await page.wait_for_timeout(1500)
        await page.click('#pages img')
        full = not await ev("document.querySelector('#pgFull').hidden")
        await page.click('#pgFull')
        check(full and await ev("document.querySelector('#pgFull').hidden"), 'лист: страница во весь экран, касание закрывает')
        raw = open(pdf_path, 'rb').read().decode('latin1')
        check(raw.startswith('%PDF') and re.search(r'pellitilaus-data:v\d+:[A-Za-z0-9_-]+', raw) is not None,
              'PDF содержит данные заказа')
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.click('[data-act=oMore]')
        await page.click('#bClear')
        check(not await ev("document.querySelector('#bsMenu').hidden"), 'очистить: первое касание только спрашивает')
        await page.click('#bClear')
        check(await ev("document.querySelector('#cnt').textContent") == '0', 'заказ очищается')
        await page.click('[data-act=oMore]')
        await page.click('#bPdfIn')
        await page.set_input_files('#pdfFile', pdf_path)
        await page.wait_for_timeout(500)
        check(await ev("document.querySelector('#cnt').textContent") == '1' and
              await ev("document.querySelector('#hSite').value") == 'Smoke test', 'заказ открывается из PDF')

        # тексты чужого языка
        await page.wait_for_timeout(3200)  # дать уведомлению исчезнуть
        for lang in ['en', 'fi', 'ru']:
            await page.click(f'.lang button[data-lang={lang}]')
            for tab in ['profile', 'order', 'sheet', 'draw']:
                await ev(f"location.hash='{tab}'")
                await page.wait_for_timeout(900 if tab == 'sheet' else 200)
                txt = await ev("document.body.innerText")
                if lang == 'ru':
                    left = set(re.findall(r'\b\w*[äöÄÖ]\w*\b', txt))
                else:
                    left = set(re.findall(r'[А-Яа-яЁё]+', txt)) - {'Русский'}
                check(not left, f'нет чужих слов: {lang}/{tab}', ', '.join(sorted(left))[:120])

        # 2.0.0: ширины 320 / 360 / 390 / 768 × fi / en / ru × светлая / тёмная — без горизонтальной прокрутки,
        # нижняя полоса и переключатели из 3 кнопок вмещают подписи
        LAY = """(()=>{const W=innerWidth,bad=[];if(document.documentElement.scrollWidth>W)bad.push('hscroll '+document.documentElement.scrollWidth);
            for(const e of document.querySelectorAll('#bar .btn,#bar .bsum')){if(e.hidden||!e.offsetParent)continue;const r=e.getBoundingClientRect();if(r.right>W+1||r.left<-1)bad.push('bar '+(e.id||e.className))}
            for(const e of document.querySelectorAll('.view:not([hidden]) .seg3 button')){if(e.scrollWidth>e.clientWidth+1)bad.push('seg3 '+e.textContent)}
            return bad.join('; ')})()"""
        lay_bad = []
        for theme in ['light', 'dark']:
            if await ev("document.documentElement.dataset.theme||''") != theme:
                await page.click('[data-act=theme]')
            for lang in ['fi', 'en', 'ru']:
                await page.click(f'.lang button[data-lang={lang}]')
                for w in [320, 360, 390, 768]:
                    await page.set_viewport_size({'width': w, 'height': 760})
                    for tab in ['profile', 'order', 'sheet', 'draw']:
                        await ev(f"location.hash='{tab}'")
                        await page.wait_for_timeout(120)
                        r = await ev(LAY)
                        if r: lay_bad.append(f'{theme}/{lang}/{w}/{tab}: {r}')
        check(not lay_bad, 'раскладка: 320–768 × fi/en/ru × светлая/тёмная', '; '.join(lay_bad)[:300])
        # низкий экран (iPhone SE): чертёж «Профиля» ≈ 30 % высоты, холст «Эскиза» ≤ 52 %
        await page.set_viewport_size({'width': 375, 'height': 667})
        await ev("location.hash='profile'"); await page.wait_for_timeout(200)
        fh = await ev("document.querySelector('#fig').getBoundingClientRect().height")
        await ev("location.hash='draw'"); await page.wait_for_timeout(200)
        kh = await ev("document.querySelector('#skw').getBoundingClientRect().height")
        check(fh <= 667 * .32 and kh <= 667 * .53, 'низкий экран: чертёж ≤ 32 %, холст ≤ 52 %', f'{fh:.0f} / {kh:.0f}')
        await page.set_viewport_size({'width': 390, 'height': 844})
        if await ev("document.documentElement.dataset.theme||''") != t0:
            await page.click('[data-act=theme]')
        await ev("location.hash='profile'"); await page.wait_for_timeout(200)

        # «Выровнять»: симметричный конёк — средняя сторона горизонтально, иначе самая длинная
        r = await ev("""(()=>{const h=(p,i)=>{const v=((geom({...p,rot:levelRot(p)}).G[i].h*180/Math.PI)%180+180)%180;return Math.min(v,180-v)<.01};
            const B=(a,d)=>a.map((x,i)=>({a:x,d:d[i]}));
            const s={segs:[10,10,20,30,20,10,10],bends:B([170,160,150,150,160,170],[-1,1,-1,-1,1,-1]),paint:1,rot:0};
            const u={segs:[50,120,30],bends:B([90,135],[1,1]),paint:1,rot:7};
            return h(s,3)&&h(u,1)&&Math.abs(levelRot(s)-20)<.01&&needLevel(s)&&!needLevel({...s,rot:200})&&!needLevel(u)&&needLevel({...s,rot:30})&&!needLevel({segs:[50,50],bends:B([90],[1]),paint:-1,rot:0})&&!needLevel({segs:[10,100,100,10],bends:B([0,90,0],[1,1,1]),paint:-1,rot:0})})()""")
        check(r is True, 'выровнять: средина / самая длинная сторона горизонтально, подсветка кнопки', str(r))

        # частые углы: у полей угла ▼ со списком из 5 частых, самый частый первым
        await ev("location.hash='profile'")
        await page.wait_for_timeout(200)
        d0 = await ev("[...document.querySelectorAll('#angs option')].map(o=>o.value).join()")
        await page.click('#chain [data-act=selSide][data-i="0"]')
        check(d0 == '90,135,45,120,0' and await ev("document.querySelector('#A0').getAttribute('list')") == 'angs',
              'частые углы: список по умолчанию', d0)
        for _ in range(2):
            await page.fill('#A0', '160')
            await page.dispatch_event('#A0', 'change')
        d1 = await ev("[...document.querySelectorAll('#angs option')].map(o=>o.value).join()")
        f = await ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).angFreq['160']")
        check(d1.startswith('160,') and len(d1.split(',')) == 5 and f == 2, 'частые углы: запоминаются', f'{d1} / {f}')
        await page.reload()
        await page.wait_for_timeout(800)
        check((await ev("document.querySelector('#angs option').value")) == '160', 'частые углы: после перезапуска')

        # набросок пальцем (эксперимент): Г-образная линия → 2 стороны и гиб 90°
        r = await ev("""(()=>{const P=[];for(let i=0;i<=50;i++)P.push([50,50+i*4]);for(let i=1;i<=50;i++)P.push([50+i*4,250]);
            const p=sketchRecognize(P);return p&&p.segs.length+'/'+p.bends.map(b=>b.a).join()})()""")
        check(r == '2/90', 'набросок: распознаётся уголок', str(r))
        r = await ev("""(()=>{const P=[[52,212],[46,212],[40,212],[35,209],[34,206],[35,203],[40,200]];for(let i=1;i<=50;i++)P.push([40+i*4,200]);
            for(let i=1;i<=30;i++)P.push([240,200+i*4]);const p=sketchRecognize(P);return p&&p.bends.map(b=>b.a).join()})()""")
        check(r == '0,90', 'набросок: крючок на конце → загиб', str(r))

        # эскиз «по точкам»: три касания → 2 стороны, угол 90° (линии с привязкой)
        await ev("location.hash='draw'")
        await page.wait_for_timeout(300)
        check(not await ev("document.querySelector('#skHelp').hidden"), 'эскиз: подсказка «?» при первом открытии')
        await page.click('[data-act=skHelpOk]')
        await page.click('#skMP')
        check(await ev("document.querySelector('#skHelp').hidden"), 'эскиз: «Понятно» прячет подсказку насовсем')
        await ev("scrollTo(0,0)")
        bx = await page.locator('#skc').bounding_box()
        async def tap(x, y):
            await ev("scrollTo(0,0)")
            await page.mouse.click(bx['x'] + x, bx['y'] + y)
        for x, y in [(60, 60), (62, 200), (220, 203)]:
            await tap(x, y)
        segv = "skOut().segs.join()"
        angv = "skOut().bends.map(b=>b.a).join()"
        r = await ev("skOut().segs.length+'/'+" + angv)
        check(r == '2/90', 'эскиз по точкам: ровные линии и угол', r)
        check(await ev("document.querySelector('#skOv svg') && document.querySelectorAll('#skOv text').length>=3"),
              'эскиз: чертёж с подписями поверх холста')
        # сетка 10 мм (клетка 20 px): точки прилипают к узлам, размеры в мм; смена шага не меняет мм
        check(await ev(segv) == '70,80', 'эскиз: сетка 10 мм → размеры в мм', await ev(segv))
        async def grid(n):
            await page.click('#skCell'); await page.click(f'#bsMenu [data-act=skGrid][data-n="{n}"]')
        await grid(20)
        check(await ev(segv) == '70,80' and '20' in await ev("document.querySelector('#skCell').textContent"),
              'эскиз: шаг сетки 20 — мм те же, подпись на кнопке', await ev(segv))
        await grid(0)
        check(await ev(segv) == '90,100', 'эскиз: без сетки — по пропорции', await ev(segv))
        await grid(10)
        # вид: приблизить, вписать, колесо, «✋» — размеры в мм не меняются, новые точки не ставятся
        await page.click('[data-act=skZin]')
        await page.click('[data-act=skVFit]')
        await page.mouse.move(bx['x'] + 150, bx['y'] + 150)
        await page.mouse.wheel(0, -300)
        await page.click('#skPan')
        await page.mouse.move(bx['x'] + 100, bx['y'] + 100); await page.mouse.down()
        await page.mouse.move(bx['x'] + 160, bx['y'] + 140, steps=4); await page.mouse.up()
        await page.click('#skPan')
        check(await ev(segv) == '70,80', 'эскиз: масштаб и сдвиг вида не меняют размеры', await ev(segv))
        # подгиб 165° в эскизе: 10 мм из крайней стороны; с загибом на том же краю — либо одно, либо другое
        async def skedge(e, k):
            await page.click(f'#skChain [data-act=skEdgeSel][data-e={e}]')
            await page.click(f'#skCard [data-act=skEdgeSet][data-k="{k}"]')
        await skedge('s', 'nek')
        r1 = await ev(segv) + '|' + await ev(angv)
        await skedge('s', 'hem')
        r2 = await ev(segv) + '|' + await ev(angv)
        await skedge('s', '')
        await skedge('e', 'nek')
        r3 = await ev(segv) + '|' + await ev(angv)
        # полоса и угол края правятся (как в 1.19)
        await page.fill('#skEL', '15'); await page.fill('#skEA', '150')
        r4 = await ev(segv) + '|' + await ev(angv)
        await skedge('e', '')
        check(r4 == '70,65,15|90,150', 'эскиз: полоса и угол края', r4)
        check(r1 == '10,60,80|165,90' and r2 == '10,70,80|0,90' and r3 == '70,70,10|90,165' and await ev(segv) == '70,80',
              'эскиз: подгиб 165° в начале и в конце, загиб его заменяет', ' / '.join([r1, r2, r3]))
        # угол из карточки: на месте остаётся самая длинная сторона (80, горизонтально)
        rot0 = await ev("skOut().rot")
        await page.click('#skChain [data-act=skSel][data-i="0"]')
        await page.click('#skCard [data-act=skAng][data-a="135"]')
        p135 = await ev("(()=>{const p=skOut();return [p.bends[0].a,Math.round(dirOf(p,1))%360,p.rot].join()})()")
        check(p135.startswith('135,0,') and str(rot0) != p135.split(',')[2], 'эскиз: угол 135° — длинная сторона на месте', f'{rot0} → {p135}')
        await page.fill('#skL', '50')
        check(await ev(segv) == '50,80', 'эскиз: длина из карточки', await ev(segv))
        # ↶ ↷ — только для холста: точка, «Очистить»
        await tap(150, 60)
        n3 = await ev("skOut().segs.length")
        await page.click('#skUn')
        n2 = await ev("skOut().segs.length+'|'+" + segv)
        await page.click('#skRe')
        n3b = await ev("skOut().segs.length")
        await page.click('#skUn')
        check(n3 == 3 and n2 == '2|50,80' and n3b == 3, 'эскиз: ↶ убирает точку, ↷ возвращает, числа не теряются', f'{n3} {n2} {n3b}')
        await page.click('#skClr')
        cl = await ev("skOut()")
        await page.click('#skUn')
        check(cl is None and await ev(segv) == '50,80', 'эскиз: «Очистить» возвращается ↶')
        # «Фото» — заглушка; «⋯» → окраска
        await page.click('#skMPh')
        check(not await ev("document.querySelector('#skPhoto').hidden") and await ev("document.querySelector('#skPhoto button').disabled"), 'эскиз: «Фото» — заглушка «В разработке»')
        await page.click('#skMP')
        check(await ev(segv) == '50,80', 'эскиз: после «Фото» рисунок на месте')
        pa = await ev("skOut().paint")
        await page.click('[data-act=skMore]'); await page.click('#bsMenu [data-act=skFlipP]')
        check(await ev("skOut().paint") == -pa, 'эскиз: «⋯» → окраска на другую сторону')
        await page.click('#bTake')
        await page.wait_for_timeout(300)
        check(await ev("location.hash") == '#profile' and await ev("document.querySelector('#pnD').classList.contains('flash')"),
              'эскиз → профиль: подсветка панели «Размеры»')
        await ev("location.hash='draw'")
        await page.wait_for_timeout(200)
        await page.click('#skMF')
        await ev("location.hash='profile'")

        # габаритные размеры: расчёт и подгонка стороны (профиль как на скрине бригады)
        r = await ev("""(()=>{const B=(a,d)=>a.map((x,i)=>({a:x,d:d[i]}));
            const p={segs:[50,100,120,100,40],bends:B([150,90,90,135],[-1,-1,1,1]),paint:1,rot:30};
            const h={a:0,b:2,ax:'h'},v={a:0,b:3,ax:'v'},r1=dimSolve(p,h,150),r2=dimSolve(p,v,100),r3=dimSolve(p,{a:2,b:3,ax:'h'},50),
              r4=dimSolve(p,{a:0,b:2,ax:'h',s:0},150),r5=dimSolve(p,{a:0,b:4,ax:'d'},300);
            const q=JSON.parse(JSON.stringify(p));q.segs[r5.j]=r5.L;
            return [dimVal(p,h).toFixed(1),r1.j+':'+r1.L,r2.j+':'+r2.L,String(r3),r4.j+':'+r4.L,Math.abs(dimVal(q,{a:0,b:4,ax:'d'})-300)<=.5].join('|')})()""")
        check(r == '143.3|1:107|2:125|null|0:58|true', 'размеры: расчёт и подгонка стороны', r)

        # пара ↔ + ↕ на одной стороне: 20 × 20 → длина 28 и угол 135°, целые (решение 53); «Kulma»: длина та же, меняется угол
        r = await ev("""(()=>{const B=(a,d)=>a.map((x,i)=>({a:x,d:d[i]}));
            const p={segs:[10,30,200],bends:B([120,120],[1,-1]),paint:1,rot:0},h={a:1,b:2,ax:'h'},v={a:1,b:2,ax:'v'};p.dims=[h,v];
            const ap=(q,r)=>{q=JSON.parse(JSON.stringify(q));if(r.j!=null)q.segs[r.j]=r.L;if(r.k!=null)q.bends[r.k].a=r.A;return q};
            const r1=dimSolve(p,v,20),q1=ap(p,r1),r2=dimSolve(q1,q1.dims[0],20),q2=ap(q1,r2);
            const r3=dimSolve({...p,dims:[{a:1,b:2,ax:'h',k:0}]},{a:1,b:2,ax:'h',k:0},20);
            const r4=dimSolve(p,v,40);
            return [r2.j+':'+r2.L+':'+r2.k+':'+r2.A,dimVal(q2,h).toFixed(1)+'x'+dimVal(q2,v).toFixed(1),r3.k+':'+r3.A+':'+(r3.j==null),String(dimSolve({...p,dims:[{a:1,b:2,ax:'h',k:0}]},{a:1,b:2,ax:'h',k:0},40))].join('|')})()""")
        check(r == '1:28:0:135|19.8x19.8|0:132:true|null', 'размеры: пара ↔+↕ меняет длину и угол, «Kulma» — угол', r)

        # подпись стороны не встаёт вплотную к размерной линии (иначе читается как габарит)
        r = await ev("""(()=>{const B=(a,d)=>a.map((x,i)=>({a:x,d:d[i]}));
            const p={segs:[35,70.7,50,100,35],bends:B([135,120,90,90],[1,-1,-1,1]),paint:1,rot:0,dims:[{a:1,b:2,ax:'v'},{a:1,b:2,ax:'h'}]};
            const el=document.createElement('div');el.innerHTML=svgProfile(p,390,260,{ink:'#000',paint:'red',hv:'yellow',bg:'#fff',mute:'#555',font:'Arial',fs:13,lang:'fi'});
            const t=[...el.querySelectorAll('text')].find(x=>x.textContent==='70,7'),ln=[...el.querySelectorAll('line')].filter(l=>l.getAttribute('y1')===l.getAttribute('y2')&&l.getAttribute('style').includes('1.3'));
            const y=+t.getAttribute('y'),ly=Math.min(...ln.map(l=>+l.getAttribute('y1')));return Math.round(y-ly)})()""")
        check(r > 25, 'подпись длины стороны не у размерной линии', str(r))

        prof = {'key': '', 'name': 'Dim', 'segs': [50, 100, 120, 100, 40], 'paint': 1, 'rot': 30,
                'bends': [{'a': 150, 'd': -1}, {'a': 90, 'd': -1}, {'a': 90, 'd': 1}, {'a': 135, 'd': 1}]}
        await ev(f"(()=>{{const d=JSON.parse(localStorage.getItem('pellitilaus.v1'));d.prof={json.dumps(prof)};localStorage.setItem('pellitilaus.v1',JSON.stringify(d))}})()")
        await page.reload()
        await page.wait_for_timeout(800)
        await page.click('[data-act=pPanel][data-p=dims]')
        await page.click('#bDim')
        pts = await ev("""[...document.querySelectorAll('#fig circle')].filter(c=>c.getAttribute('style').includes('opacity:.95'))
            .map(c=>[+c.getAttribute('cx'),+c.getAttribute('cy')])""")
        fb = await page.locator('#fig').bounding_box()
        check(len(pts) == 6, 'размер: номера точек при выборе', str(len(pts)))
        for k in (0, 2):
            await page.mouse.click(fb['x'] + pts[k][0], fb['y'] + pts[k][1])
        sv = lambda: ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).prof")
        p1 = await sv()
        val = await ev("document.querySelector('[data-dv=\"0\"]')?.value")
        check(p1.get('dims') == [{'a': 0, 'b': 2, 'ax': 'h'}] and val == '143', 'размер: две точки касанием → ↔ 143', f"{p1.get('dims')} {val}")
        fg = await ev("document.querySelector('#fig').innerHTML")
        check('143' in fg and '143,3' not in fg, 'размер на чертеже')
        await page.fill('[data-dv="0"]', '150')
        await page.dispatch_event('[data-dv="0"]', 'change')
        p2 = await sv()
        check(p2['segs'][1] == 107, 'размер: ввод 150 меняет сторону 2', str(p2['segs']))
        await page.fill('[data-dv="0"]', '10')
        await page.dispatch_event('[data-dv="0"]', 'change')
        check((await sv())['segs'] == p2['segs'] and await ev("document.querySelector('[data-dv=\"0\"]').value") == '150',
              'размер: невозможное число не меняет профиль')
        await page.click('[data-act=dimAx][data-ax=v]')
        check(await ev("document.querySelector('[data-dv=\"0\"]').value") == '25', 'размер: переключение на ↕')
        await page.click('[data-act=pPanel][data-p=sides]')
        await page.click('[data-act=undo]')
        async def edge(e, k):
            await page.click(f'#chain [data-act=selEdge][data-e={e}]')
            await page.click(f'#card [data-act=edgeSet][data-k="{k}"]')
        await edge('s', 'hem')
        check((await sv())['dims'] == [{'a': 1, 'b': 3, 'ax': 'h'}], 'размер: загиб в начале сдвигает номера точек')
        await page.click('#chain [data-act=selEdge][data-e=s]')
        await page.click('#card [data-act=edgeSet][data-k=""]')
        check((await sv())['dims'] == [{'a': 0, 'b': 2, 'ax': 'h'}], 'размер: удаление стороны сдвигает номера назад')
        # nekkaus: подгиб 10 мм / 165° берётся из крайней стороны, развёртка та же
        p0 = await sv()
        await edge('s', 'nek')
        await edge('e', 'nek')
        p3 = await sv()
        sg0 = [float(v) for v in p0['segs']]
        sg3 = [float(v) for v in p3['segs']]
        check(len(sg3) == len(sg0) + 2 and sg3[0] == 10 and sg3[-1] == 10 and abs(sum(sg3) - sum(sg0)) < 1e-6
              and p3['bends'][0]['a'] == 165 and p3['bends'][-1]['a'] == 165, 'nekkaus: в начале и в конце, развёртка та же', str(sg3))
        pr = "[...document.querySelectorAll('#chain .ch.end')].map(b=>b.getAttribute('aria-label')).join('|')"
        check(await ev(pr) == 'Начало профиля: подгиб|Конец профиля: подгиб', 'nekkaus: фишки краёв в цепочке', await ev(pr))
        # граница: крайняя сторона 20 мм — подгиб можно, 19 мм — нельзя
        await edge('s', '')
        await edge('e', '')
        async def nek_at(mm):
            await page.click('#chain [data-act=selSide][data-i="0"]')
            await page.fill('#L0', str(mm))
            await page.dispatch_event('#L0', 'change')
            await ev("document.activeElement.blur()")
            await edge('s', 'nek')
            pp = await sv()
            ok = pp['bends'][0]['a'] == 165 and float(pp['segs'][0]) == 10
            if ok:
                await edge('s', '')
            return ok, float((await sv())['segs'][0])
        n20, n19 = await nek_at(20), await nek_at(19)
        tn = await ev("document.querySelector('#toast').textContent")
        check('20' in tn and '10' in tn and '{' not in tn, 'nekkaus: подсказка берёт числа из правил', tn)
        check(n20 == (True, 20) and n19 == (False, 19), 'nekkaus: 20 мм можно, 19 мм нельзя', f'{n20} / {n19}')
        await page.click('#chain [data-act=selSide][data-i="0"]')
        await page.fill('#L0', str(sg0[0]).rstrip('0').rstrip('.'))
        await page.dispatch_event('#L0', 'change')
        await ev("document.activeElement.blur()")
        check((await sv())['segs'] == p0['segs'], 'nekkaus: профиль после проверки границы как был')
        await edge('s', 'nek')
        await edge('e', 'nek')
        # «нет» в карточке края снимает подгиб, развёртка и вид как были
        await edge('s', '')
        await edge('e', '')
        p5 = await sv()
        check([float(v) for v in p5['segs']] == sg0 and p5['bends'] == p0['bends'] and p5.get('rot') == p0.get('rot'),
              'nekkaus: второе нажатие снимает', str(p5['segs']))
        # загиб: второе нажатие снимает; подгиб на краю с загибом — заменяет его
        await edge('s', 'hem')
        await edge('s', '')
        p6 = await sv()
        await edge('e', 'hem')
        await edge('e', 'nek')
        p7 = await sv()
        sg7 = [float(v) for v in p7['segs']]
        check([float(v) for v in p6['segs']] == sg0 and p6.get('rot') == p0.get('rot') and len(sg7) == len(sg0) + 1
              and p7['bends'][-1]['a'] == 165 and abs(sum(sg7) - sum(sg0)) < 1e-6
              and await ev("document.querySelector('#card [data-act=edgeSet][data-k=hem]').getAttribute('aria-pressed')") == 'false',
              'загиб: снимается («нет»), подгиб его заменяет', str(sg7))
        await edge('e', '')
        check([float(v) for v in (await sv())['segs']] == sg0, 'загиб/подгиб: профиль как был')
        # размер уходит в заказ, PDF и обратно
        await page.click('#bToOrder')
        await page.fill('#ilen', '2000')
        await page.click('#bAdd')
        await ev("location.hash='sheet'")
        await page.wait_for_timeout(1500)
        async with page.expect_download() as dl:
            await page.click('#bLsMore'); await page.click('#bPdf')
        pdf2 = await (await dl.value).path()
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.click('[data-act=oMore]')
        await page.click('#bPdfIn')
        await page.click('#bPdfIn')
        await page.set_input_files('#pdfFile', pdf2)
        await page.wait_for_timeout(500)
        dims = await ev("JSON.parse(localStorage.getItem('pellitilaus.v1')).order.items.map(i=>JSON.stringify(i.prof.dims||null))")
        check(dims[-1] == '[{"a":0,"b":2,"ax":"h"}]', 'размер: сохраняется в PDF и открывается', str(dims))
        check('↔ 150 mm (1–3)' in await ev("orderText()"), 'размер в тексте заказа', '')

        # группы: группа «Проёмы», детали по сторонам, копия проёма, PDF и обратно
        await ev("location.hash='profile'")
        await page.wait_for_timeout(200)
        await page.click('#bToOrder')
        await page.select_option('#igrp', '__new')
        await page.fill('#gfName', 'Ovet'); await page.fill('#gfCode', 'a')
        await page.click('[data-act=gSave]')
        check(await ev("document.querySelectorAll('#tgt [data-act=pickSide]').length") == 4 and await ev("document.querySelector('#bAdd').textContent") == 'Добавить A1V',
              'группа: стороны V O Y A и «Добавить A1V»', await ev("document.querySelector('#bAdd').textContent"))
        await page.fill('#ilen', '2100'); await page.click('#bAdd')
        check(await ev("document.querySelector('#bAdd').textContent") == 'Добавить A1O' and not await ev("document.querySelector('#bsOrder').hidden"),
              'группа: после добавления — следующая сторона, панель открыта')
        await page.click('[data-act=pickSide][data-s=Y]')
        await page.fill('#ilen', '980'); await page.click('#bAdd')
        check('A1Y' in await ev(MSG), 'группа: метка в сообщении «Добавлено»')
        await page.click('#bsOrder [data-act=bsClose]')
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.click('[data-act=oMore]')
        await page.click('[data-act=opPick]')
        await page.click('#bsMenu [data-act=opCopy][data-o="1"]')
        labs = await ev("orderedItems().map(e=>itemLabel(e.it)).filter(Boolean).join(' ')")
        check(labs == 'A1V A1Y A2V A2Y', 'группа: метки и копия проёма', labs)
        check('== Ovet (A) ==' in await ev("orderText()"), 'группа: заголовок в тексте заказа')
        # строка позиции: касание раскрывает «− шт +», «Изменить», «Копия», 🗑; второе касание сворачивает
        i0 = await ev("orderedItems()[0].i")
        await page.click(f'[data-act=oRow][data-i="{i0}"]')
        await page.click(f'[data-act=qStep][data-i="{i0}"][data-d="1"]')
        q = await ev(f"JSON.parse(localStorage.getItem('pellitilaus.v1')).order.items[{i0}].qty")
        check(q == 2 and await ev("document.querySelectorAll('.orow.on [data-act=edit]').length") == 1, 'заказ: строка раскрывается, «+» добавляет штуку', str(q))
        await page.click(f'[data-act=oRow][data-i="{i0}"]')
        check(await ev("document.querySelectorAll('.orow.on').length") == 0, 'заказ: второе касание сворачивает строку')
        await page.click(f'[data-act=oRow][data-i="{i0}"]')
        await page.click(f'[data-act=qStep][data-i="{i0}"][data-d="-1"]')
        await page.click(f'[data-act=qStep][data-i="{i0}"][data-d="-1"]')
        check(await ev(f"JSON.parse(localStorage.getItem('pellitilaus.v1')).order.items[{i0}].qty") == 1, 'заказ: «−» не опускает ниже 1')
        # «⋯» → «+ Группа»: форма в нижней панели, «Отмена» закрывает
        await page.click('[data-act=oMore]'); await page.click('[data-act=gNewO]')
        check(await ev("!document.querySelector('#bsMenu').hidden && !!document.querySelector('#bsMenu #gfName')"), 'заказ: форма группы в нижней панели')
        await page.click('#bsMenu [data-act=gCancel]')
        check(await ev("document.querySelector('#bsMenu').hidden && document.querySelector('#shade').hidden"), 'заказ: «Отмена» закрывает форму группы')
        await ev("location.hash='sheet'")
        await page.wait_for_timeout(1500)
        async with page.expect_download() as dl:
            await page.click('#bLsMore'); await page.click('#bPdf')
        pdf3 = await (await dl.value).path()
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.click('[data-act=oMore]'); await page.click('#bPdfIn'); await page.click('#bPdfIn')
        await page.set_input_files('#pdfFile', pdf3)
        await page.wait_for_timeout(500)
        g = await ev("(d=>[d.order.groups.map(g=>g.name+'/'+g.code+'/'+g.kind).join(), d.order.items.filter(i=>i.g).map(i=>i.o+i.side).join()])(JSON.parse(localStorage.getItem('pellitilaus.v1')))")
        check(g == ['Ovet/A/open', '1V,1Y,2V,2Y'], 'группа: сохраняется в PDF и открывается', str(g))
        # длинная деталь: делится на две с нахлёстом 200
        await ev("location.hash='profile'")
        await page.wait_for_timeout(200)
        await page.click('#bToOrder')
        await page.click('#iMore > summary')
        await page.select_option('#igrp', index=1)
        await page.fill('#ilen', '3400')
        await page.wait_for_timeout(100)
        rs = await ev("document.querySelector('#rStrips').textContent")
        check(rs.startswith('2 ×') and '800' in rs, 'стык: в «Профиле» 3400 → 2 × 1800', rs)
        await page.fill('#ilen', '2400'); await page.select_option('#iparts', '2')
        await page.wait_for_timeout(100)
        rs = await ev("document.querySelector('#rStrips').textContent")
        check(rs.startswith('2 ×') and '300' in rs, 'стык вручную: «Частей 2», 2400 → 2 × 1300', rs)
        await page.select_option('#iparts', ''); await page.fill('#ilen', '3400')
        await page.click('[data-act=pickSide][data-s=A]'); await page.click('#bAdd')
        tx = await ev("orderText()")
        check(re.search(r'A(\d)A/1, A\1A/2', tx) is not None and re.search(r'2 osaa × 1\D?800 mm, limitys 200 mm', tx) is not None,
              'стык: метки частей и длина в тексте заказа', tx[:1500])
        await page.fill('#ilen', '600'); await page.click('[data-act=pickSide][data-s=A]'); await page.click('#bAdd')
        labs = await ev("orderedItems().map(e=>itemLabel(e.it)).filter(l=>/A$|A\\//.test(l)).join(' ')")
        check(re.search(r'A(\d)A/1 A\1A/2', labs) is not None, 'та же сторона ещё раз — части /1 и /2', labs)

        # материал: ввод названием на языке экрана, хранится ключом, в листе — на языке листа
        if not await ev("document.querySelector('#iMore').open"):
            await page.click('#iMore > summary')
        await page.fill('#imat', 'Alumiini kyynellevy'); await page.fill('#ilen', '1500'); await page.click('[data-act=pickSide][data-s=V]'); await page.click('#bAdd')
        await page.click('#bsOrder [data-act=bsClose]')
        await page.wait_for_timeout(100)
        mk = await ev("orderedItems().map(e=>e.it.mat).filter(m=>m&&m!=='paint').pop()")
        tx = await ev("orderText()")
        check(mk == 'aluChk' and 'Alumiini kyynellevy' in tx, 'материал: ключ в позиции, название в листе заказа', mk)
        # раскрой: раздел в тексте, страницы схем в PDF, разные материалы — разные листы, отход в итогах
        ns = await ev("(()=>{const n=nestOrder();return{sh:n.sheets.length,mix:n.sheets.some(sh=>new Set(sh.strips.flatMap(st=>st.pcs.map(p=>p.it.mat||''))).size>1),w:n.waste}})()")
        check('== Leikkauskaava ==' in tx and re.search(r'Levy \d', tx) is not None and 'kaista' in tx, 'раскрой: раздел в тексте заказа', tx[-600:])
        check(ns['sh'] >= 2 and not ns['mix'], 'раскрой: материалы не смешиваются на листе', str(ns))
        await ev("location.hash='sheet'"); await page.wait_for_timeout(2500)
        pg = await ev("document.querySelectorAll('#pages img').length")
        n_sh = await ev("Math.max(1,Math.ceil(shapeList().length/4))+Math.ceil(nestGroups(nestOrder()).length/3)")
        check(pg >= n_sh + 1, 'раскрой: страницы схем листов в листе заказа (PDF)', f'{pg} стр., формы + раскрой {n_sh}')
        await page.screenshot(path='/tmp/sheet_tab.png', full_page=True)
        await ev("location.hash='order'"); await page.wait_for_timeout(150)
        tot = await ev("document.querySelector('#tot').textContent")
        check(any(w in tot for w in ('Levyhukka', 'Отход листа', 'Sheet waste')) and '%' in tot, 'итоги: отход листа в %', tot)
        await ev("location.hash='profile'"); await page.wait_for_timeout(150)

        # откат: предыдущая версия открывается по ссылке в подвале и видит те же данные
        href = await ev("document.querySelector('#oldWrap').hidden?'':document.querySelector('#oldVer').getAttribute('href')")
        prev = href[2:-1] if href else ''
        if os.path.isdir(os.path.join(ROOT, 'archive')):
            check(re.fullmatch(r'v/\d+\.\d+\.\d+/', href or '') is not None, 'ссылка на предыдущую версию', href)
        if prev:
            op = await ctx.new_page()
            op.on('pageerror', lambda e: errors.append('old: ' + str(e)))
            await op.goto(url + href)
            await op.wait_for_timeout(1200)
            check(await op.evaluate("document.querySelector('#ver').textContent") == prev and
                  await op.evaluate("document.querySelector('#cnt').textContent") == await ev("document.querySelector('#cnt').textContent"),
                  f'предыдущая версия {prev} открывается с теми же данными')
            await op.close()
            await page.reload()
            await page.wait_for_timeout(800)
            check((await sv()).get('dims') is not None, 'после старой версии размеры на месте')

        # «Старый вид (1.x)»: с 2.0.0 постоянная ссылка на последнюю 1.x из archive/
        ver = open(os.path.join(ROOT, 'VERSION')).read().strip()
        arc1 = sorted([n[:-5] for n in os.listdir(os.path.join(ROOT, 'archive')) if re.fullmatch(r'1\.\d+\.\d+\.html', n)],
                      key=lambda v: tuple(map(int, v.split('.')))) if os.path.isdir(os.path.join(ROOT, 'archive')) else []
        h1 = await ev("document.querySelector('#old1Wrap').hidden?'':document.querySelector('#old1').getAttribute('href')")
        if not ver.startswith('1.') and arc1:
            check(h1 == f'v/{arc1[-1]}/' and os.path.exists(os.path.join(DOCS, 'v', arc1[-1], 'index.html')),
                  f'ссылка «Старый вид (1.x)» на {arc1[-1]}', h1)
        else:
            check(h1 == '', 'до 2.0.0 ссылки «Старый вид (1.x)» нет', h1)

        # без сети
        await ctx.set_offline(True)
        await page.reload()
        await page.wait_for_timeout(1200)
        check(bool(await ev("document.querySelector('#chain .ch')")), 'открывается без сети')
        await ctx.set_offline(False)

        check(not errors, 'нет ошибок в консоли', '; '.join(errors)[:300])
        await fixtures(browser, url)
        await safety(browser, url, check)  # защита от потери данных (2.1.4): dev/smoke_safety.py
        await footer(browser, url, check)  # подвал не под нижней панелью (2.1.5): dev/smoke_footer.py
        await rules(browser, url, check)  # правила ввода (2.1.5): dev/smoke_rules.py
        await archive(browser, url, check)  # архивы в подвале, «только просмотр» 1.x (2.1.5): dev/smoke_archive.py
        await cut(browser, url, check, xfail)  # полнота раскроя в тексте и на экране (2.1.6): dev/smoke_cut.py
        await pdf_layout(browser, url, check, xfail)  # компоновка листа заказа (2.1.6): dev/smoke_pdf.py
        await names(browser, url, check, xfail)  # названия встроенных профилей (2.1.6): dev/smoke_names.py
        await tpl(browser, url, check, xfail)  # защита своих шаблонов (2.1.6): dev/smoke_tpl.py
        await num_docs(browser, url, check, xfail)  # числа — как в расчёте (2.1.6): dev/smoke_num.py
        await thk(browser, url, check, xfail)  # поле «Толщина» (2.1.6): dev/smoke_thk.py
        await order7(browser, url, check)  # правка, обозначения, обновление (2.1.6): dev/smoke_order.py
        await whole_numbers(browser, url, check)  # целые мм и градусы (2.1.6): dev/smoke_int.py
        await browser.close()


# Контрольные образцы старых данных (dev/fixtures/, происхождение — dev/fixtures/README.md).
# Образцы постоянные, тест их только читает. Ожидаемое — исходные данные образцов (seed.json, storage-v1.json)
# и правила миграции из dev/ARCHITECTURE.md, а не результат импорта.
FX = os.path.join(ROOT, 'dev', 'fixtures')
FX_PHONE = '000 333 4444'  # введён в шапку в 1.19.1 при записи storage-v2-1.19.1.json
PROF_GEOM = ('key', 'name', 'segs', 'rot', 'dims')
FX_LABELS = ('A1V', 'A1Y', 'A2O', 'B 1')  # метки позиций групп в seed.json: проёмы A, обычная группа B


def fx_json(name):
    return json.load(open(os.path.join(FX, name), encoding='utf-8'))


def fx_diff(got, exp, fields, where):
    return [f'{where}.{k}: {got.get(k)!r} ≠ {exp.get(k)!r}' for k in fields if got.get(k) != exp.get(k)]


def fx_items(got, exp, fields, prof_fields=()):
    d = []
    for k, (a, b) in enumerate(zip(got['items'], exp['items'])):
        d += fx_diff(a, b, fields, f'#{k + 1}') + fx_diff(a.get('prof') or {}, b['prof'], prof_fields, f'#{k + 1}.prof')
    return d


def fx_order(tag, got, exp, item_ids=('id', 'createdAt')):
    """Заказ got (из сохранённых данных приложения) против ожидаемого exp — по разделам."""
    check(len(got['items']) == len(exp['items']), f'{tag}: число позиций', f"{len(got['items'])} (ожидалось {len(exp['items'])})")
    rows = [('стороны, поворот, размеры профилей', (), PROF_GEOM),
            ('углы и направления гибов', (), ('bends',)),
            ('окрашенная сторона', (), ('paint',)),
            ('длина, количество, частей', ('len', 'qty', 'parts'), ()),
            ('материал, цвет, толщина', ('mat', 'color', 't'), ()),
            ('примечания позиций', ('note',), ())]
    for name, f, pf in rows:
        d = fx_items(got, exp, f, pf)
        check(not d, f'{tag}: {name}', '; '.join(d)[:300])
    d = fx_diff(got, exp, ('head',), 'order')
    check(not d, f'{tag}: шапка заказа', '; '.join(d)[:300])
    d = fx_diff({'g': got.get('groups') or []}, {'g': exp.get('groups') or []}, ('g',), 'groups') + fx_items(got, exp, ('g', 'o', 'side'))
    check(not d, f'{tag}: группы и принадлежность позиций', '; '.join(d)[:300])
    d = fx_diff(got, exp, ('id', 'createdAt'), 'order') + fx_items(got, exp, item_ids)
    check(not d, f'{tag}: id и даты позиций и заказа', '; '.join(d)[:300])


async def fixtures(browser, url):
    if not os.path.isdir(FX):
        check(False, 'контрольные образцы: нет dev/fixtures/')
        return
    # образцы постоянные: не перезаписаны (новая версия образца — только по решению владельца, с новой суммой)
    sums = [l.split() for l in open(os.path.join(FX, 'SHA256SUMS'), encoding='utf-8') if l.strip()]
    bad = [n for h, n in sums if hashlib.sha256(open(os.path.join(FX, n), 'rb').read()).hexdigest() != h]
    check(sums and not bad, 'контрольные образцы не изменены (SHA256SUMS)', ', '.join(bad))
    seed = fx_json('seed.json')
    errors = []

    async def fresh():
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(1200)
        return ctx, page

    async def stored(page):
        return json.loads(await page.evaluate("localStorage.getItem('pellitilaus.v1')"))

    async def shown(page, tag, n, site, labels=()):
        # заказ на экране и лист заказа строятся без ошибок
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(300)
        rows = await page.evaluate("document.querySelector('#rows').innerText")
        ok = (await page.evaluate("document.querySelector('#cnt').textContent") == str(n) and
              await page.evaluate("document.querySelector('#hSite').value") == site and all(x in rows for x in labels))
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(2500)
        pages = await page.evaluate("document.querySelectorAll('#pages img').length")
        check(ok and pages > 0, f'{tag}: заказ на экране, метки групп, лист заказа строится', f'стр. {pages}')

    async def resave(page):
        # сохранить без изменения данных: язык листа по кругу FI → EN → RU → FI
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(300)
        for _ in range(3):
            await page.click('#bLsLang')

    # PDF, созданные историческими версиями: открываются и дают тот же заказ
    for ver in ['1.19.1', '2.1.3']:
        tag = f'образец PDF {ver}'
        ctx, page = await fresh()
        await page.set_input_files('#pdfFile', os.path.join(FX, f'order-{ver}.pdf'))
        await page.wait_for_timeout(800)
        d = await stored(page)
        fx_order(tag, d['order'], seed['order'])
        check(d['sheet'] == seed['sheet'] and d['sheetLang'] == seed['sheetLang'], f'{tag}: лист и нахлёст, язык листа',
              f"{d['sheet']} {d['sheetLang']}")
        await shown(page, tag, len(seed['order']['items']), seed['order']['head']['site'], FX_LABELS)
        await ctx.close()

    # localStorage v:2, записанный 1.19.1: всё на месте после загрузки и следующего сохранения
    tag = 'образец данных v:2 (1.19.1)'
    ctx, page = await fresh()
    raw = open(os.path.join(FX, 'storage-v2-1.19.1.json'), encoding='utf-8').read()
    await page.evaluate("s=>localStorage.setItem('pellitilaus.v1',s)", raw)
    await page.reload()
    await page.wait_for_timeout(1200)
    await resave(page)
    d = await stored(page)
    exp = json.loads(json.dumps(seed['order']))
    exp['head']['phone'] = FX_PHONE
    check(d['v'] == 2 and d['ts'] > json.loads(raw)['ts'], f'{tag}: сохранено заново в формате v:2', f"v {d['v']}")
    fx_order(tag, d['order'], exp, ('id', 'createdAt', 'updatedAt'))
    check(d['lib'] == seed['lib'], f'{tag}: свои шаблоны (с id и датами)', json.dumps(d['lib'], ensure_ascii=False)[:200])
    dd = fx_diff(d, seed, ('prof', 'item', 'sheet', 'price', 'lang', 'theme', 'sheetLang'), 'data')
    check(not dd, f'{tag}: редактор, лист, цена, язык, тема', '; '.join(dd)[:300])
    await shown(page, tag, len(exp['items']), exp['head']['site'], FX_LABELS)
    await ctx.close()

    # localStorage v:1 (до 1.0.0, образец написан вручную): миграция coil → ширина листа, id и даты, материал
    tag = 'образец данных v:1'
    v1 = fx_json('storage-v1.json')
    ctx, page = await fresh()
    await page.evaluate("s=>localStorage.setItem('pellitilaus.v1',s)", json.dumps(v1, ensure_ascii=False))
    await page.reload()
    await page.wait_for_timeout(1200)
    await resave(page)
    d = await stored(page)
    check(d['v'] == 2 and 'coil' not in d, f'{tag}: сохранено в формате v:2', f"v {d['v']}")
    check(d['sheet'] == {'w': v1['coil'], 'l': 2500}, f'{tag}: coil → ширина листа, длина по умолчанию 2500', str(d['sheet']))
    exp = json.loads(json.dumps(v1['order']))
    o = d['order']
    ids = [o.get('id')] + [it.get('id') for it in o['items']] + [p.get('id') for p in d['lib']]
    dates = [o.get('createdAt')] + [it.get('createdAt') for it in o['items']] + [p.get('createdAt') for p in d['lib']]
    check(all(isinstance(x, str) and x for x in ids) and len(set(ids)) == len(ids) and
          all(isinstance(x, str) and re.match(r'\d{4}-\d\d-\d\dT', x) for x in dates) and
          all(p.get('updatedAt') == p.get('createdAt') for p in d['lib']),
          f'{tag}: заказу, позициям и шаблонам выданы id и даты', f'{ids} {dates}')
    exp['id'], exp['createdAt'] = o.get('id'), o.get('createdAt')  # выданы при миграции — проверено выше
    for a, b in zip(o['items'], exp['items']):
        b['id'], b['createdAt'] = a.get('id'), a.get('createdAt')
    fx_order(tag, o, exp)
    lib = [{k: v for k, v in p.items() if k not in ('id', 'createdAt', 'updatedAt')} for p in d['lib']]
    check(lib == v1['lib'], f'{tag}: свои шаблоны', json.dumps(d['lib'], ensure_ascii=False)[:200])
    check(d['item'].get('mat') == 'paint' and fx_diff(d['item'], v1['item'], ('len', 'qty', 'color', 't', 'note'), 'item') == [] and
          d['prof'] == v1['prof'] and d['lang'] == v1['lang'] and d['sheetLang'] == v1['sheetLang'] and d['price'] == v1['price'],
          f'{tag}: редактор (материал по умолчанию — окрашенная сталь), язык, цена', json.dumps(d['item'], ensure_ascii=False))
    await page.reload()
    await page.wait_for_timeout(1000)
    await resave(page)
    d2 = await stored(page)
    o2 = d2['order']
    check([o2.get('id')] + [it.get('id') for it in o2['items']] + [p.get('id') for p in d2['lib']] == ids,
          f'{tag}: id заказа, позиций и шаблонов не меняются при следующих загрузках')
    dates2 = [o2.get('createdAt')] + [it.get('createdAt') for it in o2['items']] + [p.get('createdAt') for p in d2['lib']]
    check(dates2 == dates, f'{tag}: createdAt заказа, позиций и шаблонов не меняются при следующих загрузках', f'{dates} → {dates2}')
    upd, upd2 = [p.get('updatedAt') for p in d['lib']], [p.get('updatedAt') for p in d2['lib']]
    check(upd2 == upd, f'{tag}: updatedAt шаблонов не меняется (шаблоны не правились)', f'{upd} → {upd2}')
    await shown(page, tag, len(v1['order']['items']), v1['order']['head']['site'])
    await ctx.close()

    # файл своих шаблонов, выгруженный 1.19.1 («Vie mallit»): загружается «Tuo mallit»
    tag = 'образец шаблонов (1.19.1)'
    tf = fx_json('templates-1.19.1.json')['templates']
    ctx, page = await fresh()
    await page.set_input_files('#tplFile', os.path.join(FX, 'templates-1.19.1.json'))
    await page.wait_for_timeout(500)
    lib = (await stored(page))['lib']
    check(len(lib) == len(tf), f'{tag}: число шаблонов', f'{len(lib)} (ожидалось {len(tf)})')
    d = []
    for k, (a, b) in enumerate(zip(lib, tf)):
        d += fx_diff(a, b, PROF_GEOM + ('bends', 'paint'), f'#{k + 1}')
    check(not d, f'{tag}: стороны, гибы, окраска, поворот, размеры', '; '.join(d)[:300])
    d = []
    for k, (a, b) in enumerate(zip(lib, tf)):
        d += fx_diff(a, b, ('id',), f'#{k + 1}')
    check(len(lib) == len(tf) and not d, f'{tag}: id сохраняются', '; '.join(d)[:300])
    # было XFAIL до 2.1.4: импорт ставил createdAt = время импорта (dev/BUGS.md, исправлено в шаге 2 этапа 1.1)
    d = []
    for k, (a, b) in enumerate(zip(lib, tf)):
        d += fx_diff(a, b, ('createdAt', 'updatedAt'), f'#{k + 1}')
    check(len(lib) == len(tf) and not d, f'{tag}: createdAt и updatedAt сохраняются', '; '.join(d)[:300])
    await page.evaluate("location.hash='profile'")
    await page.click('#bTpl')
    menu = await page.evaluate("document.querySelector('#bsMenu').innerText")
    check(all(p['name'] in menu for p in tf), f'{tag}: шаблоны в списке', menu[:120])
    await ctx.close()

    check(not errors, 'контрольные образцы: нет ошибок в консоли', '; '.join(errors)[:300])


def main():
    if not os.path.exists(os.path.join(DOCS, 'index.html')):
        sys.exit('Нет docs/index.html — сначала python3 build.py')
    syntax_check()
    httpd, url = serve()
    try:
        asyncio.run(run(url))
    finally:
        httpd.shutdown()
    print(f'\nPASS {len(passed)} · XFAIL {len(xfails)} · FAIL {len(failures)}')
    for x in xfails:
        print('  известный баг (XFAIL): ' + x)
    for x in failures:
        print('  FAIL: ' + x)
    print('ВСЁ В ПОРЯДКЕ' + (' (кроме известных багов XFAIL)' if xfails else '') if not failures else f'ПРОВАЛЕНО: {len(failures)}')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
