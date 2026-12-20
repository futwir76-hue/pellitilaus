#!/usr/bin/env python3
"""Смоук-тест: компоновка листа заказа (PDF) — этап 1.1, шаг 5, будущая 2.1.6; решение 46, блок 2 (вариант Б).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_pdf.py

Страницы листа рисуются на холсте; тест перехватывает fillText (строка, место, шрифт, страница) и проверяет, что
видит человек на распечатке: производственные данные целиком, без «…» (кроме согласованных исключений решения 46:
подписи внутри прямоугольников схемы раскроя, повтор «kohde · tilaaja» на вторых страницах, «+N» в «Osat»), ничего не
заходит на подвал и за поля, «Sivu X/N», 4 формы на странице простого заказа, названия формы не больше двух строк,
сводка с колонкой названий и примечанием «Huom.: …» строкой под позицией, заголовок группы не последний на странице,
продолжение длинной записи с меткой и формой, предупреждение о неполном раскрое в шапке, перечень исключённых в PDF,
координаты рисования — числа (не NaN). Решение 47: при значениях, которые человек исправит сам, предпросмотр не строится,
PDF, отправка, картинка и текст не создаются; после исправления — создаются; служебные — прежнее предупреждение.
Рисунок проверяется отдельно — страницы настоящих PDF переводятся в картинки и просматриваются (критерий 29).
Все данные вымышленные.
"""
import asyncio, json, math, os, re, sys, tempfile, time

from smoke_safety import KEY, T0, data, item

W, H, M = 1240, 1754, 70
# перехват fillText на холстах страниц A4 (1240 × 1754): строка, левый край, базовая линия, ширина, шрифт, поворот
HOOK = """(()=>{const P=CanvasRenderingContext2D.prototype,ft=P.fillText;let cv=new Map();window.__ft=[];
window.__ftReset=()=>{cv=new Map();window.__ft=[]};
P.fillText=function(s,x,y,mx){const c=this.canvas;if(c&&c.width===1240&&c.height===1754){let k=cv.get(c);
 if(k===undefined){k=cv.size;cv.set(c,k)}const t=this.getTransform(),w=this.measureText(String(s)).width,
 X=t.a*x+t.c*y+t.e,Y=t.b*x+t.d*y+t.f,al=this.textAlign;
 window.__ft.push({p:k,s:String(s),x:al==='center'?X-w/2:al==='right'?X-w:X,y:Y,w,f:this.font,al,rot:t.b!==0||t.c!==0})}
 return ft.call(this,s,x,y,mx)};
window.__nan=[];for(const m of ['fillRect','strokeRect','rect','drawImage','moveTo','lineTo','arc','fillText','strokeText']){
 const o=P[m];P[m]=function(...a){const n=m==='drawImage'?a.slice(1):m==='fillText'||m==='strokeText'?a.slice(1,3):a.slice(0,4);
  if(n.some(v=>typeof v==='number'&&!isFinite(v)))window.__nan.push(m+'('+n.join(',')+')');return o.apply(this,a)}}
window.__clip=[];try{Object.defineProperty(navigator,'clipboard',{configurable:true,
 value:{writeText:s=>{window.__clip.push(String(s));return Promise.resolve()}}})}catch(e){}})()"""
# строки словарей листа (SH), нужные тесту; новые строки блока 2 — cont, colName, noteMark
LS = {
    'fi': {'summary': 'Yhteenveto', 'cut': 'Leikkauskaava', 'page': 'Sivu', 'note': 'Huom.', 'ex': 'Ei mukana leikkauskaavassa',
           'warn': 'Leikkauskaava on vajaa', 'sides': 'Mitat', 'bends': 'Taivutukset reunasta', 'levyt': 'Levyt',
           'cont': 'jatkuu', 'shape': 'Muoto', 'more': 'muuta', 'waste': 'hukka', 'sheet': 'Levy', 'mm': 'mm', 'see': 'ks. yhteenveto'},
    'en': {'summary': 'Order summary', 'cut': 'Cutting plan', 'page': 'Page', 'note': 'Note', 'ex': 'Not in the cutting plan',
           'warn': 'Cutting plan incomplete', 'sides': 'Sides', 'bends': 'Bends from edge', 'levyt': 'Sheets',
           'cont': 'continued', 'shape': 'Shape', 'more': 'more', 'waste': 'waste', 'sheet': 'Sheet', 'mm': 'mm', 'see': 'see summary'},
    'ru': {'summary': 'Сводка заказа', 'cut': 'Раскрой листов', 'page': 'Стр.', 'note': 'Прим.', 'ex': 'Не вошло в раскрой',
           'warn': 'Раскрой неполный', 'sides': 'Размеры', 'bends': 'Гибы от края', 'levyt': 'Листы',
           'cont': 'продолжение', 'shape': 'Форма', 'more': 'ещё', 'waste': 'отход', 'sheet': 'Лист', 'mm': 'мм', 'see': 'см. сводку'},
}
def norm(s):
    # переносы убирают только пробелы и разделитель «  ·  » между гибами: сравнение без них
    return re.sub(r'[\s·]', '', str(s))


