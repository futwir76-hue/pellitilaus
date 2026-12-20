#!/usr/bin/env python3
"""Смоук-тест: архивные копии в подвале и общий pellitilaus.v1 (2.1.5, решение 45).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки или на другой сборке:
python3 build.py && python3 dev/smoke_archive.py [папка docs]

«Старый вид (1.x)» (/v/1.19.1/) — только просмотр: после любых действий внутри (язык, тема, позиции, группы, шаблоны,
импорт PDF и шаблонов, очистка) основной ключ совпадает с исходным байт в байт (или по-прежнему отсутствует), сообщения
не говорят «сохранено», полоса «только просмотр» и ссылка возврата видны на ru / en / fi при 390×844 и 390×430 на всех
вкладках; если старый вид откроет заказ не полностью (группы сверх 200, название > 60, группа без id) — PDF и PNG не
создаются, а полоса это объясняет; не открывающиеся данные (не JSON, v: 3) — «здесь не ваш заказ». После возврата по
ссылке и перезагрузки основная версия видит те же данные (повреждённые — по-прежнему с запретом записи).
Прошлый выпуск (/v/2.1.4/) — полноценный откат: правки сохраняются, группы (201, 63 знака) не урезаются, повреждённые и
более новые данные он не перезаписывает. И то же с включённым service worker основной версии.
"""
import asyncio, base64, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from smoke_safety import KEY, VIS, data, item, prof

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FX = os.path.join(ROOT, 'dev', 'fixtures')
NAME63 = 'Ryhmä-' + 'X' * 57
# «сохранено» в сообщении допустимо только как «не сохранено» и для файла на диске («Файл сохранён»)
SAVED = re.compile(r'сохран[её]н|saved|tallennettu', re.I)
NOT_SAVED = re.compile(r'не сохран|not saved|ei tallennettu|Файл сохранён|File saved|Tiedosto tallennettu', re.I)
RO = {'ru': 'Изменения здесь не сохраняются', 'en': 'Changes here are not saved', 'fi': 'Muutoksia ei tallenneta'}
OFF = {'ru': 'Отключено: старый вид', 'en': 'Disabled: the old look', 'fi': 'Ei käytössä: vanha näkymä'}
IMPORTED = {'ru': 'Заказ открыт из PDF в старом виде', 'en': 'The order was opened from PDF in the old look',
            'fi': 'Tilaus avattiin PDF:stä vanhassa näkymässä'}
# счётчики вывода заказа наружу: создан jsPDF, PNG (toBlob), «Отправить PDF» (navigator.share), буфер обмена
OUT_INIT = """(()=>{window.__out={share:0,clip:0,png:0,pdf:0};navigator.canShare=()=>true;
navigator.share=()=>{window.__out.share++;return Promise.resolve()};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__out.clip++;window.__clip=t;return Promise.resolve()}}});
const tb=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(...a){window.__out.png++;return tb.apply(this,a)};
addEventListener('load',()=>{const j=window.jspdf;if(j&&j.jsPDF){const J=j.jsPDF;j.jsPDF=function(...a){window.__out.pdf++;return new J(...a)}}})})()"""


def groups(n, last=None):
    g = [{'id': f'g{i}', 'createdAt': '2026-12-16T10:00:00.000Z', 'name': f'G{i}', 'code': '', 'kind': 'plain'}
         for i in range(n)]
    if last:
        g[-1]['name'] = last
    return g


def dataset():
    big = json.loads(data([item('a', 1000, g='g0', o=1), item('z', 2000, g='g200', o=1)], [prof('Oma')]))
    big['order']['groups'] = groups(201, NAME63)
    small = json.loads(data([item('a', 1000, g='g0', o=1), item('b', 1200)], [prof('Oma')]))
    small['order']['groups'] = groups(2)
    noid = json.loads(json.dumps(small))
    del noid['order']['groups'][1]['id']
    v3 = json.loads(json.dumps(small))
    v3['v'] = 3
    s = json.dumps(small)
    return {'201 группа и 63 знака': json.dumps(big), 'обычный заказ': s, 'не JSON': s[:-40],
            'группа без id': json.dumps(noid), 'v: 3': json.dumps(v3), 'ключа нет': None}


