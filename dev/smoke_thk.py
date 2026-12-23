#!/usr/bin/env python3
"""Смоук-тест: поле «Толщина» (#ithk) всегда показывает толщину, с которой позиция будет сохранена (решение 49, 2.1.6).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_thk.py

Ошибка (была и в 2.1.5): толщины 0,45 нет в списке — поле было пустым, а новая позиция после отмены правки молча
получала 0,45. Проверяется настоящее состояние select (значение, видимая подпись, selectedIndex, число вариантов,
дубликаты) и отдельно — хранилище. Действия — настоящими кнопками. Ожидаемое задано вручную. Данные вымышленные.
"""
import asyncio, functools, http.server, json, os, re, socketserver, sys, tempfile, threading

from smoke_pdf import DL, menu, prof
from smoke_safety import KEY, data, item
from smoke_tpl import build215

STD = ['0.5', '0.6', '0.7', '1', '1.2', '1.5', '2', '3']
STATE = """()=>{const s=document.querySelector('#ithk'),o=s.selectedOptions[0];
return {v:s.value,i:s.selectedIndex,tx:o?o.textContent:'',n:s.options.length,vals:[...s.options].map(x=>x.value),
 labels:[...s.options].map(x=>x.textContent)}}"""
MM = {'ru': 'мм', 'fi': 'mm', 'en': 'mm'}


def ns(s):
    return re.sub(r'\s', '', str(s))


def lab(v, lang='ru'):
    return (v if lang == 'en' else v.replace('.', ',')) + ' ' + MM[lang]


def good(s, v, lang='ru'):
    # v — ожидаемая толщина строкой: выбрана, подписана, список = 8 обычных и не больше одного временного, по порядку
    want = STD if v in STD else sorted(STD + [v], key=float)
    return (s['v'] == v and s['tx'] == lab(v, lang) and s['vals'] == want and s['i'] == want.index(v) and s['n'] == len(want) and
            s['labels'] == [lab(x, lang) for x in want])


def blank(s):
    return s['v'] == '' and s['i'] == -1 and s['vals'] == STD


