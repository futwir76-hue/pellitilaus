#!/usr/bin/env python3
"""Смоук-тест: числа на экране и в документах — те же, что в расчёте (будущая 2.1.6; решения 48 и 53).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_num.py

Три расхождения, найденные аудитом шага 5 (были и в 2.1.5): A — длина 416,6 печаталась «417», а считалась дробной;
B — толщина 0,45 печаталась «0,5»; C — стороны 416,66 печатались «416,7», а гибы — «833,3». С решения 53 мм и градусы
целые: те же дробные данные округляются при вводе и открытии (416,6 → 417), и 417 — уже и в расчёте, и в документах
(шесть деталей по 417 в полосу 2500 не помещаются — в ней пять). Толщина остаётся дробной.
Проверяется отдельно: сохранённые данные, расчёт, фактически выводимый текст (перехват fillText на страницах A4 и
текста чертежей SVG), все способы вывода (предпросмотр, PDF, отправка, PNG, текст), данные после «Открыть из PDF»,
настоящая 2.1.5 (тег v2.1.5) и «Старый вид» 1.19.1. Ожидаемые строки заданы вручную, а не функциями приложения.
Все данные вымышленные.
"""
import asyncio, json, math, os, re, sys, tempfile

from smoke_pdf import DL, HOOK, LS, ellipsis, geometry, grp, limit_order, menu, nan, order, prof, render, sec
from smoke_safety import KEY, data, item
from smoke_tpl import ROOT, build215

# текст чертежей: лист рисует их картинками из строки SVG — перехват присваивания src
SVGHOOK = """(()=>{window.__svg=[];const d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
Object.defineProperty(HTMLImageElement.prototype,'src',{...d,set(v){const m=/^data:image\\/svg\\+xml[^,]*,(.*)$/s.exec(v);
 if(m)window.__svg.push([...decodeURIComponent(m[1]).matchAll(/<text[^>]*>([^<]*)</g)].map(x=>x[1]));d.set.call(this,v)}})})()"""
SHARE = """(()=>{window.__share=[];navigator.canShare=()=>true;
navigator.share=async d=>{const b=new Uint8Array(await d.files[0].arrayBuffer());let s='';
 for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));window.__share.push(btoa(s))}})()"""
P220 = dict(segs=[30, 150, 30, 10], bends=[90, 90, 90])
C3 = dict(segs=[416.66, 416.66, 416.66], bends=[90, 90])
L_STRIP = {'fi': 'kaista', 'en': 'strip', 'ru': 'полоса'}
MIX = [item('m1', 416.6, qty=6, prof=prof(**P220), g='ga', o=1, side='V'), item('m2', 2500, prof=prof(**C3), t=0.45),
       item('m3', 416.6, prof=prof([2800.5], [])), item('m4', 3400.5, qty=2, prof=prof([50, 100], [90]), g='ga', o=1, side='O'),
       item('m5', 2000, prof=prof([100, 100], [92.5]), mat='galv', color=''), item('m6', 1999.95, qty=4, prof=prof([50, 50], [90]))]
ZERO = re.compile(r'\d[.,]\d*0(?!\d)')  # лишний конечный ноль


def up(v):
    # обычное математическое округление: 106,5 → 107
    return math.floor(float(str(v).replace(',', '.')) + 0.5)


def whole(it):
    # позиция после округления мм и градусов; остальное — как было
    p = it['prof']
    return {**it, 'len': up(it['len']), 'prof': {**p, 'segs': [up(x) for x in p['segs']], 'bends': [{**b, 'a': up(b['a'])} for b in p['bends']]}}


def ns(s):
    return re.sub(r'\s', '', str(s))


def loc(s, lang):
    return s.replace(',', '.') if lang == 'en' else s


def strings(pages):
    return [ns(f['s']) for pg in pages for f in pg]


def dims(pages, L):
    # подписи деталей в прямоугольниках схемы раскроя: (x, y, «длина×развёртка»)
    out = []
    for k, pg in enumerate(pages):
        if sec(pg, L) != 'cut':
            continue
        for f in pg:
            m = re.search(r'([\d.,]+…?)×([\d.,]*…?)$', ns(f['s']))
            if m and (f['al'] == 'center' or f['rot']):
                out.append((k, f['x'], f['y'], m.group(1), m.group(2)))
    return out