def nsp(s):
    # без пробелов, «·» на месте: пользовательский текст переносом не теряет знаков (Codex 7.2)
    return re.sub(r'\s', '', str(s))


def prof(segs, bends, name='', key=''):
    return {'key': key, 'name': name, 'segs': segs, 'bends': [{'a': a, 'd': 1 if k % 2 else -1} for k, a in enumerate(bends)],
            'paint': 1, 'rot': 0}


def grp(i, name, code, kind='open'):
    return {'id': i, 'createdAt': T0, 'name': name, 'code': code, 'kind': kind}


def order(items, groups=(), head=None, lang='fi'):
    d = json.loads(data(items, sheetLang=lang))
    d['order']['groups'] = list(groups)
    d['order']['head'].update(head or {})
    return json.dumps(d)


def limit_order(lang):
    """Пределы ввода (решение 44, критерий 11): 40 сторон, 39 гибов, название 80, примечание 200, шапка 300, цвет и
    материал 40, название группы 60, слова без пробелов."""
    word = 'Pitkäsanailmanvälilyöntejä' * 12
    head = {'site': ('Kohde ' + word)[:300], 'client': 'X' * 300, 'contact': ('Henkilö ' * 40)[:300], 'phone': '0' * 300,
            'date': '2026-02-10', 'note': ('Lisätieto ' + word)[:300]}
    segs = [10 + (k * 37) % 200 for k in range(40)]
    p40 = prof(segs, [[90, 45, 135, 0, 165, 120][k % 6] for k in range(39)], name='N' * 80)
    p40['bends'] = [{'a': [90, 45, 135, 0, 165, 120][k % 6], 'd': 1 if k % 3 else -1} for k in range(39)]
    items = []
    for k in range(6):
        it = item(f'l{k}', 30000 if k == 0 else 2500, prof=p40 if k < 2 else prof([50, 3000], [90], name=('Nimi ' + word)[:80]),
                  qty=999 if k == 1 else 3, g='ga' if k < 4 else 'gb', o=99999 - k, color='C' * 40, t=5,
                  mat='M' * 40 if k % 2 else 'paint', note=('Huom ' + word)[:200])
        if k < 4:
            it['side'] = 'VOYA'[k]
        if k == 3:
            it['parts'] = 9
        items.append(it)
    return order(items, [grp('ga', ('Ryhmä' + 'Y' * 60)[:60], 'ABC'), grp('gb', 'Z' * 60, 'Q', 'plain')], head, lang)


def normal_order(lang='fi'):
    """Простой заказ (критерий 14): 8 форм, 9 позиций, по 1–3 гиба."""
    P = [prof([50, 50], [90], key='angle'), prof([20, 100, 20], [90, 90], key='ucap'), prof([15, 120, 60, 15], [0, 95, 90], 'Vesipelti 1'),
         prof([30, 40, 30], [90, 90], key='z'), prof([100, 100], [90], key='angle'), prof([25, 150, 25], [90, 90], 'Otsalauta'),
         prof([40, 40], [135]), prof([10, 60, 60, 10], [0, 90, 0])]
    its = [item('n1', 2400, prof=P[0], qty=4, g='ga', o=1, side='V'), item('n2', 2400, prof=P[0], qty=4, g='ga', o=1, side='O'),
           item('n3', 1200, prof=P[1], qty=2, g='ga', o=1, side='Y', note='Leikkaa paikan päällä'),
           item('n4', 1250, prof=P[2], qty=2, g='ga', o=1, side='A'), item('n5', 3000, prof=P[3], qty=6, g='gb', o=1, color='RR23'),
           item('n6', 2500, prof=P[4], qty=3, g='gb', o=2), item('n7', 3200, prof=P[5], qty=2, color='RR32', t=0.6),
           item('n8', 2000, prof=P[6], qty=5, mat='galv', color=''), item('n9', 1800, prof=P[7], qty=3)]
    return order(its, [grp('ga', 'Ikkunat', 'A'), grp('gb', 'Nurkat', 'B', 'plain')],
                 {'client': 'Asiakas (esimerkki)', 'date': '2026-02-10', 'note': 'Toimitus aamulla.'}, lang)


DL = {}  # скачанные файлы по странице