def versions(docs):
    vs = sorted(os.listdir(os.path.join(docs, 'v'))) if os.path.isdir(os.path.join(docs, 'v')) else []
    return [v for v in vs if v.startswith('1.')][-1:], [v for v in vs if not v.startswith('1.')][-1:]


async def archive(browser, url, check, docs=None):
    docs_given = bool(docs)
    docs = docs or os.path.join(ROOT, 'docs')
    errors = []
    old1, prev = versions(docs)
    if not old1:
        check(False, 'архивы: нет копии 1.x в docs/v')
        return
    old1, prev = old1[0], (prev[0] if prev else '')
    D = dataset()

    # ---------- сборка ----------
    h1 = open(os.path.join(docs, 'v', old1, 'index.html'), encoding='utf-8').read()
    check(h1.count('id="arcBar"') == 1 and h1.count('window.__arcRO&&window.__arcRO()') == 1
          and 'localStorage.setItem(KEY,' not in h1, f'v{old1}: копия «только просмотр» (запись в Store.save убрана)')
    if prev:
        h2 = open(os.path.join(docs, 'v', prev, 'index.html'), encoding='utf-8').read()
        check('arcBar' not in h2 and '__arcRO' not in h2, f'v{prev}: откат без изменений «только просмотр»')
    r = subprocess.run(['node', '--check', os.path.join(ROOT, 'src', 'archive', 'readonly.js')], capture_output=True, text=True)
    check(r.returncode == 0, 'синтаксис src/archive/readonly.js (node --check)', r.stderr[:200])

    async def open_with(raw, path, vp=(390, 844), sw=False):
        """Новый контекст; raw (None — ключа нет) кладётся в localStorage на служебной странице, до запуска приложения."""
        ctx = await browser.new_context(viewport={'width': vp[0], 'height': vp[1]}, locale='ru-RU', is_mobile=True,
                                        has_touch=True, accept_downloads=True,
                                        service_workers='allow' if sw else 'block')
        await ctx.add_init_script(OUT_INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'{path}: {e}'))
        await page.goto(url + 'manifest.webmanifest')
        await page.evaluate("([k,r])=>{localStorage.clear();if(r!==null)localStorage.setItem(k,r)}", [KEY, raw])
        await page.goto(url + path)
        await page.wait_for_timeout(700)
        return ctx, page

    async def outputs(page):
        """Нажать PDF, PNG, «Отправить PDF», «Копировать текст» (как человек, через обработчик страницы); вернуть
        счётчики (__out), скачанные файлы и текст предупреждения полосы."""
        dl = []
        h = lambda d: dl.append(d.suggested_filename)
        page.on('download', h)
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(300)
        await page.evaluate("window.__out={share:0,clip:0,png:0,pdf:0}")
        for act in ('pdf', 'png', 'sharePdf', 'copy'):
            await page.evaluate("a=>document.querySelector(`[data-act=\"${a}\"]`).click()", act)
            await page.wait_for_timeout(1800 if act in ('pdf', 'sharePdf') else 900)
        page.remove_listener('download', h)
        w = await page.evaluate("(()=>{const w=document.querySelector('#arcBar .w');return w&&!w.hidden?w.textContent:''})()")
        return await page.evaluate("window.__out"), dl, w

    async def raw_of(page):
        return await page.evaluate("k=>localStorage.getItem(k)", KEY)

    async def js_click(page, sel):
        ok = await page.evaluate("s=>{const e=document.querySelector(s);if(!e)return false;e.click();return true}", sel)
        await page.wait_for_timeout(150)
        return ok

    async def lang(page, l):
        return await js_click(page, f'.lang button[data-lang="{l}"]')

    async def put_len(page, v):
        await page.evaluate("v=>{const e=document.querySelector('#ilen');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));"
                            "e.dispatchEvent(new Event('change',{bubbles:true}))}", str(v))
        return await js_click(page, '#bAdd')

    async def msgs(page):
        return await page.evaluate("[document.querySelector('#toast').textContent,document.querySelector('#status').textContent]")

    async def files(page, sel, path):
        await page.set_input_files(sel, path)
        await page.wait_for_timeout(700)
        return True

    async def two_taps(page, sel):
        await js_click(page, sel)
        return await js_click(page, sel)

    async def new_group(page):
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(150)
        if not await js_click(page, '[data-act="gNewO"]'):
            return False
        await page.evaluate("()=>{const e=document.querySelector('#gfName');e.value='Uusi';e.dispatchEvent(new Event('input',{bubbles:true}))}")
        return await js_click(page, '[data-act="gSave"]')

    async def edit_first(page):
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(150)
        if not await js_click(page, '[data-act="edit"][data-i="0"]'):
            return False
        return await put_len(page, 1111)

    async def rm_first(page):
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(150)
        return await js_click(page, '[data-act="rm"][data-i="0"]')

    async def tabs(page):
        for h in ('order', 'sheet', 'draw', 'profile'):
            await page.evaluate("h=>location.hash=h", h)
            await page.wait_for_timeout(120)
        return True

    async def reload(page):
        await page.reload()
        await page.wait_for_timeout(500)
        return True

    # действие → функция; True — действие выполнено (кнопка нашлась)
    ACTS = {
        'открыть': lambda p: asyncio.sleep(0, True),
        'перезагрузить': reload,
        'вкладки': tabs,
        'язык en → fi → ru': lambda p: lang(p, 'en'),
        'тема': lambda p: js_click(p, '[data-act="theme"]'),
        'добавить позицию': lambda p: put_len(p, 1500),
        'изменить позицию': edit_first,
        'удалить позицию': rm_first,
        'создать группу': new_group,
        'сохранить шаблон': lambda p: js_click(p, '[data-act="saveLib"]'),
        'импорт шаблонов': lambda p: files(p, '#tplFile', os.path.join(FX, 'templates-1.19.1.json')),
        'импорт PDF': lambda p: files(p, '#pdfFile', os.path.join(FX, 'order-2.1.3.pdf')),
        'очистить заказ': lambda p: two_taps(p, '#bClear'),
    }
    WRITES = {'язык en → fi → ru', 'тема', 'добавить позицию', 'изменить позицию', 'удалить позицию', 'создать группу',
              'сохранить шаблон', 'импорт шаблонов', 'импорт PDF', 'очистить заказ'}

    # ---------- 1. «Старый вид»: основной ключ не меняется ни при каком действии ----------
    seen = []
    for case in ('201 группа и 63 знака', 'ключа нет'):
        raw = D[case]
        bad = []
        for name, fn in ACTS.items():
            ctx, page = await open_with(raw, f'v/{old1}/')
            done = await fn(page)
            if name.startswith('язык'):
                await lang(page, 'fi')
                await lang(page, 'ru')
            seen += [m for m in await msgs(page) if m]
            after = await raw_of(page)
            dirty = await page.evaluate("document.querySelector('#arcBar')?.dataset.dirty==='1'")
            if not done:
                bad.append(f'{name}: кнопка не найдена')
            if after != raw:
                bad.append(f'{name}: ключ изменён')
            if name in WRITES and not dirty:
                bad.append(f'{name}: нет отметки «Не сохранено»')
            await ctx.close()
        check(not bad, f'v{old1} ({case}): {len(ACTS)} действий — основной ключ байт в байт, отметка «Не сохранено»',
              '; '.join(bad))
    false_ok = [m for m in seen if SAVED.search(m) and not NOT_SAVED.search(m)]
    check(seen and not false_ok, f'v{old1}: нет сообщений «сохранено» о работе', '; '.join(false_ok)[:300])
    check(any('добавлен, но не сохранён' in m for m in seen) and any('не сохранены (старый вид)' in m for m in seen)
          and any('только для просмотра' in m for m in seen),
          f'v{old1}: шаблон, импорт шаблонов и PDF — «не сохранено»', ' | '.join(seen)[:300])

    # ---------- 2. состояние данных при загрузке, PDF / PNG, возврат ----------
    STATES = {'201 группа и 63 знака': 'partial', 'группа без id': 'partial', 'обычный заказ': '', 'ключа нет': '',
              'не JSON': 'other', 'v: 3': 'other'}
    for case, want in STATES.items():
        raw = D[case]
        ctx, page = await open_with(raw, f'v/{old1}/')
        st = await page.evaluate("document.querySelector('#arcBar')?.dataset.state")
        w = await page.evaluate("(()=>{const w=document.querySelector('#arcBar .w');return w&&!w.hidden?w.textContent:''})()")
        foot = await page.evaluate("document.querySelector('.foot')?.textContent||''")
        check(st == want and bool(w) == bool(want) and re.search(r'не сохраняются|not saved|ei tallenneta', foot),
              f'v{old1} ({case}): состояние «{want or "полный"}», предупреждение и подвал', f'{st} | {w[:80]} | {foot[:60]}')
        out, dl, w2 = await outputs(page)
        if want == 'partial':
            check(out == {'share': 0, 'clip': 0, 'png': 0, 'pdf': 0} and not dl and OFF['ru'] in w2,
                  f'v{old1} ({case}): PDF, PNG, «Отправить PDF», «Копировать текст» — ничего не создаётся',
                  f'{out} {dl} | {w2[:80]}')
        else:
            check(out['pdf'] >= 2 and out['png'] >= 1 and out['share'] == 1 and out['clip'] == 1 and len(dl) == 2,
                  f'v{old1} ({case}): PDF, PNG, «Отправить PDF», «Копировать текст» работают', f'{out} {dl}')
        check(await raw_of(page) == raw, f'v{old1} ({case}): после PDF / PNG ключ байт в байт')
        # возврат по ссылке полосы и перезагрузка основной версии
        await lang(page, 'en')
        await page.click('a[href="../../"]')
        await page.wait_for_timeout(900)
        await page.reload()
        await page.wait_for_timeout(900)
        lock = await page.evaluate("(()=>{const b=document.querySelector('#storeBar');return b&&!b.hidden?(b.dataset.k||'?'):''})()")
        back = await raw_of(page)
        ok = back == raw and page.url == url and (bool(lock) == (case in ('не JSON', 'группа без id', 'v: 3')))
        if ok and case == '201 группа и 63 знака':
            o = json.loads(back)['order']
            ok = len(o['groups']) == 201 and o['groups'][-1]['name'] == NAME63 and o['items'][1]['g'] == 'g200'
        check(ok, f'v{old1} ({case}): возврат и перезагрузка основной версии — данные те же', f'{page.url} lock={lock}')
        await ctx.close()

    # ---------- 3. полоса и ссылка возврата видны: 390×844 и 390×430, ru / en / fi, все вкладки ----------
    bad = []
    for vp in ((390, 844), (390, 430)):
        ctx, page = await open_with(D['201 группа и 63 знака'], f'v/{old1}/', vp)
        await page.evaluate("()=>{const e=document.querySelector('#ilen');e.value='1500';e.dispatchEvent(new Event('input',{bubbles:true}))}")
        await js_click(page, '#bAdd')  # отметка «Не сохранено» — самая длинная полоса
        for lg in ('ru', 'en', 'fi'):
            await lang(page, lg)
            ro = await page.evaluate("document.querySelector('#arcBar .ro')?.textContent||''")
            if RO[lg] not in ro or await page.evaluate("document.querySelector('#arcBar')?.getAttribute('lang')") != lg:
                bad.append(f'{vp} {lg}: текст {ro[:40]}')
            for tab in ('profile', 'order', 'sheet', 'draw'):
                await page.evaluate("t=>{location.hash=t}", tab)
                await page.wait_for_timeout(120)
                for y in ('0', 'document.documentElement.scrollHeight'):
                    await page.evaluate(f"window.scrollTo(0,{y})")
                    await page.wait_for_timeout(60)
                    for sel in ('#arcBar', '#arcBar a', '#arcBar .w'):
                        v = await page.evaluate(VIS, sel)
                        if v != 'ok':
                            bad.append(f'{vp[0]}×{vp[1]} {lg} {tab} {sel}: {v}')
        await ctx.close()
    check(not bad, f'v{old1}: полоса, предупреждение и ссылка возврата видны (390×844, 390×430, ru/en/fi, 4 вкладки)',
          '; '.join(bad[:6]))

    # ---------- 4. прошлый выпуск — полноценный откат ----------
    if prev:
        raw = D['201 группа и 63 знака']
        ctx, page = await open_with(raw, f'v/{prev}/')
        await lang(page, 'en')
        await js_click(page, '#bTheme')
        await put_len(page, 1500)
        d = json.loads(await raw_of(page))
        o0 = json.loads(raw)['order']
        ok = d['order']['groups'] == o0['groups'] and len(d['order']['items']) == 3 and d['lang'] == 'en'
        await page.click('a[href="../../"]')
        await page.wait_for_timeout(900)
        await page.reload()
        await page.wait_for_timeout(900)
        d2 = json.loads(await raw_of(page))
        ok2 = (d2['order']['groups'] == o0['groups'] and len(d2['order']['items']) == 3
               and await page.evaluate("document.querySelector('#ver').textContent") != prev)
        check(ok and ok2, f'v{prev}: откат — правки сохраняются, 201 группа и 63 знака не урезаются, видны после возврата')
        await ctx.close()
        for case in ('не JSON', 'группа без id', 'v: 3'):
            ctx, page = await open_with(D[case], f'v/{prev}/')
            await lang(page, 'en')
            await put_len(page, 1500)
            check(await raw_of(page) == D[case], f'v{prev} ({case}): не перезаписывает')
            await ctx.close()

    # ---------- 5. с включённым service worker основной версии ----------
    raw = D['201 группа и 63 знака']
    ctx, page = await open_with(raw, '', sw=True)
    await page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    await page.reload()
    await page.wait_for_timeout(900)
    ctl = await page.evaluate("!!navigator.serviceWorker.controller")
    await page.goto(url + f'v/{old1}/')
    await page.wait_for_timeout(700)
    st = await page.evaluate("document.querySelector('#arcBar')?.dataset.state")
    ctl2 = await page.evaluate("!!navigator.serviceWorker.controller")
    await lang(page, 'en')
    await put_len(page, 1500)
    same = await raw_of(page) == raw
    cached = await page.evaluate("caches.keys().then(ks=>Promise.all(ks.map(k=>caches.open(k).then(c=>c.keys())))).then(a=>a.flat().map(r=>r.url))")
    await page.click('a[href="../../"]')
    await page.wait_for_timeout(900)
    back = await raw_of(page) == raw
    check(ctl and ctl2 and st == 'partial' and same and back and not any('/v/' in u for u in cached),
          f'v{old1} с service worker: защита работает, архив не в кэше', f'ctl={ctl}/{ctl2} st={st} same={same} back={back}')
    await ctx.close()

    # ---------- 6. «Открыть из PDF» в старом виде: после удачного импорта вывод отключён до перезагрузки ----------
    tmp = tempfile.mkdtemp(prefix='arc-pdf-')

    def pdf_data(path):
        m = re.search(rb'pellitilaus-data:v(\d+):([A-Za-z0-9_-]+)', open(path, 'rb').read())
        return json.loads(base64.urlsafe_b64decode(m.group(2) + b'=' * (-len(m.group(2)) % 4))) if m else None

    async def make_pdf(raw, name, base=''):
        """Настоящий PDF через «Скачать PDF». Заказ со значениями сверх пределов (201 группа, название 63 знака) основная
        версия в PDF не превращает (решение 47) — такие PDF делал прошлый выпуск, base = 'v/<прошлый>/'."""
        ctx, page = await open_with(raw, base + '#sheet')
        async with page.expect_download(timeout=20000) as d:
            await page.evaluate("document.querySelector('#bLsMore').click()")
            await page.evaluate("document.querySelector('#bPdf').click()")
            await page.wait_for_timeout(800)
            await page.evaluate("(()=>{const b=document.querySelector('#bsMenu:not([hidden]) [data-act=\"warnGo\"]');if(b)b.click()})()")
        path = os.path.join(tmp, name)
        await (await d.value).save_as(path)
        await ctx.close()
        return path

    big = json.loads(D['201 группа и 63 знака'])
    lng = json.loads(D['обычный заказ'])
    lng['order']['groups'][1]['name'] = NAME63
    lng['order']['items'][1].update(g='g1', o=1)
    # основная версия: старые значения — документ не создаётся (предпросмотр с причинами, «Скачать PDF» — панель)
    ctx, page = await open_with(D['201 группа и 63 знака'], '#sheet')
    await page.wait_for_timeout(500)
    bad = await page.evaluate("(document.querySelector('#pages .docbad')||{}).textContent||''")
    await page.evaluate("document.querySelector('#bLsMore').click()")
    await page.evaluate("document.querySelector('#bPdf').click()")
    await page.wait_for_timeout(800)
    fx = await page.evaluate("!!document.querySelector('#bsMenu:not([hidden]) [data-act=docFix]')")
    out = await page.evaluate("window.__out")
    check('201' in bad and fx and not out['pdf'], 'основная версия: 201 группа и 63 знака — PDF не создаётся, причины и «К заказу»',
          f'{bad[:80]!r} {out}')
    await ctx.close()
    old = f'v/{prev}/' if prev else ''
    P = {'201 группа': await make_pdf(D['201 группа и 63 знака'], 'big.pdf', old),
         'обычный': await make_pdf(D['обычный заказ'], 'small.pdf'),
         'длинное название': await make_pdf(json.dumps(lng), 'long.pdf', old)}
    pb = pdf_data(P['201 группа'])
    check(prev and pb and len(pb['order']['groups']) == 201 and pb['order']['groups'][-1]['name'] == NAME63
          and pb['order']['items'][1]['g'] == 'g200', f'PDF прошлого выпуска v{prev}: 201 группа, позиция в последней группе')
    bad_pdf = os.path.join(tmp, 'bad.pdf')
    open(bad_pdf, 'wb').write(b'%PDF-1.4 not an order')
    raw = D['обычный заказ']
    BLOCK = {'share': 0, 'clip': 0, 'png': 0, 'pdf': 0}

    async def state_of(page):
        return await page.evaluate("document.querySelector('#arcBar')?.dataset.out||''")

    # отмена выбора и отказ импорта не включают запрет
    ctx, page = await open_with(raw, f'v/{old1}/')
    await page.set_input_files('#pdfFile', [])
    await page.wait_for_timeout(400)
    cancel = await state_of(page)
    await files(page, '#pdfFile', bad_pdf)
    refused = await state_of(page)
    msg = (await msgs(page))[0]
    out, dl, _ = await outputs(page)
    check(cancel == '' and refused == '' and out['clip'] == 1 and out['pdf'] >= 2 and len(dl) == 2 and await raw_of(page) == raw,
          f'v{old1}: отмена выбора и отказ импорта PDF — вывод не отключён, ключ тот же', f'{cancel}/{refused} {msg} {out}')
    await ctx.close()
    for name, path in P.items():
        ctx, page = await open_with(raw, f'v/{old1}/')
        await files(page, '#pdfFile', path)
        msg = (await msgs(page))[0]
        w = await page.evaluate("document.querySelector('#arcBar .w')?.textContent||''")
        st1 = await state_of(page)
        out1, dl1, w1 = await outputs(page)
        clip = await page.evaluate("window.__clip||''")
        # картинки листа на экране: долгое нажатие «Сохранить изображение» отключено
        noimg = await page.evaluate("(()=>{const a=[...document.querySelectorAll('#pages img')];"
                                    "return a.length>0&&a.every(i=>getComputedStyle(i).pointerEvents==='none')})()")
        # язык, вкладки, правка позиции, повторный импорт — запрет остаётся
        for lg in ('en', 'fi', 'ru'):
            await lang(page, lg)
        await tabs(page)
        await edit_first(page)
        await files(page, '#pdfFile', P['обычный'])
        out2, dl2, w2 = await outputs(page)
        same = await raw_of(page) == raw
        check(st1 == 'off' and IMPORTED['ru'] in w and 'только для просмотра' in msg and out1 == BLOCK and not dl1
              and not clip and noimg and OFF['ru'] in w1 and out2 == BLOCK and not dl2 and same,
              f'v{old1}: импорт PDF ({name}) — PDF, PNG, отправка, текст не создаются и после языка, вкладок, правки, '
              f'повторного импорта; ключ тот же', f'{st1} {out1} {dl1} {out2} {dl2} same={same} img={noimg} | {w[:50]}')
        # перезагрузка — заново по сохранённому (обычный заказ: вывод снова есть); возврат в основную версию
        await page.reload()
        await page.wait_for_timeout(700)
        st3 = await state_of(page)
        out3, dl3, _ = await outputs(page)
        await page.click('a[href="../../"]')
        await page.wait_for_timeout(900)
        await page.reload()
        await page.wait_for_timeout(700)
        check(st3 == '' and out3['clip'] == 1 and len(dl3) == 2 and await raw_of(page) == raw,
              f'v{old1}: импорт PDF ({name}) → перезагрузка — вывод по сохранённым данным; основная версия — ключ тот же',
              f'{st3} {out3} {dl3}')
        await ctx.close()
    # запрет «неполный заказ» при загрузке не снимается перезагрузкой
    ctx, page = await open_with(D['201 группа и 63 знака'], f'v/{old1}/')
    await page.reload()
    await page.wait_for_timeout(700)
    out, dl, _ = await outputs(page)
    check(out == BLOCK and not dl and await state_of(page) == 'off', f'v{old1}: неполный заказ после перезагрузки — вывод отключён')
    await ctx.close()

    # ---------- 7. изменённая структура архива: сборка падает (обычная, -O, PYTHONOPTIMIZE), docs/ не тронут ----------
    if not docs_given:
        src_arc = open(os.path.join(ROOT, 'archive', old1 + '.html'), encoding='utf-8').read()
        MUT = {
            'Store.save с другим синтаксисом': ('localStorage.setItem(KEY,JSON.stringify(d))', 'localStorage.setItem(KEY, JSON.stringify(d))'),
            'лишний removeItem': ('function persist(){', 'function persist(){localStorage.removeItem(KEY);'),
            'другая строка импорта PDF': ("S.editIdx=-1;persist();renderAll();if(location.hash!=='#order')",
                                          "S.editIdx=-1;renderAll();persist();if(location.hash!=='#order')"),
            'нет <body> (полоса и блокировка вывода)': ('<body>', '<body class="x">'),
            'новый путь в буфер обмена': ('function orderText(){', 'function orderText2(){navigator.clipboard.readText()}function orderText(){'),
        }
        bad = []
        for mname, (a, b) in [('без изменений', ('', ''))] + list(MUT.items()):
            if a and src_arc.count(a) < 1:
                bad.append(f'{mname}: образец не найден')
                continue
            for mode, cmd, env in (('обычная', [sys.executable, 'build.py'], {}),
                                   ('-O', [sys.executable, '-O', 'build.py'], {}),
                                   ('PYTHONOPTIMIZE=2', [sys.executable, 'build.py'], {'PYTHONOPTIMIZE': '2'})):
                d = tempfile.mkdtemp(prefix='arc-build-')
                for x in ('build.py', 'VERSION'):
                    shutil.copy(os.path.join(ROOT, x), d)
                for x in ('src', 'vendor', 'archive'):
                    shutil.copytree(os.path.join(ROOT, x), os.path.join(d, x))
                os.makedirs(os.path.join(d, 'docs'))
                open(os.path.join(d, 'docs', 'marker'), 'w').write('прежний docs')
                if a:
                    open(os.path.join(d, 'archive', old1 + '.html'), 'w', encoding='utf-8').write(src_arc.replace(a, b, 1))
                r = subprocess.run(cmd, cwd=d, capture_output=True, text=True, env={**os.environ, **env})
                cp = os.path.join(d, 'docs', 'v', old1, 'index.html')
                if not a:
                    h = open(cp, encoding='utf-8').read() if os.path.exists(cp) else ''
                    if r.returncode or 'localStorage.setItem(KEY,' in h or '__arcRO()' not in h:
                        bad.append(f'{mname} {mode}: rc={r.returncode}, копия не защищена')
                elif r.returncode == 0 or os.path.exists(cp) or not os.path.exists(os.path.join(d, 'docs', 'marker')):
                    bad.append(f'{mname} {mode}: rc={r.returncode}, копия {"есть" if os.path.exists(cp) else "нет"}')
                shutil.rmtree(d, ignore_errors=True)
        check(not bad, f'build.py: изменённая структура v{old1} ({len(MUT)} вида) — ошибка до очистки docs/ и при -O, '
              'PYTHONOPTIMIZE; без изменений — защищённая копия', '; '.join(bad)[:300])
    shutil.rmtree(tmp, ignore_errors=True)

    check(not errors, 'архивы: нет ошибок страницы', '; '.join(errors)[:300])


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import smoke_test as st
    docs = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
    if docs:
        st.DOCS = docs

    async def only(url):
        from playwright.async_api import async_playwright
        async with async_playwright() as p:
            kw = {'args': ['--no-sandbox']}
            if os.environ.get('CHROME_PATH') or os.path.exists('/usr/bin/google-chrome'):
                kw['executable_path'] = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
            browser = await p.chromium.launch(**kw)
            await archive(browser, url, st.check, docs)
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
