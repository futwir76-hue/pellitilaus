#!/usr/bin/env python3
"""Смоук-тест: правка позиции, обозначения и обновление приложения (решение 52, блок 1 исправлений шага 7).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_order.py

F1 — «+ Новая позиция» при открытой правке; F2 — перезагрузка во время правки; количество из «Заказа» в открытой
правке; F5 — следы отменённой правки; F4 — один «#N» на экране и в документах; копия в простой группе; F6 — «Infinity
листов»; F7 — вес по материалу; service worker — новая страница с сервера, а не из кэша браузера, и работа без сети.
Действия — настоящими кнопками, ожидаемое задано вручную. Данные вымышленные.
"""
import asyncio, http.server, json, os, re, shutil, socketserver, sys, tempfile, threading

from smoke_safety import KEY, data, item, prof

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GP = [{'id': 'gk', 'createdAt': '2026-01-01T00:00:00.000Z', 'name': 'Kulmat', 'code': 'K', 'kind': 'plain'},
      {'id': 'ga', 'createdAt': '2026-01-01T00:00:00.000Z', 'name': 'Ikkunat', 'code': 'A', 'kind': 'open'}]
EMPTY = {'len': '', 'qty': 1, 'note': '', 'parts': ''}


def ns(s):
    return re.sub(r'\s', '', str(s))


def with_groups(items):
    d = json.loads(data(items))
    d['order']['groups'] = GP
    return json.dumps(d)


