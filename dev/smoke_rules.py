#!/usr/bin/env python3
"""Смоук-тест: правила ввода (этап 1.1, шаг 4, будущая 2.1.5; решение 44).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_rules.py

Проверяет, что недопустимое значение не попадает в хранилище ни при каком сохранении: строгий разбор чисел
(«12abc», «1 500», «2,5» в «шт»), промежуточный «12,», длинный текст и старый длинный текст, стороны и углы,
шапку, «шт» в списке, «+»/«−» на дробном количестве, пределы 500 позиций и 99999 номера (авто-номер, следующий
проём, «+ Проём», копия проёма 499 + 4), правку при 500, снятие подгиба до 3005,
отсутствующую группу. Каждый случай — по содержимому localStorage после перезагрузки.
Импорт PDF (всё или ничего): отказ по каждому правилу, более новая версия, расхождение версий, блокировка
хранилища, ошибка записи — заказ и localStorage побайтно прежние; старые PDF без новых полей и границы — принимаются.
Импорт шаблонов (всё или ничего): одноимённые в файле, новая версия, один неверный, блокировка, ошибка записи.
Предупреждение перед PDF («Отправить», «Скачать») и экспортом шаблонов, если файл не откроется обратно.
Все данные вымышленные и живут только в отдельном контексте браузера каждого сценария.
"""
import asyncio, base64, copy, json, os, sys, tempfile

from smoke_safety import INIT, KEY, MSG, T0, VIS, data, item, prof


def grp(i, kind='open', code='A'):
    return {'id': i, 'createdAt': T0, 'name': 'G ' + i, 'code': code, 'kind': kind}


