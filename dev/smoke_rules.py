#!/usr/bin/env python3
"""Смоук-тест: правила ввода (этап 1.1, шаг 4, будущая 2.1.5; решение 44).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_rules.py

Проверяет, что недопустимое значение не попадает в хранилище ни при каком сохранении: строгий разбор чисел
(«12abc», «1 500», «2,5» в «шт»), промежуточный «12,», длинный текст и старый длинный текст, стороны и углы,
шапку, «шт» в списке, «+»/«−» на дробном количестве, пределы 500 позиций и 99999 номера (авто-номер, следующий
проём, «+ Проём», копия проёма 499 + 4), правку при 500, снятие подгиба до 3005,
отсутствующую группу. Каждый случай — по содержимому localStorage после перезагрузки.
Все данные вымышленные и живут только в отдельном контексте браузера каждого сценария.
"""
import asyncio, json, os, sys

from smoke_safety import KEY, T0, data, item, prof


def grp(i, kind='open', code='A'):
    return {'id': i, 'createdAt': T0, 'name': 'G ' + i, 'code': code, 'kind': kind}


async def rules(browser, url, check):
    errors = []

    async def page_with(raw):
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True,
                                        has_touch=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(600)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(800)
        return ctx, page

    async def stored(page, reload=True):
        if reload:
            await page.reload()
            await page.wait_for_timeout(700)
        try:
            return json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY) or 'x')
        except (json.JSONDecodeError, TypeError):
            return {'order': {'items': [], 'head': {}, 'groups': []}, 'item': {}, 'prof': {}}

    async def inp(page, sel, v, change=False):
        await page.evaluate("""([s,v,c])=>{const e=document.querySelector(s);if(!e)return;e.focus();e.value=v;
          e.dispatchEvent(new Event('input',{bubbles:true}));if(c)e.dispatchEvent(new Event('change',{bubbles:true}))}""",
                            [sel, v, change])
        await page.wait_for_timeout(60)

    async def tap(page, sel):
        await page.evaluate("s=>{const e=document.querySelector(s);if(e)e.click()}", sel)
        await page.wait_for_timeout(120)

    async def act(page, name, ds=None):
        # кнопка data-act с этими data-* — через общий обработчик нажатий страницы, как настоящая
        await page.evaluate("""([n,d])=>{const b=document.createElement('button');b.dataset.act=n;
          for(const k in d)b.dataset[k]=d[k];document.querySelector('main').append(b);b.click();b.remove()}""",
                            [name, ds or {}])
        await page.wait_for_timeout(120)

    async def toast(page):
        return await page.evaluate("document.querySelector('#toast').textContent")

    async def bad(page, sel):
        return await page.evaluate("s=>document.querySelector(s).classList.contains('bad')", sel)

    def items(n, **kw):
        return [item(f'i{k}', 1000, **kw) for k in range(n)]

    # ---------- 1. строгий разбор в полях позиции ----------
    tag = 'ввод: позиция'
    ctx, page = await page_with(data())
    await inp(page, '#ilen', '1200')
    await inp(page, '#ilen', '12abc')
    b1 = await bad(page, '#ilen')
    await tap(page, '#bAdd')
    t1 = await toast(page)
    s = await stored(page, reload=False)
    check(b1 and '12abc' in t1 and s['item']['len'] == '' and not s['order']['items'],
          f'{tag}: «12abc» в длине — красная рамка, не записано, «Добавить» — отказ с причиной',
          f"{t1!r}, item.len={s['item']['len']!r}")
    await inp(page, '#ilen', '1 500', change=True)
    await tap(page, '#bAdd')
    s = await stored(page)
    check(s['item']['len'] == '' and not s['order']['items'], f'{tag}: «1 500» в длине — не 1500 и не 1',
          f"item.len={s['item']['len']!r}")
    await inp(page, '#ilen', '1000')
    await inp(page, '#iqty', '2,5')
    await tap(page, '#bAdd')
    t2 = await toast(page)
    s = await stored(page)
    check('999' in t2 and s['item']['qty'] == 1 and not s['order']['items'], f'{tag}: «2,5» в «шт» — целое 1…999, отказ',
          f"{t2!r}, qty={s['item']['qty']!r}")
    await inp(page, '#iqty', '1000')
    s = await stored(page, reload=False)
    check(s['item']['qty'] == 1, f'{tag}: «1000» в «шт» — не записано', f"qty={s['item']['qty']!r}")
    # промежуточный «12,» — удобно набирать дробь; сохраняется набранное до конца
    await inp(page, '#iqty', '3')
    await inp(page, '#ilen', '12,')
    s12 = (await stored(page, reload=False))['item']['len']
    await inp(page, '#ilen', '12,5', change=True)
    await tap(page, '#bAdd')
    s = await stored(page)
    it = s['order']['items'][0] if s['order']['items'] else {}
    check(s12 == 12 and it.get('len') == 12.5 and it.get('qty') == 3,
          f'{tag}: промежуточный «12,» — 12, затем «12,5» — позиция 12,5 × 3', f'{s12!r}, {it.get("len")!r}')
    # длинный текст: вставка — отказ; поле не обрезается молча
    await inp(page, '#icol', 'R' * 41)
    await inp(page, '#ilen', '900')
    await tap(page, '#bAdd')
    t3 = await toast(page)
    s = await stored(page)
    check('40' in t3 and len(s['order']['items']) == 1 and s['item']['color'] == 'RAL 9002',
          f'{tag}: цвет длиннее 40 — отказ с пределом, в хранилище прежний', t3)
    await ctx.close()

    # ---------- 2. старый длинный текст и старое дробное количество ----------
    tag = 'ввод: старые данные'
    ctx, page = await page_with(data([item('x', 1000, color='C' * 60, qty=2.5)]))
    await act(page, 'edit', {'i': '0'})
    await inp(page, '#inote', 'новое')
    await tap(page, '#bAdd')
    s = await stored(page)
    x = s['order']['items'][0]
    check(len(s['order']['items']) == 1 and x['color'] == 'C' * 60 and x['note'] == 'новое' and x['qty'] == 2.5,
          f'{tag}: правка позиции со старым цветом 60 и «шт» 2,5 — сохраняются как были', json.dumps(x)[:120])
    await act(page, 'qStep', {'i': '0', 'd': '1'})
    q_up = (await stored(page))['order']['items'][0]['qty']
    await page.evaluate("k=>{const d=JSON.parse(localStorage.getItem(k));d.order.items[0].qty=2.5;localStorage.setItem(k,JSON.stringify(d))}", KEY)
    await page.reload()
    await page.wait_for_timeout(700)
    await act(page, 'qStep', {'i': '0', 'd': '-1'})
    q_dn = (await stored(page))['order']['items'][0]['qty']
    check(q_up == 3 and q_dn == 2, f'{tag}: «+»/«−» на 2,5 — 3 и 2', f'{q_up}, {q_dn}')
    await ctx.close()

    # ---------- 3. стороны и углы, подгиб, эскиз ----------
    tag = 'ввод: профиль'
    ctx, page = await page_with(data())
    await inp(page, '#L0', '12abc')
    s = await stored(page, reload=False)
    b1 = await bad(page, '#L0')
    await page.evaluate("document.querySelector('#L0').dispatchEvent(new Event('change',{bubbles:true}))")
    v1 = await page.evaluate("document.querySelector('#L0').value")
    s2 = await stored(page)
    check(b1 and s['prof']['segs'][0] == 50 and v1 == '50' and s2['prof']['segs'][0] == 50,
          f'{tag}: «12abc» в стороне — не 12, поле возвращается к 50', f"{s['prof']['segs']}, {v1!r}")
    await inp(page, '#L0', '3001', change=True)
    t1 = await toast(page)
    s = await stored(page)
    check(s['prof']['segs'][0] == 50 and '3' in t1, f'{tag}: сторона 3001 — не записано, подсказка', t1)
    await inp(page, '#A0', '200', change=True)
    s = await stored(page)
    check(s['prof']['bends'][0]['a'] == 90, f'{tag}: угол 200 — не записан (раньше молча 180)', s['prof']['bends'][0])
    await ctx.close()
    # снятие подгиба возвращает 10 мм стороне: 2995 + 10 = 3005 > 3000 — отказ
    p = prof()
    ctx, page = await page_with(data(prof={**p, 'segs': [50, 2995, 10], 'bends': [{'a': 90, 'd': 1}, {'a': 165, 'd': -1}]}))
    await act(page, 'nekEnd')
    t1 = await toast(page)
    s = await stored(page)
    check(s['prof']['segs'] == [50, 2995, 10] and t1, f'{tag}: снятие подгиба до 3005 — отказ, профиль прежний',
          f"{s['prof']['segs']}, {t1!r}")
    await ctx.close()

    # ---------- 4. шапка и «шт» в списке ----------
    tag = 'ввод: заказ'
    ctx, page = await page_with(data([item('x', 1000)]))
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(150)
    await inp(page, '#hSite', 'K' * 301, change=True)
    v1 = await page.evaluate("document.querySelector('#hSite').value")
    s = await stored(page)
    check(s['order']['head']['site'] == 'Kohde' and v1 == 'Kohde', f'{tag}: шапка длиннее 300 — не записана, поле прежнее',
          f"{s['order']['head']['site']!r}")
    await page.evaluate("location.hash='order'")
    await tap(page, '[data-act="oRow"][data-i="0"]')
    await inp(page, 'input[data-q="0"]', '7')
    await inp(page, 'input[data-q="0"]', '7x', change=True)
    s = await stored(page)
    check(s['order']['items'][0]['qty'] == 1, f'{tag}: «7x» в «шт» списка — не 7, прежнее 1',
          s['order']['items'][0]['qty'])
    await ctx.close()

    # ---------- 5. пределы: 500 позиций, 99999 номер, копия проёма ----------
    tag = 'ввод: пределы'
    ctx, page = await page_with(data(items(500)))
    await inp(page, '#ilen', '1000')
    await tap(page, '#bAdd')
    t1 = await toast(page)
    await act(page, 'edit', {'i': '3'})
    await inp(page, '#ilen', '1500')
    await tap(page, '#bAdd')
    s = await stored(page)
    check(len(s['order']['items']) == 500 and '500' in t1 and s['order']['items'][3]['len'] == 1500,
          f'{tag}: 501-я позиция — отказ; правка при 500 — сохраняется', t1)
    await ctx.close()
    # проём 99999: можно сохранить; следующего номера нет — отказ по всем путям
    g = [grp('g1'), grp('g2', 'plain', 'B')]
    its = [item('a', 1000, g='g1', o=99999, side='V'), item('b', 1000, g='g2', o=99999)]
    ctx, page = await page_with(data(its, order={'id': 'o1', 'createdAt': T0, 'head': {'site': 'Kohde'}, 'groups': g,
                                                 'items': its}))
    await page.evaluate("const e=document.querySelector('#igrp');e.value='g1';e.dispatchEvent(new Event('change',{bubbles:true}))")
    await page.wait_for_timeout(120)
    o1 = await page.evaluate("document.querySelector('#iop').value")
    await inp(page, '#ilen', '800')
    await tap(page, '#bAdd')
    s = await stored(page)
    ok_add = len(s['order']['items']) == 3 and s['order']['items'][2].get('o') == 99999
    await page.evaluate("const e=document.querySelector('#igrp');e.value='g1';e.dispatchEvent(new Event('change',{bubbles:true}))")
    await act(page, 'opNext')
    t1 = await toast(page)
    check(o1 == '99999' and ok_add and '99999' in t1,
          f'{tag}: проём 99999 сохраняется; «Следующий проём» — отказ', f'{o1!r}, {t1!r}')
    await page.evaluate("const e=document.querySelector('#igrp');e.value='g2';e.dispatchEvent(new Event('change',{bubbles:true}))")
    await page.wait_for_timeout(120)
    o2 = await page.evaluate("document.querySelector('#iop').value")
    await inp(page, '#ilen', '800')
    await tap(page, '#bAdd')
    t2 = await toast(page)
    await act(page, 'gAdd', {'g': 'g1'})
    t3 = await toast(page)
    await act(page, 'opCopy', {'g': 'g1', 'o': '99999'})
    t4 = await toast(page)
    await inp(page, '#iop', '100000', change=True)
    s = await stored(page)
    check(o2 == '' and all('99999' in x for x in (t2, t3, t4)) and len(s['order']['items']) == 3 and s['item']['o'] != 100000,
          f'{tag}: авто-номер, «+ Проём», копия проёма, № 100000 — отказ', f'{o2!r}, {t2!r}, {t3!r}, {t4!r}')
    await ctx.close()
    # копия проёма 499 + 4 — целиком отказ
    its = items(495) + [item(f'p{k}', 1000, g='g1', o=1, side=s_) for k, s_ in enumerate('VOYA')]
    ctx, page = await page_with(data(order={'id': 'o1', 'createdAt': T0, 'head': {'site': 'Kohde'}, 'groups': [grp('g1')],
                                            'items': its}))
    await act(page, 'opCopy', {'g': 'g1', 'o': '1'})
    t1 = await toast(page)
    s = await stored(page)
    check(len(s['order']['items']) == 499 and '500' in t1, f'{tag}: копия проёма 499 + 4 — полный отказ',
          f"{len(s['order']['items'])}, {t1!r}")
    await ctx.close()

    # ---------- 6. отсутствующая группа ----------
    tag = 'ввод: группа не найдена'
    ctx, page = await page_with(data([item('x', 1000, g='нет', o=3)]))
    await act(page, 'edit', {'i': '0'})
    sel = await page.evaluate("document.querySelector('#igrp').value")
    await inp(page, '#ilen', '1100')
    await tap(page, '#bAdd')
    s = await stored(page)
    x = s['order']['items'][0]
    kept = x.get('g') == 'нет' and x.get('o') == 3 and x['len'] == 1100
    await act(page, 'edit', {'i': '0'})
    await page.evaluate("const e=document.querySelector('#igrp');e.value='';e.dispatchEvent(new Event('change',{bubbles:true}))")
    await tap(page, '#bAdd')
    s = await stored(page)
    x = s['order']['items'][0]
    check(sel == 'нет' and kept and 'g' not in x and 'o' not in x,
          f'{tag}: правка оставляет ссылку; «Без группы» — снимает', f'{sel!r}, {json.dumps(x)[:100]}')
    await ctx.close()

    check(not errors, 'правила ввода: нет ошибок в консоли', '; '.join(errors)[:300])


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
            await rules(browser, url, st.check)
            await browser.close()

    httpd, url = st.serve()
    try:
        asyncio.run(only(url))
    finally:
        httpd.shutdown()
    print(f'\nPASS {len(st.passed)} · FAIL {len(st.failures)}')
    for x in st.failures:
        print('  FAIL: ' + x)
    sys.exit(1 if st.failures else 0)
