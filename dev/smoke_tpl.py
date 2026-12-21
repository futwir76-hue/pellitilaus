#!/usr/bin/env python3
"""Смоук-тест: защита своих шаблонов — этап 1.1, шаг 5, будущая 2.1.6; решение 46, блок 4 (критерии 18–21, 24–26, 28).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_tpl.py

Сохранение из «Профиля» и «Эскиза» — общая нижняя панель: без своего названия — просит название; совпадение —
только явная «Заменить» (не от Enter и не от двойного нажатия «Сохранить»); отмена, сбой записи и запрет записи
(Store.lock) — библиотека, профиль и эскиз прежние в памяти и в хранилище; замена из «Профиля» — библиотека и
название профиля одной записью (после немедленной перезагрузки — оба). Совпадение не зависит от языка экрана.
Импорт — всё или ничего: неоднозначные замены, повтор id, два входящих на одну запись — отказ; замена — после
подтверждения перечнем; без совпадений — сразу. Подписи кнопок различимы, данные не меняются. Экспорт — предупреждение,
если откат 2.1.5 не откроет файл (проверка на настоящей сборке 2.1.5). Все данные вымышленные.
"""
import asyncio, json, os, subprocess, sys, tempfile

from smoke_safety import INIT, KEY, T0, MSG, data, item

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ('ru', 'en', 'fi')
ANG = {'ru': 'Уголок', 'en': 'Angle', 'fi': 'Kulmalista'}
# последний файл, отданный на скачивание (INIT считает скачивания в window.__dl, сам файл не сохраняется)
BLOB = "(()=>{const co=URL.createObjectURL;URL.createObjectURL=function(b){window.__blob=b;return co.call(URL,b)}})()"
BUG = 'тихая замена и неоднозначные совпадения шаблонов (решение 46, блок 4)'


def prof(key='', segs=(50, 50), name='', bends=None, paint=-1):
    b = bends or [(90, 1)] * (len(segs) - 1)
    return {'key': key, 'name': name, 'segs': list(segs), 'bends': [{'a': a, 'd': d} for a, d in b], 'paint': paint,
            'rot': 0}


def lt(i, p, c=T0):
    return {**p, 'id': i, 'createdAt': c, 'updatedAt': c}


A70 = prof('angle', (70, 80))


def tfile(lst):
    return {'app': 'pellitilaus', 'kind': 'templates', 'v': 2, 'templates': lst}


