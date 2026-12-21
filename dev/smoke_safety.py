#!/usr/bin/env python3
"""Смоук-тест: защита от потери данных (этап 1.1, шаг 2, выпуск 2.1.4).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_safety.py

Проверяет: правку позиции по id (копия перед редактируемой, удаление, демо-позиция, повторяющиеся id), демо-заказ
(серые подсказки в шапке, первый ввод, правка / копия / шт / удаление / группа в примере), видимую ошибку записи,
чтение хранилища (нет ключа, новее, повреждено, пустая строка, null, не читается, сбой запуска) без перезаписи,
«Начать заново» с резервной копией, отмену отправки PDF и экспорта шаблонов, даты при импорте шаблонов.
Сбои localStorage, navigator.share и скачивание подменяются скриптом INIT (флаги в sessionStorage страницы).
Все данные вымышленные и живут только в отдельном контексте браузера каждого сценария.
"""
import asyncio, copy, json, os, sys, tempfile

KEY = 'pellitilaus.v1'
T0 = '2026-01-02T03:04:05.000Z'

# сбои по флагам sessionStorage['__t_<имя>']: noread — чтение localStorage бросает исключение; nowrite = all | main | backup —
# запись бросает QuotaExceededError (всё / только основной ключ / только резервные копии); share = имя ошибки
# navigator.share; crash — первый querySelectorAll('[data-t]') бросает исключение (сбой отрисовки при запуске);
# race = строка — сразу после записи резервной копии она же пишется в основной ключ (как будто другая вкладка).
# window.__raw(k) — чтение мимо подмены; window.__dl — сколько раз запускалось скачивание (a[download].click()).
INIT = """(()=>{const F=n=>{try{return sessionStorage.getItem('__t_'+n)}catch(e){return null}};
const P=Storage.prototype,gi=P.getItem,si=P.setItem;
window.__raw=k=>gi.call(localStorage,k);window.__keys=()=>Object.keys(localStorage);
P.getItem=function(k){if(this===window.localStorage&&F('noread'))throw new DOMException('test','SecurityError');return gi.call(this,k)};
P.setItem=function(k,v){if(this===window.localStorage){const m=F('nowrite');if(m==='all'||(m==='main'&&k==='pellitilaus.v1')||(m==='backup'&&k.startsWith('pellitilaus.v1.backup')))throw new DOMException('test','QuotaExceededError')}const r=si.call(this,k,v);
  if(this===window.localStorage&&k.startsWith('pellitilaus.v1.backup')&&F('race')!==null)si.call(this,'pellitilaus.v1',F('race'));return r};
window.__dl=0;const ac=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.__dl++;return}return ac.call(this)};
if(F('crash')){const qa=Document.prototype.querySelectorAll;let once=false;Document.prototype.querySelectorAll=function(s){if(s==='[data-t]'&&!once){once=true;throw new Error('test crash')}return qa.call(this,s)}}
const sh=F('share');if(sh){navigator.canShare=()=>true;navigator.share=()=>Promise.reject(new DOMException('test',sh))}
})()"""

# создать n групп через интерфейс («⋯» → «+ Группа» → название → «Сохранить»), синхронно в одном вызове
MANY_GROUPS = """n=>{for(let i=0;i<n;i++){document.querySelector('[data-act="oMore"]').click();document.querySelector('[data-act="gNewO"]').click();
  const e=document.querySelector('#gfName');e.value='G'+i;e.dispatchEvent(new Event('input',{bubbles:true}));
  document.querySelector('#bsMenu [data-act="gSave"]').click()}}"""

# сообщение, которое видит человек (2.1.5): при открытой нижней панели — строка под её заголовком, иначе плавающее
MSG = """(()=>{const p=document.querySelector('.bs:not([hidden]) .bsmsg:not([hidden])');
  return p?p.textContent:document.querySelector('#toast').textContent})()"""
# элемент фактически виден: показан, целиком в окне и не закрыт другим (проверка по углам и центру)
VIS = """s=>{const e=document.querySelector(s);if(!e||e.hidden||!e.offsetParent&&getComputedStyle(e).position!=='fixed')return 'hidden';
  const r=e.getBoundingClientRect();if(!r.width||!r.height)return 'hidden';
  if(r.top<0||r.left<0||r.bottom>innerHeight+0.5||r.right>innerWidth+0.5)return 'out';
  for(const [x,y] of [[r.left+3,r.top+3],[r.right-3,r.top+3],[r.left+3,r.bottom-3],[r.right-3,r.bottom-3],[r.left+r.width/2,r.top+r.height/2]]){
    const h=document.elementFromPoint(x,y);if(!h||!(h===e||e.contains(h)))return 'covered: '+(h&&(h.id||h.className||h.tagName))}
  return 'ok'}"""