async def render(browser, url, raw):
    """Лист заказа во вкладке «Лист заказа»: строки по страницам (последний полный проход отрисовки), время, текст."""
    ctx = await browser.new_context(viewport={'width': 1280, 'height': 900})
    await ctx.add_init_script(HOOK)
    page = await ctx.new_page()
    DL[id(page)] = []
    page.on('download', lambda d: DL[id(page)].append(d))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    await page.goto(url)
    await page.wait_for_timeout(500)
    await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
    await page.reload()
    await page.wait_for_timeout(700)
    await page.evaluate("window.__ftReset()")
    t0 = time.time()
    await page.evaluate("location.hash='sheet'")
    n = 0
    for _ in range(300):
        await page.wait_for_timeout(100)
        n = await page.evaluate("document.querySelectorAll('#pages img').length")
        if n or await page.evaluate("!!document.querySelector('#pages .docbad')"):
            break
    ms = (time.time() - t0) * 1000
    ft = await page.evaluate("window.__ft")
    ids = sorted({f['p'] for f in ft})[-n:] if n else []
    pages = [[f for f in ft if f['p'] == k] for k in ids]
    tx = await page.evaluate("orderText()")
    return ctx, page, pages, ms, tx, errors


def sec(pg, L):
    big = {f['s'] for f in pg if '30px' in f['f']}
    return 'sum' if L['summary'] in big else 'cut' if L['cut'] in big else 'shape'


def ellipsis(pages, L):
    # «…» вне согласованных исключений: подпись внутри прямоугольника схемы раскроя (по центру, на странице раскроя),
    # повтор «kohde · tilaaja» в начале второй и следующих страниц; название формы длиннее двух строк (только старые
    # данные вне пределов) — «… ks. yhteenveto» во второй строке заголовка плитки, целиком оно в сводке
    out = []
    for k, pg in enumerate(pages):
        cut = sec(pg, L) == 'cut'
        for f in pg:
            if '…' not in f['s']:
                continue
            if cut and (f['al'] == 'center' or f['rot']):
                continue
            if k and '600 24px' in f['f'] and M + 78 <= f['y'] <= M + 78 + 40:
                continue
            if '600 24px' in f['f'] and f['s'].endswith('… ' + L['see']):
                continue
            out.append(f"стр. {k + 1}: {f['s'][:60]}")
    return out


def columns(pages, L, fn=norm):
    # сводка: текст каждой колонки (строки с одним левым краем по порядку сверху вниз) — ячейка в несколько строк целиком
    # (ячейка, перенесённая на следующую страницу, — продолжением той же колонки)
    xs = {}
    for k, pg in enumerate(pages):
        if sec(pg, L) == 'sum':
            for f in pg:
                xs.setdefault(round(f['x']), []).append((k, f['y'], f['s']))
    return [''.join(fn(t) for _, _, t in sorted(v)) for v in xs.values()]


def in_col(v, cols):
    return any(norm(v) in c for c in cols)


def flat(pages, kind=None, L=None):
    return ''.join(norm(f['s']) for k, pg in enumerate(pages) if kind is None or sec(pg, L) == kind for f in pg)


def body_text(pages, L):
    """Текст страниц без рамки (заголовок, дата и номер, «kohde · tilaaja», подвал) и без меток «… – jatkuu»:
    запись, перенесённая на следующую страницу, читается подряд.
    Возвращает весь текст подряд и, отдельно, каждую колонку (один левый край) по всем страницам: ячейка шапки или
    сводки, перенесённая на следующую страницу, — продолжением своей колонки, а не соседней ячейки."""
    out, xs = [], {}
    for k, pg in enumerate(pages):
        for f in pg:
            if f['y'] <= M + 70 or (k and '600 24px' in f['f'] and M + 78 <= f['y'] <= M + 118) or \
                    ('18px' in f['f'] and f['y'] > H - M - 100) or f['s'].endswith('– ' + L['cont']):
                continue
            out.append(norm(f['s']))
            xs.setdefault(round(f['x']), []).append((k, f['y'], norm(f['s'])))
    return [''.join(out)] + [''.join(t for _, _, t in sorted(v)) for v in xs.values()]


def geometry(pages, L):
    """Ничего не заходит на подвал и за поля; «Sivu X/N» верна на каждой странице (критерий 13)."""
    bad, n = [], len(pages)
    for k, pg in enumerate(pages):
        num = [f for f in pg if re.search(rf"{re.escape(L['page'])} (\d+)/(\d+)$", f['s'])]
        if len(num) != 1 or not num[0]['s'].endswith(f"{L['page']} {k + 1}/{n}"):
            bad.append(f'стр. {k + 1}: номер {[f["s"] for f in num]}')
        foot = [f for f in pg if '18px' in f['f'] and f['y'] > H - M - 100 and not f['rot']]
        ftop = min((f['y'] for f in foot), default=H - M) - 18
        for f in pg:
            if not all(math.isfinite(f[c]) for c in ('x', 'y', 'w')):
                bad.append(f"стр. {k + 1}: координаты не числа «{f['s'][:30]}»")
                continue
            if f['rot']:
                continue
            if f not in foot and f['y'] + 5 > ftop:
                bad.append(f"стр. {k + 1}: на подвале «{f['s'][:30]}» y={f['y']:.0f}")
            if f['x'] < M - 1 or f['x'] + f['w'] > W - M + 1:
                bad.append(f"стр. {k + 1}: за полем «{f['s'][:30]}» x={f['x']:.0f} w={f['w']:.0f}")
    return bad


