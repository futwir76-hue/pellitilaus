#!/usr/bin/env python3
"""Разовое создание контрольных образцов в dev/fixtures/ (этап 1.1, шаг 1).

НЕ запускается тестами: образцы постоянные и лежат в репозитории. Скрипт — запись того, как они сделаны.
Повторный запуск перезапишет образцы (даты экспорта будут другими) — только по решению владельца,
после него обновить SHA256SUMS (sha256sum ... > SHA256SUMS) и README.md.

Как сделаны образцы: собранная страница исторической версии берётся из тега (`git show vX:docs/index.html`),
в её localStorage кладутся вымышленные данные `seed.json`, дальше действия выполняет сама эта версия:
  1.19.1 — «Скачать PDF», «Vie mallit» (экспорт шаблонов) и запись данных в телефон (ввод телефона в шапку);
  2.1.3  — «Скачать PDF».
Данные формата v:1 (`storage-v1.json`) написаны вручную: ни одна версия в репозитории их не пишет
(уже 1.0.0 пишет v:2), v:1 — прототип до репозитория; форма — по миграции в `apply()`.

Нужно: pip install playwright, Chrome/Chromium (CHROME_PATH). Запуск из корня: python3 dev/fixtures/make_fixtures.py
"""
import asyncio, functools, http.server, json, os, shutil, socketserver, subprocess, sys, tempfile, threading

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FX = os.path.join(ROOT, 'dev', 'fixtures')
SEED = json.load(open(os.path.join(FX, 'seed.json'), encoding='utf-8'))
PHONE = '000 333 4444'  # вводится в шапку в 1.19.1 — так 1.19.1 сама записывает данные в телефон


def serve(d):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=d))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


async def open_version(browser, url, ver):
    ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
    page = await ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    await page.goto(url + ver + '.html')
    await page.evaluate("s=>{localStorage.clear();localStorage.setItem('pellitilaus.v1',s)}", json.dumps(SEED, ensure_ascii=False))
    await page.reload()
    await page.wait_for_timeout(1500)
    assert await page.evaluate("document.querySelector('#ver').textContent") == ver, 'не та версия'
    assert await page.evaluate("document.querySelector('#cnt').textContent") == str(len(SEED['order']['items'])), 'заказ не загрузился'
    return ctx, page, errors


async def download(page, js, name):
    async with page.expect_download() as dl:
        await page.evaluate(js)
    await (await dl.value).save_as(os.path.join(FX, name))
    print('записан', name)


async def run(url):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        kw = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME_PATH'):
            kw['executable_path'] = os.environ['CHROME_PATH']
        browser = await p.chromium.launch(**kw)
        for ver in ['1.19.1', '2.1.3']:
            ctx, page, errors = await open_version(browser, url, ver)
            await page.evaluate("location.hash='sheet'")
            await page.wait_for_timeout(2500)
            # в 2.x кнопка PDF — в меню «⋯» листа (#bLsMore), в 1.19 — сразу на вкладке
            await download(page, "const m=document.querySelector('#bLsMore');if(m)m.click();document.querySelector('#bPdf').click()",
                           f'order-{ver}.pdf')
            if ver == '1.19.1':
                await download(page, "document.querySelector('[data-act=tplExport]').click()", f'templates-{ver}.json')
                await page.evaluate("p=>{const e=document.querySelector('#hPhone');e.value=p;e.dispatchEvent(new Event('input',{bubbles:true}))}", PHONE)
                raw = await page.evaluate("localStorage.getItem('pellitilaus.v1')")
                d = json.loads(raw)
                assert d['v'] == 2 and d['app'] == ver and d['order']['head']['phone'] == PHONE, 'данные не записаны'
                with open(os.path.join(FX, f'storage-v2-{ver}.json'), 'w', encoding='utf-8') as f:
                    f.write(raw)  # как есть, байт в байт из localStorage
                print('записан', f'storage-v2-{ver}.json')
            assert not errors, errors
            await ctx.close()
        await browser.close()


def main():
    tmp = tempfile.mkdtemp()
    try:
        for ver in ['1.19.1', '2.1.3']:
            html = subprocess.run(['git', 'show', f'v{ver}:docs/index.html'], cwd=ROOT, capture_output=True, check=True).stdout
            open(os.path.join(tmp, ver + '.html'), 'wb').write(html)
        httpd, url = serve(tmp)
        try:
            asyncio.run(run(url))
        finally:
            httpd.shutdown()
    finally:
        shutil.rmtree(tmp)


if __name__ == '__main__':
    sys.exit(main())
