#!/usr/bin/env python3
"""Смоук-тест: компоновка листа заказа (PDF) — этап 1.1, шаг 5, будущая 2.1.6; решение 46, блок 2 (вариант Б).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_pdf.py

Страницы листа рисуются на холсте; тест перехватывает fillText (строка, место, шрифт, страница) и проверяет, что
видит человек на распечатке: производственные данные целиком, без «…» (кроме согласованных исключений решения 46:
подписи внутри прямоугольников схемы раскроя, повтор «kohde · tilaaja» на вторых страницах, «+N» в «Osat»), ничего не
заходит на подвал и за поля, «Sivu X/N», 4 формы на странице простого заказа, названия формы не больше двух строк,
сводка с колонкой названий и примечанием «Huom.: …» строкой под позицией, заголовок группы не последний на странице,
продолжение длинной записи с меткой и формой, предупреждение о неполном раскрое в шапке, перечень исключённых в PDF.
Рисунок проверяется отдельно — страницы настоящих PDF переводятся в картинки и просматриваются (критерий 29).
Все данные вымышленные.
"""
import asyncio, json, os, re, sys, tempfile, time

from smoke_safety import KEY, T0, data, item

W, H, M = 1240, 1754, 70
# перехват fillText на холстах страниц A4 (1240 × 1754): строка, левый край, базовая линия, ширина, шрифт, поворот
HOOK = """(()=>{const P=CanvasRenderingContext2D.prototype,ft=P.fillText;let cv=new Map();window.__ft=[];
window.__ftReset=()=>{cv=new Map();window.__ft=[]};
P.fillText=function(s,x,y,mx){const c=this.canvas;if(c&&c.width===1240&&c.height===1754){let k=cv.get(c);
 if(k===undefined){k=cv.size;cv.set(c,k)}const t=this.getTransform(),w=this.measureText(String(s)).width,
 X=t.a*x+t.c*y+t.e,Y=t.b*x+t.d*y+t.f,al=this.textAlign;
 window.__ft.push({p:k,s:String(s),x:al==='center'?X-w/2:al==='right'?X-w:X,y:Y,w,f:this.font,al,rot:t.b!==0||t.c!==0})}
 return ft.call(this,s,x,y,mx)}})()"""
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


async def render(browser, url, raw):
    """Лист заказа во вкладке «Лист заказа»: строки по страницам (последний полный проход отрисовки), время, текст."""
    ctx = await browser.new_context(viewport={'width': 1280, 'height': 900})
    await ctx.add_init_script(HOOK)
    page = await ctx.new_page()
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
        if n:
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


def columns(pages, L):
    # сводка: текст каждой колонки (строки с одним левым краем по порядку сверху вниз) — ячейка в несколько строк целиком
    # (ячейка, перенесённая на следующую страницу, — продолжением той же колонки)
    xs = {}
    for k, pg in enumerate(pages):
        if sec(pg, L) == 'sum':
            for f in pg:
                xs.setdefault(round(f['x']), []).append((k, f['y'], f['s']))
    return [''.join(norm(t) for _, _, t in sorted(v)) for v in xs.values()]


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
            if f['rot']:
                continue
            if f not in foot and f['y'] + 5 > ftop:
                bad.append(f"стр. {k + 1}: на подвале «{f['s'][:30]}» y={f['y']:.0f}")
            if f['x'] < M - 1 or f['x'] + f['w'] > W - M + 1:
                bad.append(f"стр. {k + 1}: за полем «{f['s'][:30]}» x={f['x']:.0f} w={f['w']:.0f}")
    return bad