def prof(name=''):
    return {'key': '', 'name': name, 'segs': [50, 50], 'bends': [{'a': 90, 'd': 1}], 'paint': 1, 'rot': 0}


def item(i, ln, **kw):
    return {'id': i, 'createdAt': T0, 'prof': prof(), 'len': ln, 'qty': 1, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.5,
            'note': '', **kw}


def data(items=(), lib=(), **kw):
    d = {'v': 2, 'app': 'test', 'ts': 1, 'lang': 'ru', 'theme': 'light', 'sheetLang': 'fi', 'prof': prof(),
         'item': {'len': '', 'qty': 1, 'mat': 'paint', 'color': 'RAL 9002', 't': 0.5, 'note': '', 'g': '', 'o': ''},
         'order': {'id': 'o1', 'createdAt': T0, 'head': {'site': 'Kohde', 'client': '', 'contact': '', 'phone': '', 'date': '',
                                                          'note': ''}, 'groups': [], 'items': list(items)},
         'lib': list(lib), 'sheet': {'w': 1250, 'l': 2500}, 'price': {'mode': 'm2', 'val': '', 'alv': False}}
    d.update(kw)
    return json.dumps(d)


async def safety(browser, url, check):
    errors = []

    async def page_with(raw=None, flags=None, lang=None):
        """Новый контекст; raw — строка в localStorage до запуска (None — ключа нет), flags — сбои (см. INIT)."""
        ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True,
                                        has_touch=True)
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        await page.goto(url)
        await page.wait_for_timeout(700)
        if raw is not None or flags:
            await page.evaluate("([k,r,f])=>{if(r!==null)localStorage.setItem(k,r);for(const n in f)sessionStorage.setItem('__t_'+n,f[n])}",
                                [KEY, raw, flags or {}])
            await page.reload()
            await page.wait_for_timeout(900)
        if lang:
            await tap(page, f'.lang button[data-lang="{lang}"]')
        return ctx, page

    async def tap(page, sel):
        await page.evaluate("s=>{const e=document.querySelector(s);if(e)e.click()}", sel)  # нет кнопки — проверка ниже не пройдёт
        await page.wait_for_timeout(120)

    async def raw_of(page, k=KEY):
        return await page.evaluate("k=>window.__raw(k)", k)

    async def stored(page):
        try:  # не разбирается — пустой заказ: проверка ниже не пройдёт, но прогон продолжится
            return json.loads(await raw_of(page) or 'x')
        except (json.JSONDecodeError, TypeError):
            return {'order': {'items': [], 'head': {}, 'groups': []}, 'lib': []}

    async def flag(page, n, v):
        await page.evaluate("([n,v])=>v===null?sessionStorage.removeItem('__t_'+n):sessionStorage.setItem('__t_'+n,v)", [n, v])

    async def row(page, act, i):
        # строка позиции раскрывается касанием; кнопки «Изменить», «Копия», 🗑, «− шт +» — внутри
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(150)
        if not await page.evaluate(f"!!document.querySelector('[data-act=\"{act}\"][data-i=\"{i}\"]')"):
            await tap(page, f'[data-act="oRow"][data-i="{i}"]')
        await tap(page, f'[data-act="{act}"][data-i="{i}"]')

    async def put_len(page, v):
        await page.evaluate("v=>{const e=document.querySelector('#ilen');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", str(v))
        await tap(page, '#bAdd')

    async def bar(page):
        return await page.evaluate("(()=>{const b=document.querySelector('#storeBar');return b&&!b.hidden?(b.dataset.k||'?'):''})()")

    async def ui_alive(page):
        return await page.evaluate("!!document.querySelector('#chain .ch')&&document.querySelector('#cnt').textContent!==''")

    async def toast(page):
        return await page.evaluate(MSG)

    # ---------- 1. правка позиции по id ----------
    tag = 'правка по id'
    ctx, page = await page_with(data([item('x', 1000), item('y', 2000)]))
    await row(page, 'edit', 1)  # правим Y
    await row(page, 'dup', 0)   # копия X встаёт перед Y
    await put_len(page, 2500)
    it = (await stored(page))['order']['items']
    lens = [(x['id'] == 'y', x['len']) for x in it]
    check(len(it) == 3 and lens[0] == (False, 1000) and lens[1] == (False, 1000) and lens[2] == (True, 2500),
          f'{tag}: «Копия» перед редактируемой — сохраняется своя позиция, копия цела', str(lens))
    await ctx.close()

    ctx, page = await page_with(data([item('x', 1000), item('y', 2000)]))
    await row(page, 'edit', 1)
    await row(page, 'rm', 0)
    await put_len(page, 2600)
    it = (await stored(page))['order']['items']
    check(len(it) == 1 and it[0]['id'] == 'y' and it[0]['len'] == 2600 and it[0]['createdAt'] == T0 and it[0].get('updatedAt'),
          f'{tag}: удаление позиции перед редактируемой — правится та же позиция, id и createdAt те же', str(it)[:200])
    await ctx.close()

    ctx, page = await page_with(data([item('x', 1000), item('y', 2000)]))
    await row(page, 'edit', 1)
    await row(page, 'rm', 1)  # удалили саму редактируемую
    await put_len(page, 2700)
    it = (await stored(page))['order']['items']
    check([x['len'] for x in it] == [1000, 2700] and it[1]['id'] not in ('x', 'y'),
          f'{tag}: редактируемая удалена — сохранение добавляет новую, другие не тронуты', str([(x['id'], x['len']) for x in it]))
    await ctx.close()

    # повторяющиеся id: ни одна из позиций не перезаписывается, правка — новой позицией, с сообщением
    ctx, page = await page_with(data([item('d', 1000, note='X'), item('d', 2000, note='Y')]))
    await row(page, 'edit', 1)
    await put_len(page, 3333)
    it = (await stored(page))['order']['items']
    msg = await toast(page)
    check(len(it) == 3 and [(x['note'], x['len']) for x in it[:2]] == [('X', 1000), ('Y', 2000)] and it[2]['len'] == 3333
          and it[2]['id'] != 'd', f'{tag}: повторяющийся id — ничего не перезаписано, правка добавлена новой позицией',
          str([(x['id'], x['len']) for x in it]))
    check('не найдена' in msg, f'{tag}: повторяющийся id — об этом сказано', msg)
    await ctx.close()

    # очистка заказа во время правки — правка сбрасывается
    ctx, page = await page_with(data([item('x', 1000), item('y', 2000)]))
    await row(page, 'edit', 1)
    await page.evaluate("location.hash='order'")
    await tap(page, '[data-act="oMore"]')
    await tap(page, '#bClear')
    await tap(page, '#bClear')
    await put_len(page, 1500)
    await put_len(page, 1600)
    it = (await stored(page))['order']['items']
    check([x['len'] for x in it] == [1500, 1600], f'{tag}: очистка заказа сбрасывает правку', str([x['len'] for x in it]))
    await ctx.close()

    # ---------- 2. демо-заказ ----------
    tag = 'демо-заказ'
    ctx, page = await page_with()  # первое открытие: пример заказа
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(150)
    ph = await page.evaluate("[...['hSite','hClient']].map(i=>{const e=document.getElementById(i);return [e.value,e.placeholder]})")
    check(ph == [['', 'Halli B'], ['', 'Esimerkki Oy']], f'{tag}: в шапке серые подсказки, поля пустые', str(ph))
    await page.evaluate("document.querySelector('#hSite').closest('details').open=true")
    await page.click('#hSite')
    await page.keyboard.type('Kohde 7')
    await page.wait_for_timeout(150)
    d = await stored(page)
    o = d['order']
    focus = await page.evaluate("document.activeElement.id")
    vals = await page.evaluate("[...['hSite','hClient']].map(i=>{const e=document.getElementById(i);return [e.value,e.placeholder]})")
    check(o['head']['site'] == 'Kohde 7' and o['head']['client'] == '' and not o['items'] and not o.get('sample'),
          f'{tag}: первый ввод в шапку — настоящий заказ без демо-позиций и демо-значений, все символы на месте',
          str(o['head'])[:120] + f" · позиций {len(o['items'])}")
    check(focus == 'hSite' and vals == [['Kohde 7', ''], ['', '']], f'{tag}: фокус и ввод в поле сохраняются', f'{focus} {vals}')
    await page.reload()
    await page.wait_for_timeout(800)
    check((await stored(page))['order']['head']['site'] == 'Kohde 7' and
          await page.evaluate("document.querySelector('#hSite').value") == 'Kohde 7', f'{tag}: шапка сохраняется после перезагрузки')
    await ctx.close()

    ctx, page = await page_with()
    await row(page, 'edit', 0)
    await tap(page, '#editing [data-act="cancelEdit"]')
    ui = await page.evaluate("[document.querySelector('#cnt').textContent,document.querySelector('#editing').hidden]")
    raw = await raw_of(page)
    check(ui == ['3', True] and (raw is None or (json.loads(raw)['order'].get('sample') and len(json.loads(raw)['order']['items']) == 3)),
          f'{tag}: отмена правки демо-позиции — пример остаётся', str(ui))
    await put_len(page, 900)
    o2 = (await stored(page))['order']
    check(len(o2['items']) == 1 and o2['items'][0]['len'] == 900 and not o2.get('sample'),
          f'{tag}: своя позиция — настоящий заказ без демо-позиций', str([x['len'] for x in o2['items']]))
    await ctx.close()

    ctx, page = await page_with()
    await row(page, 'edit', 0)
    await put_len(page, 2222)
    o = (await stored(page))['order']
    await put_len(page, 777)
    o2 = (await stored(page))['order']
    check(len(o['items']) == 1 and o['items'][0]['len'] == 2222 and not o.get('sample'),
          f'{tag}: сохранение правки демо-позиции — настоящий заказ из одной этой позиции', str([x['len'] for x in o['items']]))
    check([x['len'] for x in o2['items']] == [2222, 777], f'{tag}: следующее добавление после правки демо-позиции — новая позиция',
          str([x['len'] for x in o2['items']]))
    await ctx.close()

    ctx, page = await page_with()
    await row(page, 'dup', 0)
    await row(page, 'qStep', 1)
    n1 = await page.evaluate("document.querySelector('#cnt').textContent")
    await row(page, 'rm', 0)
    o = (await stored(page))['order']
    note = not await page.evaluate("document.querySelector('#sampleNote').hidden")
    check(o.get('sample') and len(o['items']) == 3 and n1 == '4' and note,
          f'{tag}: копия, − шт +, удаление — внутри примера, пометка «пример» видна', f"{n1} → {len(o['items'])}, sample={o.get('sample')}")
    await page.reload()
    await page.wait_for_timeout(800)
    check(await page.evaluate("document.querySelector('#cnt').textContent") == '3',
          f'{tag}: правки примера не сохраняются — после перезагрузки снова пример из 3 позиций')
    await ctx.close()

    ctx, page = await page_with()
    await page.evaluate("location.hash='order'")
    await tap(page, '[data-act="oMore"]')
    await tap(page, '[data-act="gNewO"]')
    await tap(page, '#bsMenu [data-act="gCancel"]')
    s1 = await page.evaluate("[document.querySelector('#cnt').textContent,!document.querySelector('#sampleNote').hidden]")
    raw = await raw_of(page)
    s1_ok = s1 == ['3', True] and (raw is None or json.loads(raw)['order'].get('sample'))
    await tap(page, '[data-act="oMore"]')
    await tap(page, '[data-act="gNewO"]')
    await page.fill('#gfName', 'Ryhmä')
    await tap(page, '#bsMenu [data-act="gSave"]')
    o = (await stored(page))['order']
    check(s1_ok, f'{tag}: отмена создания группы — пример остаётся', str(s1))
    check(not o.get('sample') and not o['items'] and len(o['groups']) == 1, f'{tag}: созданная группа — настоящий заказ',
          f"sample={o.get('sample')} позиций {len(o['items'])} групп {len(o['groups'])}")
    await ctx.close()

    # ---------- 3. ошибка записи ----------
    tag = 'ошибка записи'
    good = data([item('x', 1000)], [dict(prof('Oma'), id='t1', createdAt=T0, updatedAt=T0)])
    ctx, page = await page_with(good)
    check(await bar(page) == '', f'{tag}: без ошибок полосы нет')
    await flag(page, 'nowrite', 'all')
    await put_len(page, 1234)
    b1 = await bar(page)
    await page.evaluate("location.hash='profile'")
    await tap(page, '[data-act="pMore"]')
    await tap(page, '#bsMenu [data-act="saveLib"]')
    msg = await toast(page)
    check(b1 == 'storeErr' and await raw_of(page) == good, f'{tag}: полоса видна, данные в хранилище прежние', b1)
    check('сохранён' not in msg, f'{tag}: нет сообщения «сохранён» при неудачной записи', msg)
    await flag(page, 'nowrite', None)
    await put_len(page, 1235)
    check(await bar(page) == '' and [x['len'] for x in (await stored(page))['order']['items']] == [1000, 1234, 1235],
          f'{tag}: после удачной записи полоса исчезает, всё несохранённое записано')
    await ctx.close()

    # ---------- 4. чтение хранилища: не перезаписывать то, что не прочитано ----------
    tag = 'хранилище'

    async def keeps(raw, name, k, flags=None, reset=False):
        ctx, page = await page_with(raw, flags)
        alive, b = await ui_alive(page), await bar(page)
        has_reset = await page.evaluate("!!document.querySelector('#bStoreReset')&&!document.querySelector('#bStoreReset').hidden")
        await put_len(page, 1111)
        await tap(page, '#bTheme')
        await page.reload()
        await page.wait_for_timeout(800)
        same = await raw_of(page) == raw
        check(alive and b == k and has_reset == reset and same,
              f'{tag}: {name} — приложение работает, предупреждение, данные не перезаписаны',
              f'ui={alive} полоса={b!r} сброс={has_reset} данные={"те же" if same else "ИЗМЕНЕНЫ"}')
        return ctx, page

    ctx, _ = await keeps(data([item('x', 1000)], v=3), 'данные новее (v:3)', 'storeNewer')
    await ctx.close()
    ctx, _ = await keeps(json.dumps({'v': 3, 'future': {'x': 1}}), 'неизвестный будущий формат', 'storeNewer')
    await ctx.close()
    for raw, name in [('{"v":2,"order":', 'обрезанный JSON'), ('', 'пустая строка'), ('null', 'JSON null'), ('[]', 'массив'),
                      (json.dumps({'order': {}}), 'нет версии'), (data([item('x', 1000)], v=0), 'v:0'),
                      (data([None]), 'позиция null'), (data([item('x', 1000)])[:-1] + ',"order":"x"}', 'заказ — строка'),
                      (data([dict(item('x', 1000), prof={'segs': []})]), 'профиль без сторон'),
                      (data([], [None]), 'шаблон null')]:
        ctx, _ = await keeps(raw, name, 'storeBad', reset=True)
        await ctx.close()
    # ошибка чтения: не путать с первым открытием; после восстановления доступа данные на месте
    ctx, page = await keeps(good, 'хранилище не читается', 'storeNoread', {'noread': '1'})
    await flag(page, 'noread', None)
    await page.reload()
    await page.wait_for_timeout(800)
    check(await bar(page) == '' and await page.evaluate("document.querySelector('#cnt').textContent") == '1' and
          await page.evaluate("document.querySelector('#hSite').value") == 'Kohde',
          f'{tag}: доступ к хранилищу восстановлен — прежние данные открылись')
    await ctx.close()
    # сбой при запуске — не доказательство повреждения: запись запрещена, без «Начать заново»
    n_err = len(errors)
    ctx, page = await keeps(good, 'сбой отрисовки при запуске', 'storeCrash', {'crash': '1'})
    del errors[n_err:]  # ошибка вызвана тестом намеренно
    await ctx.close()
    # корректные старые данные не блокируются: без необязательных полей (групп, материала, листа, цены, шаблонов, дат)
    lean = json.dumps({'v': 2, 'order': {'head': {'site': 'Vanha'}, 'items': [{'prof': prof(), 'len': 1000, 'qty': 2}]}})
    ctx, page = await page_with(lean)
    check(await bar(page) == '' and await page.evaluate("document.querySelector('#cnt').textContent") == '1',
          f'{tag}: старые данные без необязательных полей открываются без предупреждения')
    await put_len(page, 1500)
    check(len((await stored(page))['order']['items']) == 2, f'{tag}: … и сохраняются как обычно')
    await ctx.close()

    # ---------- 5. «Начать заново» при повреждённых данных ----------
    tag = 'начать заново'
    bad = '{"v":2,"order":{"items":[nul'

    async def backups(page):
        return sorted(k for k in await page.evaluate("window.__keys()") if k.startswith(KEY + '.backup'))

    ctx, page = await page_with(bad)
    await tap(page, '#bStoreReset')
    one = await raw_of(page)
    await tap(page, '#bStoreReset')
    bks = await backups(page)
    main = await raw_of(page)
    check(one == bad and len(bks) == 1 and await raw_of(page, bks[0]) == bad,
          f'{tag}: первое касание ничего не меняет, второе — резервная копия байт в байт', str(bks))
    check(main != bad and json.loads(main)['v'] == 2 and await bar(page) == '', f'{tag}: новые данные записаны, полоса исчезла')
    await put_len(page, 1300)
    check(len((await stored(page))['order']['items']) >= 1, f'{tag}: дальше сохраняется как обычно')
    # повторный сброс при существующей копии: прежняя копия не перезаписывается
    bad2 = '{"v":2,"order":"второй"'
    await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, bad2])
    await page.reload()
    await page.wait_for_timeout(800)
    await tap(page, '#bStoreReset')
    await tap(page, '#bStoreReset')
    bks2 = await backups(page)
    vals = sorted([await raw_of(page, k) for k in bks2])
    check(len(bks2) == 2 and vals == sorted([bad, bad2]), f'{tag}: повторный сброс — новая копия, прежняя цела', str(bks2))
    await ctx.close()

    for fl, name in [('backup', 'резервную копию сделать нельзя'), ('main', 'новый заказ не записывается после копии')]:
        ctx, page = await page_with(bad, lang='ru')
        await flag(page, 'nowrite', fl)
        await tap(page, '#bStoreReset')
        await tap(page, '#bStoreReset')
        bks = await backups(page)
        msg = await toast(page)
        ok_bk = (not bks) if fl == 'backup' else (len(bks) == 1 and await raw_of(page, bks[0]) == bad)
        check(await raw_of(page) == bad and ok_bk and await bar(page) == 'storeBad' and 'Не получилось' in msg,
              f'{tag}: {name} — исходные данные не тронуты, запись по-прежнему запрещена, сообщение о неудаче',
              f'копии {bks}; {msg}')
        await flag(page, 'nowrite', None)
        await put_len(page, 1400)
        check(await raw_of(page) == bad, f'{tag}: {name} — после неудачи данные так и не перезаписываются')
        await ctx.close()

    # ---------- 6. отправка PDF и экспорт шаблонов ----------
    tag = 'отправка'
    for err, want in [('AbortError', 'Отправка отменена'), ('NotAllowedError', 'Не получилось отправить')]:
        ctx, page = await page_with(good, {'share': err})
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(1500)
        await tap(page, '#bShare')
        await page.wait_for_timeout(2500)
        st = await page.evaluate("document.querySelector('#status').textContent")
        dl = await page.evaluate("window.__dl")
        check(want in st and 'Отправлено' not in st and dl == 0, f'{tag}: {err} — «{want}», без скачивания', f'{st!r}, скачиваний {dl}')
        await ctx.close()
    ctx, page = await page_with(good, {'share': 'AbortError'})
    await page.evaluate("location.hash='profile'")
    await tap(page, '#bTpl')
    await tap(page, '#bsMenu [data-act="tplExport"]')
    await page.wait_for_timeout(400)
    msg = await toast(page)
    check('Отправка отменена' in msg and await page.evaluate("window.__dl") == 0,
          f'{tag}: отмена экспорта шаблонов — «Отправка отменена», без скачивания', msg)
    await ctx.close()

    # ---------- 7. даты при импорте шаблонов ----------
    tag = 'импорт шаблонов'
    old = dict(prof('Kulma'), id='old1', createdAt='2025-05-05T05:05:05.000Z', updatedAt='2025-06-06T06:06:06.000Z')
    files = {
        'a': [dict(prof('Uusi'), id='n1', createdAt='2025-01-01T00:00:00.000Z', updatedAt='2025-02-02T00:00:00.000Z'),
              dict(prof('Vain luotu'), id='n2', createdAt='2025-03-03T00:00:00.000Z'),
              dict(prof('Roska'), id='n3', createdAt='eilen', updatedAt=12345),
              dict(prof('Kulma'))],  # та же, что old: без id и дат
        'b': [dict(prof('Kulma'), id='f9', createdAt='2024-04-04T00:00:00.000Z', updatedAt='2024-04-05T00:00:00.000Z')]}
    tmp = tempfile.mkdtemp()
    for k, v in files.items():
        with open(os.path.join(tmp, k + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'app': 'pellitilaus', 'kind': 'templates', 'v': 2, 'templates': v}, f)
    ctx, page = await page_with(data([], [old]))
    t_a = await page.evaluate("new Date().toISOString()")
    await page.set_input_files('#tplFile', os.path.join(tmp, 'a.json'))
    await page.wait_for_timeout(600)
    await tap(page, '[data-act="tiGo"]')  # с 2.1.6 замена — после подтверждения перечнем (решение 46, блок 4)
    lib = {p['name']: p for p in (await stored(page))['lib']}
    u, v, r, k = lib.get('Uusi', {}), lib.get('Vain luotu', {}), lib.get('Roska', {}), lib.get('Kulma', {})
    check((u.get('id'), u.get('createdAt'), u.get('updatedAt')) == ('n1', '2025-01-01T00:00:00.000Z', '2025-02-02T00:00:00.000Z'),
          f'{tag}: id, createdAt и updatedAt из файла', str(u)[:160])
    check(v.get('updatedAt') == v.get('createdAt') == '2025-03-03T00:00:00.000Z', f'{tag}: нет updatedAt — берётся createdAt')
    check(r.get('id') == 'n3' and (r.get('createdAt') or '') >= t_a and r.get('updatedAt') == r.get('createdAt'),
          f'{tag}: неверные даты — время импорта, без мусора', str(r)[:160])
    check(k.get('id') == 'old1' and k.get('createdAt') == old['createdAt'] and (k.get('updatedAt') or '') >= t_a,
          f'{tag}: замена по имени файлом без id и дат — id и createdAt прежнего, updatedAt — время замены', str(k)[:160])
    await page.set_input_files('#tplFile', os.path.join(tmp, 'b.json'))
    await page.wait_for_timeout(600)
    await tap(page, '[data-act="tiGo"]')  # с 2.1.6 замена — после подтверждения перечнем (решение 46, блок 4)
    k = {p['name']: p for p in (await stored(page))['lib']}.get('Kulma', {})
    check((k.get('id'), k.get('createdAt'), k.get('updatedAt')) == ('f9', '2024-04-04T00:00:00.000Z', '2024-04-05T00:00:00.000Z'),
          f'{tag}: замена по имени файлом с id и датами — всё из файла', str(k)[:160])
    await ctx.close()

    # ---------- 8. замечания аудита: сброс по устаревшим данным, order.sample, группы ----------
    tag = 'сброс'
    # две вкладки одного браузера открыли одни повреждённые данные; во второй — «Начать заново» и настоящий заказ
    ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True, has_touch=True)
    await ctx.add_init_script(INIT)
    p1 = await ctx.new_page()
    p1.on('pageerror', lambda e: errors.append(str(e)))
    await p1.goto(url)
    await p1.wait_for_timeout(600)
    await p1.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, bad])
    await p1.reload()
    await p1.wait_for_timeout(800)
    await tap(p1, '.lang button[data-lang="ru"]')
    p2 = await ctx.new_page()
    p2.on('pageerror', lambda e: errors.append(str(e)))
    await p2.goto(url)
    await p2.wait_for_timeout(800)
    await tap(p2, '#bStoreReset')
    await tap(p2, '#bStoreReset')
    await p2.evaluate("location.hash='order'")
    await p2.evaluate("document.querySelector('#hSite').closest('details').open=true")
    await p2.click('#hSite')
    await p2.keyboard.type('REAL')
    await put_len(p2, 1800)
    real = await raw_of(p2)
    real_ok = json.loads(real)['order']['head']['site'] == 'REAL'
    await tap(p1, '#bStoreReset')
    await tap(p1, '#bStoreReset')
    msg = await toast(p1)
    bks = await backups(p1)
    kept = await raw_of(p1) == real
    check(real_ok and kept and len(bks) == 1 and await bar(p1) == 'storeStale' and 'Не получилось' in msg,
          f'{tag}: другая вкладка уже сбросила и сохранила заказ — «Начать заново» его не стирает, копий не добавляет',
          f'заказ {"цел" if kept else "ПОТЕРЯН"}, копий {len(bks)}, полоса {await bar(p1)!r}, {msg}')
    await put_len(p1, 1900)
    check(await raw_of(p1) == real, f'{tag}: … и устаревшая вкладка дальше ничего не записывает')
    await ctx.close()
    # данные изменились, пока делалась копия (запись «другой вкладки» сразу после копии)
    other = '{"v":2,"order":"другая вкладка"}'
    ctx, page = await page_with(bad, lang='ru')
    await flag(page, 'race', other)
    await tap(page, '#bStoreReset')
    await tap(page, '#bStoreReset')
    check(await raw_of(page) == other and await bar(page) == 'storeStale',
          f'{tag}: данные изменились во время копии — не перезаписаны, запись запрещена', repr(await bar(page)))
    await ctx.close()
    # повторно прочитать основной ключ перед сбросом нельзя
    ctx, page = await page_with(bad, lang='ru')
    await flag(page, 'noread', '1')
    await tap(page, '#bStoreReset')
    await tap(page, '#bStoreReset')
    bks = [k for k in await page.evaluate("window.__keys()") if k.startswith(KEY + '.backup')]
    check(await raw_of(page) == bad and not bks and await bar(page) == 'storeNoread',
          f'{tag}: основной ключ не читается при сбросе — ничего не тронуто, копии нет', f'{bks} {await bar(page)!r}')
    await ctx.close()

    tag = 'целостность'
    seed = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'seed.json'), encoding='utf-8'))

    async def typed_head(raw):
        # открыть, ввести в шапку (в примере это делает заказ настоящим), перезагрузить
        ctx, page = await page_with(raw)
        b = await bar(page)
        await page.evaluate("location.hash='order'")
        await page.evaluate("document.querySelector('#hSite').closest('details').open=true")
        await page.click('#hSite')
        await page.keyboard.type('X')
        await page.wait_for_timeout(150)
        await page.reload()
        await page.wait_for_timeout(800)
        return ctx, page, b

    s1 = copy.deepcopy(seed)
    s1['order']['sample'] = 'false'
    raw = json.dumps(s1)
    ctx, page, b = await typed_head(raw)
    check(b == 'storeBad' and await raw_of(page) == raw,
          f'{tag}: order.sample — строка "false": запись запрещена, 7 позиций и группы целы', repr(b))
    await ctx.close()
    for v in (None, 1, 'true'):
        s1['order']['sample'] = v
        ctx, page = await page_with(json.dumps(s1))
        check(await bar(page) == 'storeBad', f'{tag}: order.sample = {v!r} — повреждено', repr(await bar(page)))
        await ctx.close()
    s1['order']['sample'] = False
    ctx, page, b = await typed_head(json.dumps(s1))
    o = (await stored(page))['order']
    check(b == '' and len(o['items']) == 7 and len(o['groups']) == 2, f'{tag}: order.sample = false — обычный заказ, ничего не пропало')
    await ctx.close()
    ctx, page = await page_with()
    await row(page, 'dup', 0)
    await page.reload()
    await page.wait_for_timeout(800)
    check(await bar(page) == '' and await page.evaluate("document.querySelector('#cnt').textContent") == '3',
          f'{tag}: сохранённый пример (sample: true) открывается как пример, без предупреждения')
    await ctx.close()

    s1 = copy.deepcopy(seed)
    del s1['order']['groups'][0]['id']
    raw = json.dumps(s1)
    ctx, page, b = await typed_head(raw)
    check(b == 'storeBad' and await raw_of(page) == raw, f'{tag}: группа без id — запись запрещена, группы не пропали', repr(b))
    await ctx.close()
    s1 = copy.deepcopy(seed)
    s1['order']['groups'][1]['id'] = s1['order']['groups'][0]['id']
    raw = json.dumps(s1)
    ctx, page, b = await typed_head(raw)
    check(b == 'storeBad' and await raw_of(page) == raw, f'{tag}: повторяющийся id группы — запись запрещена, группы не пропали', repr(b))
    await ctx.close()
    s1 = copy.deepcopy(seed)
    long_name = 'Ryhmä ' + 'n' * 70
    s1['order']['groups'] += [{'id': f'g{i}', 'createdAt': T0, 'name': long_name if i == 0 else f'R{i}', 'code': '', 'kind': 'plain'}
                              for i in range(199)]
    ctx, page, b = await typed_head(json.dumps(s1))
    gs = (await stored(page))['order']['groups']
    check(b == '' and len(gs) == 201 and gs[2]['name'] == long_name and [g['id'] for g in gs] == [g['id'] for g in s1['order']['groups']],
          f'{tag}: 201 группа и длинное название — сохраняются полностью', f'групп {len(gs)}, полоса {b!r}')
    await ctx.close()
    # интерфейс создаёт не больше 200 групп (правила 2.1.5): 201-я — отказ с пределом; 200 переживают перезагрузку
    ctx, page = await page_with(data([item('x', 1000)]))
    await page.evaluate("location.hash='order'")
    await page.evaluate(MANY_GROUPS, 201)
    n1 = len((await stored(page))['order']['groups'])
    tst = await page.evaluate(MSG)
    await page.reload()
    await page.wait_for_timeout(800)
    await put_len(page, 1200)
    n2 = len((await stored(page))['order']['groups'])
    check(n1 == 200 and n2 == 200 and '200' in tst,
          f'{tag}: в интерфейсе 200 групп создаются, 201-я — отказ; 200 сохраняются после перезагрузки', f'{n1} → {n2}, {tst!r}')
    await ctx.close()

    check(not errors, 'защита данных: нет ошибок в консоли', '; '.join(errors)[:300])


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
            await safety(browser, url, st.check)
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
