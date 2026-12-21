#!/usr/bin/env python3
"""Смоук-тест: названия встроенных профилей — этап 1.1, шаг 5, будущая 2.1.6; решение 46, блок 3 (критерий 17).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_names.py

Автоматическое название встроенного профиля — без размеров: после правки сторон уголка нигде нет устаревшего «50×50»
(вкладка «Профиль», «В заказ», «Заказ», лист заказа, PDF, «Копировать текст», повторное открытие PDF, старые заказы
и PDF прошлых выпусков) на ru / en / fi. На кнопках исходных встроенных шаблонов — как в 2.1.5, с размером
(«Kulmalista 50×50»: кнопка создаёт именно профиль 50/50). Своё название — как введено, и «Kulmalista 50×50» тоже.
Данные профиля (key, name, id, даты) не меняются. Все данные вымышленные.
"""
import asyncio, json, os, sys, tempfile

from smoke_safety import KEY, T0, data, item
from smoke_pdf import HOOK, norm, render

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FX = os.path.join(ROOT, 'dev', 'fixtures')
LANGS = ('ru', 'en', 'fi')
# автоматическое название уголка без размеров (решение 46, раздел 3)
ANG = {'ru': 'Уголок', 'en': 'Angle', 'fi': 'Kulmalista'}
# подписи кнопок встроенных шаблонов — как в 2.1.5 (порядок PRESETS)
BTN = {
    'ru': ['Уголок 50×50', 'Наружный угол с загибами', 'Нащельник П', 'Z-профиль', 'Отлив с капельником',
           'Г-отлив с загибом и капельником', 'Шляпный профиль'],
    'en': ['Angle 50×50', 'Outside corner, hemmed', 'U joint cover', 'Z flashing', 'Sill flashing with drip',
           'L flashing, hem and drip', 'Hat profile'],
    'fi': ['Kulmalista 50×50', 'Ulkonurkkalista taitteilla', 'U-saumalista', 'Z-lista', 'Vesipelti tippanokalla',
           'L-pelti taitteella ja tippanokalla', 'Hattuprofiili'],
}
OWN = 'Kulmalista 50×50'  # своё название, совпадающее со старым автоматическим


def prof(key, segs, name='', bends=None):
    b = bends or [90] * (len(segs) - 1)
    return {'key': key, 'name': name, 'segs': segs, 'bends': [{'a': a, 'd': 1} for a in b], 'paint': -1, 'rot': 0}


def lib_tpl(i, p):
    return {**p, 'id': i, 'createdAt': T0, 'updatedAt': T0}


A70 = prof('angle', [70, 80])  # уголок после правки сторон


def main_order(lang):
    """Уголки (изменённый, исходный 50/50, развёртка 2800 — не помещается на лист, в перечне исключённых), остальные встроенные (hat
    с изменёнными сторонами), профиль примера заказа (sCap), своё название с размером."""
    its = [item('a70', 2000, prof=A70, qty=2), item('a50', 1500, prof=prof('angle', [50, 50])),
           item('awide', 1000, prof=prof('angle', [1400, 1400])),
           item('cor', 2400, prof=prof('corner', [10, 100, 100, 10], bends=[0, 90, 0])),
           item('uc', 2400, prof=prof('ucap', [25, 60, 25])), item('z', 2400, prof=prof('z', [30, 40, 30])),
           item('sill', 1800, prof=prof('sill', [30, 150, 30, 10], bends=[95, 75, 0])),
           item('sd', 1800, prof=prof('stepDrip', [10, 20, 10, 120, 130, 20, 10], bends=[0, 150, 150, 90, 90, 150])),
           item('hat', 2000, prof=prof('hat', [35, 45, 55, 45, 35])), item('scap', 2500, prof=prof('sCap', [25, 60, 25])),
           item('own7', 1200, prof=prof('angle', [70, 80], name='Oma 70×80'))]
    return data(its, lang=lang, sheetLang=lang)


def own_order(lang):
    return data([item('own', 1000, prof=prof('angle', [60, 90], name=OWN)), item('a70', 2000, prof=A70)],
                lang=lang, sheetLang=lang)


async def rows(page):
    # названия позиций во вкладке «Заказ» (по месту в списке)
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(300)
    return await page.evaluate("[...document.querySelectorAll('#rows .onm')].map(e=>e.textContent)")


