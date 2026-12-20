#!/usr/bin/env python3
"""Смоук-тест: полнота раскроя в тексте и на экране (этап 1.1, шаг 5, будущая 2.1.6; решение 46, блок 1).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_cut.py

Расчёт раскроя проверяется в dev/test_calc.js; здесь — что видит человек: «Копировать текст» (orderText) и вкладка
«Заказ». Форма с длинами, которые помещаются и не помещаются, позицией без длины и позицией, которую нельзя
разделить (критерий 7): номера листов подходящих на месте, у остальных — причина. Неполный раскрой: «≥», строка
предупреждения, общий отход скрыт, у каждого листа виден (критерий 9), перечень исключённых. Дробное количество как
сохранено с пометкой округления, 2,5 × 2 части при частичном превышении лимита, 0,4 (критерии 8, 27). seed.json —
листы и отход как в 2.1.5 (критерий 10). Предупреждение на экране видно и не перекрыто: 390 px и 1280 px, ru/en/fi,
светлая и тёмная тема. Все данные вымышленные.
"""
import asyncio, json, os, sys

from smoke_safety import KEY, T0, VIS, data, item

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def wide(ln, i, **kw):
    # развёртка 1300: длина 1000 помещается повёрнутой, 2000 — нет (лист 1250 × 2500)
    return item(i, ln, prof={'key': '', 'name': 'Leveä', 'segs': [1300], 'bends': [], 'paint': 1, 'rot': 0}, **kw)


def grp(i, kind, code):
    return {'id': i, 'createdAt': T0, 'name': 'G ' + code, 'code': code, 'kind': kind}


def line(tx, start):
    return next((l for l in tx.split('\n') if l.startswith(start)), '')


