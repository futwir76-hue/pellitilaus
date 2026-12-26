#!/usr/bin/env python3
"""Смоук-тест: целые производственные мм и градусы (решение 53, блок 2 исправлений шага 7).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_int.py

Ввод во всех полях (мм и градусы — целые, толщина — дробная), габариты с сообщением о фактических размерах, эскиз
(подгибы разной ширины — от набора до PDF); старые данные: округление с уведомлением, копия исходной строки до первой
записи, запрет записи без копии, повторный запуск, повреждённые и более новые данные не тронуты; импорт шаблонов. PDF туда и обратно — dev/smoke_num.py.
Ожидаемое задано вручную. Данные вымышленные.
"""
import asyncio, json, os, re, sys, tempfile

from smoke_num import SVGHOOK
from smoke_pdf import HOOK, menu
from smoke_safety import INIT, KEY, MSG, data, item, prof

KEYS = "Object.keys(localStorage).filter(k=>k.startsWith('pellitilaus.v1.backup-'))"


def ns(s):
    return re.sub(r'\s', '', str(s))


def pf(segs, bends, **kw):
    return {**prof(), 'segs': segs, 'bends': [{'a': a, 'd': 1 if i % 2 else -1} for i, a in enumerate(bends)], **kw}


def old_data():
    # как в выпусках до 2.1.6: дробные стороны, углы, длина, лист, нахлёст, шаблон, счётчик углов
    d = json.loads(data([item('o1', 416.66, t=0.45, qty=6, prof=pf([70.6, '50,5', 30], [134.6, 90], rot=12.34), note='n'),
                         item('o2', 1000)]))
    d['prof'] = pf([106.3, 106.5], [92.5])
    d['item'] = {'len': '2500,4', 'qty': 2, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.55, 'note': 'x', 'parts': ''}
    d['sheet'] = {'w': 1250.5, 'l': 2500, 'ov': 199.6}
    d['lib'] = [{**pf([33.3, 40], [90]), 'name': 'Oma', 'id': 'l1', 'createdAt': '2026-01-01T00:00:00.000Z'}]
    d['angFreq'] = {'92.5': 2, '93': 1, '90': 4}
    return json.dumps(d)