def sect(tx, title):
    return tx.split(f'== {title} ==')[1].split('\n\n')[0] if f'== {title} ==' in tx else ''


async def num_docs(browser, url, check, xfail):
    # до исправления проверки ошибок A, B, C были XFAIL (коммит с проверками)
    errors = []
    tmp = tempfile.mkdtemp()

    async def page_with(raw, w=390, h=844, u=None, share=False):
        ctx = await browser.new_context(viewport={'width': w, 'height': h}, locale='ru-RU', is_mobile=w < 600,
                                        has_touch=w < 600, accept_downloads=True)
        await ctx.add_init_script(HOOK)
        await ctx.add_init_script(SVGHOOK)
        if share:
            await ctx.add_init_script(SHARE)
        page = await ctx.new_page()
        DL[id(page)] = []
        page.on('download', lambda d: DL[id(page)].append(d))
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(u or url)
        await page.wait_for_timeout(500)
        await page.evaluate("([k,r])=>localStorage.setItem(k,r)", [KEY, raw])
        await page.reload()
        await page.wait_for_timeout(700)
        return ctx, page

    async def tap(page, sel):
        await page.evaluate("s=>{const e=document.querySelector(s);if(e)e.click()}", sel)
        await page.wait_for_timeout(150)

    async def act(page, name, ds=None):
        await page.evaluate("""([n,d])=>{const b=document.createElement('button');b.dataset.act=n;
          for(const k in d)b.dataset[k]=d[k];document.querySelector('main').append(b);b.click();b.remove()}""", [name, ds or {}])
        await page.wait_for_timeout(150)

    async def typing(page, sel, v):
        await page.focus(sel)
        await page.fill(sel, v)
        await page.evaluate("s=>{const e=document.querySelector(s);e.dispatchEvent(new Event('change',{bubbles:true}));e.blur()}", sel)
        await page.wait_for_timeout(150)

    async def stored(page):
        return json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))

    async def rows(page):
        # вкладка «Заказ» с раскрытой первой позицией: текст строк
        await page.evaluate("location.hash='order'")
        await page.wait_for_timeout(300)
        out = []
        for i in range(len((await stored(page))['order']['items'])):
            await tap(page, f"#rows [data-act=oRow][data-i='{i}']")
            out.append(ns(await page.evaluate("i=>document.querySelector(`#rows [data-act=oRow][data-i='${i}']`).closest('.orow').innerText", i)))
        return out

    async def save_pdf(page, name):
        n0 = len(DL[id(page)])
        await menu(page, 'pdf')
        for _ in range(100):
            if len(DL[id(page)]) > n0:
                break
            await page.wait_for_timeout(100)
        f = os.path.join(tmp, name)
        await DL[id(page)][-1].save_as(f)
        return f

    async def reopen(page, f):
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(900)
        return (await stored(page))['order']

    # ---------- A. длина 416,6 через настоящее поле ----------
    async def part1():
        ctx, page = await page_with(data([], prof=prof(P220['segs'], P220['bends'])))
        await tap(page, '#bToOrder')
        await typing(page, '#ilen', '416,6')
        await typing(page, '#iqty', '6')
        bar = ns(await page.evaluate("document.querySelector('#barSum').textContent"))
        check('417мм×6' in bar, 'A: введено 416,6 — нижняя полоса редактора 417 мм × 6', bar)
        await tap(page, '#bAdd')
        o = (await stored(page))['order']['items']
        check(len(o) == 1 and o[0]['len'] == 417 and o[0]['qty'] == 6, 'A: в заказе сохранено 417 мм × 6', o)
        r = await rows(page)
        check('417мм' in r[0] and '416' not in r[0], 'A: строка вкладки «Заказ» — 417 мм', r)
        await ctx.close()
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            raw = order([item('a', 416.6, prof=prof(**P220), qty=6)], lang=lang)
            ctx, page, pages, ms, tx, er = await render(browser, url, raw)
            d = dims(pages, L)
            check(len(d) == 6 and all(x[3:] == ('417', '220') for x in d), f'A {lang}: на схеме раскроя шесть подписей 417×220', [x[3:] for x in d])
            st = [l for l in tx.split('\n') if l.strip().startswith(L_STRIP[lang])]
            n = [l.count(' 417') for l in st]
            check(sum(n) == 6 and max(n) == 5 and '416' not in tx, f'A {lang}: в полосе 2500 пять деталей по 417 (2085), шестая — в другой', st)
            ss = strings(pages)
            check('417' in ss and any(x.startswith('#1:417' + L['mm']) for x in ss) and '416' not in ''.join(ss),
               f'A {lang}: сводка и плитка формы — 417', [x for x in ss if '417' in x or '416' in x][:8])
            check(not er and not geometry(pages, L) and not ellipsis(pages, L), f'A {lang}: лист без ошибок, поля и подвал целы', er)
            await ctx.close()

        # невлезающая деталь: перечень исключённых
        ctx, page, pages, ms, tx, er = await render(browser, url, order([item('w', 416.6, prof=prof([2800], []))]))
        ex = ns(sect(tx, LS['fi']['ex']))
        check('2800×417mm' in ex, 'A: перечень исключённых в тексте — 2800 × 417 мм', ex)
        check('2800×417mm' in ''.join(strings(pages)), 'A: перечень исключённых в PDF — 2800 × 417 мм')
        await ctx.close()

    # ---------- B. толщина 0,45 и 0,5 ----------
    async def part2():
        its = [item('p', 1000, t=0.45), item('q', 1000, t=0.5)]
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            a, b, mm = loc('0,45', lang), loc('0,5', lang), L['mm']
            ctx, page, pages, ms, tx, er = await render(browser, url, order(its, lang=lang))
            t = [ns(l) for l in tx.split('\n')]
            hd = [l for l in t if l.startswith(L['sheet'] + '1/') or l.startswith(L['sheet'] + '2/')]
            fr = [l for l in t if re.match(re.escape(L['shape']) + r'\d\.', l)]
            su = [l for l in t if re.match(r'#\d—' + L['shape'].lower(), l)]
            ok = [len(x) == 2 and f'{a}{mm}' in x[0] and f'{b}{mm}' in x[1] for x in (hd, fr, su)]
            check(all(ok), f'B {lang}: в тексте формы, сводка и листы — {a} и {b}', [hd, fr, su])
            ss = [strings([pg]) for pg in pages]
            al = [x for p in ss for x in p]
            cut = [x for x in al if x.startswith(L['sheet'] + '1/') or x.startswith(L['sheet'] + '2/')]
            sm = [x for pg in pages if sec(pg, L) == 'sum' for x in strings([pg])]
            tl = [x for x in al if any(w in x for w in ('Paksuus', 'Thickness', 'Толщина'))]
            check(len(cut) == 2 and f'·{a}{mm}·' in cut[0] and f'·{b}{mm}·' in cut[1] and a in sm and b in sm and len(tl) == 2 and
               tl[0].endswith(a + mm) and tl[1].endswith(b + mm), f'B {lang}: на страницах плитки, сводка и листы — {a} и {b}', [cut, tl])
            if lang == 'fi':
                r = await rows(page)
                check('0,45мм' in r[0] and '0,5мм' in r[1], 'B: вкладка «Заказ» — 0,45 и 0,5 мм', r)
            await ctx.close()
        # правило толщины: без лишних нулей, без округления
        T = [(0.5, '0,5'), (0.6, '0,6'), (0.7, '0,7'), (1, '1'), (1.2, '1,2'), (0.45, '0,45'), (0.55, '0,55'), (0.75, '0,75'),
             (0.4567, '0,4567')]
        ctx, page, pages, ms, tx, er = await render(browser, url, order([item(f't{k}', 1000, t=v) for k, (v, _) in enumerate(T)]))
        got = [ns(l).split(',RAL9002,')[1].split('mm')[0] for l in tx.split('\n') if re.match(r'#\d — muoto', l)]
        check(got == [w for _, w in T], 'B: толщины 0,5 · 0,6 · 0,7 · 1 · 1,2 · 0,45 · 0,55 · 0,75 · 0,4567 — как сохранены', got)
        op = [ns(x) for x in await page.evaluate("[...document.querySelector('#ithk').options].map(o=>o.textContent)")]
        check(op == ['0,5мм', '0,6мм', '0,7мм', '1мм', '1,2мм', '1,5мм', '2мм', '3мм'], 'B: список толщин в редакторе — те же 8 значений, «1 мм», «2 мм»', op)
        await ctx.close()

    # ---------- C. стороны 416,66 × 3 → 417 × 3 ----------
    async def part3():
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            ctx, page, pages, ms, tx, er = await render(browser, url, order([item('c', 2500, prof=prof(**C3))], lang=lang))
            w = ['417/417/417', '1,251' if lang == 'en' else '1251', '834']
            t, al = ns(tx), ''.join(strings(pages))
            check(all(w[0] in x and w[1] + L['mm'] in x and '417↑' in x.replace('↓', '↑') and
                   w[2] + '↑' in x.replace('↓', '↑') for x in (t, al)),
               f'C {lang}: стороны {w[0]}, развёртка {w[1]}, гибы 417 и 834 — в тексте и на страницах', t[60:330])
            await ctx.close()
        ctx, page = await page_with(data([item('c', 2500, prof={**prof(**C3), 'dims': [{'a': 0, 'b': 1, 'ax': 'd'}]})],
                                         prof=prof(**C3)), 1280, 900)
        e = await page.evaluate("""({chain:document.querySelector('#chain').innerText,blank:document.querySelector('#rBlank').textContent,
          marks:document.querySelector('#rMarks').textContent,fig:[...document.querySelectorAll('#fig text')].map(x=>x.textContent)})""")
        check(ns(e['chain']).count('417') == 3 and ns(e['blank']) == '1251' and '417' in e['marks'] and '834' in e['marks'] and
           e['fig'].count('417') == 3, 'C: редактор — цепочка, развёртка, гибы и чертёж', e)
        await page.evaluate("window.__svg=[]")
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(2500)
        sv = await page.evaluate("window.__svg")
        check(sv and sv[-1].count('417') == 4, 'C: чертёж на листе заказа — три стороны и габарит по 417', sv)
        r = await rows(page)
        check('417/417/417' in r[0] and '1251' in r[0], 'C: вкладка «Заказ» — стороны и развёртка', r)
        await ctx.close()

    # ---------- обычные целые: без десятичных знаков и лишних нулей ----------
    async def part4():
        ctx, page, pages, ms, tx, er = await render(browser, url, order([
            item('i1', 2500, prof=prof([50, 160, 20], [90, 135]), qty=3), item('i2', 3400, prof=prof(**P220), t=1, qty=2)]))
        body = [ns(l) for l in tx.split('\n') if not l.startswith(('Yhteensä', 'Tilauslista')) and 'aihio' in l.lower() or 'pituus' in l or
                l.strip().startswith(('Mitat', 'Taivutukset', 'Osat', 'kaista'))]
        body = [re.sub('RAL9002,(0,5mm)?', '', l) for l in body]
        bad = [l for l in body if ZERO.search(l) or re.search(r'\d,\d', l)]
        check(len(body) >= 10 and not bad, 'целые размеры и толщина 1 мм: без «,0» и дробей', bad[:3])
        check('2 × 1800' in tx and 'limitys 200 mm' in tx, 'целые: части 3400 → 2 × 1800, нахлёст 200 — как раньше')
        await ctx.close()

    # ---------- размеры листа и нахлёст: старые дробные — целые ----------
    async def part5():
        raw = json.loads(order([item('s', 3400.5, prof=prof(**P220))], lang='ru'))
        raw['sheet'] = {'w': 1250.5, 'l': 2500.25, 'ov': 100.5}
        ctx, page, pages, ms, tx, er = await render(browser, url, json.dumps(raw))
        al = ns(tx) + ''.join(strings(pages))
        sh = json.loads(await page.evaluate("k=>localStorage.getItem(k)", KEY))['sheet']
        check('1251×2500' in al and '1250' not in al and 'нахлёст101' in al and '3401' in al and '3400' not in al and
              [sh[k] for k in ('w', 'l', 'ov')] == [1251, 2500, 101],
           'лист 1250,5×2500,25 → 1251×2500, нахлёст 100,5 → 101: в данных, тексте и на страницах', re.findall(r'1250.{0,10}|нахл.{0,12}', al)[:4])
        await ctx.close()

    # ---------- старые дробные размеры: округление, правка другого поля, перезагрузка, PDF туда и обратно ----------
    async def part6():
        old = [item('o1', 416.6, t=0.45, prof=prof([416.66, '50.25', 33.333], [92.55, '87,5'], name='Vanha'), note='n'),
               item('o2', 1234.567, prof=prof([10.125, 20.1, 29.5], [90.05, 165]))]
        ctx, page = await page_with(data(old, prof=prof([50, 50], [90])))
        await act(page, 'edit', {'i': '0'})
        await tap(page, '#bToOrder')
        await page.evaluate("document.querySelector('#iMore').open=true")
        await typing(page, '#inote', 'muutettu')
        await tap(page, '#bAdd')
        await page.reload()
        await page.wait_for_timeout(700)
        x = (await stored(page))['order']['items']
        w = [whole(o) for o in old]
        w[0]['note'] = 'muutettu'
        x[0].pop('updatedAt', None)  # правка ставит дату изменения
        check(x == w, 'старые дробные: мм и градусы целые, остальное (толщина, id, даты, материал, виды) прежнее', x)
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(2500)
        f = await save_pdf(page, 'old.pdf')
        tx0 = await page.evaluate("orderText()")
        check(all(w in ns(tx0) for w in ('417/50/33', '93°/88°', '1235mm', '10/20/30', '90°/165°', '0,45mm')),
              'старые дробные: в тексте — те же целые', tx0[:700])
        await ctx.close()
        ctx, page = await page_with(data([]))
        o = await reopen(page, f)
        o['items'][0].pop('updatedAt', None)
        check(o['items'] == w, 'старые дробные: после «Открыть из PDF» — те же целые', o['items'])
        check(await page.evaluate("orderText()") == tx0, 'старые дробные: текст после «Открыть из PDF» тот же')
        await ctx.close()

    # ---------- габарит подгоняет сторону (автоматически рассчитанная — целая) ----------
    async def part7():
        ctx, page = await page_with(data([], prof={**prof([50, 50, 40], [135, 90]), 'dims': [{'a': 0, 'b': 2, 'ax': 'h'}]}), 1280, 900)
        await tap(page, '.seg3 [data-p=dims]')
        await typing(page, '#dims input[data-dv="0"]', '100')
        p1 = (await stored(page))['prof']
        await typing(page, '#dims input[data-dv="0"]', await page.evaluate("document.querySelector('#dims input[data-dv]').value"))
        p2 = (await stored(page))['prof']
        check(p1 == p2 and p1['segs'] == [50, 71, 40],
              'габарит 100: сторона подогнана до целого мм (70,7 → 71), повторный ввод показанного числа её не меняет', [p1, p2])
        sh = str(p1['segs'][1])
        check(sh in ns(await page.evaluate("document.querySelector('#chain').innerText")), f'габарит: подогнанная сторона показана как сохранена ({sh})')
        await ctx.close()

    # ---------- смешанный заказ и все способы вывода ----------
    async def part8():
        raw = order(MIX, [grp('ga', 'Ikkunat', 'A')])
        ctx, page = await page_with(raw, 1280, 900, share=True)
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(3000)

        async def drawn():
            ft = await page.evaluate("window.__ft")
            last = {}
            for f in ft:
                last.setdefault(f['p'], []).append(f['s'])
            await page.evaluate("window.__ftReset()")
            return [last[k] for k in sorted(last)]

        want = ('417×220', '0,45', '2801×417', '417/417/417', '1251', '834', '2000', '93°')
        pv = await drawn()
        miss = [w for w in want if w not in ns(''.join(s + '\n' for p in pv for s in p))]
        check(not miss, 'смешанный: предпросмотр — мм и градусы целые, толщина 0,45', miss)
        f = await save_pdf(page, 'mix.pdf')
        pd = await drawn()
        check(pd == pv, 'смешанный: страницы скачанного PDF — те же строки, что в предпросмотре', [len(pd), len(pv)])
        await menu(page, 'png')
        check(await drawn() == pv, 'смешанный: PNG — те же строки')
        await page.evaluate("window.__share=[]")
        await menu(page, 'sendPdf')
        await page.wait_for_timeout(1500)
        sd = await drawn()
        n = await page.evaluate("window.__share.length")
        check(sd == pv and n == 1, 'смешанный: отправленный PDF — те же строки', [len(sd), n])
        await page.evaluate("window.__clip=[]")
        await menu(page, 'copy')
        cp = await page.evaluate("window.__clip")
        miss = [w for w in ('417', '0,45', '2801×417', '1251', '834', '2000', '93°', '3401', '2×1801') if not cp or w not in ns(cp[0])]
        check(not miss, 'смешанный: скопированный текст — те же целые', miss)
        b0 = {**json.loads(raw)['order'], 'items': [whole(x) for x in MIX]}
        o = await reopen(page, f)
        check(o['items'] == b0['items'] and o['id'] == b0['id'], 'смешанный: «Открыть из PDF» — позиции те же')
        await ctx.close()

        # настоящая 2.1.5 и «Старый вид»
        b215 = build215()
        check(b215 is not None, 'числа: собранная 2.1.5 (archive/2.1.5.html или тег v2.1.5)', '' if b215 else 'нет — git fetch --tags')
        if b215:
            ctx, page = await page_with(data([]), 1280, 900, u='file://' + b215)
            ver = await page.evaluate("document.querySelector('#ver').textContent")
            o = await reopen(page, f)
            check(ver == '2.1.5' and o['items'] == b0['items'], 'новый PDF открывается в настоящей 2.1.5, данные те же', ver)
            await ctx.close()
            ctx, page = await page_with(raw, 1280, 900, u='file://' + b215)
            await page.evaluate("location.hash='sheet'")
            await page.wait_for_timeout(3000)
            f215 = await save_pdf(page, 'from215.pdf')
            t215 = await page.evaluate("orderText()")
            check('417' in t215 and '416,6 ' not in t215, 'настоящая 2.1.5 печатает «417» — ошибка была и в ней (не исправляется)')
            await ctx.close()
            ctx, page = await page_with(data([]), 1280, 900)
            o = await reopen(page, f215)
            tx = ns(await page.evaluate("orderText()"))
            check(o['items'] == b0['items'], 'PDF из настоящей 2.1.5 с дробными: мм и градусы целые, остальное прежнее', o['items'])
            m = await page.evaluate("document.querySelector('#toast').textContent")
            check('округлены' in m and all(w in tx for w in ('417mm', '0,45mm', '417/417/417', '1251')), 'PDF из 2.1.5: сказано об округлении, документы — целые', m)
            await ctx.close()
        ctx, page = await page_with(data([]), 1280, 900, u='file://' + os.path.join(ROOT, 'archive', '1.19.1.html'))
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(900)
        o = (await stored(page))['order']  # сама страница 1.19.1, без полосы «только просмотр»: пишет в хранилище теста
        check([[x['len'], x['t'], x['prof']['segs'], x['prof']['bends']] for x in o['items']] ==
              [[x['len'], x['t'], x['prof']['segs'], x['prof']['bends']] for x in b0['items']], 'новый PDF открывается в 1.19.1, числа те же', o)
        await ctx.close()

    # ---------- старые дробные у пределов ввода: ничего не обрезано, не наложено, не вышло за поля ----------
    async def part9():
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            d = json.loads(limit_order(lang))
            for k, it in enumerate(d['order']['items']):
                it['len'] = [29999.75, 2499.95, 2345.678, 1999.05, 2400.125, 416.66][k]
                it['t'] = [4.95, 0.45, 0.55, 1.25, 0.4567, 0.75][k]
                it['prof']['segs'] = [round(v + (0.25 if j % 2 else 0.05) + (1000 if j % 3 else 0), 2) if v < 3000 else 2999.95 for j, v in enumerate(it['prof']['segs'])]
                for j, b in enumerate(it['prof']['bends']):
                    if b['a'] not in (0, 90):
                        b['a'] += 0.55
            ctx, page, pages, ms, tx, er = await render(browser, url, json.dumps(d))
            g, el, nn = geometry(pages, L), ellipsis(pages, L), await nan(page)
            check(len(pages) > 1 and not g and not el and not nn and not er, f'пределы с дробными {lang}: поля, подвал, без «…» и NaN', [g[:3], el[:3], nn, er[:2]])
            cells = {ns(f['s']) for pg in pages if sec(pg, L) == 'sum' for f in pg}
            w = [loc(str(x).replace('.', ','), lang) for it in d['order']['items'] for x in (up(it['len']), it['t'])]
            check(all(x in cells for x in w), f'пределы с дробными {lang}: в сводке длина (целая) и толщина (дробная) — каждая в своей ячейке',
               [x for x in w if x not in cells])
            al = ''.join(re.sub('·', '', s) for s in strings(pages))
            miss = [l.strip()[:40] for l in tx.split('\n') if l.startswith((f"   {L['sides']} ", f"   {L['bends']}: "))
                    for v in [re.sub('·', '', ns(l.split(' ' + L['mm'] + ';')[0].strip()[len(L['sides'] if l.startswith('   ' + L['sides']) else L['bends'] + ':'):]))]
                    if v not in al]
            check(not miss, f'пределы с дробными {lang}: стороны и гибы на страницах целиком', miss)
            # число не разорвано переносом: строка не кончается цифрой там, где следующая продолжает то же число
            br = []
            for pg in pages:
                by = {}
                for q in pg:
                    if not q['rot'] and q['al'] != 'center':
                        by.setdefault(round(q['x']), []).append(q)
                for v in by.values():
                    v.sort(key=lambda q: q['y'])
                    br += [a['s'][-12:] + ' | ' + b['s'][:12] for a, b in zip(v, v[1:]) if b['y'] - a['y'] < 32 and
                           re.search(r'(/ |  ·  |^)\d{1,2}$', a['s']) and re.match(r'\d{3}([,.\s/]|$)', b['s'])]
            check(not br, f'пределы с дробными {lang}: числа не разорваны переносом', br[:4])
            await ctx.close()

    # ---------- схема раскроя: старые дробные длины — те же подписи, что у целых
    async def part10():
        small = [item(f'k{n}', n + 0.65, qty=3, prof=prof([60, 40], [90])) for n in (99, 149, 199, 299, 416)]
        got = []
        for its in ([whole(x) for x in small], small):
            ctx, page, pages, ms, tx, er = await render(browser, url, order(its))
            got.append([[f['s'] for f in pg] for pg in pages if sec(pg, LS['fi']) == 'cut'])
            await ctx.close()
        check(got[0] and got[0] == got[1], 'схема раскроя: 99,65 и 100 — одни и те же подписи и места')

    # ---------- экран: 390 и 1280 px, светлая и тёмная тема, три языка — без выхода за край ----------
    async def part11():
        for w, h in ((390, 844), (1280, 800)):
            for theme in ('light', 'dark'):
                ctx, page = await page_with(data(MIX, theme=theme, prof=prof(**C3)), w, h)
                res = []
                for lang in ('ru', 'en', 'fi'):
                    await page.evaluate("l=>document.querySelector(`.lang [data-lang=\"${l}\"]`).click()", lang)
                    for tab in ('profile', 'order'):
                        await page.evaluate("t=>{location.hash=t}", tab)
                        await page.wait_for_timeout(200)
                        if tab == 'order':
                            await page.evaluate("()=>{const b=document.querySelector(`#rows [data-act=oRow][data-i='1']`);if(b.getAttribute('aria-expanded')!=='true')b.click()}")
                        res.append(await page.evaluate("""([l,t])=>{const tx=(t==='order'?document.querySelector('#rows'):document.querySelector('#v-profile')).innerText.replace(/\\s/g,''),
                          n='417',cut=[...document.querySelectorAll('.olen b,#rBlank,#chain .ch')].filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflow!=='visible').length;
                          return [l+'/'+t,document.documentElement.scrollWidth<=innerWidth,tx.includes(n),cut]}""", [lang, tab]))
                check(all(x[1] and x[2] and not x[3] for x in res), f'экран {w}×{h}, {theme}: ru/en/fi — целые видны, без выхода за край',
                   [x for x in res if not (x[1] and x[2] and not x[3])])
                await ctx.close()

    # части независимы (у каждой свои контексты браузера) — по четыре сразу
    gate = asyncio.Semaphore(4)

    async def one(f):
        async with gate:
            await f()

    await asyncio.gather(*(one(f) for f in (part1, part2, part3, part4, part5, part6, part7, part8, part9, part10, part11)))
    check(not errors, 'числа: без ошибок страницы', errors[:3])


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
            await num_docs(browser, url, st.check, st.xfail)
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