async def thk(browser, url, check, xfail):
    # до исправления проверки известной ошибки — XFAIL (провал ровно такой: поле пустое, обычные 8 вариантов)
    BUG = 'поле «Толщина» пусто при значении не из списка'

    def fx(cond, st, name, detail=''):
        sts = st if isinstance(st, list) else [st]
        xfail(cond, any(blank(s) for s in sts), name, BUG, detail or st)

    errors = []
    tmp = tempfile.mkdtemp()

    async def page_with(raw, w=390, h=844, u=None):
        ctx = await browser.new_context(viewport={'width': w, 'height': h}, locale='ru-RU', is_mobile=w < 600, has_touch=w < 600,
                                        accept_downloads=True)
        page = await ctx.new_page()
        DL[id(page)] = []
        page.on('download', lambda d: DL[id(page)].append(d))
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(u or url)
        await page.wait_for_timeout(400)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(600)
        return ctx, page

    async def stored(page):
        return json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))

    async def items(page):
        return (await stored(page))['order']['items']

    async def tab(page, name):
        await page.click(f'.tabs a[href="#{name}"]')
        await page.wait_for_timeout(150)

    async def edit(page, i):
        await tab(page, 'order')
        b = page.locator(f"#rows [data-act=oRow][data-i='{i}']")
        if await b.get_attribute('aria-expanded') != 'true':
            await b.click()
        await page.click(f"#rows [data-act=edit][data-i='{i}']")
        await page.wait_for_timeout(150)

    async def panel(page):
        # «В заказ» и раскрытые дополнительные параметры
        await page.click('#bToOrder')
        await page.wait_for_timeout(150)
        if not await page.evaluate("document.querySelector('#iMore').open"):
            await page.click('#iMore summary')
        await page.wait_for_timeout(100)
        return await page.evaluate(STATE)

    async def close(page):
        await page.click('#bsOrder .tools2 [data-act=bsClose]')
        await page.wait_for_timeout(150)

    async def save(page):
        await page.click('#bAdd')
        await page.wait_for_timeout(250)

    async def newp(page, name):
        await tab(page, 'profile')
        await page.click('[data-act=pMore]')
        await page.click('#bsMenuB [data-act=newp]')
        await page.fill('#pname', name)
        await page.wait_for_timeout(150)

    async def reopen(page, f):
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(900)
        return await items(page)

    async def save_pdf(page, name):
        n0 = len(DL[id(page)])
        await tab(page, 'sheet')
        await page.wait_for_selector('#pages img', timeout=30000)
        await menu(page, 'pdf')
        for _ in range(100):
            if len(DL[id(page)]) > n0:
                break
            await page.wait_for_timeout(100)
        f = os.path.join(tmp, name)
        await DL[id(page)][-1].save_as(f)
        return f

    # ---------- 1. обычные толщины; граничные и недопустимые ----------
    async def part1():
        T = [0.5, 0.6, 0.7, 1, 1.2, 1.5, 2, 3]
        ctx, page = await page_with(data([item(f't{k}', 1000, t=v) for k, v in enumerate(T)]))
        r = []
        for k, v in enumerate(STD):
            await edit(page, k)
            r.append(good(await panel(page), v))
            await close(page)
        check(all(r), 'обычные толщины: восемь прежних вариантов, выбран свой, лишних нет', r)
        await ctx.close()

        ctx, page = await page_with(data([item('a', 1000, t=0.3), item('b', 1000, t=5), item('c', 1000, t=0.2), item('d', 1000, t=9)]))
        before = await items(page)
        # масса: 1 м × 0,1 м × толщина × 7,85
        for k, v, kg in ((0, '0.3', '0,2кг'), (1, '5', '3,9кг')):
            await edit(page, k)
            s = await panel(page)
            fx(good(s, v), s, f'граница {v} мм видна в поле')
            m = ns(await page.inner_text('#rPiece'))
            check(m.endswith('·' + kg), f'граница {v} мм: масса посчитана по ней — {kg}', m)
            await close(page)
        for k, v in ((2, '0.2'), (3, '9')):
            await edit(page, k)
            s = await panel(page)
            check(blank(s), f'вне пределов {v} мм: не становится вариантом списка', s)
            await page.fill('#inote', 'Huomautus')
            await save(page)
        o = await items(page)
        check([x['t'] for x in o] == [0.3, 5, 0.2, 9] and o[:2] == before[:2] and o[2]['note'] == 'Huomautus',
              'вне пределов: правка примечания старое значение не меняет', o)
        # отмена правки позиции 9 мм — новой позиции такая толщина не даётся
        await edit(page, 3)
        await page.click('#editing [data-act=cancelEdit]')
        s = await panel(page)
        await page.fill('#ilen', '700')
        await save(page)
        check(blank(s) and await items(page) == o, 'вне пределов: новая позиция с 9 мм не добавляется', s)
        await page.select_option('#ithk', '0.6')
        await save(page)
        o2 = await items(page)
        check(len(o2) == 5 and o2[4]['t'] == 0.6 and o2[:4] == o, 'вне пределов: после выбора 0,6 мм позиция добавлена', o2)
        await ctx.close()

    # ---------- 2–4, 6, 10. правка старой позиции 0,45 ----------
    async def part2():
        raw = data([item('a', 1000, t=0.45), item('b', 1000, t=0.5)])
        ctx, page = await page_with(raw)
        before = await items(page)
        await edit(page, 0)
        s = await panel(page)
        fx(good(s, '0.45'), s, 'старая позиция 0,45 мм: поле показывает 0,45 мм')
        await page.fill('#inote', 'Huomautus')
        await save(page)
        await page.reload()
        await page.wait_for_timeout(500)
        o = await items(page)
        check(o[0]['t'] == 0.45 and o[0]['note'] == 'Huomautus' and o[1] == before[1], 'правка примечания: 0,45 мм после перезагрузки прежняя', o)

        # отмена правки
        await edit(page, 0)
        await page.click('#editing [data-act=cancelEdit]')
        s = await panel(page)
        fx(good(s, '0.45'), s, 'отмена правки: поле показывает толщину, с которой будет новая позиция')
        check(await items(page) == o, 'отмена правки: заказ не изменился')
        await close(page)

        # 0,45 → 0,5
        await edit(page, 0)
        await panel(page)
        await page.select_option('#ithk', '0.5')
        s = await page.evaluate(STATE)
        check(good(s, '0.5'), '0,45 → 0,5: временного варианта больше нет', s)
        await save(page)
        await page.reload()
        await page.wait_for_timeout(500)
        o2 = await items(page)
        check(o2[0]['t'] == 0.5 and {**o2[0], 't': 0, 'updatedAt': 0} == {**o[0], 't': 0, 'updatedAt': 0} and o2[1] == o[1],
              '0,45 → 0,5: после перезагрузки 0,5, другая позиция прежняя', o2)
        s = await panel(page)
        check(good(s, '0.5'), '0,45 → 0,5: в новой позиции восемь вариантов, выбрана 0,5', s)
        await ctx.close()

        # сохранение и следующая позиция: толщина наследуется и видна
        ctx, page = await page_with(data([], item={'len': '', 'qty': 1, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.45, 'note': '', 'g': '', 'o': ''}))
        sts = []
        for ln in ('1000', '1100'):
            sts.append(await panel(page))
            await page.fill('#ilen', ln)
            await save(page)
        sts.append(await panel(page))
        fx(all(good(s, '0.45') for s in sts), sts, 'следующая позиция: наследуемая 0,45 мм видна')
        check([x['t'] for x in await items(page)] == [0.45, 0.45], 'следующая позиция: сохранена с 0,45 мм')
        await ctx.close()

    # ---------- 5, 12, 13. сценарий аудитора: PDF настоящей 2.1.5 ----------
    async def part3():
        b215 = build215()
        check(b215 is not None, 'толщина: собранная 2.1.5 (archive/2.1.5.html или тег v2.1.5)', '' if b215 else 'нет — git fetch --tags')
        if not b215:
            return

        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *args):
                pass
        srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=os.path.dirname(b215)))
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        src = [item('a', 1000, t=0.45), item('b', 1000, t=0.5)]
        ctx, page = await page_with(data(src), 1280, 900, u=f'http://127.0.0.1:{srv.server_address[1]}/{os.path.basename(b215)}')
        check(await page.evaluate("document.querySelector('#ver').textContent") == '2.1.5', 'толщина: PDF делает настоящая 2.1.5')
        f = await save_pdf(page, 'from215.pdf')
        await ctx.close()
        srv.shutdown()

        ctx, page = await page_with(data([]))
        o = await reopen(page, f)
        check([(x['len'], x['t']) for x in o] == [(1000, 0.45), (1000, 0.5)], 'PDF 2.1.5: открыт, 0,45 и 0,5 мм', o)
        await edit(page, 0)
        await page.click('#editing [data-act=cancelEdit]')
        await newp(page, 'New part')
        s = await panel(page)
        await page.fill('#ilen', '777')
        s2 = await page.evaluate(STATE)
        vis = await page.evaluate("""()=>{const e=document.querySelector('#ithk'),r=e.getBoundingClientRect();
          return r.width>0&&r.height>0&&e.checkVisibility()}""")
        fx(good(s, '0.45') and good(s2, '0.45') and vis, [s, s2], 'сценарий аудитора: до добавления 777 мм в поле видно 0,45 мм')
        await save(page)
        await page.reload()
        await page.wait_for_timeout(500)
        o2 = await items(page)
        check([(x['len'], x['t']) for x in o2] == [(1000, 0.45), (1000, 0.5), (777, 0.45)] and o2[2]['prof']['name'] == 'New part' and o2[:2] == o,
              'сценарий аудитора: после перезагрузки 777 мм — 0,45 мм, старые позиции прежние', o2)
        await ctx.close()

        # правка → сохранение → новый PDF → обратно
        ctx, page = await page_with(data([]))
        o = await reopen(page, f)
        cut0 = (await page.evaluate("orderText()")).split('\n\n')
        await edit(page, 0)
        s = await panel(page)
        fx(good(s, '0.45'), s, 'PDF 2.1.5: при правке видно 0,45 мм')
        await save(page)
        cut1 = (await page.evaluate("orderText()")).split('\n\n')
        check(cut0 == cut1 and '0,45 mm' in ''.join(cut1), 'PDF 2.1.5: формы, раскрой по толщинам и текст после сохранения прежние')
        g = await save_pdf(page, 'again.pdf')
        o1 = await items(page)
        await ctx.close()
        ctx, page = await page_with(data([]))
        o2 = await reopen(page, g)
        no = lambda l: [{k: v for k, v in x.items() if k != 'updatedAt'} for x in l]
        check(no(o2) == no(o1) == no(o) and o2[0]['t'] == 0.45, 'PDF 2.1.5 → правка → новый PDF → открыт: 0,45 мм и всё остальное прежнее', o2)
        await ctx.close()

    # ---------- 7. разные толщины подряд ----------
    async def part4():
        T = [0.45, 0.55, 0.4567, 0.5, 1, 0.45]
        ctx, page = await page_with(data([item(f't{k}', 1000 + k, t=v) for k, v in enumerate(T)]))
        before = await items(page)
        r, sts = [], []
        for k, v in enumerate(T):
            await edit(page, k)
            sts.append(await panel(page))
            r.append(good(sts[-1], str(v)))
            await close(page)
        fx(all(r), sts, 'подряд 0,45 → 0,55 → 0,4567 → 0,5 → 1 → 0,45: своё значение, 9 · 9 · 9 · 8 · 8 · 9 вариантов', [r, sts])
        check(await items(page) == before, 'подряд: просмотр поля данные не меняет')
        # то же, не закрывая правку: смена значения при открытой панели
        await edit(page, 2)
        await panel(page)
        await page.select_option('#ithk', '1.2')
        a = await page.evaluate(STATE)
        await page.select_option('#ithk', '0.7')
        b = await page.evaluate(STATE)
        check(good(a, '1.2') and good(b, '0.7'), '0,4567 → 1,2 → 0,7 в открытой панели: восемь вариантов', [a, b])
        await save(page)
        o = await items(page)
        check([x['t'] for x in o] == [0.45, 0.55, 0.7, 0.5, 1, 0.45], 'смена толщины записана только у своей позиции', o)
        await ctx.close()

    # ---------- 8. то же число в другой записи ----------
    async def part5():
        T = ['0.50', '0,5', '1.0', '0.450', '0,45', '.6']
        W = ['0.5', '0.5', '1', '0.45', '0.45', '0.6']
        ctx, page = await page_with(data([item(f't{k}', 1000 + k, t=v) for k, v in enumerate(T)]))
        r, sts = [], []
        for k, w in enumerate(W):
            await edit(page, k)
            sts.append(await panel(page))
            r.append(good(sts[-1], w))
            if k in (0, 3):
                await page.fill('#inote', 'Huomautus')
                await save(page)
            else:
                await close(page)
        fx(all(r), sts, 'записи «0.50», «0,5», «1.0», «0.450», «0,45», «.6»: без дубликатов', [r, sts])
        check([x['t'] for x in await items(page)] == T, 'другая запись числа: правка примечания её не меняет')
        await ctx.close()
        # мусор в старых данных: при правке не вариант; данные прежние
        ctx, page = await page_with(data([item('x', 1000, t='0.45abc'), item('y', 1000)]))
        await edit(page, 0)
        s = await panel(page)
        check(blank(s), 'недопустимая запись «0.45abc» при правке не становится вариантом', s)
        await save(page)
        check((await items(page))[0]['t'] == '0.45abc', 'недопустимая запись: сохранение без смены толщины её не меняет')
        # новой позиции приложение (как и раньше) даёт из такой записи число 0,45 — оно видно до добавления
        await edit(page, 0)
        await page.click('#editing [data-act=cancelEdit]')
        s = await panel(page)
        await page.fill('#ilen', '700')
        await save(page)
        o = await items(page)
        fx(good(s, '0.45') and o[2]['t'] == 0.45, s, 'недопустимая запись, отмена правки: новая позиция — 0,45, и это видно', [s, o[2]['t']])
        await ctx.close()

    # ---------- 9. повторные открытия, вкладки, язык, тема ----------
    async def part6():
        ctx, page = await page_with(data([item('a', 1000, t=0.4567), item('b', 1000, t=0.5)]))
        before = await items(page)
        await edit(page, 0)
        r, sts = [], []
        for lang in ('fi', 'en', 'ru', 'fi', 'ru'):
            await page.click(f'.lang [data-lang="{lang}"]')
            await page.click('#bTheme')
            for t in ('sheet', 'order', 'draw', 'profile'):
                await tab(page, t)
            for _ in range(2):
                sts.append(await panel(page))
                r.append(good(sts[-1], '0.4567', lang))
                await close(page)
        fx(all(r), sts, 'язык, тема, вкладки, повторные открытия: 0,4567 видна, варианты не копятся', [r, sts])
        d = await stored(page)
        check(d['order']['items'] == before and d['item']['t'] == 0.4567, 'язык, тема, вкладки: толщина и заказ прежние', d['item'])
        await page.reload()
        await page.wait_for_timeout(500)
        s = await panel(page)
        fx(good(s, '0.4567'), s, 'после перезагрузки поле показывает 0,4567 мм')
        await ctx.close()

    # ---------- 14. экран ----------
    async def part7():
        for w, h in ((390, 844), (1280, 800)):
            for theme in ('light', 'dark'):
                ctx, page = await page_with(data([item('a', 1000, t=0.4567)], theme=theme), w, h)
                await edit(page, 0)
                r, sts = [], []
                for lang in ('ru', 'fi', 'en'):
                    await page.click(f'.lang [data-lang="{lang}"]')
                    sts.append(await panel(page))
                    await page.locator('#ithk').scroll_into_view_if_needed()
                    g = await page.evaluate("""()=>{const e=document.querySelector('#ithk'),b=document.querySelector('#bsOrder .bsin'),q=e.getBoundingClientRect(),
                      c=getComputedStyle(e),x=document.createElement('canvas').getContext('2d');x.font=c.font;
                      const need=x.measureText(e.selectedOptions[0]?e.selectedOptions[0].textContent:'').width,p=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);
                      return {seen:p===e,inside:q.left>=0&&q.right<=innerWidth&&q.top>=0&&q.bottom<=innerHeight,fits:need+parseFloat(c.paddingLeft)+parseFloat(c.paddingRight)<=q.width,
                        over:b.scrollWidth>b.clientWidth+1||document.documentElement.scrollWidth>innerWidth,on:!e.disabled,h:q.height}}""")
                    r.append(good(sts[-1], '0.4567', lang) and g['seen'] and g['inside'] and g['fits'] and not g['over'] and g['on'] and g['h'] >= 44)
                    await close(page)
                fx(all(r), sts, f'экран {w}×{h}, {theme}, ru/fi/en: 0,4567 видна целиком, поле доступно, панель без переполнения', [r, sts, g])
                await ctx.close()

    # части независимы (у каждой свои контексты браузера) — по четыре сразу
    gate = asyncio.Semaphore(4)

    async def one(f):
        async with gate:
            await f()

    await asyncio.gather(*(one(f) for f in (part3, part1, part2, part4, part5, part6, part7)))
    check(not errors, 'толщина: без ошибок страницы', errors[:3])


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
            await thk(browser, url, st.check, st.xfail)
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