async def rules(browser, url, check):
    errors = []

    async def page_with(raw, flags=None):
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True,
                                        has_touch=True)
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(600)
        await page.evaluate("([k,r,f])=>{localStorage.setItem(k,r);for(const n in f)sessionStorage.setItem('__t_'+n,f[n])}",
                            [KEY, raw, flags or {}])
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
        return await page.evaluate(MSG)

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
    check(s12 == 12 and it.get('len') == 13 and it.get('qty') == 3,
          f'{tag}: промежуточный «12,» — 12, затем «12,5» — позиция 13 × 3 (целые мм, решение 53)', f'{s12!r}, {it.get("len")!r}')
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

    # ---------- 3. стороны и углы, подгиб ----------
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

    # ---------- 6а. настоящий посимвольный ввод и вставка (аудит 2.1.5) ----------
    # состояние — до выхода из поля, после выхода (Tab), после другого действия и после перезагрузки
    tag = 'посимвольно'

    async def typing(page, sel, text, clear=True):
        loc = page.locator(sel).first
        await loc.click()
        if clear:
            await page.keyboard.press('Control+A')
            await page.keyboard.press('Delete')
        else:
            await page.keyboard.press('End')
        await loc.press_sequentially(text, delay=10)
        await page.wait_for_timeout(100)

    async def blur(page):
        await page.keyboard.press('Tab')
        await page.wait_for_timeout(150)

    async def val(page, sel):
        return await page.evaluate("s=>document.querySelector(s).value", sel)

    async def order_sheet(page):
        await tap(page, '#bToOrder')
        await page.evaluate("document.querySelector('#iMore').open=true")
        await page.wait_for_timeout(150)

    # лист и нахлёст
    ctx, page = await page_with(data(sheet={'w': 1250, 'l': 2500, 'ov': 200}))
    await order_sheet(page)
    res = []
    for sel, k, text, want in (('#shW', 'w', '1500abc', 1250), ('#shOv', 'ov', '321x', 200), ('#shOv', 'ov', '1001', 200),
                               ('#shL', 'l', '0', 2500)):
        await typing(page, sel, text)
        a = (await stored(page, reload=False))['sheet'].get(k)
        await blur(page)
        b = (await stored(page, reload=False))['sheet'].get(k)
        v = await val(page, sel)
        await tap(page, '#bAdd')  # другое действие с сохранением
        c = (await stored(page))['sheet'].get(k)
        await order_sheet(page)
        res.append((text, a, b, v, c))
        check(a == b == c == want and v == str(want), f'{tag}: лист «{text}» — экран, состояние и хранилище — {want}',
              f'до выхода {a}, после {b}, поле {v!r}, после перезагрузки {c}')
    await ctx.close()
    ctx, page = await page_with(data())  # нахлёста в данных нет
    await order_sheet(page)
    dv = await val(page, '#shOv')
    await typing(page, '#shOv', '1001')
    a = 'ov' in (await stored(page, reload=False))['sheet']
    await blur(page)
    v = await val(page, '#shOv')
    s = await stored(page)
    check(not a and 'ov' not in s['sheet'] and v == dv, f'{tag}: нахлёста не было, «1001» — поля ov так и нет',
          f'{a}, {s["sheet"]}, поле {v!r} (было {dv!r})')
    await ctx.close()

    # «шт» в списке, шапка, № в группе
    ctx, page = await page_with(data([item('x', 1000, qty=7)], order={'id': 'o1', 'createdAt': T0, 'groups': [grp('g1')],
        'head': {'site': 'K' * 298}, 'items': [item('x', 1000, qty=7)]}))
    await page.evaluate("location.hash='order'")
    await tap(page, '[data-act="oRow"][data-i="0"]')
    for text in ('2,5', '1000'):
        await typing(page, 'input[data-q="0"]', text)
        a = (await stored(page, reload=False))['order']['items'][0]['qty']
        c = (await stored(page))['order']['items'][0]['qty']  # перезагрузка, не выходя из поля
        await page.evaluate("location.hash='order'")
        await tap(page, '[data-act="oRow"][data-i="0"]')
        check(a == 7 and c == 7, f'{tag}: «шт» 7 → «{text}» — до выхода и после перезагрузки 7', f'{a}, {c}')
    await typing(page, 'input[data-q="0"]', '12')
    await blur(page)
    s = await stored(page)
    check(s['order']['items'][0]['qty'] == 12, f'{tag}: «шт» 12 посимвольно — сохраняется 12', s['order']['items'][0]['qty'])
    await page.evaluate("location.hash='order'")
    await page.evaluate("document.querySelector('#oHead').open=true")
    await page.wait_for_timeout(150)
    await typing(page, '#hSite', 'abc', clear=False)
    a = (await stored(page, reload=False))['order']['head']['site']
    c = (await stored(page))['order']['head']['site']
    check(a == c == 'K' * 298, f'{tag}: шапка 298 + «abc» (301) — до выхода и после перезагрузки прежняя', f'{len(a)}, {len(c)}')
    await page.evaluate("location.hash='order'")
    await page.evaluate("document.querySelector('#oHead').open=true")
    await page.wait_for_timeout(150)
    await page.locator('#hSite').fill('Z' * 400)  # вставка целиком
    a = (await stored(page, reload=False))['order']['head']['site']
    check(a == 'K' * 298, f'{tag}: вставка 400 знаков в шапку — не записана', len(a))
    await page.evaluate("location.hash='profile'")
    await page.wait_for_timeout(150)
    await page.evaluate("const e=document.querySelector('#igrp');e.value='g1';e.dispatchEvent(new Event('change',{bubbles:true}))")
    await page.wait_for_timeout(150)
    o0 = (await stored(page, reload=False))['item']['o']
    await order_sheet(page)
    await typing(page, '#iop', '100000')
    a = (await stored(page, reload=False))['item']['o']
    c = (await stored(page))['item']['o']
    check(a == c == o0, f'{tag}: № в группе «100000» — до выхода и после перезагрузки прежний', f'{o0!r}, {a!r}, {c!r}')
    await ctx.close()

    # поле позиции: «1500abc» в длине — в черновике не 1500
    ctx, page = await page_with(data())
    await order_sheet(page)
    await typing(page, '#ilen', '1500abc')
    a = (await stored(page, reload=False))['item']['len']
    await tap(page, '#bAdd')
    s = await stored(page)
    check(a == '' and s['item']['len'] == '' and not s['order']['items'], f'{tag}: длина «1500abc» — черновик пуст, позиции нет',
          f'{a!r}, {s["item"]["len"]!r}')
    await ctx.close()

    # старые значения позиции, которые не правили, остаются как есть (материал 51, толщина 0,45, части 12)
    ctx, page = await page_with(data([item('x', 1000, mat='M' * 51, t=0.45, parts=12, color='C1')]))
    await act(page, 'edit', {'i': '0'})
    await order_sheet(page)
    await typing(page, '#icol', 'C2')
    await tap(page, '#bAdd')
    x = (await stored(page))['order']['items'][0]
    check(x['color'] == 'C2' and x.get('mat') == 'M' * 51 and x.get('t') == 0.45 and x.get('parts') == 12,
          f'{tag}: правка только цвета — материал 51, толщина 0,45, части 12 не меняются',
          {k: x.get(k) for k in ('color', 'mat', 't', 'parts')})
    await ctx.close()
    ctx, page = await page_with(data([item('x', 1000, prof={**prof(), 'segs': [50, 50], 'bends': [{'a': 90, 'd': 1}, {'a': 45, 'd': 1}]})]))
    await act(page, 'edit', {'i': '0'})
    await order_sheet(page)
    await typing(page, '#inote', 'n')
    await tap(page, '#bAdd')
    x = (await stored(page))['order']['items'][0]
    check(len(x['prof']['bends']) == 2 and x['note'] == 'n', f'{tag}: правка примечания — старый профиль (лишний гиб) как есть',
          x['prof']['bends'])
    await ctx.close()

    # эскиз по точкам 70 и 80: набор 3001 вместо 70, затем «В профиль» / «В шаблоны»
    async def sketch(page):
        await page.evaluate("location.hash='draw'")
        await page.wait_for_timeout(300)
        await tap(page, '[data-act=skHelpOk]')
        await page.click('#skMP')
        await page.evaluate("scrollTo(0,0)")
        bx = await page.locator('#skc').bounding_box()
        for x_, y_ in [(60, 60), (62, 200), (220, 203)]:
            await page.mouse.click(bx['x'] + x_, bx['y'] + y_)
        await page.wait_for_timeout(150)

    ctx, page = await page_with(data())
    await sketch(page)
    s0 = await page.evaluate("skOut().segs.join()")
    await typing(page, '#skL', '3001')
    a = await page.evaluate("skOut().segs.join()")
    red = await bad(page, '#skL')
    await page.click('#bTake')
    await page.wait_for_timeout(200)
    t1 = await toast(page)
    p1 = (await stored(page, reload=False))['prof']['segs']
    await page.evaluate("location.hash='draw'")
    await page.wait_for_timeout(200)
    await page.click('#bTake')
    await page.wait_for_timeout(200)
    p2 = (await stored(page))['prof']['segs']
    check(s0 == '70,80' and a == '70,80' and red and '3000' in t1 and p1 == [50, 50] and p2 == [70, 80],
          f'{tag}: эскиз — «3001» вместо 70: красное, «В профиль» — подсказка, затем 70,80 (не 300)',
          f'{s0}, {a}, {t1!r}, {p1}, {p2}')
    await ctx.close()
    ctx, page = await page_with(data())
    await sketch(page)
    await typing(page, '#skA', '200')
    a = await page.evaluate("skOut().bends.map(b=>b.a).join()")
    await blur(page)  # касание кнопки меню уводит из поля
    await act(page, 'skSaveLib')
    t1 = await toast(page)
    lib = (await stored(page, reload=False))['lib']
    await act(page, 'skSaveLib')  # с 2.1.6 — панель сохранения: название и «Сохранить» (решение 46, блок 4)
    await page.fill('#tsName', 'Luonnos')
    await act(page, 'tsSave')
    t2 = await toast(page)
    lib2 = (await stored(page))['lib']
    check(a == '90' and '180' in t1 and not lib and lib2 and lib2[-1]['bends'][0]['a'] == 90,
          f'{tag}: эскиз — угол «200»: «В шаблоны» — подсказка, затем угол 90 (не 20)', f'{a}, {t1!r}, {t2!r}, {lib2[-1:]}')
    await ctx.close()
    ctx, page = await page_with(data())
    await sketch(page)
    await page.click('#skChain [data-act=skEdgeSel][data-e=e]')
    await page.click('#skCard [data-act=skEdgeSet][data-k="nek"]')
    await page.wait_for_timeout(150)
    s0 = await page.evaluate("JSON.stringify(skOut())")
    await typing(page, '#skEL', '3001')
    a = await page.evaluate("JSON.stringify(skOut())")
    await typing(page, '#skEA', '181')
    b = await page.evaluate("JSON.stringify(skOut())")
    check(a == s0 and b == s0, f'{tag}: эскиз — край «3001» и угол края «181» — профиль как до правки', f'{s0[:80]} / {b[:80]}')
    await ctx.close()

    # ---------- 6б. «Добавить» / «Сохранить» прямо из неверного поля (аудит 2.1.5, замечание 7) ----------
    # настоящее нажатие (мышь или касание) без ухода из поля заранее: уход из поля возвращает прежнее значение,
    # но позиция не добавляется и не меняется; затем исправить значение — добавляется ровно одна
    tag = 'нажатие из неверного поля'
    ready = {'len': 1000, 'qty': 2, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.5, 'note': '', 'g': '', 'o': ''}

    async def press(page, how):
        await page.evaluate("document.querySelector('#toast').textContent=''")
        if how == 'tap':
            await page.tap('#bAdd')
        elif how == 'js':  # фокус остался в поле (как бывает в iPhone): click без ухода из поля
            await page.evaluate("document.querySelector('#bAdd').click()")
        else:
            await page.click('#bAdd')
        await page.wait_for_timeout(250)

    async def reopen(page):  # на старой сборке нажатие добавило позицию и закрыло панель — открыть, чтобы проверить дальше
        if await page.evaluate("document.querySelector('#bsOrder').hidden"):
            await order_sheet(page)

    async def paste(page, sel, text):
        loc = page.locator(sel).first
        await loc.click()
        await page.keyboard.press('Control+A')
        await page.keyboard.press('Delete')
        await page.keyboard.insert_text(text)
        await page.wait_for_timeout(100)

    opn = {'id': 'o1', 'createdAt': T0, 'head': {'site': 'K'}, 'groups': [grp('g1')], 'items': []}
    cases7 = [
        ('материал 41', data(item=ready), '#imat', 'M' * 41, 'typing', 'click', ('item', 'mat'), 'Alu'),
        ('№ проёма 100000', data(item={**ready, 'g': 'g1', 'o': 7, 'side': 'V'}, order=opn), '#iop', '100000', 'typing', 'tap',
         ('item', 'o'), '8'),
        ('нахлёст 1001', data(item=ready, sheet={'w': 1250, 'l': 2500, 'ov': 200}), '#shOv', '1001', 'typing', 'click',
         ('sheet', 'ov'), '300'),
        ('ширина листа 1500abc', data(item=ready), '#shW', '1500abc', 'paste', 'tap', ('sheet', 'w'), '1500'),
        ('длина листа 333x', data(item=ready), '#shL', '333x', 'typing', 'click', ('sheet', 'l'), '3000'),
        ('материал 41, фокус в поле', data(item=ready), '#imat', 'M' * 41, 'paste', 'js', ('item', 'mat'), 'Alu'),
    ]
    for name, raw, sel, text, way, how, (sk, kk), fix in cases7:
        ctx, page = await page_with(raw)
        await order_sheet(page)
        s0 = await stored(page, reload=False)
        await (typing if way == 'typing' else paste)(page, sel, text)
        await press(page, how)
        t1 = await toast(page)
        v1 = await val(page, sel)
        red = await page.evaluate("s=>document.querySelector(s).closest('label').classList.contains('err')", sel)
        s1 = await stored(page, reload=False)
        await reopen(page)
        await typing(page, sel, fix)
        await press(page, how)
        t2 = await toast(page)
        red2 = await page.evaluate("document.querySelectorAll('#bsOrder label.err').length")
        s2 = await stored(page)
        n2 = len(s2['order']['items'])
        x = s2['order']['items'][-1] if n2 else {}
        want = fix if kk == 'mat' else int(fix)
        got = x.get('o') if kk == 'o' else (s2[sk].get(kk) if sk == 'sheet' else x.get('mat'))
        check(not s1['order']['items'] and s1[sk].get(kk) == s0[sk].get(kk) and 'не сохранена' in t1 and 'Добавлено' not in t1
              and v1 == str(s0[sk].get(kk) if kk != 'mat' else 'Окрашенная сталь') and n2 == 1 and got == want
              and 'Добавлено' in t2 and red and not red2,
              f'{tag}: {name} ({way}, {how}) — отказ без позиции, прежнее в поле, подпись красная; исправлено — одна позиция',
              f'{t1!r}, поле {v1!r}, {red}/{red2}, {s1[sk].get(kk)!r} → {got!r}, позиций {n2}, {t2!r}')
        await ctx.close()

    # цвет 41 (контроль: отказ был и раньше); после отказа «Добавить» ещё раз — с показанным прежним значением, один раз
    ctx, page = await page_with(data(item=ready, sheet={'w': 1250, 'l': 2500, 'ov': 200}))
    await order_sheet(page)
    await typing(page, '#icol', 'C' * 41)
    await press(page, 'click')
    tc = await toast(page)
    nc = len((await stored(page, reload=False))['order']['items'])
    await reopen(page)
    await typing(page, '#icol', 'RAL 7016')
    await typing(page, '#shOv', '1001')
    await press(page, 'click')
    n1 = len((await stored(page, reload=False))['order']['items'])
    v1 = await val(page, '#shOv')
    await reopen(page)
    await press(page, 'click')  # фокус снова в поле нахлёста, в нём 200: нажатие ещё раз — добавить с 200
    t2 = await toast(page)
    red2 = await page.evaluate("document.querySelectorAll('#bsOrder label.err').length")
    s = await stored(page)
    its = s['order']['items']
    check(not red2 and nc == 0 and 'не больше 40' in tc and n1 == 0 and v1 == '200' and len(its) == 1 and s['sheet']['ov'] == 200
          and its[0]['color'] == 'RAL 7016' and 'Добавлено' in t2,
          f'{tag}: цвет 41 — отказ; нахлёст 1001 — отказ, затем нажатие ещё раз — одна позиция, нахлёст 200',
          f'{tc!r}, {nc}, {n1}, {v1!r}, {len(its)}, {s["sheet"]}, {t2!r}')
    # после перезагрузки форма работает как обычно
    await order_sheet(page)
    await typing(page, '#ilen', '1500')
    await typing(page, '#imat', 'Zn')
    await press(page, 'tap')
    s = await stored(page)
    check(len(s['order']['items']) == 2 and s['order']['items'][-1]['len'] == 1500 and s['order']['items'][-1]['mat'] == 'Zn',
          f'{tag}: после перезагрузки обычное добавление', [x['len'] for x in s['order']['items']])
    await ctx.close()

    # «Сохранить» правленой позиции: цвет сменён, материал 41 — позиция не меняется; затем материал исправлен
    for how in ('click', 'tap'):
        ctx, page = await page_with(data([item('e', 1000, mat='Steel')]))
        before = await page.evaluate("k=>localStorage.getItem(k)", KEY)
        await act(page, 'edit', {'i': '0'})
        await order_sheet(page)
        await typing(page, '#icol', 'RAL 3009')
        await typing(page, '#imat', 'M' * 41)
        await press(page, how)
        t1 = await toast(page)
        x1 = (await stored(page, reload=False))['order']['items']
        await reopen(page)
        await typing(page, '#imat', 'Alu')
        await press(page, how)
        t2 = await toast(page)
        x2 = (await stored(page))['order']['items']
        o1 = json.loads(before)['order']['items']
        check(x1 == o1 and 'не сохранена' in t1 and 'обновлена' not in t1 and len(x2) == 1 and x2[0]['id'] == 'e'
              and x2[0]['color'] == 'RAL 3009' and x2[0]['mat'] == 'Alu' and 'обновлена' in t2,
              f'{tag}: правка ({how}) — материал 41: позиция прежняя; исправлено — сохранена одна',
              f'{t1!r}, {x1[0]["color"]}/{x1[0]["mat"]} → {x2[0]["color"]}/{x2[0].get("mat")}, {t2!r}')
        await ctx.close()

    # ---------- 6г. причина отказа видна в открытой панели (аудит 2.1.5: плавающее сообщение закрывала панель) ----------
    # фактическая видимость (в окне, не закрыто другим элементом), поле с ошибкой и кнопка не закрыты сообщением;
    # ввод убирает устаревшее сообщение; исправили — добавлена ровно одна позиция (группа)
    tag = 'сообщение в панели'

    async def page_at(raw, w=390, h=844):
        ctx = await browser.new_context(viewport={'width': w, 'height': h}, locale='ru-RU', is_mobile=True, has_touch=True)
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(600)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(800)
        return ctx, page

    async def seen(page, panel, field=None, btn=None):
        """текст сообщения панели; видно ли оно, поле с ошибкой и кнопка (кнопка может быть ниже окна, но не закрыта)"""
        m = await page.evaluate("s=>{const p=document.querySelector(s+' .bsmsg');return p&&!p.hidden?p.textContent:''}", panel)
        v = await page.evaluate(VIS, panel + ' .bsmsg')
        f = await page.evaluate(VIS, field) if field else 'ok'
        b = await page.evaluate(VIS, btn) if btn else 'ok'
        return m, v == 'ok' and f == 'ok' and b in ('ok', 'out'), f'{v}/{f}/{b}'

    def n_items(s):
        return len(s['order']['items'])

    async def add_click(page):  # с плавной прокруткой к полю с ошибкой
        await page.click('#bAdd')
        await page.wait_for_timeout(700)

    async def bad_typed(sel, text):
        async def go(page):
            await typing(page, sel, text)
            await add_click(page)
        return go

    pos = [
        ('нет длины', data(), None, '#ilen', 'Впиши длину', '#ilen', '1000'),
        ('«шт» 2,5', data(item=ready), ('#iqty', '2,5'), '#iqty', 'целое от 1', '#iqty', '3'),
        ('цвет 41', data(item=ready), ('#icol', 'C' * 41), '#icol', 'не больше 40', '#icol', 'RAL 7016'),
        ('примечание 201', data(item=ready), ('#inote', 'N' * 201), '#inote', 'не больше 200', '#inote', 'n'),
        ('материал 41', data(item=ready), ('#imat', 'M' * 41), '#imat', 'не сохранена', '#imat', 'Alu'),
        ('ширина листа 1500abc', data(item=ready), ('#shW', '1500abc'), '#shW', 'листа', '#shW', '1500'),
        ('длина листа 333x', data(item=ready), ('#shL', '333x'), '#shL', 'листа', '#shL', '3000'),
        ('нахлёст 1001', data(item=ready, sheet={'w': 1250, 'l': 2500, 'ov': 200}), ('#shOv', '1001'), '#shOv',
         'Нахлёст', '#shOv', '300'),
        ('№ проёма 100000', data(item={**ready, 'g': 'g1', 'o': 7, 'side': 'V'}, order=opn), ('#iop', '100000'), '#iop',
         'Номер в группе', '#iop', '8'),
    ]
    for name, raw, bad_in, field, want, fsel, fix in pos:
        ctx, page = await page_at(raw)
        await order_sheet(page)
        if bad_in:
            await typing(page, *bad_in)
        await add_click(page)
        m, ok, d = await seen(page, '#bsOrder', field, '#bAdd')
        n0 = n_items(await stored(page, reload=False))
        await typing(page, fsel, fix)
        m2 = (await seen(page, '#bsOrder'))[0]
        await add_click(page)
        s = await stored(page, reload=False)
        n1 = n_items(s)
        if name.startswith('№'):  # проём: панель остаётся открытой, «Добавлено» — в ней обычным цветом
            ok2 = await page.evaluate("(()=>{const p=document.querySelector('#bsOrder .bsmsg');return !!p&&!p.hidden&&p.classList.contains('ok')})()")
            m3 = (await seen(page, '#bsOrder'))[0]
            ok2 = ok2 and 'A8V' in m3
        else:  # панель закрылась — «Добавлено» плавающим сообщением, оно видно
            m3 = await page.evaluate(MSG)
            ok2 = 'Добавлено' in m3 and await page.evaluate(VIS, '#toast') == 'ok'
        check(want in m and ok and n0 == 0 and m2 == '' and n1 == 1 and ok2,
              f'{tag}: «В заказ» — {name}: причина видна, поле и кнопка не закрыты; ввод убирает; затем одна позиция',
              f'{m!r} [{d}], после ввода {m2!r}, позиций {n0} → {n1}, {m3!r}')
        await ctx.close()

    # 500 позиций — причина видна (поля нет); закрыть и открыть снова — сообщения нет
    ctx, page = await page_at(data(items(500), item=ready))
    await order_sheet(page)
    await add_click(page)
    m, ok, d = await seen(page, '#bsOrder', None, '#bAdd')
    await page.click('#bsOrder [data-act=bsClose]')
    await page.wait_for_timeout(200)
    await order_sheet(page)
    m2 = (await seen(page, '#bsOrder'))[0]
    n = n_items(await stored(page))
    check('500' in m and ok and m2 == '' and n == 500, f'{tag}: 501-я позиция — причина видна; после закрытия панели её нет',
          f'{m!r} [{d}], {m2!r}, {n}')
    await ctx.close()

    # группы: форма в «В заказ» (Профиль) и своя панель во вкладке «Заказ»; 200 групп
    for where in ('profile', 'order'):
        ctx, page = await page_at(data(item=ready))
        if where == 'profile':
            await order_sheet(page)
            await page.select_option('#igrp', '__new')
            panel, save = '#bsOrder', '#gfP [data-act=gSave]'
        else:
            await page.evaluate("location.hash='order'")
            await page.wait_for_timeout(200)
            await act(page, 'gNewO')
            panel, save = '#bsMenu', '#bsMenu [data-act=gSave]'
        res = []
        for nm, code, want in (('', '', 'название группы'), ('G' * 61, '', 'не больше 60'), ('Ovet', 'ABCD', 'не больше 3')):
            await typing(page, '#gfName', nm or 'x')
            if not nm:
                await page.keyboard.press('Backspace')
            await typing(page, '#gfCode', code or 'x')
            if not code:
                await page.keyboard.press('Backspace')
            await page.click(save)
            await page.wait_for_timeout(700)
            m, ok, d = await seen(page, panel, '#gfName' if want != 'не больше 3' else '#gfCode', save)
            res.append((want in m and ok, m, d))
        await typing(page, '#gfCode', 'D')
        m2 = (await seen(page, panel))[0]
        await page.click(save)
        await page.wait_for_timeout(700)
        g = (await stored(page))['order']['groups']
        check(all(r[0] for r in res) and m2 == '' and len(g) == 1 and g[0]['name'] == 'Ovet' and g[0]['code'] == 'D',
              f'{tag}: группа ({where}) — нет названия, название 61, код 4: причина видна; исправили — одна группа',
              f'{[r[1:] for r in res]}, {m2!r}, {[(x["name"], x["code"]) for x in g]}')
        await ctx.close()
    many = [grp(f'g{k}', 'plain', '') for k in range(200)]
    for where in ('profile', 'order'):
        ctx, page = await page_at(data(item=ready, order={'id': 'o1', 'createdAt': T0, 'head': {'site': 'K'}, 'groups': many,
                                                          'items': []}))
        if where == 'profile':
            await order_sheet(page)
            await page.select_option('#igrp', '__new')
            panel, save = '#bsOrder', '#gfP [data-act=gSave]'
        else:
            await page.evaluate("location.hash='order'")
            await page.wait_for_timeout(200)
            await act(page, 'gNewO')
            panel, save = '#bsMenu', '#bsMenu [data-act=gSave]'
        await typing(page, '#gfName', 'Ovet')
        await page.click(save)
        await page.wait_for_timeout(700)
        m, ok, d = await seen(page, panel, None, save)
        g = (await stored(page))['order']['groups']
        check('200' in m and ok and len(g) == 200, f'{tag}: 201-я группа ({where}) — причина видна', f'{m!r} [{d}], {len(g)}')
        await ctx.close()

    # маленький экран и меньшая высота (клавиатура): нет длины и нахлёст прямо из поля
    for w, h in ((360, 640), (390, 430)):
        ctx, page = await page_at(data(sheet={'w': 1250, 'l': 2500, 'ov': 200}), w, h)
        await order_sheet(page)
        await add_click(page)
        m1, ok1, d1 = await seen(page, '#bsOrder', '#ilen', '#bAdd')
        await typing(page, '#ilen', '1000')
        await typing(page, '#shOv', '1001')
        await add_click(page)
        m2, ok2, d2 = await seen(page, '#bsOrder', '#shOv', '#bAdd')
        n = n_items(await stored(page))
        check('длину' in m1 and ok1 and 'не сохранена' in m2 and ok2 and n == 0,
              f'{tag}: {w}×{h} — «нет длины» и нахлёст 1001: причина и поле видны, кнопка не закрыта',
              f'{m1!r} [{d1}], {m2!r} [{d2}], {n}')
        await ctx.close()

    # аудит №9: вставка длинного нечислового текста — в сообщении фрагмент, строка не закрывает форму и ✕;
    # кнопка нажимается по-настоящему (касание не перехвачено строкой), исправили — ровно одна позиция
    long_cases = [(390, 430, '#ilen', 800, data(), '1000'), (360, 640, '#ilen', 1200, data(), '1000'),
                  (390, 844, '#ilen', 1500, data(), '1000'), (390, 430, '#iqty', 840, data(item=ready), '3')]
    for w, h, fld, n, raw, fix in long_cases:
        ctx, page = await page_at(raw, w, h)
        await order_sheet(page)
        s0 = (await stored(page, reload=False))['item']
        await page.evaluate("document.querySelector('#bAdd').addEventListener('click',()=>window.__n=(window.__n||0)+1)")
        await paste(page, fld, 'z' * n)
        await page.click('#bAdd')  # прямо из поля: возврат к прежнему и отказ с причиной
        await page.wait_for_timeout(700)
        m, ok, d = await seen(page, '#bsOrder', fld, '#bAdd')
        x = await page.evaluate(VIS, '#bsOrder .bsh [data-act=bsClose]')
        hm = await page.evaluate("document.querySelector('#bsOrder .bsmsg').offsetHeight")
        s1 = (await stored(page, reload=False))['item']
        m2 = ''
        if fld == '#ilen':  # длина — черновик, текст в поле остаётся: касание «Добавить» доходит до кнопки, тот же отказ
            try:
                await page.tap('#bAdd', timeout=3000)
                await page.wait_for_timeout(700)
                m2 = (await seen(page, '#bsOrder'))[0] + f" / нажатий {await page.evaluate('window.__n')}"
            except Exception as e:
                m2 = 'tap: ' + str(e).splitlines()[0][:80]
        try:  # поле закрыто строкой — исправить нельзя: проверка не пройдёт, прогон продолжится
            await typing(page, fld, fix)
            await add_click(page)
        except Exception as e:
            m2 += ' / исправить: ' + str(e).splitlines()[0][:60]
        s = await stored(page)
        check('не число' in m and '…' in m and len(m) < 80 and ok and x == 'ok' and hm <= 82
              and s1.get('len') == s0.get('len') and s1.get('qty') == s0.get('qty')
              and (fld != '#ilen' or m2 == m + ' / нажатий 2') and n_items(s) == 1,
              f'{tag}: {w}×{h} — вставка {n} знаков в {fld}: причина коротко, поле, «Добавить» и ✕ доступны; '
              'исправили — одна позиция',
              f'{m!r} [{d}, ✕ {x}, {hm}px], {m2!r}, позиций {n_items(s)}')
        await ctx.close()

    # строка не выше 4 строк при любом тексте (страховка для сообщений, где есть введённое)
    ctx, page = await page_at(data(), 390, 430)
    await order_sheet(page)
    await add_click(page)
    await page.evaluate("document.querySelector('#bsOrder .bsmsg').textContent='слово '.repeat(600)")
    hm = await page.evaluate("document.querySelector('#bsOrder .bsmsg').offsetHeight")
    v = [await page.evaluate(VIS, s) for s in ('#bsOrder .bsh [data-act=bsClose]', '#ilen', '#iqty')]
    await page.click('#bsOrder .bsh [data-act=bsClose]', timeout=3000)
    check(hm <= 82 and v == ['ok', 'ok', 'ok'], f'{tag}: 390×430 — очень длинный текст: строка не выше 4 строк, ✕ и поля видны',
          f'{hm}px, {v}')
    await ctx.close()

    # без панели: «шт» в списке заказа и сторона профиля — во всплывающем сообщении тоже фрагмент
    ctx, page = await page_at(data([item('x', 1000)]))
    await inp(page, '#L0', 'z' * 1500, change=True)
    t1 = await toast(page)
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(150)
    await tap(page, '[data-act="oRow"][data-i="0"]')
    await inp(page, 'input[data-q="0"]', 'q' * 1500, change=True)
    t2 = await toast(page)
    s = await stored(page)
    check(all('…' in x and len(x) < 80 for x in (t1, t2)) and s['prof']['segs'][0] == 50 and s['order']['items'][0]['qty'] == 1,
          f'{tag}: без панели — сторона и «шт» списка, вставка 1500: в сообщении фрагмент, данные прежние', [t1, t2])
    await ctx.close()

    # ---------- 6в. группа, № и сторона правленой позиции (аудит 2.1.5, замечание 8) ----------
    tag = 'правка: группа и сторона'

    async def kind(page, k):
        await act(page, 'gEdit', {'g': 'g1'})
        await act(page, 'gKind', {'k': k})
        await page.click('#bsMenu [data-act="gSave"]')
        await page.wait_for_timeout(200)

    async def edit_save(page, i, col=None, note=None, then=None):
        await act(page, 'edit', {'i': str(i)})
        await order_sheet(page)
        if col:
            await typing(page, '#icol', col)
        if note:
            await typing(page, '#inote', note)
        if then:
            await then(page)
        await page.click('#bAdd')
        await page.wait_for_timeout(250)

    def tg(s):
        return [(x['id'], x.get('g'), x.get('o'), x.get('side')) for x in s['order']['items']]

    def ord_(groups, its):
        return {'id': 'o1', 'createdAt': T0, 'head': {'site': 'K'}, 'groups': groups, 'items': its}

    # сценарий 1: проёмы A1Y, A1O → «Простая» → цвет первой → снова «Проёмы»
    its = [item('a', 1000, g='g1', o=1, side='Y'), item('b', 1000, g='g1', o=1, side='O')]
    ctx, page = await page_with(data(its, order=ord_([grp('g1')], its)))
    await kind(page, 'plain')
    await edit_save(page, 0, col='RAL 3009')
    a = tg(await stored(page))
    await kind(page, 'open')
    await edit_save(page, 1, note='n')
    s = await stored(page)
    want = [('a', 'g1', 1, 'Y'), ('b', 'g1', 1, 'O')]
    check(a == want and tg(s) == want and s['order']['items'][0]['color'] == 'RAL 3009' and s['order']['items'][1]['note'] == 'n',
          f'{tag}: «Простая» на время — цвет и примечание не теряют стороны Y и O', f'{a} / {tg(s)}')
    await ctx.close()

    # сценарий 2: простая, № 1 без стороны → «Проёмы» → цвет; затем примечание и длина — стороны так и нет
    its = [item('a', 1000, g='g1', o=1), item('b', 1000, g='g1', o=2)]
    ctx, page = await page_with(data(its, order=ord_([grp('g1', 'plain')], its)))
    await kind(page, 'open')
    await act(page, 'edit', {'i': '0'})
    pressed = await page.evaluate("[...document.querySelectorAll('#tgt [data-act=pickSide]')].filter(b=>b.getAttribute('aria-pressed')==='true').length")
    await act(page, 'cancelEdit')
    await edit_save(page, 0, col='RAL 3009')

    async def longer(page):
        await typing(page, '#ilen', '1200')

    await edit_save(page, 1, note='n', then=longer)
    s = await stored(page)
    x = s['order']['items']
    check(pressed == 0 and tg(s) == [('a', 'g1', 1, None), ('b', 'g1', 2, None)] and x[0]['color'] == 'RAL 3009'
          and x[1]['len'] == 1200, f'{tag}: стороны не было — цвет, примечание, длина её не добавляют', f'{pressed}, {tg(s)}')
    await ctx.close()

    # явный выбор: другая сторона, другая группа, «Без группы»; № без стороны в группе — не подставляется
    its = [item('a', 1000, g='g1', o=1, side='Y'), item('b', 1000, g='g1', o=1, side='O'), item('c', 1000, g='g1', o=2, side='V'),
           item('d', 1000, g='g2', o=4), item('e', 1000, g='g1')]
    ctx, page = await page_with(data(its, order=ord_([grp('g1'), grp('g2', 'plain', 'B')], its)))

    async def side_a(page):
        await page.click('#tgt [data-act=pickSide][data-s="A"]')

    async def to_g2(page):
        await page.select_option('#igrp', 'g2')
        await page.wait_for_timeout(100)

    async def no_grp(page):
        await page.select_option('#igrp', '')
        await page.wait_for_timeout(100)

    await edit_save(page, 0, then=side_a)
    await edit_save(page, 1, then=to_g2)
    await edit_save(page, 2, then=no_grp)
    await edit_save(page, 4, col='C')  # в группе, но без № и стороны (старые данные) — так и остаётся
    s = await stored(page)
    check(tg(s) == [('a', 'g1', 1, 'A'), ('b', 'g2', 5, None), ('c', None, None, None), ('d', 'g2', 4, None),
                    ('e', 'g1', None, None)],
          f'{tag}: явно — сторона A, группа B (следующий №), «Без группы»; без № — не подставляется', tg(s))
    await ctx.close()

    # обычное добавление в группу проёмов не изменилось: V, затем O того же проёма
    its = [item('a', 1000, g='g1', o=1, side='Y')]
    ctx, page = await page_with(data(its, order=ord_([grp('g1')], its)))
    await edit_save(page, 0, col='RAL 3009')  # правка не мешает следующим новым
    await act(page, 'opNext')
    for ln in ('2000', '2100'):
        await order_sheet(page)
        await typing(page, '#ilen', ln)
        await page.click('#bAdd')
        await page.wait_for_timeout(250)
    s = await stored(page)
    check(tg(s) == [('a', 'g1', 1, 'Y'), (s['order']['items'][1]['id'], 'g1', 2, 'V'), (s['order']['items'][2]['id'], 'g1', 2, 'O')],
          f'{tag}: новые позиции после правки — A2V, A2O', tg(s))
    await ctx.close()

    # свой PDF после таких правок открывается обратно с теми же группами, № и сторонами
    its = [item('a', 1000, g='g1', o=1, side='Y'), item('b', 1000, g='g1', o=1, side='O'), item('c', 1000, g='g1', o=2),
           item('d', 1000)]
    raw = data(its, order=ord_([grp('g1')], its))
    ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', accept_downloads=True)
    page = await ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    await page.goto(url)
    await page.wait_for_timeout(600)
    await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
    await page.reload()
    await page.wait_for_timeout(800)
    await kind(page, 'plain')
    await edit_save(page, 0, col='RAL 3009')
    await kind(page, 'open')
    await edit_save(page, 2, note='n')
    s0 = await stored(page)
    await page.evaluate("location.hash='sheet'")
    await page.wait_for_timeout(1500)
    async with page.expect_download() as dl:
        await page.click('#bLsMore')
        await page.click('#bPdf')
    path = os.path.join(tempfile.mkdtemp(), 'grp.pdf')
    await (await dl.value).save_as(path)
    await ctx.close()
    ctx, page = await page_with(data())
    await page.set_input_files('#pdfFile', path)
    await page.wait_for_timeout(500)
    s = await stored(page)
    check(tg(s0) == [('a', 'g1', 1, 'Y'), ('b', 'g1', 1, 'O'), ('c', 'g1', 2, None), ('d', None, None, None)] and tg(s) == tg(s0)
          and s['order']['groups'] == s0['order']['groups'], f'{tag}: свой PDF — группы, № и стороны те же', f'{tg(s0)} / {tg(s)}')
    await ctx.close()

    # ---------- 7. импорт PDF: всё или ничего ----------
    tag = 'импорт PDF'
    tmp = tempfile.mkdtemp()
    edge = item('e1', 30000, qty=999, color='C' * 40, note='N' * 200, g='g1', o=99999, side='A',
                prof={**prof('P' * 80), 'segs': [3000] * 40, 'bends': [{'a': 180, 'd': 1}] * 39})
    hk = ('site', 'client', 'contact', 'phone', 'date', 'note')
    base = {'app': 'pellitilaus', 'kind': 'order', 'v': 2, 'appVersion': '2.1.4', 'exportedAt': T0, 'sheetLang': 'en',
            'sheet': {'w': 1250, 'l': 2500, 'ov': 1000},
            'order': {'id': 'imp', 'createdAt': T0, 'head': {k: ('H' * 300 if k == 'site' else '') for k in hk},
                      'groups': [{**grp('g1'), 'name': 'G' * 60, 'code': 'ABC'}], 'items': [edge, item('e2', 1000)]}}

    def pdf_of(d, mark='v2', name='x.pdf'):
        b = base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
        path = os.path.join(tmp, name)
        with open(path, 'w') as fh:
            fh.write(f'%PDF-1.3\n/Keywords (pellitilaus-data:{mark}:{b})\n%%EOF\n')
        return path

    def bad_of(fn, mark='v2'):
        d = copy.deepcopy(base)
        fn(d)
        return d, mark

    def items_of(d, n):
        d['order']['items'] = [item(f'n{k}', 1000) for k in range(n)]

    cases = [
        ('v3 в маркере и данных', *bad_of(lambda d: d.update(v=3), 'v3')),
        ('маркер v2, данные v3', *bad_of(lambda d: d.update(v=3))),
        ('маркер v3, данные v2', *bad_of(lambda d: None, 'v3')),
        ('«шт» 2,5', *bad_of(lambda d: d['order']['items'][1].update(qty=2.5))),
        ('сторона 3001', *bad_of(lambda d: d['order']['items'][1]['prof'].update(segs=[3001, 50]))),
        ('501 позиция', *bad_of(lambda d: items_of(d, 501))),
        ('нахлёст 2000', *bad_of(lambda d: d['sheet'].update(ov=2000))),
        ('язык листа «xx»', *bad_of(lambda d: d.update(sheetLang='xx'))),
        ('шапка 301', *bad_of(lambda d: d['order']['head'].update(site='H' * 301))),
        ('неизвестное поле позиции', *bad_of(lambda d: d['order']['items'][1].update(extra=1))),
        ('№ 100000', *bad_of(lambda d: d['order']['items'][0].update(o=100000))),
        ('qty: null', *bad_of(lambda d: d['order']['items'][1].update(qty=None))),
        ('t: null', *bad_of(lambda d: d['order']['items'][1].update(t=None))),
        ('нет v в данных', *bad_of(lambda d: d.pop('v'))),
    ]
    raw0 = data([item('keep', 1234)])
    ctx, page = await page_with(raw0)
    before = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    for i, (name, d, mark) in enumerate(cases):
        await page.evaluate("document.querySelector('#toast').textContent=''")
        await page.set_input_files('#pdfFile', pdf_of(d, mark, f'bad{i}.pdf'))
        await page.wait_for_timeout(250)
        tt = await toast(page)
        after = await page.evaluate("k=>localStorage.getItem(k)", KEY)
        cnt = await page.evaluate("document.querySelector('#cnt').textContent")
        check(after == before and cnt == '1' and tt and 'загружен' not in tt,
              f'{tag}: {name} — отказ с причиной, хранилище побайтно прежнее', tt[:90])
    await ctx.close()

    # границы — принимаются без изменений (кроме updatedAt позиции и служебных дат профиля внутри позиции)
    def strip(its):
        out = []
        for x in its:
            x = copy.deepcopy(x)
            x.pop('updatedAt', None)
            for k in ('createdAt', 'updatedAt', 'id'):
                x['prof'].pop(k, None)
            out.append(x)
        return out

    ctx, page = await page_with(raw0)
    await page.set_input_files('#pdfFile', pdf_of(base, name='edge.pdf'))
    await page.wait_for_timeout(300)
    s = await stored(page)
    o = s['order']
    same = (strip(o['items']) == strip(base['order']['items']) and o['head'] == base['order']['head']
            and o['groups'] == base['order']['groups'] and o['id'] == 'imp' and o['createdAt'] == T0)
    check(same and s['sheet'] == base['sheet'] and s['sheetLang'] == 'en' and s['ts'] > 1,
          f'{tag}: границы (30000, 999, 40 × 3000, 99999, тексты) — принимаются без изменений',
          json.dumps(o['items'][0])[:120] if o['items'] else '—')
    # старый формат: нет языка листа, нахлёста, групп, материала — принимается
    old = copy.deepcopy(base)
    old.pop('sheetLang')
    old['sheet'].pop('ov')
    old['order'].pop('groups')
    for x in old['order']['items']:
        for k in ('g', 'o', 'side', 'mat'):
            x.pop(k, None)
    await page.set_input_files('#pdfFile', pdf_of(old, name='old.pdf'))
    await page.wait_for_timeout(300)
    s = await stored(page)
    check(len(s['order']['items']) == 2 and s['sheetLang'] == 'en' and 'ov' not in s['sheet'],
          f'{tag}: без языка листа, нахлёста, групп и материала (старые PDF) — принимается', s['sheet'])
    await ctx.close()
    # запись запрещена (хранилище не читается) и запись не удалась — отказ, заказ на экране и хранилище прежние
    for fl, nm in (({'noread': '1'}, 'хранилище заблокировано'), ({'nowrite': 'main'}, 'ошибка записи')):
        ctx, page = await page_with(raw0, fl)
        before = await page.evaluate("k=>window.__raw(k)", KEY)
        cnt0 = await page.evaluate("document.querySelector('#cnt').textContent")
        await page.set_input_files('#pdfFile', pdf_of(base, name='lock.pdf'))
        await page.wait_for_timeout(300)
        tt = await toast(page)
        after = await page.evaluate("k=>window.__raw(k)", KEY)
        cnt = await page.evaluate("document.querySelector('#cnt').textContent")
        check(after == before and cnt == cnt0 and tt and 'загружен' not in tt and 'ladattu' not in tt,
              f'{tag}: {nm} — отказ, заказ и хранилище прежние', f'{tt!r}, cnt {cnt0} → {cnt}')
        await ctx.close()

    # ---------- 8. импорт шаблонов: всё или ничего ----------
    tag = 'импорт шаблонов'

    def tpl_of(d, name):
        path = os.path.join(tmp, name)
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(d, fh)
        return path

    def tf(lst, **kw):
        return {'app': 'pellitilaus', 'kind': 'templates', 'v': 2, 'templates': lst, **kw}

    good = dict(prof('Hyvä'), id='t1', createdAt=T0)
    tcases = [
        ('два одноимённых в файле', tf([good, dict(prof('Hyvä'), id='t2')])),
        ('версия 3', tf([good], v=3)),
        ('один неверный (сторона 3001) среди верных', tf([good, dict(prof('Paha'), segs=[3001, 50])])),
        ('название 81 знак', tf([dict(prof('N' * 81))])),
        ('чужой вид файла', tf([good], kind='order')),
        ('name: 42', tf([dict(prof(''), name=42)])),
        ('шаблон — не объект', tf([good, 42])),
    ]
    raw1 = data([], [dict(prof('Vanha'), id='old', createdAt=T0)])
    ctx, page = await page_with(raw1)
    before = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    for i, (name, d) in enumerate(tcases):
        await page.evaluate("document.querySelector('#toast').textContent=''")  # сообщение — от этого файла
        await page.set_input_files('#tplFile', tpl_of(d, f't{i}.json'))
        await page.wait_for_timeout(250)
        tt = await toast(page)
        after = await page.evaluate("k=>localStorage.getItem(k)", KEY)
        check(after == before and tt and 'Добавлено шаблонов' not in tt,
              f'{tag}: {name} — отказ целиком, библиотека побайтно прежняя', tt[:90])
    await page.set_input_files('#tplFile', tpl_of([good, dict(prof('Vanha'))], 'arr.json'))
    await page.wait_for_timeout(600)
    await act(page, 'tiGo')  # с 2.1.6 замена — после подтверждения перечнем (решение 46, блок 4)
    lib = {p['name']: p for p in (await stored(page))['lib']}
    check(set(lib) == {'Hyvä', 'Vanha'} and lib['Vanha']['id'] == 'old' and lib['Hyvä']['id'] == 't1',
          f'{tag}: старый формат (массив без версии) — принят, одноимённый из библиотеки заменён с прежним id', list(lib))
    await ctx.close()
    for fl, nm in (({'noread': '1'}, 'хранилище заблокировано'), ({'nowrite': 'main'}, 'ошибка записи')):
        ctx, page = await page_with(raw1, fl)
        before = await page.evaluate("k=>window.__raw(k)", KEY)
        await page.set_input_files('#tplFile', tpl_of(tf([good]), 'lock.json'))
        await page.wait_for_timeout(300)
        tt = await toast(page)
        after = await page.evaluate("k=>window.__raw(k)", KEY)
        await tap(page, '#bTpl')  # меню шаблонов — то, что в библиотеке на экране
        chips = await page.evaluate("document.querySelector('#bsMenuB').textContent.includes('Hyvä')")
        check(after == before and not chips and tt and 'Добавлено шаблонов' not in tt, f'{tag}: {nm} — отказ, библиотека прежняя', repr(tt))
        await ctx.close()

    # ---------- 9. перед PDF: исправимые значения — запрет (решение 47), служебные — предупреждение (вариант Б) ----------
    tag = 'предупреждение'

    async def sheet(page):
        return await page.evaluate("""(()=>{const b=document.querySelector('#bsMenu');
          return b&&!b.hidden?document.querySelector('#bsMenuT').textContent+' | '+document.querySelector('#bsMenuB').textContent:''})()""")

    async def has(page, a):
        return await page.evaluate("a=>!!document.querySelector('#bsMenu:not([hidden]) [data-act='+a+']')", a)

    for act_ in ('pdf', 'sendPdf'):
        # старое «шт» 2,5 — человек исправит сам: документа нет, «Создать всё равно» нет
        ctx, page = await page_with(data([item('a', 1000, qty=2.5)]))
        await act(page, act_)
        w = await sheet(page)
        go, fx = await has(page, 'warnGo'), await has(page, 'docFix')
        await page.wait_for_timeout(1500)
        dl = await page.evaluate("window.__dl")
        check(('2,5' in w or '2.5' in w) and '#1' in w and fx and not go and dl == 0,
              f'{tag}: «{act_}» со старым «шт» 2,5 — документ не создаётся, причина и «К заказу», без «Создать»',
              f'{w[-90:]!r}, скачиваний {dl}')
        await tap(page, '#bsMenu [data-act="docFix"]')
        hs = await page.evaluate("location.hash")
        check(hs == '#order', f'{tag}: «К заказу» открывает вкладку «Заказ»', hs)
        await ctx.close()
        # служебное (неизвестное поле) — прежнее предупреждение: «Отмена» — без файла, «Создать» — файл
        ctx, page = await page_with(data([item('a', 1000, zz=1)]))
        await act(page, act_)
        w = await sheet(page)
        await tap(page, '#bsMenu [data-act="bsClose"]')
        await page.wait_for_timeout(1500)
        dl0 = await page.evaluate("window.__dl")
        await act(page, act_)
        await tap(page, '#bsMenu [data-act="warnGo"]')
        await page.wait_for_timeout(4000)
        dl1 = await page.evaluate("window.__dl")
        stt = await page.evaluate("document.querySelector('#status').textContent+' '+document.querySelector('#toast').textContent")
        check('PDF' in w and 'zz' in w and dl0 == 0 and (dl1 == 1 or act_ == 'sendPdf') and 'Готов' not in w,
              f'{tag}: «{act_}» с неизвестным полем — панель с причиной; «Отмена» — без файла; «Создать» — файл',
              f'{w[-90:]!r}, скачиваний {dl0} → {dl1}, {stt[:60]!r}')
        await ctx.close()
    ctx, page = await page_with(data([item('a', 1000)]))
    await act(page, 'pdf')
    w = await sheet(page)
    await page.wait_for_timeout(4000)
    dl = await page.evaluate("window.__dl")
    check(not w and dl == 1, f'{tag}: обычный заказ — PDF без предупреждения', f'{w!r}, скачиваний {dl}')
    await ctx.close()
    ctx, page = await page_with(data([], [dict(prof('Vanha'), segs=[5000, 50])]))
    await act(page, 'tplExport')
    w = await sheet(page)
    await tap(page, '#bsMenu [data-act="warnGo"]')
    await page.wait_for_timeout(1000)
    dl = await page.evaluate("window.__dl")
    check('5000' in w and dl == 1, f'{tag}: экспорт библиотеки со стороной 5000 — панель; «Сохранить» — файл',
          f'{w[:110]!r}, скачиваний {dl}')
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