def build215():
    """Собранная 2.1.5: archive/2.1.5.html (после выпуска 2.1.6) или тег v2.1.5. Нет ни того, ни другого — None."""
    a = os.path.join(ROOT, 'archive', '2.1.5.html')
    if os.path.exists(a):
        return a
    try:
        html = subprocess.run(['git', 'show', 'v2.1.5:docs/index.html'], cwd=ROOT, capture_output=True,
                              check=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None
    f = os.path.join(tempfile.mkdtemp(), 'index.html')
    with open(f, 'wb') as fh:
        fh.write(html)
    return f


async def tpl(browser, url, check, xfail):
    # до исправления проверки блока 4 были XFAIL (коммит с проверками): fx(cond, known, name, bug, detail)
    def fx(cond, known, name, bug, detail=''):
        check(cond, name, detail)

    errors = []
    tmp = tempfile.mkdtemp()

    async def page_with(raw, flags=None, u=None):
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True,
                                        has_touch=True, accept_downloads=True)
        await ctx.add_init_script(INIT)
        await ctx.add_init_script(BLOB)
        page = await ctx.new_page()
        if u is None:
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(u or url)
        await page.wait_for_timeout(600)
        await page.evaluate("([k,r,f])=>{localStorage.setItem(k,r);for(const n in f)sessionStorage.setItem('__t_'+n,f[n])}",
                            [KEY, raw, flags or {}])
        await page.reload()
        await page.wait_for_timeout(800)
        return ctx, page

    async def act(page, name, ds=None):
        # кнопка data-act с этими data-* — через общий обработчик нажатий страницы, как настоящая
        await page.evaluate("""([n,d])=>{const b=document.createElement('button');b.dataset.act=n;
          for(const k in d)b.dataset[k]=d[k];document.querySelector('main').append(b);b.click();b.remove()}""",
                            [name, ds or {}])
        await page.wait_for_timeout(150)

    async def tap(page, sel, n=1):
        # n нажатий подряд в одном кадре (двойное нажатие); нет кнопки — проверка ниже не пройдёт
        await page.evaluate("([s,n])=>{for(let i=0;i<n;i++){const e=document.querySelector(s);if(e&&!e.disabled)e.click()}}",
                            [sel, n])
        await page.wait_for_timeout(150)

    async def raw(page):
        return await page.evaluate("k=>window.__raw(k)", KEY)

    async def lib_of(page):
        return json.loads(await raw(page))['lib']

    async def msg(page):
        return await page.evaluate(MSG)

    async def has(page, sel):
        return await page.evaluate("s=>{const e=document.querySelector(s);return !!e&&!!e.offsetParent}", sel)

    async def name_in(page, text):
        await page.evaluate("t=>{const e=document.querySelector('#tsName');if(!e)return;e.value=t;"
                            "e.dispatchEvent(new Event('input',{bubbles:true}))}", text)
        await page.wait_for_timeout(100)

    async def memory(page):
        """Что в памяти: снять сбой записи, записать (смена темы дважды — тема прежняя) и прочитать хранилище."""
        await page.evaluate("sessionStorage.removeItem('__t_nowrite')")
        await act(page, 'theme')
        await act(page, 'theme')
        return json.loads(await raw(page))

    async def chips(page):
        await act(page, 'tplOpen')
        r = await page.evaluate("[...document.querySelectorAll('#bsMenuB .chip.own [data-act=lib]')].map(e=>e.textContent)")
        await act(page, 'bsClose')
        return r

    async def import_file(page, d, name):
        path = os.path.join(tmp, name)
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(d, fh, ensure_ascii=False)
        await page.evaluate("document.querySelector('#toast').textContent=''")
        await page.set_input_files('#tplFile', path)
        await page.wait_for_timeout(300)

    # ---------- 1. сохранение из «Профиля»: безымянный уголок 70/80 и своё «Kulmalista» (ru / en / fi) ----------
    for L in LANGS:
        tag = f'шаблоны {L}: сохранение'
        own = lt('own', prof('', (110, 120), ANG[L]))
        ctx, page = await page_with(data(lib=[own], prof=A70, lang=L))
        r0 = await raw(page)
        await act(page, 'saveLib')
        lib1 = await lib_of(page)
        panel = await has(page, '#tsName')
        val = await page.evaluate("(document.querySelector('#tsName')||{}).value")
        fx(lib1 == [own] and panel and val == '', lib1 != [own],
              f'{tag}: безымянный уголок — панель с пустым названием, своё «{ANG[L]}» не заменено', BUG,
              f'панель {panel}, {lib1[0]["segs"] if lib1 else lib1}')
        await tap(page, '[data-act=tsSave]', 2)
        m1 = await msg(page)
        fx(await raw(page) == r0 and panel and m1, await raw(page) != r0,
              f'{tag}: «Сохранить» без названия — подсказка, ничего не записано', BUG, repr(m1))
        await name_in(page, ' ' + ANG[L])
        await tap(page, '[data-act=tsSave]', 2)  # двойное нажатие «Сохранить»
        rep = await has(page, '[data-act=tsRep]')
        await page.press('#tsName', 'Enter') if panel else None
        await page.press('#tsName', 'Enter') if panel else None
        fx(await raw(page) == r0 and rep, await raw(page) != r0,
              f'{tag}: совпадение — «Заменить» / «Отмена»; двойное «Сохранить» и Enter ничего не заменяют', BUG,
              f'«Заменить» {rep}')
        await tap(page, '#bsMenu [data-act=bsClose]')
        mem = await memory(page)
        fx(mem['lib'] == [own] and mem['prof']['name'] == '' and mem['prof']['segs'] == [70, 80] and panel,
              mem['lib'] != [own], f'{tag}: «Отмена» — библиотека и профиль прежние в памяти и в хранилище', BUG,
              f"{mem['lib']}, {mem['prof']['name']!r}")
        # замена: «Заменить» — отдельным нажатием, библиотека и название профиля одной записью
        await act(page, 'saveLib')
        await name_in(page, ANG[L])
        await tap(page, '[data-act=tsSave]')
        await page.wait_for_timeout(700)
        await tap(page, '[data-act=tsRep]')
        await page.reload()
        await page.wait_for_timeout(700)
        d = json.loads(await raw(page))
        x = d['lib'][0] if d['lib'] else {}
        fx(len(d['lib']) == 1 and x.get('segs') == [70, 80] and x.get('id') == 'own' and x.get('createdAt') == T0
              and x.get('updatedAt') != T0 and x.get('name') == ANG[L] and d['prof']['name'] == ANG[L],
              d['prof']['name'] != ANG[L] or not panel,
              f'{tag}: «Заменить» — шаблон заменён (id и дата создания прежние), название профиля — той же записью',
              BUG, f"{d['lib']}, профиль {d['prof']['name']!r}")
        await ctx.close()

    # ---------- 2. сбой записи и запрет записи (критерий 28) ----------
    tag = 'шаблоны: сбой записи'
    own = lt('own', prof('', (110, 120), 'Oma'))
    for mode in ('new', 'rep'):
        ctx, page = await page_with(data(lib=[own], prof=A70, lang='fi'))
        r0 = await raw(page)
        await page.evaluate("sessionStorage.setItem('__t_nowrite','main')")
        await act(page, 'saveLib')
        if await has(page, '#tsName'):
            await name_in(page, 'Uusi' if mode == 'new' else 'Oma')
            await tap(page, '[data-act=tsSave]')
            await page.wait_for_timeout(700)
            await tap(page, '[data-act=tsRep]')
        m = await msg(page)
        stored_same = await raw(page) == r0
        mem = await memory(page)
        fx(stored_same and mem['lib'] == [own] and mem['prof']['name'] == '' and await has(page, '#storeBar') is not None,
              mem['lib'] != [own], f'{tag} ({"новый" if mode == "new" else "замена"}): библиотека и профиль прежние в памяти и'
              f' в хранилище', BUG, f"{m!r}, {[p['name'] for p in mem['lib']]}, профиль {mem['prof']['name']!r}")
        await ctx.close()
    # запрет записи: данные новее (v: 3) — ничего не меняется
    d3 = json.loads(data(lib=[own], prof=A70, lang='fi'))
    d3['v'] = 3
    ctx, page = await page_with(json.dumps(d3))
    r0 = await raw(page)
    c0 = await chips(page)
    await act(page, 'saveLib')
    if await has(page, '#tsName'):
        await name_in(page, 'Uusi')
        await tap(page, '[data-act=tsSave]')
    m = await msg(page)
    c = await chips(page)
    fx(await raw(page) == r0 and c == c0 and m, c != c0,
          'шаблоны: запрет записи (Store.lock) — сообщение, библиотека в памяти и хранилище прежние', BUG, f'{m!r}, {c0} → {c}')
    await ctx.close()

    # ---------- 3. «Эскиз»: эскиз на месте, профиль не изменён; правка позиции — заказ не меняется (критерий 19) ----------
    tag = 'шаблоны: из «Эскиза»'
    ctx, page = await page_with(data(lib=[own], lang='fi'))
    r0 = json.loads(await raw(page))
    await page.evaluate("location.hash='draw'")
    await page.wait_for_timeout(300)
    await tap(page, '[data-act=skHelpOk]')
    await page.click('#skMP')
    await page.evaluate("scrollTo(0,0)")
    bx = await page.locator('#skc').bounding_box()
    for x_, y_ in [(60, 60), (62, 200), (220, 203)]:
        await page.mouse.click(bx['x'] + x_, bx['y'] + y_)
    await page.wait_for_timeout(150)
    sk0 = await page.evaluate("JSON.stringify(skOut())")
    await act(page, 'skSaveLib')
    lib1 = await lib_of(page)
    panel = await has(page, '#tsName')
    fx(panel and lib1 == [own], lib1 != [own], f'{tag}: без названия — панель, ничего не сохранено («Мой профиль» не подставляется)',
          BUG, [p['name'] for p in lib1])
    await name_in(page, 'Oma')
    await tap(page, '[data-act=tsSave]')
    await page.wait_for_timeout(700)
    await tap(page, '[data-act=tsRep]')
    d = json.loads(await raw(page))
    sk1 = await page.evaluate("JSON.stringify(skOut())")
    fx(panel and len(d['lib']) == 1 and d['lib'][0]['segs'] == [70, 80] and d['lib'][0]['id'] == 'own'
          and d['prof'] == r0['prof'] and sk1 == sk0 and await page.evaluate("location.hash") == '#draw',
          not panel, f'{tag}: «Заменить» — шаблон из эскиза, эскиз на месте, профиль не изменён', BUG,
          f"{[(p['name'], p['segs']) for p in d['lib']]}, профиль {d['prof'] == r0['prof']}, эскиз {sk1 == sk0}")
    await ctx.close()
    # правка позиции: сохранение шаблона с новым названием — заказ не меняется до «Сохранить позицию»
    ctx, page = await page_with(data([item('e1', 1000, prof=A70)], lang='fi'))
    o0 = json.loads(await raw(page))['order']
    await act(page, 'edit', {'i': '0'})
    await act(page, 'saveLib')
    await name_in(page, 'Uusi kulma')
    await tap(page, '[data-act=tsSave]')
    d = json.loads(await raw(page))
    pn = await page.evaluate("document.querySelector('#pname').value")
    fx(d['order'] == o0 and [p['name'] for p in d['lib']] == ['Uusi kulma'] and d['prof']['name'] == 'Uusi kulma'
          and pn == 'Uusi kulma', d['order'] == o0 and [p['name'] for p in d['lib']] != ['Uusi kulma'],
          'шаблоны: при правке позиции — шаблон и название профиля сохранены, заказ не изменён', BUG,
          f"{[p['name'] for p in d['lib']]}, профиль {d['prof']['name']!r}, поле {pn!r}, заказ {d['order'] == o0}")
    await ctx.close()

    # ---------- 4. импорт (критерий 20), одинаково на ru / en / fi ----------
    PL = [lt('101', prof('', (10, 20), 'Pielilista')), lt('102', prof('', (30, 40), 'Nurkkalista'))]
    TW = [lt('a', prof(name='X')), lt('b', prof(name='X')), lt('c', prof(name='Y')), lt('c', prof(name='Z'))]
    refuse = [
        ('101 «Nurkkalista» при 101 / 102 — две цели', PL, [lt('101', prof(name='Nurkkalista'))]),
        ('повтор id в файле', PL, [lt('9', prof(name='A')), lt('9', prof(name='B'))]),
        ('два входящих на одну запись', PL, [lt('101', prof(name='Uusi')), prof(name='Pielilista')]),
        ('цель с двойником по id', TW, [prof(name='Y')]),
        ('цель из двух одноимённых', TW, [prof(name='X')]),
    ]
    for L in LANGS:
        for i, (nm, lib, lst) in enumerate(refuse):
            ctx, page = await page_with(data(lib=lib, lang=L))
            r0 = await raw(page)
            await import_file(page, tfile(lst), f'r{i}.json')
            m = await msg(page)
            same = await raw(page) == r0
            panel = await has(page, '[data-act=tiGo]')
            fx(same and not panel and m and await chips(page) == await chips(page), not same,
                  f'шаблоны {L}: импорт — {nm}: отказ с причиной, библиотека прежняя', BUG, repr(m))
            await ctx.close()
        # обычная замена — после подтверждения; «Отмена» ничего не меняет; без совпадений — сразу
        ctx, page = await page_with(data(lib=PL, lang=L))
        r0 = await raw(page)
        f1 = tfile([lt('555', prof('', (11, 22), 'Pielilista')), lt('556', prof(name='Uusi'))])
        await import_file(page, f1, 'rep.json')
        panel = await has(page, '[data-act=tiGo]')
        txt = await page.evaluate("document.querySelector('#bsMenuB').textContent") if panel else ''
        same = await raw(page) == r0
        await tap(page, '#bsMenu [data-act=bsClose]')
        same2 = await raw(page) == r0
        fx(panel and same and same2 and 'Pielilista' in txt and 'Uusi' in txt, not same,
              f'шаблоны {L}: импорт с заменой — перечень «новые / заменят», до подтверждения и после «Отмены» ничего не'
              f' изменено', BUG, txt[:160])
        await import_file(page, f1, 'rep.json')
        await page.wait_for_timeout(700)
        await tap(page, '[data-act=tiGo]')
        lib = await lib_of(page)
        fx([(p['id'], p['name'], p['segs']) for p in lib] == [('555', 'Pielilista', [11, 22]), ('102', 'Nurkkalista', [30, 40]),
                                                                 ('556', 'Uusi', [50, 50])] and panel, not panel,
              f'шаблоны {L}: импорт — «Заменить» заменяет и добавляет, id без повторов', BUG,
              [(p['id'], p['name']) for p in lib])
        await ctx.close()
        # совпадение только по id — обе подписи
        ctx, page = await page_with(data(lib=PL, lang=L))
        await import_file(page, tfile([lt('102', prof(name='Kulma'))]), 'id.json')
        txt = await page.evaluate("document.querySelector('#bsMenuB').textContent") if await has(page, '[data-act=tiGo]') else ''
        fx('Nurkkalista' in txt and 'Kulma' in txt, 'Nurkkalista' not in txt,
              f'шаблоны {L}: импорт — совпадение только по id: видны обе подписи (ваша и из файла)', BUG, txt[:160])
        await ctx.close()
        # безымянный уголок не заменяет своё «Kulmalista» / «Angle» / «Уголок»; без совпадений — сразу, без подтверждения
        own = lt('own', prof('', (110, 120), ANG[L]))
        ctx, page = await page_with(data(lib=[own], lang=L))
        await import_file(page, tfile([lt('n', A70)]), 'ang.json')
        lib = await lib_of(page)
        fx(lib[:1] == [own] and len(lib) == 2 and not await has(page, '[data-act=tiGo]'), lib[:1] != [own],
              f'шаблоны {L}: импорт безымянного уголка 70/80 — своё «{ANG[L]}» не заменено, добавлен сразу', BUG,
              [(p['name'], p['segs']) for p in lib])
        await ctx.close()
    # смена языка: свои «Kulmalista», «Angle», «Уголок», «Kulmalista 50×50» — ни одно не цель безымянного уголка ни на
    # каком языке; шаблоны старого файла без id — не повтор (импорт сразу)
    owns = [lt(f'o{k}', prof('', (110 + k, 120), n)) for k, n in enumerate(['Kulmalista', 'Angle', 'Уголок', 'Kulmalista 50×50'])]
    res = []
    for L in ('fi', 'ru', 'en'):
        ctx, page = await page_with(data(lib=owns, lang='fi'))
        await page.evaluate("l=>document.querySelector(`.lang button[data-lang=\"${l}\"]`).click()", L)
        await page.wait_for_timeout(150)
        await import_file(page, tfile([A70]), f'lang{L}.json')
        lib = await lib_of(page)
        res.append((L, lib[:4] == owns, len(lib), await has(page, '[data-act=tiGo]')))
        await ctx.close()
    check(res == [(L, True, 5, False) for L in ('fi', 'ru', 'en')],
          'шаблоны: fi и смена языка на ru / en — безымянный уголок не заменяет ни одно своё название, добавляется сразу', res)
    ctx, page = await page_with(data(lang='fi'))
    await import_file(page, [prof(name='A'), prof(name='B'), prof('z'), prof('foo')], 'noid.json')
    lib = await lib_of(page)
    check([p['name'] for p in lib] == ['A', 'B', '', ''] and len({p['id'] for p in lib}) == 4,
          'шаблоны: старый файл (массив) без id — не повтор, импорт сразу, id выданы', [(p['name'], p['key']) for p in lib])
    await ctx.close()
    # замена из «Профиля» и смена языка при открытом вопросе: та же цель, подпись на новом языке
    ctx, page = await page_with(data(lib=[lt('own', prof('', (110, 120), 'Kulmalista'))], prof=A70, lang='fi'))
    await act(page, 'saveLib')
    await name_in(page, 'Kulmalista')
    await tap(page, '[data-act=tsSave]')
    await page.evaluate("document.querySelector('.lang button[data-lang=\"ru\"]').click()")
    await page.wait_for_timeout(700)
    q = await page.evaluate("(document.querySelector('#tsAct')||{}).textContent||''")
    await tap(page, '[data-act=tsRep]')
    lib = await lib_of(page)
    check('Заменить' in q and 'Kulmalista' in q and lib[0]['segs'] == [70, 80] and lib[0]['id'] == 'own' and len(lib) == 1,
          'шаблоны: смена языка при вопросе о замене — вопрос на ru, замена той же записи', f'{q!r}, {lib}')
    await ctx.close()
    # сбой записи при подтверждении — библиотека прежняя в памяти и в хранилище
    ctx, page = await page_with(data(lib=PL, lang='fi'))
    r0 = await raw(page)
    await import_file(page, tfile([lt('555', prof('', (11, 22), 'Pielilista'))]), 'f.json')
    panel = await has(page, '[data-act=tiGo]')
    await page.evaluate("sessionStorage.setItem('__t_nowrite','main')")
    await page.wait_for_timeout(700)
    await tap(page, '[data-act=tiGo]')
    m = await msg(page)
    same = await raw(page) == r0
    mem = await memory(page)
    fx(panel and same and mem['lib'] == PL and m, mem['lib'] != PL,
          'шаблоны: импорт — сбой записи при подтверждении: библиотека прежняя в памяти и в хранилище', BUG, repr(m))
    await ctx.close()

    # ---------- 5. подписи кнопок (критерии 21, 26) ----------
    LB = [lt('1', A70), lt('2', prof('angle', (60, 90))), lt('3', prof('angle', (70, 80), bends=[(45, 1)]), '2026-02-03T10:00:00.000Z'),
          lt('4', prof('angle', (70, 80), bends=[(90, -1)])), lt('5', prof('angle', (70, 80), paint=1)),
          lt('6', prof(name='Kulmalista')), lt('7', prof(name='Kulmalista'))]
    for L in LANGS:
        ctx, page = await page_with(data(lib=LB, lang=L))
        c = await chips(page)
        lib = await lib_of(page)
        fx(len(set(c)) == len(c) == len(LB) and lib == LB, len(set(c)) != len(c),
              f'шаблоны {L}: подписи безымянных одного вида и двух одноимённых различимы, данные прежние', BUG, c)
        await ctx.close()

    # ---------- 6. экспорт: предупреждение о 2.1.5 (критерий 24), проверка на настоящей 2.1.5 ----------
    b215 = build215()
    check(b215 is not None, 'шаблоны: собранная 2.1.5 для проверки совместимости (archive/2.1.5.html или тег v2.1.5)',
          '' if b215 else 'нет — git fetch --tags')
    # до исправления 2.1.6 отклоняет эти файлы по показанному названию на языке экрана (поведение 2.1.5 с названиями блока 3)
    cur_bad = {(1, 'fi'), (2, 'ru'), (2, 'en'), (2, 'fi'), (3, 'fi')}
    cases = [
        ('безымянный уголок и своё «Kulmalista 50×50»', [lt('1', A70), lt('2', prof(name='Kulmalista 50×50'))], {'fi'}),
        ('безымянный без ключа и своё «Nimetön»', [lt('1', prof()), lt('2', prof(name='Nimetön'))], {'fi'}),
        ('безымянные с пустым и неизвестным ключом', [lt('1', prof()), lt('2', prof('foo'))], {'fi', 'en', 'ru'}),
        ('безымянный уголок и своё «Kulmalista»', [lt('1', A70), lt('2', prof(name='Kulmalista'))], set()),
    ]
    for i, (nm, lib, bad) in enumerate(cases):
        ctx, page = await page_with(data(lib=lib, lang='ru'))
        await act(page, 'tplExport')
        warn = await page.evaluate("(document.querySelector('#bsMenu:not([hidden])')||{}).textContent||''")
        got = await has(page, '[data-act=warnGo]')
        if got:
            await tap(page, '[data-act=warnGo]')
        await page.wait_for_timeout(300)
        exp = None
        if await page.evaluate("window.__dl"):
            exp = json.loads(await page.evaluate("window.__blob.text()"))
        if bad:
            fx(got and '2.1.5' in warn and all(x.upper() in warn for x in bad) and exp, '2.1.5' not in warn,
                  f'шаблоны: экспорт — {nm}: предупреждение «2.1.5», языки {sorted(bad)}, файл создаётся', BUG, warn[:200])
        else:
            check(not got and exp, f'шаблоны: экспорт — {nm}: без предупреждения, файл создан', warn[:200])
        if not exp:
            await ctx.close()
            continue
        check(exp['templates'] == lib and set(exp) == {'app', 'kind', 'v', 'appVersion', 'exportedAt', 'templates'},
              f'шаблоны: экспорт — {nm}: шаблоны и поля файла прежние')
        await ctx.close()
        # 2.1.6 принимает на всех языках; 2.1.5 — отказывает целиком на языках из списка, библиотека не меняется
        for L in LANGS:
            ctx, page = await page_with(data(lang=L))
            await import_file(page, exp, f'in{i}{L}.json')
            n = len(await lib_of(page))
            await ctx.close()
            if (i, L) in cur_bad:
                fx(n == 2, n == 0, f'шаблоны: файл «{nm}» — текущая версия принимает на {L}', BUG, n)
            else:
                check(n == 2, f'шаблоны: файл «{nm}» — текущая версия принимает на {L}', n)
            if not b215:
                continue
            keep = [lt('keep', prof('', (10, 10), 'Oma 2.1.5'))]
            ctx, page = await page_with(data(lib=keep, lang=L), u='file://' + b215)
            await import_file(page, exp, f'o{i}{L}.json')
            lib = await lib_of(page)
            await ctx.close()
            check(lib == keep if L in bad else len(lib) == 3, f'шаблоны: файл «{nm}» — 2.1.5 на {L}: '
                  + ('отказ целиком, библиотека прежняя' if L in bad else 'принимает'), len(lib))

    check(not errors, 'шаблоны: нет ошибок в консоли', '; '.join(errors)[:300])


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
            await tpl(browser, url, st.check, st.xfail)
            await browser.close()

    httpd, url = st.serve()
    try:
        asyncio.run(only(url))
    finally:
        httpd.shutdown()
    print(f'\nPASS {len(st.passed)} · XFAIL {len(st.xfails)} · FAIL {len(st.failures)}')
    for x in st.xfails:
        print('  известный баг (XFAIL): ' + x)
    for x in st.failures:
        print('  FAIL: ' + x)
    sys.exit(1 if st.failures else 0)
