#!/usr/bin/env python3
"""Смоук-тест собранного приложения (docs/).

Проверяет: синтаксис скрипта, загрузку без ошибок, service worker, jsPDF и шрифты,
остатки текстов чужого языка на всех вкладках, обязательную длину, расход листов,
PDF с зашитым заказом и обратную загрузку, работу без сети.

Нужно: pip install playwright, браузер Chrome/Chromium
(путь можно задать переменной CHROME_PATH, иначе используется браузер Playwright).
Запуск из корня репозитория:  python3 build.py && python3 dev/smoke_test.py
"""
import asyncio, functools, http.server, os, re, socketserver, subprocess, sys, tempfile, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, 'docs')
failures = []


def check(cond, name, detail=''):
    print(('ok   ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))
    if not cond:
        failures.append(name)


def syntax_check():
    html = open(os.path.join(ROOT, 'src', 'index.html'), encoding='utf-8').read()
    m = re.search(r'<script>\n\{\n([\s\S]*?)</script>', html)
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write('{\n' + m.group(1))
        path = f.name
    try:
        r = subprocess.run(['node', '--check', path], capture_output=True, text=True)
        check(r.returncode == 0, 'синтаксис скрипта (node --check)', r.stderr.strip()[:200])
    except FileNotFoundError:
        print('skip синтаксис: node не найден')
    finally:
        os.unlink(path)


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

        # обязательная длина
        await page.click('#bAdd')
        check(await ev("document.querySelector('#ilen').closest('label').classList.contains('err')"),
              'без длины позиция не добавляется')
        await page.fill('#ilen', '1000')
        await page.fill('#iqty', '12')
        strips = await ev("document.querySelector('#rStrips').textContent")
        check(strips.startswith('11'), 'деталей из листа 1250×2500 (отлив 220 × 1000 → 11)', strips)
        marks = await ev("document.querySelector('#rMarks').textContent")
        check('30 ↑95°' in marks and '180 ↓75°' in marks, 'гибы от края', marks)
        await page.click('#bAdd')
        check(await ev("document.querySelector('#ilen').value") == '', 'длина сброшена после добавления')

        # PDF с данными и обратная загрузка
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.fill('#hSite', 'Smoke test')
        await ev("location.hash='sheet'")
        await page.wait_for_timeout(1500)
        async with page.expect_download() as dl:
            await page.click('#bPdf')
        pdf_path = await (await dl.value).path()
        fn = (await dl.value).suggested_filename
        check(re.fullmatch(r'[\w-]+-\d{4}-\d\d-\d\d-\d{6}\.pdf', fn) is not None, 'имя PDF: дата и время до секунды', fn)
        raw = open(pdf_path, 'rb').read().decode('latin1')
        check(raw.startswith('%PDF') and re.search(r'pellitilaus-data:v\d+:[A-Za-z0-9_-]+', raw) is not None,
              'PDF содержит данные заказа')
        await ev("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.click('#bClear')
        await page.click('#bClear')
        check(await ev("document.querySelector('#cnt').textContent") == '0', 'заказ очищается')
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

        # «Выровнять»: симметричный конёк — средняя сторона горизонтально, иначе самая длинная
        r = await ev("""(()=>{const h=(p,i)=>{const v=((geom({...p,rot:levelRot(p)}).G[i].h*180/Math.PI)%180+180)%180;return Math.min(v,180-v)<.01};
            const B=(a,d)=>a.map((x,i)=>({a:x,d:d[i]}));
            const s={segs:[10,10,20,30,20,10,10],bends:B([170,160,150,150,160,170],[-1,1,-1,-1,1,-1]),paint:1,rot:0};
            const u={segs:[50,120,30],bends:B([90,135],[1,1]),paint:1,rot:7};
            return h(s,3)&&h(u,1)&&Math.abs(levelRot(s)-20)<.01&&needLevel(s)&&!needLevel({...s,rot:200})&&!needLevel(u)&&needLevel({...s,rot:30})&&!needLevel({segs:[50,50],bends:B([90],[1]),paint:-1,rot:0})&&!needLevel({segs:[10,100,100,10],bends:B([0,90,0],[1,1,1]),paint:-1,rot:0})})()""")
        check(r is True, 'выровнять: средина / самая длинная сторона горизонтально, подсветка кнопки', str(r))

        # частые углы: у полей угла нет <datalist> (из-за него Chrome показывал пароли/карты), ★ → окошко → угол
        await ev("location.hash='profile'")
        await page.wait_for_timeout(200)
        check(await ev("document.querySelectorAll('input[list=angs]').length") == 0, 'у полей угла нет списка браузера')
        await page.click('#A0 ~ [data-angp]')
        n = await ev("document.querySelectorAll('.angpop [data-ang]').length")
        await page.click('.angpop [data-ang=\"135\"]')
        r = await ev("document.querySelector('#A0').value+'/'+!!document.querySelector('.angpop')+'/'+JSON.parse(localStorage.getItem('pellitilaus.v1')).angFreq['135']")
        check(n == 5 and r == '135/false/1', 'частые углы: ★ ставит угол и запоминает', f'{n} {r}')
        await page.click('#A0 ~ [data-angp]')
        top = await ev("[...document.querySelectorAll('.angpop [data-ang]')].map(b=>b.dataset.ang).join()")
        check('135' in top, 'частые углы: окошко', top)
        await page.keyboard.press('Escape')
        await page.click('[data-act=undo]')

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
        await page.click('#skMP')
        bx = await page.locator('#skc').bounding_box()
        for x, y in [(60, 60), (62, 200), (220, 203)]:
            await page.mouse.click(bx['x'] + x, bx['y'] + y)
        r = await ev("[...document.querySelectorAll('[data-sk]')].length+'/'+[...document.querySelectorAll('[data-ska]')].map(i=>i.value).join()")
        check(r == '2/90', 'эскиз по точкам: ровные линии и угол', r)
        await page.click('#skMF')
        await ev("location.hash='profile'")

        # без сети
        await ctx.set_offline(True)
        await page.reload()
        await page.wait_for_timeout(1200)
        check(bool(await ev("document.querySelector('#segs .seg')")), 'открывается без сети')
        await ctx.set_offline(False)

        check(not errors, 'нет ошибок в консоли', '; '.join(errors)[:300])
        await browser.close()


def main():
    if not os.path.exists(os.path.join(DOCS, 'index.html')):
        sys.exit('Нет docs/index.html — сначала python3 build.py')
    syntax_check()
    httpd, url = serve()
    try:
        asyncio.run(run(url))
    finally:
        httpd.shutdown()
    print('\n' + ('ВСЁ В ПОРЯДКЕ' if not failures else f'ПРОВАЛЕНО: {len(failures)}'))
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