def text_line(tx, start):
    return [l for l in tx.split('\n') if l.startswith(start)]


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

    # 3) неполный раскрой: предупреждение в шапке, перечень исключённых в PDF, дробное в колонке «kpl» (критерии 8, 27)
    wide = {'key': '', 'name': 'Leveä', 'segs': [1300], 'bends': [], 'paint': 1, 'rot': 0}
    fill = [item(f'f{k}', 100, qty=999 if k < 5 else 1, g='gf', o=k + 1, prof={**wide, 'name': '', 'segs': [100]}) for k in range(6)]
    raw = order(fill + [item('v', 2400, qty=2.5, parts=2, g='ga', o=1, side='V'), item('q', 1000, qty=0.4),
                        item('w2', 2000, prof=wide), item('w3', '', prof=wide)],
                [grp('gf', 'Täyte', 'F', 'plain'), grp('ga', 'Ovet', 'A')])
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    p1 = flat(pages[:1])
    ok = norm('Leikkauskaava on vajaa') in p1 and '≥' in p1
    check(ok, 'неполный раскрой: в шапке «≥» и строка предупреждения')
    allt = flat(pages)
    exl = [l for l in tx.split('== Ei mukana leikkauskaavassa ==')[1].split('\n\n')[0].strip().split('\n')]
    miss = [l[:40] for l in exl if norm(l) not in allt]
    ok = norm('Ei mukana leikkauskaavassa') in allt and not miss and len(exl) == 4
    check(ok, 'неполный раскрой: блок «Ei mukana leikkauskaavassa» в PDF — все позиции с причинами и частями', miss[:2])
    ok = in_col('2,5 (pyör. 3)', columns(pages, L))
    check(ok, 'сводка PDF: дробное «2,5» с пометкой округления')
    heads = text_line(tx, 'Levy ')
    check(heads and all('hukka' in h for h in heads) and norm('hukka') not in p1,
          'неполный раскрой: отход у каждого листа, общий в шапке скрыт', len(heads))
    await ctx.close()

    # 4) раскрой без единого листа — перечень исключённых всё равно в PDF
    ctx, page, pages, ms, tx, errors = await render(browser, url, order([item('e1', '', prof=wide), item('e2', 5000, prof=wide)]))
    ok = norm('Ei mukana leikkauskaavassa') in flat(pages) and norm('pituus puuttuu') in flat(pages)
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
    bad = []
    for k, pg in enumerate(pages):
        if sec(pg, L) != 'sum':
            continue
        body = [f for f in pg if not ('18px' in f['f'] and f['y'] > H - M - 100) and f['y'] > M + 200]
        last = max(body, key=lambda f: f['y']) if body else None
        if last and 'bold 21px' in last['f'] and 'Condensed' in last['f'] and k + 1 < len(pages) and sec(pages[k + 1], L) == 'sum':
            bad.append(f"стр. {k + 1}: {last['s']}")
    check(not bad, 'сводка: заголовок группы не последняя строка страницы', bad[:3])
    g = geometry(pages, L)
    check(not g, '70 групп: ничего не заходит на подвал, номера страниц', '; '.join(g[:3]))
    await ctx.close()

    # 7) старые данные вне пределов (критерий 30): тексты в тысячи знаков, сторона 5000 — без зависания и обрезки,
    # запись длиннее страницы продолжается с повтором метки и формы
    long_ = 'Erittäin pitkä vanha huomautus ilman rajoja. ' * 120 + 'Q' * 3000
    its = [item('o1', 2000, prof={**sp, 'name': 'Nimi ' * 300, 'segs': [5000, 50]}, note=long_, color='V' * 600, g='gz', o=1),
           item('o2', 2400, note='lyhyt')]
    raw = order(its, [grp('gz', 'G' * 900, 'Z', 'plain')], {'note': long_, 'client': 'A' * 2000})
    ctx, page, pages, ms, tx, errors = await render(browser, url, raw)
    check(len(pages) >= 2 and not errors, 'старые данные вне пределов: лист строится без ошибок', f'стр. {len(pages)}, {ms:.0f} мс')
    check(ms < 10000, 'старые данные вне пределов: раскладка без зависания (< 10 с)', f'{ms:.0f} мс')
    bt = body_text(pages, L)
    el = ellipsis(pages, L)
    ok = not el and all(in_col(v, bt) for v in (long_, 'A' * 2000, 'V' * 600, 'G' * 900)) and \
        in_col('Nimi ' * 300, columns(pages, L))
    check(ok, 'старые данные вне пределов: тексты целиком, без «…»', '; '.join(el[:2]))
    cont = [f['s'] for pg in pages for f in pg if 'jatkuu' in f['s']]
    ok = any(s.startswith('Z 1 (muoto 1)') for s in cont)
    check(ok, 'запись длиннее страницы: продолжение с меткой и формой «Z 1 (muoto 1) – jatkuu»', cont[:3])
    g = geometry(pages, L)
    check(not g, 'старые данные вне пределов: ничего не заходит на подвал и за поля', '; '.join(g[:3]))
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