async def save_pdf(page, name):
    async with page.expect_download() as dl:
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(300)
        await page.click('#bLsMore')
        await page.click('#bPdf')
        await page.wait_for_timeout(300)
        if await page.evaluate("!!document.querySelector('[data-act=warnGo]')"):
            await page.click('[data-act=warnGo]')
    f = os.path.join(tempfile.mkdtemp(), name)
    await (await dl.value).save_as(f)
    return f


def ctx50(s):
    # окрестность первого «50×50» — для сообщения о провале
    k = s.find('50×50')
    return s[max(0, k - 30):k + 5].replace('\n', ' | ')


def profs(raw):
    # данные профилей позиций, которые блок не должен трогать
    return [(x['id'], x.get('createdAt'), x['prof']['key'], x['prof']['name'], x['prof']['segs'])
            for x in json.loads(raw)['order']['items']]


async def names(browser, url, check, xfail):
    for L in LANGS:
        a = ANG[L]
        # 1) вкладка «Профиль»: кнопки встроенных шаблонов, свои шаблоны, подсказка названия, строка внизу, «В заказ»
        raw = data(lang=L, sheetLang=L, prof=A70, item={'len': 2000, 'qty': 1, 'mat': 'paint', 'color': '', 't': 0.5,
                                                         'note': '', 'g': '', 'o': ''},
                   lib=[lib_tpl('t1', A70), lib_tpl('t2', prof('angle', [60, 90], name=OWN))])
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844})
        page = await ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(url)
        await page.wait_for_timeout(400)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(700)
        await page.evaluate("location.hash='profile'")
        await page.wait_for_timeout(300)
        ph = await page.evaluate("document.querySelector('#pname').placeholder")
        bar = await page.evaluate("document.querySelector('#barSum').textContent")
        await page.click('#bToOrder')
        await page.wait_for_timeout(300)
        tor = await page.evaluate("document.querySelector('#bsOrderT').textContent")
        await page.keyboard.press('Escape')
        await page.wait_for_timeout(200)
        ok = ph == a and '50×50' not in bar and a in bar and '50×50' not in tor and a in tor
        check(ok, f'{L}: «Профиль» — уголок 70/80: подсказка названия, строка внизу, «В заказ» без «50×50»', f'{ph} | {bar[:40]} | {tor}')
        await page.click('#bTpl')
        await page.wait_for_timeout(200)
        pre = await page.evaluate("[...document.querySelectorAll('#bsMenuB [data-act=preset]')].map(e=>e.textContent)")
        own = await page.evaluate("[...document.querySelectorAll('#bsMenuB [data-act=lib]')].map(e=>e.textContent)")
        check(pre == BTN[L], f'{L}: кнопки встроенных шаблонов — как в 2.1.5, у уголка «… 50×50»', pre)
        # с блока 4 у безымянного — фактические стороны (подписи различимы, решение 46)
        check(own == [a + ' · 70/80', OWN], f'{L}: свои шаблоны — безымянный уголок 70/80 «{a} · 70/80», своё «{OWN}» как введено',
              own)
        await page.click('#bsMenu [data-act="preset"][data-i="0"]')
        await page.wait_for_timeout(300)
        st = json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))
        ph = await page.evaluate("document.querySelector('#pname').placeholder")
        p = st['prof']
        check(p['key'] == 'angle' and p['name'] == '' and p['segs'] == [50, 50] and ph == a, f'{L}: кнопка «{BTN[L][0]}» создаёт уголок 50/50 без своего названия, подсказка «{a}»', f'{p["segs"]} {ph}')
        check([(x['id'], x['name'], x['segs']) for x in st['lib']] == [('t1', '', [70, 80]), ('t2', OWN, [60, 90])] and not errors,
              f'{L}: свои шаблоны в памяти прежние (id, название, стороны)', errors[:2])
        await ctx.close()

        # 2) заказ: «Заказ», лист заказа, «Копировать текст», PDF и его повторное открытие (дважды)
        raw = main_order(L)
        ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
        raw_sheet = '\n'.join(f['s'] for pg in pages for f in pg)
        rw = await rows(page)
        bad = [s for s in [raw_sheet, tx, *rw] if '50×50' in s]
        ok = not bad and pages and not errors
        check(ok, f'{L}: заказ — «Заказ», лист заказа и текст без «50×50»', [r for r in rw if '50×50' in r][:2])
        exp = {'a70': a, 'a50': a, 'awide': a, 'own7': 'Oma 70×80'}
        ids = [x[0] for x in profs(raw)]
        got = {i: r.split(' ', 1)[1] if ' ' in r else r for i, r in zip(ids, rw)}
        check(all(got.get(k) == v for k, v in exp.items()), f'{L}: «Заказ» — уголки «{a}», своё «Oma 70×80» как введено', {k: got.get(k) for k in exp})
        ex = [l for l in tx.split('\n') if ' — ' in l and ('Oma 70×80' in l or f'· {a}' in l)]
        w3 = [l for l in tx.split('\n') if l.startswith('#3 — ')]
        check(len(w3) == 2 and all(f'· {a}: ' in l for l in w3) and norm(f'· {a}:') in norm(raw_sheet),
              f'{L}: невлезающий уголок — «{a}» в сводке и перечне исключённых (текст и лист)', w3)
        check(any('Oma 70×80' in l for l in ex) and 'Oma 70×80' in raw_sheet, f'{L}: своё название «Oma 70×80» в листе и тексте как введено')
        st0 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
        f = await save_pdf(page, f'names-{L}.pdf')
        got = []
        for _ in range(2):
            await page.set_input_files('#pdfFile', f)
            await page.wait_for_timeout(700)
            got.append(await page.evaluate("orderText()"))
        st1 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
        check(got == [tx, tx] and profs(st1) == profs(raw) == profs(st0),
              f'{L}: PDF открыт дважды — заказ тот же, key / name / id / даты профилей прежние', os.path.getsize(f))
        await ctx.close()

        # 3) своё название, совпадающее со старым автоматическим, рядом с безымянным уголком 70/80
        raw = own_order(L)
        ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
        raw_sheet = '\n'.join(f['s'] for pg in pages for f in pg)
        rw = await rows(page)
        tl = [l for l in tx.split('\n') if ' — ' in l and '· ' in l]
        ok = len(rw) == 2 and rw[0].endswith(OWN) and rw[1].endswith(' ' + a) and OWN in raw_sheet and \
            any(OWN in l for l in tl) and all('50×50' not in l for l in tl if OWN not in l)
        check(ok, f'{L}: своё «{OWN}» как введено, безымянный уголок рядом — «{a}»', rw)
        await ctx.close()

    # 4) старые заказы: образцы dev/fixtures (уголок 50/80 без своего названия) — хранилище и PDF прошлых выпусков
    seed = json.load(open(os.path.join(FX, 'seed.json'), encoding='utf-8'))
    srcs = [('seed.json', json.dumps(seed), None), ('storage-v2-1.19.1.json', open(os.path.join(FX, 'storage-v2-1.19.1.json'),
            encoding='utf-8').read(), None), ('order-1.19.1.pdf', None, 'order-1.19.1.pdf'), ('order-2.1.3.pdf', None, 'order-2.1.3.pdf')]
    for name, raw, pdf in srcs:
        for L in LANGS:
            ctx = await browser.new_context(viewport={'width': 1280, 'height': 900})
            await ctx.add_init_script(HOOK)
            page = await ctx.new_page()
            await page.goto(url)
            await page.wait_for_timeout(400)
            if pdf:
                await page.set_input_files('#pdfFile', os.path.join(FX, pdf))
                await page.wait_for_timeout(800)
                d = json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))
            else:
                d = json.loads(raw)
            d['lang'] = d['sheetLang'] = L
            await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, json.dumps(d)])
            await page.reload()
            await page.wait_for_timeout(700)
            rw = await rows(page)
            await page.evaluate("location.hash='sheet'")
            for _ in range(100):
                await page.wait_for_timeout(100)
                if await page.evaluate("document.querySelectorAll('#pages img').length"):
                    break
            ft = '\n'.join(f['s'] for f in await page.evaluate("window.__ft"))
            tx = await page.evaluate("orderText()")
            st = json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))
            ang = [x for x in st['order']['items'] if x['prof']['key'] == 'angle']
            bad = [ctx50(s) for s in [ft, tx, *rw] if '50×50' in s]
            ok = not bad and ang and all(x['prof']['segs'] == [50, 80] and x['prof']['name'] == '' for x in ang) and \
                any(r.endswith(ANG[L]) for r in rw) and ft
            check(ok, f'{name} ({L}): уголок 50/80 — «{ANG[L]}» без «50×50» в «Заказе», листе и тексте; данные прежние', bad[:1])
            await ctx.close()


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
            await names(browser, url, st.check, st.xfail)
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