def text_line(tx, start):
    return [l for l in tx.split('\n') if l.startswith(start)]


def orphan_heads(pages, L):
    """Заголовок группы сводки (bold 21px) и «Ei mukana leikkauskaavassa» (bold 24px) — не последняя строка страницы,
    за которой идёт страница того же раздела (Codex 7.1)."""
    bad = []
    for k, pg in enumerate(pages[:-1]):
        s = sec(pg, L)
        if s not in ('sum', 'cut') or sec(pages[k + 1], L) != s:
            continue
        body = [f for f in pg if not ('18px' in f['f'] and f['y'] > H - M - 100) and f['y'] > M + 200 and not f['rot']
                and f['al'] != 'center']
        last = max(body, key=lambda f: f['y']) if body else None
        if last and 'Condensed' in last['f'] and ('bold 21px' in last['f'] or ('bold 24px' in last['f'] and last['s'] == L['ex'])):
            bad.append(f"стр. {k + 1}: {last['s'][:40]}")
    return bad


async def nan(page):
    # NaN и бесконечность в координатах рисования (страницы, чертежи, схемы)
    return await page.evaluate("window.__nan.slice(0, 5)")


async def menu(page, act):
    # «⋯» → пункт меню (pdf, png, copy) или кнопка отправки в нижней полосе (sendPdf)
    if act == 'sendPdf':
        await page.click('#bShare')
    else:
        await page.click('#bLsMore')
        await page.click(f'#bsMenuB [data-act={act}]')
    await page.wait_for_timeout(1500)


async def panel(page):
    # нижняя панель: есть ли «Создать всё равно» (warnGo), «К заказу» (docFix) и текст
    return await page.evaluate("""(()=>{const b=document.querySelector('#bsMenu');const on=b&&!b.hidden;
      return {on, go: on&&!!b.querySelector('[data-act=warnGo]'), fix: on&&!!b.querySelector('[data-act=docFix]'),
        text: on?b.innerText:''}})()""")