async def whole_numbers(browser, url, check):
    errors = []
    tmp = tempfile.mkdtemp()

    async def page_with(raw, flags=None, w=390, init=(INIT,)):
        ctx = await browser.new_context(viewport={'width': w, 'height': 844}, locale='ru-RU', is_mobile=w < 600, has_touch=w < 600)
        for js in init:
            await ctx.add_init_script(js)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(url)
        await page.wait_for_timeout(400)
        await page.evaluate("([k,r,f])=>{localStorage.setItem(k,r);for(const n in f)sessionStorage.setItem('__t_'+n,f[n])}", [KEY, raw, flags or {}])
        await page.reload()
        await page.wait_for_timeout(600)
        return ctx, page

    async def raw_of(page):
        return await page.evaluate("k=>window.__raw(k)", KEY)

    async def stored(page):
        return json.loads(await raw_of(page))

    async def put(page, sel, v):
        await page.fill(sel, v)
        await page.dispatch_event(sel, 'change')
        await page.wait_for_timeout(80)
        return await page.evaluate("s=>document.querySelector(s)?.value", sel)

    async def click(page, sel):
        await page.evaluate("s=>{document.activeElement?.blur();document.querySelector(s).click()}", sel)
        await page.wait_for_timeout(120)

    async def toast(page):
        return await page.evaluate(MSG)

    # ---------- ввод: все поля ----------
    async def fields():
        ctx, page = await page_with(data([], prof=pf([50, 80, 40], [90, 90])))
        await click(page, '#chain [data-act=selSide][data-i="0"]')
        a = [await put(page, '#L0', '70,6'), await put(page, '#A0', '134,6')]
        p = (await stored(page))['prof']
        check(a == ['71', '135'] and p['segs'] == [71, 80, 40] and p['bends'][0]['a'] == 135,
              'ввод: сторона 70,6 → 71, угол 134,6° → 135° — в поле и в данных', [a, p['segs'], p['bends']])
        a = [await put(page, '#L0', '106,3'), await put(page, '#A0', '0,6')]
        p = (await stored(page))['prof']
        check(a == ['106', '0'] and p['segs'][0] == 106 and p['bends'][0]['a'] == 0, 'ввод: 106,3 → 106; угол 0,6° — загиб (0)', [a, p])
        a = await put(page, '#L0', '106.5')
        await put(page, '#A0', '90')
        # предел проверяется по введённому: 3000,4 — отказ, а не 3000
        await put(page, '#L0', '3000,4')
        p = (await stored(page))['prof']
        check(a == '107' and p['segs'][0] == 107, 'ввод: 106.5 → 107; 3000,4 — по-прежнему отказ, сторона прежняя', [a, p['segs']])
        await click(page, '#bToOrder')
        a = await put(page, '#ilen', '2499,5')
        await page.evaluate("document.querySelector('#iMore').open=true")
        sh = [await put(page, s, v) for s, v in (('#shW', '1250,4'), ('#shL', '2500,5'), ('#shOv', '199,5'))]
        th = await page.select_option('#ithk', '0.6')
        s = await stored(page)
        check(a == '2500' and s['item']['len'] == 2500 and sh == ['1250', '2501', '200'] and
              [s['sheet'][k] for k in ('w', 'l', 'ov')] == [1250, 2501, 200], 'ввод: длина, лист и нахлёст — целые', [a, sh, s['sheet']])
        await put(page, '#shW', '0,3')
        check((await stored(page))['sheet']['w'] == 1250, 'ввод: лист 0,3 мм не становится 0 — отказ')
        await put(page, '#shW', '1250')
        await put(page, '#shL', '2500')
        await put(page, '#iqty', '2,5')
        q = (await stored(page))['item']['qty']
        await put(page, '#iqty', '3')
        await page.click('#bAdd')  # настоящее касание: сбрасывает отказ от неверного листа
        await page.wait_for_timeout(150)
        it = (await stored(page))['order']['items']
        check(q == 1 and len(it) == 1 and it[0]['len'] == 2500 and it[0]['qty'] == 3 and it[0]['t'] == 0.6 and th == ['0.6'],
              'ввод: количество 2,5 — отказ; в заказе 2500 × 3, толщина 0,6 осталась дробной', [q, it, await toast(page)])
        await ctx.close()

    # ---------- F3: подгиб у края — без хвостов двоичной арифметики ----------
    async def nek():
        ctx, page = await page_with(data([], prof=pf([50, 80], [90])))
        await click(page, '#chain [data-act=selSide][data-i="0"]')
        await put(page, '#L0', '70,6')
        await click(page, '#chain [data-act=selEdge][data-e=s]')
        await click(page, '#card [data-act=edgeSet][data-k=nek]')
        s = (await stored(page))['prof']['segs']
        tx = await page.evaluate("document.querySelector('#chain').innerText")
        check(s == [10, 61, 80] and not re.search(r'\d[.,]\d', tx), 'F3: 70,6 → 71, с подгибом 10 + 61', [s, tx])
        await ctx.close()

    # ---------- габариты ----------
    async def dims():
        # пара ↔ / ↕ у стороны 1200: угол целый — фактические габариты названы
        p = pf([100, 1200, 60], [100, 90], dims=[{'a': 1, 'b': 2, 'ax': 'h'}, {'a': 1, 'b': 2, 'ax': 'v'}])
        ctx, page = await page_with(data([], prof=p), w=1280)
        await click(page, '[data-act=pPanel][data-p=dims]')
        v0 = await page.evaluate("[...document.querySelectorAll('#dims input[data-dv]')].map(e=>+e.value)")
        T = v0[0] + 9
        await put(page, '#dims input[data-dv="0"]', str(T) + ',2')
        m = await toast(page)
        await page.click('#toast')
        check(await page.evaluate("document.querySelector('#toast').hidden"), 'габарит: долгое сообщение убирается касанием')
        q = (await stored(page))['prof']
        v = await page.evaluate("[...document.querySelectorAll('#dims input[data-dv]')].map(e=>+e.value)")
        whole = all(isinstance(x, int) for x in q['segs'] + [b['a'] for b in q['bends']])
        told = all((str(b) in m.replace('\xa0', '').replace(' ', '')) for b, w in zip(v, [T, v0[1]]) if b != w)
        check(whole and max(abs(v[0] - T), abs(v[1] - v0[1])) <= 11 and v != [T, v0[1]] and 'получилось' in m and told,
              'габарит: сторона и угол целые, отличие от заданного названо в сообщении', [v0, T, v, m, q['segs'], q['bends']])
        await put(page, '#dims input[data-dv="0"]', str(v[0]))
        check((await stored(page))['prof'] == q, 'габарит: повторный ввод показанного числа ничего не меняет')
        fig = await page.evaluate("[...document.querySelectorAll('#fig text')].map(x=>x.textContent.replace(/\\s/g,''))")
        check(all(str(x) in fig for x in v) and not any(re.search(r'\d[.,]\d', x) for x in fig), 'габарит: на чертеже — те же целые', [v, fig])
        await ctx.close()

    # ---------- эскиз ----------
    async def sketch():
        ctx, page = await page_with(data([]), w=1280)
        await page.evaluate("location.hash='draw'")
        await page.wait_for_timeout(300)
        await page.evaluate("document.querySelector('[data-act=skHelpOk]')?.click()")
        await click(page, '#skMP')
        bx = await page.locator('#skc').bounding_box()
        for x, y in ((60, 60), (60, 200), (220, 200)):
            await page.mouse.click(bx['x'] + x, bx['y'] + y)
        await click(page, '#skChain [data-act=skSel][data-i="0"]')
        a = [await put(page, '#skL', '70,6'), await put(page, '#skA', '134,6')]
        o = await page.evaluate("(()=>{const o=skOut();return [o.segs,o.bends.map(b=>b.a)]})()")
        check(a == ['71', '135'] and o[0][0] == 71 and o[1] == [135], 'эскиз: 70,6 → 71 и 134,6° → 135°', [a, o])
        await ctx.close()

    # ---------- эскиз: сторона рядом с подгибом любой ширины — ровно введённая ----------
    async def sketch_nek():
        ctx, page = await page_with(data([]), w=1280, init=(INIT.replace('window.__dl++;return', 'window.__dl++'), HOOK, SVGHOOK))  # скачивание настоящее

        async def start(ends, w):
            # две стороны под прямым углом 70 / 100, подгибы полосой w на краях ends
            await page.evaluate("location.hash='draw'")
            await page.wait_for_timeout(150)
            await page.evaluate("document.querySelector('[data-act=skHelpOk]')?.click()")
            await page.click('#skMP')
            if await page.evaluate("document.querySelector('#skPh').hidden"):
                await page.click('#skClr')
            await page.evaluate("scrollTo(0,0)")
            bx = await page.locator('#skc').bounding_box()
            for x, y in ((60, 60), (60, 200), (220, 200)):
                await page.mouse.click(bx['x'] + x, bx['y'] + y)
            await side(0, '70')
            await side(1, '100')
            for e in ends:
                await page.click(f'#skChain [data-act=skEdgeSel][data-e={e}]')
                await page.click('#skCard [data-act=skEdgeSet][data-k=nek]')
                await page.fill('#skEL', str(w))
                await page.keyboard.press('Tab')

        async def side(i, *keys):
            # набор клавишами, как на телефоне: «8», потом «80»
            if not await page.locator(f'#skChain [data-act=skSel][data-i="{i}"]').count():
                return  # подгиб пропал — проверка профиля ниже это покажет
            await page.click(f'#skChain [data-act=skSel][data-i="{i}"]')
            await page.click('#skL')
            await page.keyboard.press('Control+A')
            for k in keys:
                await (page.keyboard.press(k) if k == 'Backspace' else page.keyboard.type(k))
            await page.keyboard.press('Tab')
            await page.wait_for_timeout(20)

        out = "(()=>{const o=skOut();return [o.segs,o.bends.map(b=>b.a),o.segs.reduce((a,b)=>a+b)]})()"
        for w in (10, 15, 8, 25):
            for ends in ('e', 's', 'se'):
                await start(ends, w)
                a, z = ([w] if 's' in ends else []), ([w] if 'e' in ends else [])
                # полоса шире 20 мм показана в цепочке обычной стороной, номер стороны тот же
                n = len(a)
                if a:
                    await side(n, '70')
                await side(n + 1, '80')
                got = await page.evaluate(out)
                want = [a + [70, 80] + z, [165] * len(a) + [90] + [165] * len(z), 150 + w * len(ends)]
                sel = await page.evaluate("document.querySelector('#skL').value")
                check(got == want and sel == '80', f'эскиз, подгиб {w} мм ({ends}): сторона набрана 80 — в профиле 80', [got, want, sel])
        # короче 10 мм с подгибом нельзя: подгиба нет, сторона — введённая, соседняя цела; длиннее — подгиб возвращается
        await start('s', 15)
        await side(1, '8')
        a = await page.evaluate(out)
        c = await page.evaluate("document.querySelector('#skL').value")
        await side(0, '9', 'Backspace', '60')
        b = await page.evaluate(out)
        await side(1, '3', 'Backspace')
        check(a[0] == [8, 100] and c == '8' and b[0] == [15, 60, 100] and (await page.evaluate(out))[0] == [15, 60, 100],
              'эскиз: сторона 8 мм — без подгиба, 60 — с подгибом; стёртое поле ничего не меняет, соседняя сторона цела', [a, c, b])

        # контрольный пример: эскиз → профиль → заказ → лист и PDF
        await start('e', 15)
        await side(1, '80')
        await click(page, '#bTake')
        p = (await stored(page))['prof']
        await click(page, '#bToOrder')
        await put(page, '#ilen', '1000')
        await page.click('#bAdd')
        await page.wait_for_timeout(150)
        x = (await stored(page))['order']['items'][-1]['prof']
        check(p['segs'] == x['segs'] == [70, 80, 15] and [b['a'] for b in x['bends']] == [90, 165], 'эскиз → профиль → заказ: 70 / 80 / 15', [p, x])
        await page.evaluate("window.__ftReset();window.__svg=[];location.hash='sheet'")
        await page.wait_for_function("document.querySelectorAll('#pages img').length>0", timeout=20000)
        ft = [ns(q['s']) for q in await page.evaluate("window.__ft")]
        sv = [[ns(q) for q in d] for d in await page.evaluate("window.__svg")]
        tx = ns(await page.evaluate("orderText()"))
        check('70/80/15' in tx and '165×1000' in ''.join(ft).replace('1000×165', '165×1000') and any({'70', '80', '15'} <= set(d) for d in sv),
              'эскиз → лист заказа: чертёж 70, 80, 15, развёртка 165', [tx[:400], ft[:60], sv])
        async with page.expect_download() as dl:
            await menu(page, 'pdf')
        f = os.path.join(tmp, 'nek.pdf')
        await (await dl.value).save_as(f)
        await ctx.close()
        ctx, page = await page_with(data([]))
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(900)
        o = (await stored(page))['order']['items']
        check(len(o) == 1 and o[0]['prof']['segs'] == [70, 80, 15] and ns(await page.evaluate("orderText()")) == tx,
              'эскиз → PDF → «Открыть из PDF»: 70 / 80 / 15, текст заказа тот же', o)
        await ctx.close()

    # ---------- старые данные ----------
    async def migrate():
        raw = old_data()
        ctx, page = await page_with(raw)
        m = await toast(page)
        s = await stored(page)
        bk = await page.evaluate(KEYS)
        same = len(bk) == 1 and await page.evaluate("k=>window.__raw(k)", bk[0]) == raw if bk else False
        check(same, 'старые данные: копия исходной строки — слово в слово, одна', bk)
        o = json.loads(raw)
        x, y = s['order']['items'], o['order']['items']
        keep = all(x[i][k] == y[i][k] for i in (0, 1) for k in ('id', 'createdAt', 't', 'qty', 'mat', 'color', 'note'))
        check(x[0]['prof']['segs'] == [71, 51, 30] and [b['a'] for b in x[0]['prof']['bends']] == [135, 90] and x[0]['len'] == 417 and
              x[0]['prof']['rot'] == 12.34 and keep and s['prof']['segs'] == [106, 107] and s['prof']['bends'][0]['a'] == 93 and
              s['item']['len'] == 2500 and s['item']['t'] == 0.55 and s['sheet'] == {'w': 1251, 'l': 2500, 'ov': 200} and
              s['lib'][0]['segs'] == [33, 40] and s['lib'][0]['id'] == 'l1' and s['angFreq'] == {'93': 3, '90': 4} and s['v'] == 2,
              'старые данные: мм и градусы целые, остальное прежнее', s)
        check('округлены' in m and ': 11' in m and 'копии' in m, 'старые данные: уведомление с числом и о копии', m)
        await page.reload()
        await page.wait_for_timeout(600)
        check(await page.evaluate(KEYS) == bk and 'округлены' not in await toast(page) and await stored(page) == s,
              'старые данные: второй запуск — без новой копии и уведомления')
        await ctx.close()
        # целые данные — ни копии, ни уведомления
        ctx, page = await page_with(data([item('a', 1000, t=0.45)]))
        check(await page.evaluate(KEYS) == [] and 'округлены' not in await toast(page), 'целые данные: без копии и уведомления')
        await ctx.close()

    async def nocopy():
        raw = old_data()
        ctx, page = await page_with(raw, {'nowrite': 'backup'})
        bar = await page.evaluate("[document.querySelector('#storeBar').hidden,document.querySelector('#storeTxt').textContent,document.querySelector('#bStoreReset').hidden]")
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(200)
        await page.evaluate("document.querySelector('#rows [data-act=oRow]').click()")
        await click(page, '#rows [data-act=qStep][data-d="1"]')
        rows = ns(await page.evaluate("document.querySelector('#rows').innerText"))
        check(await raw_of(page) == raw and await page.evaluate(KEYS) == [], 'нет копии: исходная строка не тронута и после правки')
        check(not bar[0] and 'копи' in bar[1] and bar[2] and '417' in rows, 'нет копии: показано целым, полоса объясняет, «Начать заново» не предлагается', [bar, rows[:80]])
        await page.evaluate("sessionStorage.removeItem('__t_nowrite')")
        await page.reload()
        await page.wait_for_timeout(600)
        check((await stored(page))['order']['items'][0]['len'] == 417 and len(await page.evaluate(KEYS)) == 1 and
              await page.evaluate("document.querySelector('#storeBar').hidden"), 'место появилось: копия сделана, данные записаны')
        await ctx.close()
        # основной ключ не пишется — данные целы, копия лишь одна и после повторов
        ctx, page = await page_with(raw, {'nowrite': 'main'})
        await page.reload()
        await page.wait_for_timeout(500)
        check(await raw_of(page) == raw and len(await page.evaluate(KEYS)) == 1 and not await page.evaluate("document.querySelector('#storeBar').hidden"),
              'основная запись не удалась: исходное цело, копия одна, есть предупреждение')
        await ctx.close()
        # другая вкладка успела записать своё — не перезаписываем
        other = data([item('z', 900)])
        ctx, page = await page_with(raw, {'race': other})
        check(await raw_of(page) == other, 'другая вкладка записала своё: её данные не перезаписаны')
        await ctx.close()

    async def guarded():
        d = json.loads(old_data())
        for tag, raw in (('новее', json.dumps({**d, 'v': 99})), ('повреждённые', old_data()[:-40])):
            ctx, page = await page_with(raw)
            check(await raw_of(page) == raw and await page.evaluate(KEYS) == [] and
                  not await page.evaluate("document.querySelector('#storeBar').hidden"), f'{tag} данные с дробными: не тронуты, предупреждение на месте')
            await ctx.close()

    # ---------- импорт шаблонов ----------
    async def tpl():
        lib = [{**pf([33.3, 40.5], [92.5]), 'name': 'Tuotu', 'id': 't1', 'createdAt': '2026-01-01T00:00:00.000Z'}]
        f = os.path.join(tmp, 't.json')
        with open(f, 'w', encoding='utf-8') as h:
            json.dump({'app': 'pellitilaus', 'kind': 'templates', 'v': 2, 'templates': lib}, h)
        ctx, page = await page_with(data([]))
        await page.set_input_files('#tplFile', f)
        await page.wait_for_timeout(600)
        s, m = (await stored(page))['lib'], await toast(page)
        check(len(s) == 1 and s[0]['segs'] == [33, 41] and s[0]['bends'][0]['a'] == 93 and s[0]['id'] == 't1' and 'округлены' in m and ': 3' in m,
              'импорт шаблонов: целые мм и градусы, сказано сколько', [s, m])
        # прежняя проверка файла не ослаблена: сторона 3000,4 больше предела
        lib[0]['segs'][0] = 3000.4
        with open(f, 'w', encoding='utf-8') as h:
            json.dump({'app': 'pellitilaus', 'kind': 'templates', 'v': 2, 'templates': lib}, h)
        await page.set_input_files('#tplFile', f)
        await page.wait_for_timeout(600)
        check((await stored(page))['lib'] == s, 'импорт шаблонов: 3000,4 мм — отказ, как раньше', await toast(page))
        await ctx.close()

    # ---------- сообщения на трёх языках ----------
    async def langs():
        for lang, w in (('ru', 'округлены'), ('en', 'rounded'), ('fi', 'pyöristetty')):
            ctx, page = await page_with(json.dumps({**json.loads(old_data()), 'lang': lang}))
            m = await toast(page)
            wd = await page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            check(w in m and '{' not in m and wd, f'уведомление об округлении: {lang}', m)
            await ctx.close()

    gate = asyncio.Semaphore(4)

    async def one(f):
        async with gate:
            await f()

    await asyncio.gather(*(one(f) for f in (fields, nek, dims, sketch, sketch_nek, migrate, nocopy, guarded, tpl, langs)))
    check(not errors, 'целые: без ошибок страницы', errors[:3])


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
            await whole_numbers(browser, url, st.check)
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