async def cut(browser, url, check, xfail):
    errors = []

    async def page_with(raw, w=390, h=844):
        ctx = await browser.new_context(viewport={'width': w, 'height': h}, locale='ru-RU', is_mobile=w < 600,
                                        has_touch=w < 600)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(600)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(700)
        return ctx, page

    # 1) смешанная форма (критерий 7) и неполный раскрой (критерий 9)
    mixed = data([item('a', 2500, qty=3, color='RAL 9010'), wide(1000, 'w1'), wide(2000, 'w2'), wide('', 'w3'), wide(40000, 'w4')])
    ctx, page = await page_with(mixed)
    ev = page.evaluate
    tx = await ev("orderText()")
    lv = [l for l in tx.split('\n') if l.strip().startswith('Levyt 1250×2500:')]
    sh2 = lv[1] if len(lv) > 1 else ''
    check(sh2.strip() == 'Levyt 1250×2500: nro 2 (ks. leikkauskaava); #3 — ei mahdu levylle; #4 — pituus puuttuu; '
          '#5 — ei voi jakaa osiin: yli 30 m tai limitys vähintään puolet levystä',
          'критерий 7: форма — номер листа подходящей позиции и причины остальных (текст)', sh2)
    check(lv and 'nro 1' in lv[0], 'критерий 7: форма из подходящих позиций — номера листов', lv[:1])
    tot = line(tx, 'Yhteensä:')
    check('≥' in tot and 'hukka' not in tot, 'критерий 9: общий отход скрыт в тексте, «≥» в итоге', tot)
    heads = [l for l in tx.split('\n') if l.startswith('Levy ')]
    check(heads and all('hukka' in l for l in heads), 'критерий 9: у каждого рассчитанного листа отход виден', heads)
    check(line(tx, 'Leikkauskaava on vajaa: rivejä ei mukana — 3 (osia — 3).') != '',
          'неполный раскрой: строка предупреждения в тексте', tot)
    ex = tx.split('== Ei mukana leikkauskaavassa ==')[1].split('\n\n')[0].strip().split('\n') \
        if '== Ei mukana leikkauskaavassa ==' in tx else []
    check(len(ex) == 3 and ex[0].startswith('#3 ') and 'ei mahdu levylle' in ex[0] and ex[1].startswith('#4 ') and
          'pituus puuttuu' in ex[1] and ex[2].startswith('#5 ') and 'ei voi jakaa' in ex[2],
          'перечень исключённых в тексте: по позициям, с причиной', ex)
    # экран: «Заказ», ru / en / fi
    await ev("location.hash='order'")
    await page.wait_for_timeout(300)
    for lang, warn, waste in (('ru', 'Раскрой неполный', 'отход'), ('en', 'Cutting plan incomplete', 'waste'),
                              ('fi', 'Leikkauskaava on vajaa', 'hukka')):
        await ev("l=>document.querySelector(`.lang [data-lang=\"${l}\"]`).click()", lang)
        await page.wait_for_timeout(200)
        s = await ev("""()=>{const w=document.querySelector('#cutWarn');return {w:w&&!w.hidden?w.textContent:'',
          ts:document.querySelector('#totS').textContent,tw:[...document.querySelectorAll('#tot .big')].pop().textContent,
          bar:document.querySelector('#bar').textContent,rows:document.querySelector('#rows').innerText}}""")
        check(warn in s['w'] and '≥' in s['ts'] and waste not in s['ts'] and s['tw'].strip() == '—' and '≥' in s['bar'],
              f'экран {lang}: «≥», предупреждение, общий отход скрыт', json.dumps(s, ensure_ascii=False)[:300])
    rows = s['rows']
    # лист заказа строится (страницы PDF), ошибок нет
    await ev("location.hash='sheet'")
    await page.wait_for_timeout(2500)
    pg = await ev("document.querySelectorAll('#pages img').length")
    check(pg >= 3, 'неполный раскрой: страницы листа заказа строятся', pg)
    check('ei mahdu levylle' in rows and 'ei voi jakaa' in rows and 'pituus puuttuu' in rows,
          'экран fi: у позиции — причина исключения', rows[:300])
    await ctx.close()

    # видимость предупреждения: 390 и 1280 px, светлая и тёмная тема — не скрыто, не перекрыто
    for w, h in ((390, 844), (1280, 800)):
        for theme in ('light', 'dark'):
            ctx, page = await page_with(mixed.replace('"theme": "light"', f'"theme": "{theme}"'), w, h)
            await page.evaluate("location.hash='order'")
            await page.wait_for_timeout(300)
            await page.evaluate("()=>{const e=document.querySelector('#cutWarn');e&&e.scrollIntoView({block:'center'})}")
            await page.wait_for_timeout(150)
            v = await page.evaluate(VIS, '#cutWarn')
            check(v == 'ok', f'предупреждение видно и не перекрыто: {w}×{h}, {theme}', v)
            await ctx.close()

    # 2) дробное количество, 2,5 × 2 части при частичном превышении лимита, 0,4 (критерии 8, 27)
    fill = [item(f'f{k}', 100, qty=999 if k < 5 else 1, g='gf', o=k + 1,
                 prof={'key': '', 'name': '', 'segs': [100], 'bends': [], 'paint': 1, 'rot': 0}) for k in range(6)]
    frac = json.loads(data(fill + [item('v', 2400, qty=2.5, parts=2, g='ga', o=1, side='V'), item('q', 1000, qty=0.4)]))
    frac['order']['groups'] = [grp('gf', 'plain', 'F'), grp('ga', 'open', 'A')]
    ctx, page = await page_with(json.dumps(frac))
    tx = await page.evaluate("orderText()")
    st = await page.evaluate("(()=>{const r=nestOrder().st;return r?[...r.values()].map(x=>[x.it.id,x.total,x.placed,x.why]):null})()")
    check(await page.evaluate("orderedItems().length") == 8, 'дробное: заказ открылся целиком (8 позиций)')
    check('2,5 kpl (pyör. 3)' in tx, 'критерий 8: 2,5 — как сохранено, с пометкой округления', line(tx, 'A1V'))
    check('mukana 4: A1V/1 ×3, A1V/2 ×1; ei mukana 2: A1V/2 ×2 — yli rajan 5000' in tx,
          'критерий 27: вошедшие и исключённые части по номерам', st)
    check('0,4 kpl' in tx and 'määrä alle 0,5' in tx, 'критерий 8: 0,4 — в перечне исключённых')
    sm = line(tx, 'A1V — muoto')
    check('2,5 kpl (pyör. 3)' in sm, 'критерий 8: 2,5 в сводке текста — как сохранено, с пометкой', sm)
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(400)
    rows = await page.evaluate("document.querySelector('#rows').innerText")
    check('× 2,5 шт' in rows and 'дробное количество: в раскрой 3 шт' in rows and '× 0,4 шт' in rows and
          'в раскрое 4 из 6 дет.: сверх предела 5000 деталей' in rows and 'количество меньше 0,5' in rows,
          'экран: дробное количество как сохранено, пометка округления, частичное включение', rows[-400:])
    await ctx.close()

    # 3) seed.json — листы и отход как в 2.1.5 (критерий 10), раскрой полный
    seed = open(os.path.join(ROOT, 'dev', 'fixtures', 'seed.json'), encoding='utf-8').read()
    ctx, page = await page_with(seed)
    tx = await page.evaluate("orderText()")
    tot = line(tx, 'Yhteensä:')
    check('5 levyä 1250×2500, hukka 63 %' in tot and '≥' not in tot and 'Ei mukana' not in tx and 'vajaa' not in tx,
          'критерий 10: seed.json — 5 листов, отход 63 %, без предупреждений', tot)
    await ctx.close()
    check(not errors, 'раскрой: нет ошибок в консоли', '; '.join(errors)[:300])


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
            await cut(browser, url, st.check, st.xfail)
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