async def pdf_layout(browser, url, check, xfail):
    # 1) пределы ввода, fi / en / ru (критерии 11, 13, 15)
    for lang in ('fi', 'en', 'ru'):
        L = LS[lang]
        raw = limit_order(lang)
        d = json.loads(raw)
        ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
        check(len(pages) >= 2 and not errors, f'пределы {lang}: лист заказа строится без ошибок', f'стр. {len(pages)}; {errors[:2]}')
        el = ellipsis(pages, L)
        check(not el, f'пределы {lang}: нигде нет обрезки «…» (кроме согласованных исключений)', '; '.join(el[:4]))
        g = geometry(pages, L)
        check(not g, f'пределы {lang}: ничего не заходит на подвал и за поля, «{L["page"]} X/N» верна', '; '.join(g[:4]))
        nn = await nan(page)
        check(not nn, f'пределы {lang}: координаты рисования (40 сторон, схемы) — числа, без NaN', nn)
        allt = flat(pages)
        h = d['order']['head']
        miss = [k for k in ('site', 'client', 'contact', 'phone', 'note') if norm(h[k]) not in allt]
        check(not miss, f'пределы {lang}: шапка и примечание заказа целиком', miss)
        # плитки форм: стороны, гибы от края, листы — как в тексте, целиком
        miss = []
        for start, key in ((f"   {L['sides']} ", 'sides'), (f"   {L['bends']}: ", 'bends'), (f"   {L['levyt']} ", 'levyt')):
            for l in text_line(tx, start):
                v = l[len(start):]
                if key == 'sides':
                    v = v.split(f" {L['mm']};")[0]
                if key == 'levyt':
                    v = v.split(': ', 1)[1]
                if norm(v) not in allt:
                    miss.append(f'{key}: {v[:40]}')
        check(not miss, f'пределы {lang}: в плитках стороны, гибы от края и листы целиком', miss[:3])
        cl = columns(pages, L)
        miss = [x['id'] for x in d['order']['items'] if not in_col(x['prof']['name'], cl) or not in_col(x['note'], cl) or
                not in_col(x['color'], cl) or not in_col(x['mat'] if x['mat'] != 'paint' else '', cl)] + \
            [g['name'] for g in d['order']['groups'] if not in_col(g['name'], cl)]
        check(not miss, f'пределы {lang}: в сводке название, цвет и примечание каждой позиции, группы — целиком', miss)
        # примечание — строкой «Huom.: …» под своей позицией (между её меткой и следующей)
        sp = [(k, f) for k, pg in enumerate(pages) if sec(pg, L) == 'sum' for f in pg]
        notes = [(k, f['y']) for k, f in sp if f['s'].startswith(L['note'] + ':')]
        check(len(notes) == len(d['order']['items']), f'пределы {lang}: примечание строкой «{L["note"]}: …» у каждой позиции',
              len(notes))
        # названия формы — не больше двух строк (шрифт заголовка плитки 600 24px)
        tt = [f for pg in pages for f in pg if '600 24px' in f['f'] and f['y'] > M + 78 + 60]
        check(len(tt) <= 2 * len({l.split('.')[0] for l in text_line(tx, L['shape'] + ' ')}) or not tt,
              f'пределы {lang}: названия формы не больше двух строк', len(tt))
        await ctx.close()

    # 2) простой заказ: 4 формы на странице, страниц не больше, чем в 2.1.5 (5), без «…» (критерий 14)
    L = LS['fi']
    ctx, page, pages, ms, tx, errors = await render(browser, url, normal_order())
    shp = [sum(1 for f in pg if 'bold 30px' in f['f'] and 'Condensed' in f['f'] and f['s'].isdigit()) for pg in pages]
    check(len(pages) <= 5 and shp[:2] == [4, 4] and not errors, 'простой заказ: 4 формы на странице, страниц не больше, чем в 2.1.5 (5)',
          f'стр. {len(pages)}, форм по страницам {shp}')
    g = geometry(pages, L)
    check(not g, 'простой заказ: ничего не заходит на подвал и за поля, «Sivu X/N» верна', '; '.join(g[:4]))
    nn = await nan(page)
    check(not nn, 'простой заказ: координаты рисования — числа, без NaN', nn)
    el = ellipsis(pages, L)
    check(not el, 'простой заказ: нет обрезки «…» (примечание в сводке)', '; '.join(el[:4]))
    # «*» в «Osat» у позиции с примечанием и пояснение звёздочки
    st = [f['s'] for pg in pages for f in pg if 'A1Y: 1 200 mm' in f['s'] or 'A1Y: 1200' in f['s']]
    exp_star = any('*' in s for s in st) and any(f['s'].startswith('*') for pg in pages for f in pg)
    check(exp_star, 'Osat: «*» у позиции с примечанием и пояснение звёздочки', st[:2])
    # колонка названий в сводке: автоматическое название у позиции без своего, «Profiili» у свободного профиля
    sm = flat(pages, 'sum', L)
    ok = all(norm(x) in sm for x in ('Kulmalista 50×50', 'U-saumalista', 'Vesipelti 1', 'Otsalauta', 'Profiili', 'Nimi'))
    check(ok, 'сводка: колонка «Nimi», названия у каждой позиции (своё, автоматическое, «Profiili»)')
    # текст: название у каждой позиции сводки, «*» у детали с примечанием
    lines = [l for l in tx.split('\n') if re.match(r'^(A1[VOYA]|B [12]|#\d+) — muoto', l)]
    ok = len(lines) == 9 and all(' · ' in l.split(':')[0] for l in lines) and any('*' in l for l in text_line(tx, '   Osat:'))
    check(ok, 'текст: название у каждой позиции сводки, «*» в «Osat»', lines[:2])
    await ctx.close()

    # 3) неполный раскрой на допустимых данных (критерии 8, 27; решение 47 — не блокирует документ): предупреждение в
    # шапке, перечень исключённых в PDF (сверх 5000 деталей, не помещается на лист), PDF создаётся без панели
    wide = {'key': '', 'name': 'Leveä', 'segs': [1300], 'bends': [], 'paint': 1, 'rot': 0}
    fill = [item(f'f{k}', 100, qty=999 if k < 5 else 1, g='gf', o=k + 1, prof={**wide, 'name': '', 'segs': [100]}) for k in range(6)]
    raw = order(fill + [item('v', 2400, qty=3, parts=2, g='ga', o=1, side='V'), item('w2', 2000, prof=wide),
                        item('w3', 1500, prof={**wide, 'name': 'Leveä 2'})],
                [grp('gf', 'Täyte', 'F', 'plain'), grp('ga', 'Ovet', 'A')])
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    check(len(pages) >= 3 and not errors, 'неполный раскрой: страницы листа заказа строятся', f'стр. {len(pages)}; {errors[:2]}')
    p1 = flat(pages[:1])
    ok = norm('Leikkauskaava on vajaa') in p1 and '≥' in p1
    check(ok, 'неполный раскрой: в шапке «≥» и строка предупреждения')
    allt = flat(pages)
    exl = [l for l in tx.split('== Ei mukana leikkauskaavassa ==')[1].split('\n\n')[0].strip().split('\n')]
    miss = [l[:40] for l in exl if norm(l) not in allt]
    ok = norm('Ei mukana leikkauskaavassa') in allt and not miss and len(exl) >= 3 and \
        all(any(w in l for l in exl) for w in ('yli rajan 5000', 'ei mahdu levylle'))
    check(ok, 'неполный раскрой: блок «Ei mukana leikkauskaavassa» в PDF — все позиции с причинами и частями', miss[:2] or exl[:4])
    heads = text_line(tx, 'Levy ')
    check(heads and all('hukka' in h for h in heads) and norm('hukka') not in p1,
          'неполный раскрой: отход у каждого листа, общий в шапке скрыт', len(heads))
    g = geometry(pages, L)
    check(not g and not await nan(page), 'неполный раскрой: ничего не заходит на подвал, координаты — числа',
          '; '.join(g[:3]) or await nan(page))
    n0 = len(DL[id(page)])
    await menu(page, 'pdf')
    pn = await panel(page)
    check(len(DL[id(page)]) == n0 + 1 and not pn['on'], 'неполный раскрой: PDF создаётся сразу, без панели (не блокируется)',
          pn['text'][:80])
    await ctx.close()

    # 4) раскрой без единого листа — перечень исключённых всё равно в PDF
    ctx, page, pages, ms, tx, errors = await render(browser, url, order([item('e1', 2000, prof=wide), item('e2', 5000, prof=wide)]))
    ok = norm('Ei mukana leikkauskaavassa') in flat(pages) and norm('ei mahdu levylle') in flat(pages)
    check(ok, 'нет ни одного листа: перечень исключённых в PDF')
    await ctx.close()

    # 5) названия формы: пять разных длинных названий одной формы — две строки и «+N muuta – ks. yhteenveto»
    sp = {'key': '', 'segs': [50, 50], 'bends': [{'a': 90, 'd': 1}], 'paint': 1, 'rot': 0}
    its = [item(f'm{k}', 1000 + k, prof={**sp, 'name': f'Nimi numero {k} joka on melko pitkä'}) for k in range(6)]
    ctx, page, pages, ms, tx, errors = await render(browser, url, order(its))
    tt = [f['s'] for f in pages[0] if '600 24px' in f['f'] and f['y'] > M + 400]
    ok = 1 <= len(tt) <= 2 and 'muuta' in tt[-1] and '…' not in ''.join(tt)
    check(ok, 'названия формы: не больше двух строк и «+N muuta – ks. yhteenveto»', tt)
    await ctx.close()

    # 6) заголовок группы не последняя строка страницы: 70 групп по 1–3 позиции
    gs = [grp(f'g{k}', f'Ryhmä {k}', 'G' + str(k % 10), 'plain') for k in range(70)]
    its = [item(f'i{k}-{j}', 1000, g=f'g{k}', o=j + 1) for k in range(70) for j in range(1 + k % 3)]
    ctx, page, pages, ms, tx, errors = await render(browser, url, order(its, gs))
    bad = orphan_heads(pages, L)
    check(not bad, 'сводка: заголовок группы не последняя строка страницы', bad[:3])
    g = geometry(pages, L)
    check(not g, '70 групп: ничего не заходит на подвал, номера страниц', '; '.join(g[:3]))
    await ctx.close()

    # 7) старые данные вне пределов (критерий 30, решение 47): тексты в тысячи знаков, сторона 5000 — документ не
    # создаётся: вместо страниц — причины, без зависания; данные не изменены
    B47 = 'решение 47: запрет документов при исправимых значениях ещё не сделан'
    long_ = 'Erittäin pitkä vanha huomautus ilman rajoja. ' * 120 + 'Q' * 3000
    its = [item('o1', 2000, prof={**sp, 'name': 'Nimi ' * 300, 'segs': [5000, 50]}, note=long_, color='V' * 600, g='gz', o=1),
           item('o2', 2400, note='lyhyt')]
    raw = order(its, [grp('gz', 'G' * 900, 'Z', 'plain')], {'note': long_, 'client': 'A' * 2000})
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    bad = await page.evaluate("(document.querySelector('#pages .docbad')||{}).innerText||''")
    xfail(bad and not pages and not errors, len(pages) > 0 and not bad,
          'старые данные вне пределов: страницы не строятся, вместо них — причины', B47, f'стр. {len(pages)}, {ms:.0f} мс')
    check(ms < 10000, 'старые данные вне пределов: без зависания (< 10 с)', f'{ms:.0f} мс')
    xfail('Z 1' in bad and len(bad) < 3000, not bad, 'старые данные: в причинах позиция, огромные значения — не целиком', B47,
          bad[:120])
    st0 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    for a in ('pdf', 'sendPdf', 'png', 'copy'):
        await menu(page, a)
        await page.keyboard.press('Escape')
    st1 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    o0, o1 = json.loads(raw)['order'], json.loads(st1)['order']
    check(st1 == st0 and o1['items'][0]['note'] == long_ and o1['groups'][0]['name'] == 'G' * 900 and
          [x['id'] for x in o1['items']] == ['o1', 'o2'] and o1['id'] == o0['id'],
          'старые данные: после попыток создать документ заказ не изменён (тексты, id)')
    await ctx.close()

    # 8) настоящий PDF заказа на пределах: открыть его дважды — тот же заказ (текст листа совпадает)
    ctx, page, pages, ms, tx, errors = await render(browser, url, limit_order('fi'))
    async with page.expect_download() as dl:
        await page.click('#bLsMore')
        await page.click('#bPdf')
        await page.wait_for_timeout(300)
        if await page.evaluate("!!document.querySelector('[data-act=warnGo]')"):
            await page.click('[data-act=warnGo]')
    f = os.path.join(tempfile.mkdtemp(), 'limit.pdf')
    await (await dl.value).save_as(f)
    got = []
    for _ in range(2):
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(700)
        got.append(await page.evaluate("orderText()"))
    check(got[0] == tx and got[1] == tx, 'PDF на пределах: открыт дважды — заказ тот же', os.path.getsize(f))
    await ctx.close()

    # 9) Codex 7.1: заголовок группы не последний на странице, когда первая позиция группы (с примечанием) переносится
    # целиком; две простые группы, в A — 35 (и 34) позиций, в B — одна с примечанием из 200 букв W
    B71 = 'Codex 7.1: заголовок группы остаётся последним перед позицией, переносимой целиком'
    a90 = {'key': '', 'name': '', 'segs': [50, 50], 'bends': [{'a': 90, 'd': 1}], 'paint': 1, 'rot': 0}
    for n in (35, 34):
        its = [item(f'a{k}', 100, prof=a90, g='gA', o=k + 1) for k in range(n)] + \
            [item('b1', 100, prof=a90, g='gB', o=1, note='W' * 200)]
        ctx, page, pages, ms, tx, errors = await render(browser, url, order(its, [grp('gA', 'Ryhmä A', 'A', 'plain'),
                                                                                  grp('gB', 'Ryhmä B', 'B', 'plain')]))
        hp = [k for k, pg in enumerate(pages) for f in pg if 'bold 21px' in f['f'] and f['s'].endswith('(B)')]
        rp = [k for k, pg in enumerate(pages) if sec(pg, L) == 'sum' for f in pg if f['s'] == 'B 1' and f['x'] < M + 20]
        ok = len(hp) == 1 and len(rp) == 1 and hp[0] == rp[0] and not orphan_heads(pages, L)
        name = f'{n} позиций в A: заголовок «Ryhmä B (B)» на одной странице с позицией «B 1»'
        xfail(ok, len(hp) == 1 and len(rp) == 1 and hp[0] < rp[0], name, B71, f'{hp} {rp}')
        await ctx.close()

    # 10) Codex 7.2: перенос не теряет «·» пользовательского текста (название и примечание)
    B72 = 'Codex 7.2: «  ·  » в пользовательском тексте принят за служебный разделитель'
    nm, nt = 'AAA  ·  BBBBBBBBBBBB', 'W' * 53 + '  ·  ' + 'TEST-CODE-2'
    ctx, page, pages, ms, tx, errors = await render(browser, url, order([item('t1', 1000, prof={**a90, 'name': nm}, note=nt)]))
    cl = columns(pages, L, nsp)
    ok = any(nsp(nm) in c for c in cl) and any(nsp(L['note'] + ': ' + nt) in c for c in cl) and \
        sum(c.count('-') for c in cl if 'TEST' in c) == 2
    known = any('AAABBBBBBBBBBBB' in c for c in cl) or any(('W' * 53 + 'TEST') in c for c in cl)
    xfail(ok, known, 'сводка PDF: «AAA  ·  BBBBBBBBBBBB» и «W×53  ·  TEST-CODE-2» — точка на месте, без лишних дефисов', B72,
          [c[:70] for c in cl if 'AAA' in c or 'TEST' in c])
    await ctx.close()

    # 11) решение 47: исправимые значения (дробное количество, длина 0, примечание 250) — предпросмотр не строится,
    # PDF, отправка, картинка и текст не создаются; «Создать всё равно» нет; заказ не меняется
    B47 = 'решение 47: запрет документов при исправимых значениях ещё не сделан'
    its = [item('d1', 2000, qty=2.5, g='ga', o=1, side='V'), item('d2', 0), item('d3', 1500, note='n' * 250), item('d4', 1200)]
    raw = order(its, [grp('ga', 'Ikkunat', 'A')])
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    bad = await page.evaluate("(document.querySelector('#pages .docbad')||{}).innerText||''")
    want = ('A1V (форма 1)', 'количество', '2.5', '#2 (форма 1)', 'длина', '#3 (форма 1)', 'примечание: 250', 'максимум 200')
    xfail(bad and not pages and all(w in bad for w in want), len(pages) > 0 and not bad,
          'запрет: предпросмотр не строится — позиция, номер формы, поле, значение, предел', B47, bad[:200] or f'стр. {len(pages)}')
    st0 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    for a in ('pdf', 'sendPdf', 'png', 'copy'):
        n0 = len(DL[id(page)])
        await page.evaluate("window.__ftReset();window.__clip=[]")
        await menu(page, a)
        pn = await panel(page)
        made = len(DL[id(page)]) > n0 or await page.evaluate("window.__ft.length>0||window.__clip.length>0")
        xfail(pn['fix'] and not pn['go'] and not made and 'A1V (форма 1)' in pn['text'], pn['go'] or made,
              f'запрет «{a}»: панель с причинами и «К заказу», без «Создать всё равно», файл и текст не созданы', B47,
              pn['text'][:80])
        await page.keyboard.press('Escape')
        await page.wait_for_timeout(200)
    st1 = await page.evaluate("k=>localStorage.getItem(k)", KEY)
    check(st1 == st0 and json.loads(st1)['order']['items'][0]['qty'] == 2.5,
          'запрет: заказ не изменён (дробное количество не исправлено молча)')
    await page.evaluate("location.hash='sheet'")
    await page.wait_for_timeout(300)
    fx = await page.evaluate("(()=>{const b=document.querySelector('#pages [data-act=docFix]');if(b)b.click();return !!b})()")
    await page.wait_for_timeout(300)
    hs = await page.evaluate("location.hash")
    xfail(fx and hs == '#order', not fx, 'запрет: «К заказу» в предпросмотре открывает вкладку «Заказ»', B47, hs)
    check(not errors, 'запрет: без ошибок в консоли', errors[:2])
    await ctx.close()

    # 12) исправление без перезагрузки: 2,5 шт → «+» (3) → лист строится, PDF создаётся
    raw = order([item('r1', 2000, qty=2.5, g='ga', o=1, side='V'), item('r2', 1200)], [grp('ga', 'Ikkunat', 'A')])
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    xfail(not pages, len(pages) > 0, 'исправление: до исправления страницы не строятся', B47)
    await page.evaluate("location.hash='order'")
    await page.wait_for_timeout(300)
    await page.evaluate("""([n,d])=>{const b=document.createElement('button');b.dataset.act=n;
      for(const k in d)b.dataset[k]=d[k];document.querySelector('main').append(b);b.click();b.remove()}""",
                        ['qStep', {'i': '0', 'd': '1'}])
    await page.wait_for_timeout(300)
    await page.evaluate("location.hash='sheet'")
    n = 0
    for _ in range(300):
        await page.wait_for_timeout(100)
        n = await page.evaluate("document.querySelectorAll('#pages img').length")
        if n:
            break
    left = await page.evaluate("!!document.querySelector('#pages .docbad')")
    n0 = len(DL[id(page)])
    await menu(page, 'pdf')
    pn = await panel(page)
    o = json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))['order']
    check(n > 0 and not left and len(DL[id(page)]) == n0 + 1 and not pn['on'] and o['items'][0]['qty'] == 3 and
          o['items'][0]['id'] == 'r1' and o['id'] == 'o1',
          'исправление: после «+» (3 шт) лист строится и PDF создаётся без перезагрузки, id сохранены', f'стр. {n}, {pn["text"][:60]}')
    await ctx.close()

    # 13) служебные значения (человек не исправит сам) — прежнее предупреждение решения 44: страницы строятся,
    # PDF — после «Создать всё равно»
    ctx, page, pages, ms, tx, errors = await render(browser, url, order([item('s1', 1000, zz=1), item('s2', 1200)]))
    n0 = len(DL[id(page)])
    await menu(page, 'pdf')
    pn = await panel(page)
    if pn['go']:
        await page.click('#bsMenuB [data-act=warnGo]')
        await page.wait_for_timeout(2500)
    check(len(pages) > 0 and pn['go'] and not pn['fix'] and len(DL[id(page)]) == n0 + 1,
          'служебное поле: лист строится, PDF — после предупреждения «Создать всё равно»', f'стр. {len(pages)}, {pn}')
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
            await pdf_layout(browser, url, st.check, st.xfail)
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