async def order7(browser, url, check):
    errors = []

    async def page_with(raw):
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(url)
        await page.wait_for_timeout(400)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(500)
        return ctx, page

    async def stored(page):
        return json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))

    async def items(page):
        return (await stored(page))['order']['items']

    async def tab(page, v):
        await page.evaluate("v=>{location.hash=v}", v)
        await page.wait_for_timeout(200)

    async def row(page, i):
        await tab(page, 'order')
        b = page.locator(f"#rows [data-act=oRow][data-i='{i}']")
        if await b.get_attribute('aria-expanded') != 'true':
            await b.click()

    async def edit(page, i):
        await row(page, i)
        await page.click(f"#rows [data-act=edit][data-i='{i}']")
        await page.wait_for_timeout(200)

    async def panel(page):
        await page.click('#bToOrder')
        await page.wait_for_timeout(150)
        await page.evaluate("document.querySelector('#iMore').open=true")

    async def form(page):
        return await page.evaluate("""()=>({len:document.querySelector('#ilen').value,qty:document.querySelector('#iqty').value,
          note:document.querySelector('#inote').value,parts:document.querySelector('#iparts').value,
          thk:document.querySelector('#ithk').value,mat:document.querySelector('#imat').value,col:document.querySelector('#icol').value,
          edit:!document.querySelector('#editing').hidden})""")

    async def add(page, ln):
        await panel(page)
        await page.fill('#ilen', ln)
        await page.click('#bAdd')
        await page.wait_for_timeout(250)

    async def preset(page, i):
        await page.click('#bTpl')
        await page.click(f'#bsMenu [data-act="preset"][data-i="{i}"]')
        await page.wait_for_timeout(150)

    OLD = item('a', 2000, qty=10, mat='alu', t=1, color='RAL 7016', note='huom', parts=2)

    # ---------- F1: «+ Новая позиция» при открытой правке; без правки черновик цел ----------
    async def new_item():
        ctx, page = await page_with(data([OLD]))
        await edit(page, 0)
        await tab(page, 'order')
        await page.click('#v-order [data-act=newItem]')
        await page.wait_for_timeout(200)
        f = await form(page)
        check(await page.evaluate("location.hash") == '#profile' and not f['edit'], 'F1: «+ Новая позиция» завершает правку', f)
        await preset(page, 1)
        await add(page, '1500')
        its = await items(page)
        check(len(its) == 2 and its[0] == OLD, 'F1: прежняя позиция не изменилась, новая — отдельно', its)
        x = its[1]
        check(x['len'] == 1500 and x['qty'] == 1 and x['note'] == '' and 'parts' not in x and x['t'] == 1 and x['mat'] == 'alu' and
              x['color'] == 'RAL 7016', 'F5: новая — без чужих количества, примечания и частей; толщина, материал, цвет запомнены', x)
        # без правки кнопка только переходит — набранное для новой позиции остаётся
        await tab(page, 'profile')
        await panel(page)
        await page.fill('#ilen', '777')
        await page.fill('#inote', 'oma')
        await tab(page, 'order')
        await page.click('#v-order [data-act=newItem]')
        await page.wait_for_timeout(150)
        f = await form(page)
        check(f['len'] == '777' and f['note'] == 'oma', 'F1: без правки набранный черновик новой позиции остаётся', f)
        await ctx.close()

    # ---------- F2: перезагрузка во время правки; обычный черновик переживает перезагрузку ----------
    async def reload_edit():
        ctx, page = await page_with(data([OLD]))
        await edit(page, 0)
        await panel(page)
        await page.fill('#iqty', '12')
        await page.wait_for_timeout(100)
        await page.reload()
        await page.wait_for_timeout(500)
        f = await form(page)
        d = await stored(page)
        check(d['order']['items'] == [OLD], 'F2: после перезагрузки позиция — как сохранена', d['order']['items'])
        check(not f['edit'] and [f['len'], f['qty'], f['note'], f['parts']] == ['', '1', '', ''] and
              {k: d['item'][k] for k in EMPTY} == EMPTY, 'F2: поля прерванной правки сброшены', [f, d['item']])
        await panel(page)
        await page.click('#bAdd')
        await page.wait_for_timeout(200)
        check(len(await items(page)) == 1, 'F2: «Добавить» сразу после перезагрузки не создаёт дубль (нет длины)')
        await page.fill('#ilen', '640')
        await page.fill('#iqty', '3')
        await page.fill('#inote', 'luonnos')
        await page.reload()
        await page.wait_for_timeout(500)
        f = await form(page)
        check([f['len'], f['qty'], f['note']] == ['640', '3', 'luonnos'], 'F2: черновик новой позиции перезагрузку переживает', f)
        await ctx.close()

    # ---------- количество из «Заказа» в открытой правке: «+», «−», ввод; чужая позиция правку не трогает ----------
    async def qty():
        ctx, page = await page_with(data([OLD, item('b', 900, qty=4)]))
        await edit(page, 0)
        r = []
        await row(page, 0)
        for _ in range(3):
            await page.click("#rows [data-act=qStep][data-i='0'][data-d='1']")
        r.append((await form(page))['qty'])
        await page.click("#rows [data-act=qStep][data-i='0'][data-d='-1']")
        r.append((await form(page))['qty'])
        await page.fill("#rows [data-q='0']", '25')
        r.append((await form(page))['qty'])
        await page.fill("#rows [data-q='0']", '2,5')
        r.append((await form(page))['qty'])  # неверное — прежнее 12
        await page.fill("#rows [data-q='0']", '25')
        await row(page, 1)
        await page.click("#rows [data-act=qStep][data-i='1'][data-d='1']")
        r.append((await form(page))['qty'])
        check(r == ['13', '12', '25', '12', '25'], 'количество: «+», «−» и ввод в «Заказе» видны в открытой правке', r)
        await tab(page, 'profile')
        await panel(page)
        await page.fill('#inote', 'uusi')
        await page.click('#bAdd')
        await page.wait_for_timeout(250)
        its = await items(page)
        check([x['qty'] for x in its] == [25, 5] and its[0]['note'] == 'uusi' and its[0]['id'] == 'a',
              'количество: «Сохранить» не возвращает прежнее', its)
        await ctx.close()

    # ---------- F5: все способы закончить правку без сохранения ----------
    async def ends():
        async def cancel(page):
            await page.click('#editing [data-act=cancelEdit]')

        async def newp(page):
            await page.click('[data-act=pMore]')
            await page.click('#bsMenuB [data-act=newp]')

        async def rm(page):
            await row(page, 0)
            await page.click("#rows [data-act=rm][data-i='0']")

        async def gadd(page):
            await tab(page, 'order')
            await page.click('#rows details.grp[data-g=gk] [data-act=gAdd]')

        for nm, go in (('«Отменить»', cancel), ('новый профиль', newp), ('удаление позиции', rm), ('«+ Деталь» группы', gadd)):
            ctx, page = await page_with(with_groups([OLD]))
            await edit(page, 0)
            await go(page)
            await page.wait_for_timeout(200)
            f = await form(page)
            check(not f['edit'] and [f['len'], f['qty'], f['note'], f['parts']] == ['', '1', '', ''] and f['thk'] == '1' and
                  f['col'] == 'RAL 7016' and f['mat'] != '', f'F5: {nm} — чужие поля сброшены, толщина, материал и цвет остались', f)
            await ctx.close()

    # ---------- F4: один номер на экране, на листе, в тексте, раскрое и сообщениях; копия в группе ----------
    async def labels():
        its = [item('a', 1000), item('b', 1100, g='gk', o=1), item('c', 1200, g='ga', o=1, side='V'), item('d', 1300),
               item('e', 2600, prof=prof(), qty=1), item('w', 2000, prof={**prof(), 'segs': [1350], 'bends': []})]
        ctx, page = await page_with(with_groups(its))
        await tab(page, 'order')
        scr = await page.evaluate("""()=>[...document.querySelectorAll('#rows .orow')].map(r=>[r.querySelector('.lbl,.ono').textContent.trim(),
          r.querySelector('.olen b').textContent.replace(/\\D/g,'')])""")
        scr = {ln: lb for lb, ln in scr}
        want = {'1000': '#1', '1100': 'K 1', '1200': 'A1V', '1300': '#4', '2600': '#5', '2000': '#6'}
        check(scr == want, 'F4: обозначения на экране', scr)
        tx = await page.evaluate("orderText()")
        summ = tx.split('== Yhteenveto ==')[1] if '== Yhteenveto ==' in tx else tx
        bad = [ln for ln, lb in want.items() if not re.search(re.escape(lb) + r' — [^\n]*pituus ' + ln + ' mm', summ)]
        check(not bad, 'F4: сводка в тексте — те же обозначения', [bad, summ[:600]])
        part = [ln for ln, lb in want.items() if f'{lb}: {ln} mm' not in tx]
        check(not part, 'F4: детали форм — те же обозначения', part)
        cut = {p['l']: p['lb'] for p in await page.evaluate("nestOrder().sheets.flatMap(s=>s.strips.flatMap(t=>t.pcs.map(p=>({l:p.l,lb:p.lb}))))")}
        check(all(cut.get(int(ln)) == lb for ln, lb in want.items() if ln not in ('2000', '2600')) and cut.get(1400) in ('#5/1', '#5/2'),
              'F4: метки в раскрое — те же, у частей — «#5/1»', cut)
        ex = await page.evaluate("exclLines(nestOrder(),'fi')")
        check(len(ex) == 1 and ex[0].startswith('#6 — '), 'F4: перечень исключённых — тот же номер', ex)
        await page.evaluate("""()=>{window.__s=[];const f=CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText=function(t){window.__s.push(String(t));return f.apply(this,arguments)}}""")
        await tab(page, 'sheet')
        await page.wait_for_selector('#pages img', timeout=30000)
        dr = await page.evaluate("window.__s")
        nums = {m for s in dr for m in re.findall(r'#\d+', s)}
        check(nums == {'#1', '#4', '#5', '#6'}, 'F4: на страницах листа (PDF и PNG) только номера с экрана', sorted(nums))
        await edit(page, 2)
        e = await page.evaluate("document.querySelector('#eTxt').textContent")
        check('A1V' in e, 'F4: плашка правки называет позицию как в «Заказе»', e)
        await page.click('#editing [data-act=cancelEdit]')

        # копия в простой группе — следующий номер; в проёме — часть той же стороны; без группы — без номера
        for i in (1, 3, 5):  # b; c (сдвинулась на 1); d
            await row(page, i)
            await page.click(f"#rows [data-act=dup][data-i='{i}']")
            await page.wait_for_timeout(100)
        await row(page, 1)
        await page.click("#rows [data-act=dup][data-i='1']")
        await page.wait_for_timeout(100)
        lb = await page.evaluate("[...document.querySelectorAll('#rows .lbl,#rows .ono')].map(e=>e.textContent.trim())")
        check(sorted(x for x in lb if x.startswith('K')) == ['K 1', 'K 2', 'K 3'] and [x for x in lb if x.startswith('A')] == ['A1V/1', 'A1V/2'],
              'копия: простая группа — следующий свободный номер, проём — часть стороны, как раньше', lb)
        ids = [x['id'] for x in await items(page)]
        check(len(ids) == len(set(ids)) == 10, 'копия: у каждой свой id', ids)
        # отменённая правка в простой группе: новая деталь получает следующий номер, не чужой
        await edit(page, 1)
        await page.click('#editing [data-act=cancelEdit]')
        await add(page, '333')
        x = (await items(page))[-1]
        check(x['g'] == 'gk' and x['o'] == 4, 'отмена правки в простой группе: новой — следующий свободный номер', x)
        await ctx.close()

    # ---------- F6: не помещается на лист; F7: вес по материалу ----------
    async def fit():
        big = {**prof(), 'segs': [1350], 'bends': []}
        ctx, page = await page_with(data([item('w', 2000, qty=2, prof=big)], prof=big, item={
            'len': 2000, 'qty': 2, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.5, 'note': '', 'g': '', 'o': ''}))
        out = []
        for lang, w in (('ru', 'не помещается на лист'), ('en', 'does not fit'), ('fi', 'ei mahdu levylle')):
            await page.evaluate("l=>document.querySelector(`.lang [data-lang=\"${l}\"]`).click()", lang)
            await row(page, 0)
            out.append([w, await page.evaluate("document.querySelector('#rows').innerText"),
                        await page.evaluate("document.querySelector('#rStrips').textContent+' | '+document.querySelector('#rWaste').textContent")])
        check(all(w in a and w in b and not re.search('Infinity|null|NaN|undefined', a + b) for w, a, b in out),
              'F6: «не помещается на лист» в «Заказе» и в панели, без Infinity и null (ru, en, fi)', out)
        await ctx.close()
        P = {**prof(), 'segs': [300], 'bends': []}  # 0,3 м × 2 м × 1 мм = 0,6 м²: сталь 4,71 кг, алюминий 1,62 кг
        ctx, page = await page_with(data([item('w', 2000, mat='alu', t=1, prof=P)], prof=P, item={
            'len': 2000, 'qty': 1, 'mat': 'paint', 'color': '', 't': 1, 'note': '', 'g': '', 'o': ''}))
        kg = lambda: page.evaluate("document.querySelector('#rPiece').textContent")
        a = await kg()
        await panel(page)
        await page.fill('#imat', 'Алюминий')
        b = await kg()
        tot = await page.evaluate("totals().kg")
        check('4,7' in a and '1,6' in b and abs(tot - 1.62) < 1e-9, 'F7: вес в панели — по материалу, меняется сразу', [a, b, tot])
        await ctx.close()

    # ---------- обновление: новая страница — с сервера, а не из кэша браузера; потом без сети ----------
    async def update():
        tmp = tempfile.mkdtemp()
        for v in ('A', 'B'):
            d = os.path.join(tmp, v)
            shutil.copytree(os.path.join(ROOT, 'docs'), d, ignore=shutil.ignore_patterns('v'))
            ver = open(os.path.join(ROOT, 'VERSION')).read().strip()
            for n in ('index.html', 'sw.js'):
                p = os.path.join(d, n)
                s = open(p, encoding='utf-8').read()
                assert ver in s
                open(p, 'w', encoding='utf-8').write(s.replace(ver, '9.9.' + ('1' if v == 'A' else '2')))
        cur = {'v': 'A', 'off': False}

        class H(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def translate_path(self, path):
                self.directory = os.path.join(tmp, cur['v'])
                return super().translate_path(path)

            def end_headers(self):
                self.send_header('Cache-Control', 'max-age=3600')  # как GitHub Pages, но дольше
                super().end_headers()

            def send_head(self):
                # ответа 304 по дате нет: содержимое решает только версия сервера
                del self.headers['If-Modified-Since']
                return super().send_head()

        srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        u = f'http://127.0.0.1:{srv.server_address[1]}/'
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844})
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        ver = lambda: page.evaluate("document.querySelector('#ver').textContent")
        try:
            await page.goto(u)
            await page.evaluate("navigator.serviceWorker.ready.then(()=>1)")
            await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, data([OLD])])
            await page.reload()
            await page.wait_for_timeout(500)
            v1 = await ver()
            cur['v'] = 'B'
            await page.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())")
            for _ in range(50):
                ks = await page.evaluate("caches.keys()")
                if ks == ['pellitilaus-9.9.2']:
                    break
                await page.wait_for_timeout(100)
            inn = await page.evaluate("""caches.open('pellitilaus-9.9.2').then(async c=>{const o=[];
              for(const f of ['./','index.html']){const r=await c.match(f);o.push(r?((await r.text()).includes("'9.9.2'")):null)}return o})""")
            check(v1 == '9.9.1' and ks == ['pellitilaus-9.9.2'] and inn == [True, True],
                  'обновление: в кэше новой версии — новая страница, хотя кэш браузера держит старую', [v1, ks, inn])
            await page.reload()
            await page.wait_for_timeout(500)
            v2 = await ver()
            srv.shutdown()
            srv.server_close()
            await ctx.set_offline(True)
            await page.reload()
            await page.wait_for_timeout(500)
            its = await items(page)
            check(v2 == '9.9.2' and await ver() == '9.9.2' and its == [OLD], 'обновление: новая версия открывается и без сети, заказ на месте',
                  [v2, its])
        finally:
            srv.shutdown()
            await ctx.close()
            shutil.rmtree(tmp, ignore_errors=True)

    gate = asyncio.Semaphore(4)

    async def one(f):
        async with gate:
            await f()

    await asyncio.gather(*(one(f) for f in (new_item, reload_edit, qty, ends, labels, fit, update)))
    check(not errors, 'правка и обозначения: без ошибок страницы', errors[:3])


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import smoke_test as st

    async def only(url):
        from playwright.async_api import async_playwright
        async with async_playwright() as p:
            kw = {'args': ['--no-sandbox']}
            if os.environ.get('CHROME_PATH') or os.path.exists('/usr/bin/google-chrome'):
                kw['executable_path'] = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
            browser = await p.chromium.launch(**kw)
            await order7(browser, url, st.check)
            await browser.close()

    httpd, url = st.serve()
    try:
        asyncio.run(only(url))
    finally:
        httpd.shutdown()
    print(f'\nPASS {len(st.passed)} · XFAIL {len(st.xfails)} · FAIL {len(st.failures)}')
    for x in st.failures:
        print('  FAIL: ' + x)
    sys.exit(1 if st.failures else 0)
