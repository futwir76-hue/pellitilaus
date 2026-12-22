#!/usr/bin/env python3
"""Смоук-тест: числа на экране и в документах — те же, что в расчёте (итоговый аудит шага 5, будущая 2.1.6; решение 48).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_num.py

Три расхождения, найденные аудитом (были и в 2.1.5): A — длина 416,6 печаталась «417» (шесть деталей по 417 не
помещаются в полосу 2500); B — толщина 0,45 печаталась «0,5»; C — стороны 416,66 печатались «416,7», а гибы — «833,3».
Проверяется отдельно: сохранённые данные, расчёт, фактически выводимый текст (перехват fillText на страницах A4 и
текста чертежей SVG), все способы вывода (предпросмотр, PDF, отправка, PNG, текст), данные после «Открыть из PDF»,
настоящая 2.1.5 (тег v2.1.5) и «Старый вид» 1.19.1. Ожидаемые строки заданы вручную, а не функциями приложения.
Все данные вымышленные.
"""
import asyncio, json, os, re, sys, tempfile
from decimal import Decimal

from smoke_pdf import DL, HOOK, LS, ellipsis, geometry, grp, limit_order, menu, nan, order, prof, render, sec
from smoke_safety import KEY, data, item
from smoke_tpl import ROOT, build215

BUG = 'число на экране или в документе отличается от числа расчёта (аудит шага 5)'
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
TAIL = re.compile(r'\d[.,]\d*(?:0000000|9999999)\d*')  # хвост двоичной арифметики
ZERO = re.compile(r'\d[.,]\d*0(?!\d)')  # лишний конечный ноль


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


def dec(s):
    return Decimal(s.replace(',', '.'))


def sect(tx, title):
    return tx.split(f'== {title} ==')[1].split('\n\n')[0] if f'== {title} ==' in tx else ''


async def num_docs(browser, url, check, xfail):
    # до исправления проверки аудита были XFAIL (коммит с проверками); bx — подтверждённые ошибки A, B, C
    def bx(cond, name, detail=''):
        xfail(cond, True, name, BUG, detail)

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
        bx('416,6мм×6' in bar, 'A: нижняя полоса редактора — 416,6 мм × 6', bar)
        await tap(page, '#bAdd')
        o = (await stored(page))['order']['items']
        check(len(o) == 1 and o[0]['len'] == 416.6 and o[0]['qty'] == 6, 'A: в заказе сохранено 416,6 мм × 6', o)
        r = await rows(page)
        bx('416,6мм' in r[0] and '417' not in r[0], 'A: строка вкладки «Заказ» — 416,6 мм', r)
        await ctx.close()
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            v = loc('416,6', lang)
            raw = order([item('a', 416.6, prof=prof(**P220), qty=6)], lang=lang)
            ctx, page, pages, ms, tx, er = await render(browser, url, raw)
            d = dims(pages, L)
            s = sum((dec(x[3]) for x in d if '…' not in x[3]), Decimal(0))
            bx(len(d) == 6 and all(x[3:] == (v, '220') for x in d) and s == Decimal('2499.6'),
               f'A {lang}: на схеме раскроя шесть подписей {v}×220, вместе 2499,6 ≤ 2500', [x[3:] for x in d])
            st = [l for l in tx.split('\n') if l.strip().startswith(L_STRIP[lang])]
            bx(len(st) == 1 and st[0].count(' ' + v) == 6 and '417' not in tx, f'A {lang}: в тексте шесть деталей по {v}', st)
            ss = strings(pages)
            bx(v in ss and any(x.startswith('#1:' + v + L['mm']) for x in ss) and '417' not in ''.join(ss),
               f'A {lang}: сводка и плитка формы — {v}', [x for x in ss if '417' in x or v in x][:8])
            check(not er and not geometry(pages, L) and not ellipsis(pages, L), f'A {lang}: лист без ошибок, поля и подвал целы', er)
            await ctx.close()

        # невлезающая деталь: перечень исключённых
        ctx, page, pages, ms, tx, er = await render(browser, url, order([item('w', 416.6, prof=prof([2800], []))]))
        ex = ns(sect(tx, LS['fi']['ex']))
        bx('2800×416,6mm' in ex, 'A: перечень исключённых в тексте — 2800 × 416,6 мм', ex)
        bx('2800×416,6mm' in ''.join(strings(pages)), 'A: перечень исключённых в PDF — 2800 × 416,6 мм')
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
            bx(all(ok), f'B {lang}: в тексте формы, сводка и листы — {a} и {b}', [hd, fr, su])
            ss = [strings([pg]) for pg in pages]
            al = [x for p in ss for x in p]
            cut = [x for x in al if x.startswith(L['sheet'] + '1/') or x.startswith(L['sheet'] + '2/')]
            sm = [x for pg in pages if sec(pg, L) == 'sum' for x in strings([pg])]
            tl = [x for x in al if any(w in x for w in ('Paksuus', 'Thickness', 'Толщина'))]
            bx(len(cut) == 2 and f'·{a}{mm}·' in cut[0] and f'·{b}{mm}·' in cut[1] and a in sm and b in sm and len(tl) == 2 and
               tl[0].endswith(a + mm) and tl[1].endswith(b + mm), f'B {lang}: на страницах плитки, сводка и листы — {a} и {b}', [cut, tl])
            if lang == 'fi':
                r = await rows(page)
                bx('0,45мм' in r[0] and '0,5мм' in r[1], 'B: вкладка «Заказ» — 0,45 и 0,5 мм', r)
            await ctx.close()
        # правило толщины: без лишних нулей, без округления
        T = [(0.5, '0,5'), (0.6, '0,6'), (0.7, '0,7'), (1, '1'), (1.2, '1,2'), (0.45, '0,45'), (0.55, '0,55'), (0.75, '0,75'),
             (0.4567, '0,4567')]
        ctx, page, pages, ms, tx, er = await render(browser, url, order([item(f't{k}', 1000, t=v) for k, (v, _) in enumerate(T)]))
        got = [ns(l).split(',RAL9002,')[1].split('mm')[0] for l in tx.split('\n') if re.match(r'#\d — muoto', l)]
        bx(got == [w for _, w in T], 'B: толщины 0,5 · 0,6 · 0,7 · 1 · 1,2 · 0,45 · 0,55 · 0,75 · 0,4567 — как сохранены', got)
        op = [ns(x) for x in await page.evaluate("[...document.querySelector('#ithk').options].map(o=>o.textContent)")]
        bx(op == ['0,5мм', '0,6мм', '0,7мм', '1мм', '1,2мм', '1,5мм', '2мм', '3мм'], 'B: список толщин в редакторе — те же 8 значений, «1 мм», «2 мм»', op)
        await ctx.close()

    # ---------- C. стороны 416,66 × 3 ----------
    async def part3():
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            ctx, page, pages, ms, tx, er = await render(browser, url, order([item('c', 2500, prof=prof(**C3))], lang=lang))
            w = [loc(x, lang) for x in ('416,66/416,66/416,66', '1,249.98' if lang == 'en' else '1249,98', '833,32')]
            w[1] = '1,249.98' if lang == 'en' else '1249,98'
            t, al = ns(tx), ''.join(strings(pages))
            bx(all(w[0] in x and w[1] + L['mm'] in x and loc('416,66', lang) + '↑' in x.replace('↓', '↑') and
                   w[2] + '↑' in x.replace('↓', '↑') for x in (t, al)),
               f'C {lang}: стороны {w[0]}, развёртка {w[1]}, гибы 416,66 и 833,32 — в тексте и на страницах', t[60:330])
            await ctx.close()
        ctx, page = await page_with(data([item('c', 2500, prof={**prof(**C3), 'dims': [{'a': 0, 'b': 1, 'ax': 'd'}]})],
                                         prof=prof(**C3)), 1280, 900)
        e = await page.evaluate("""({chain:document.querySelector('#chain').innerText,blank:document.querySelector('#rBlank').textContent,
          marks:document.querySelector('#rMarks').textContent,fig:[...document.querySelectorAll('#fig text')].map(x=>x.textContent)})""")
        bx(ns(e['chain']).count('416,66') == 3 and ns(e['blank']) == '1249,98' and '416,66' in e['marks'] and '833,32' in e['marks'] and
           e['fig'].count('416,66') == 3, 'C: редактор — цепочка, развёртка, гибы и чертёж', e)
        await page.evaluate("window.__svg=[]")
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(2500)
        sv = await page.evaluate("window.__svg")
        bx(sv and sv[-1].count('416,66') == 4, 'C: чертёж на листе заказа — три стороны и габарит по 416,66', sv)
        r = await rows(page)
        bx('416,66/416,66/416,66' in r[0] and '1249,98' in r[0], 'C: вкладка «Заказ» — стороны и развёртка', r)
        await ctx.close()

    # ---------- обычные целые: без десятичных знаков и лишних нулей ----------
    async def part4():
        ctx, page, pages, ms, tx, er = await render(browser, url, order([
            item('i1', 2500, prof=prof([50, 160, 20], [90, 135]), qty=3), item('i2', 3400, prof=prof(**P220), t=1, qty=2)]))
        body = [ns(l) for l in tx.split('\n') if not l.startswith(('Yhteensä', 'Tilauslista')) and 'aihio' in l.lower() or 'pituus' in l or
                l.strip().startswith(('Mitat', 'Taivutukset', 'Osat', 'kaista'))]
        bad = [l for l in body if ZERO.search(l) or re.search(r'\d,\d', l.replace('0,5mm', ''))]
        bx(len(body) >= 10 and not bad, 'целые размеры и толщина 1 мм: без «,0» и дробей', bad[:3])
        check('2 × 1800' in tx and 'limitys 200 mm' in tx, 'целые: части 3400 → 2 × 1800, нахлёст 200 — как раньше')
        await ctx.close()

    # ---------- размеры листа и нахлёст: дробные, разделитель языка ----------
    async def part5():
        raw = json.loads(order([item('s', 3400.5, prof=prof(**P220))], lang='ru'))
        raw['sheet'] = {'w': 1250.5, 'l': 2500.25, 'ov': 100.5}
        ctx, page, pages, ms, tx, er = await render(browser, url, json.dumps(raw))
        al = ns(tx) + ''.join(strings(pages))
        bx('1250,5×2500,25' in al and '1250.5' not in al and '100,5' in al and '3400,5' in al,
           'лист 1250,5×2500,25 и нахлёст 100,5 — с запятой и без округления', re.findall(r'1250.{0,10}|нахл.{0,12}', al)[:4])
        await ctx.close()

    # ---------- старые дробные размеры: правка другого поля, перезагрузка, PDF туда и обратно ----------
    async def part6():
        old = [item('o1', 416.6, t=0.45, prof=prof([416.66, '50.25', 33.333], [92.55, '87,5'], name='Vanha'), note='n'),
               item('o2', 1234.567, prof=prof([10.125, 0.1, 0.2], [90.05, 165]))]
        ctx, page = await page_with(data(old, prof=prof([50, 50], [90])))
        await act(page, 'edit', {'i': '0'})
        await tap(page, '#bToOrder')
        await page.evaluate("document.querySelector('#iMore').open=true")
        await typing(page, '#inote', 'muutettu')
        await tap(page, '#bAdd')
        await page.reload()
        await page.wait_for_timeout(700)
        x = (await stored(page))['order']['items']
        same = lambda a, b: all(a[k] == b[k] for k in ('len', 't', 'qty', 'id', 'createdAt')) and a['prof'] == b['prof']
        check(x[0]['note'] == 'muutettu' and same(x[0], old[0]) and same(x[1], old[1]),
              'старые дробные: правка примечания и перезагрузка — размеры, углы, толщина, id прежние', x)
        await page.evaluate("location.hash='sheet'")
        await page.wait_for_timeout(2500)
        f = await save_pdf(page, 'old.pdf')
        tx0 = await page.evaluate("orderText()")
        bx(all(w in ns(tx0) for w in ('416,66/50,25/33,333', '92,55°/87,5°', '1234,567mm', '10,125/0,1/0,2', '90,05°/165°')) and
           not TAIL.search(ns(tx0)), 'старые дробные: в тексте как сохранены, без двоичных хвостов', tx0[:700])
        await ctx.close()
        ctx, page = await page_with(data([]))
        o = await reopen(page, f)
        nseg = [416.66, 50.25, 33.333]
        check(len(o['items']) == 2 and [float(str(v).replace(',', '.')) for v in o['items'][0]['prof']['segs']] == nseg and
              o['items'][0]['len'] == 416.6 and o['items'][0]['t'] == 0.45 and o['items'][1]['len'] == 1234.567,
              'старые дробные: после «Открыть из PDF» значения прежние', o['items'])
        check(await page.evaluate("orderText()") == tx0, 'старые дробные: текст после «Открыть из PDF» тот же')
        await ctx.close()

    # ---------- габарит подгоняет сторону (автоматически рассчитанная дробная) ----------
    async def part7():
        ctx, page = await page_with(data([], prof={**prof([50, 50, 40], [135, 90]), 'dims': [{'a': 0, 'b': 2, 'ax': 'h'}]}), 1280, 900)
        await tap(page, '.seg3 [data-p=dims]')
        await typing(page, '#dims input[data-dv="0"]', '100')
        p1 = (await stored(page))['prof']
        await typing(page, '#dims input[data-dv="0"]', await page.evaluate("document.querySelector('#dims input[data-dv]').value"))
        p2 = (await stored(page))['prof']
        check(p1 == p2 and p1['segs'][1] != 50 and round(p1['segs'][1], 1) == p1['segs'][1],
              'габарит: сторона подогнана по действующему правилу (0,1 мм), повторный ввод показанного числа её не меняет', [p1, p2])
        sh = str(p1['segs'][1]).replace('.', ',')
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

        want = ('416,6×220', '0,45', '2800,5×416,6', '416,66/416,66/416,66', '1249,98', '833,32', '1999,95', '92,5°')
        pv = await drawn()
        miss = [w for w in want if w not in ns(''.join(s + '\n' for p in pv for s in p))]
        bx(not miss, 'смешанный: предпросмотр — все дробные как в расчёте', miss)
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
        miss = [w for w in ('416,6', '0,45', '2800,5×416,6', '1249,98', '833,32', '1999,95', '92,5°', '3400,5', '2×1801') if not cp or w not in ns(cp[0])]
        bx(not miss, 'смешанный: скопированный текст — все дробные как в расчёте', miss)
        b0 = json.loads(raw)['order']
        o = await reopen(page, f)
        check(o['items'] == b0['items'] and o['id'] == b0['id'], 'смешанный: «Открыть из PDF» — позиции побайтно прежние')
        await ctx.close()

        # настоящая 2.1.5 и «Старый вид»
        b215 = build215()
        check(b215 is not None, 'числа: собранная 2.1.5 (archive/2.1.5.html или тег v2.1.5)', '' if b215 else 'нет — git fetch --tags')
        if b215:
            ctx, page = await page_with(data([]), 1280, 900, u='file://' + b215)
            ver = await page.evaluate("document.querySelector('#ver').textContent")
            o = await reopen(page, f)
            check(ver == '2.1.5' and o['items'] == b0['items'], 'новый PDF с дробными открывается в настоящей 2.1.5, данные те же', ver)
            await page.evaluate("location.hash='sheet'")
            await page.wait_for_timeout(3000)
            f215 = await save_pdf(page, 'from215.pdf')
            t215 = await page.evaluate("orderText()")
            check('417' in t215 and '416,6 ' not in t215, 'настоящая 2.1.5 печатает «417» — ошибка была и в ней (не исправляется)')
            await ctx.close()
            ctx, page = await page_with(data([]), 1280, 900)
            o = await reopen(page, f215)
            tx = ns(await page.evaluate("orderText()"))
            check(o['items'] == b0['items'], 'PDF из настоящей 2.1.5 с дробными открывается, данные те же')
            bx(all(w in tx for w in ('416,6mm', '0,45mm', '416,66/416,66/416,66', '1249,98')), 'PDF из 2.1.5: показаны настоящие числа')
            await ctx.close()
        ctx, page = await page_with(data([]), 1280, 900, u='file://' + os.path.join(ROOT, 'archive', '1.19.1.html'))
        await page.set_input_files('#pdfFile', f)
        await page.wait_for_timeout(900)
        o = (await stored(page))['order']  # сама страница 1.19.1, без полосы «только просмотр»: пишет в хранилище теста
        check([[x['len'], x['t'], x['prof']['segs'], x['prof']['bends']] for x in o['items']] ==
              [[x['len'], x['t'], x['prof']['segs'], x['prof']['bends']] for x in MIX], 'новый PDF с дробными открывается в 1.19.1, числа те же', o)
        await ctx.close()

    # ---------- пределы ввода с дробными: ничего не обрезано, не наложено, не вышло за поля ----------
    async def part9():
        for lang in ('fi', 'en', 'ru'):
            L = LS[lang]
            d = json.loads(limit_order(lang))
            for k, it in enumerate(d['order']['items']):
                it['len'] = [29999.75, 2499.95, 2345.678, 1999.05, 2400.125, 416.66][k]
                it['t'] = [4.95, 0.45, 0.55, 1.25, 0.4567, 0.75][k]
                it['prof']['segs'] = [round(v + (0.25 if j % 2 else 0.05), 2) if v < 3000 else 2999.95 for j, v in enumerate(it['prof']['segs'])]
                for j, b in enumerate(it['prof']['bends']):
                    if b['a'] not in (0, 90):
                        b['a'] += 0.55
            ctx, page, pages, ms, tx, er = await render(browser, url, json.dumps(d))
            g, el, nn = geometry(pages, L), ellipsis(pages, L), await nan(page)
            check(len(pages) > 1 and not g and not el and not nn and not er, f'пределы с дробными {lang}: поля, подвал, без «…» и NaN', [g[:3], el[:3], nn, er[:2]])
            cells = {ns(f['s']) for pg in pages if sec(pg, L) == 'sum' for f in pg}
            w = [loc(str(x).replace('.', ','), lang) for it in d['order']['items'] for x in (it['len'], it['t'])]
            bx(all(x in cells for x in w), f'пределы с дробными {lang}: в сводке длина и толщина — целым числом в своей ячейке',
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

    # ---------- подписи схемы: дробная длина не создаёт новой обрезки там, где целая помещалась
    async def part10():
        small = [item(f'k{n}', n + 0.65, qty=3, prof=prof([60, 40], [90])) for n in (99, 149, 199, 299, 416)]
        whole = [item(f'k{n}', n + 1, qty=3, prof=prof([60, 40], [90])) for n in (99, 149, 199, 299, 416)]
        cnt = []
        for its in (whole, small):
            ctx, page, pages, ms, tx, er = await render(browser, url, order(its))
            cnt.append([f['s'] for k, pg in enumerate(pages) if sec(pg, LS['fi']) == 'cut' for f in pg
                        if '…' in f['s'] and (f['al'] == 'center' or f['rot'])])
            await ctx.close()
        check(len(cnt[1]) <= len(cnt[0]), 'схема раскроя: у дробных обрезанных подписей не больше, чем у целых', cnt)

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
                          n=l==='en'?'416.66':'416,66',cut=[...document.querySelectorAll('.olen b,#rBlank,#chain .ch')].filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflow!=='visible').length;
                          return [l+'/'+t,document.documentElement.scrollWidth<=innerWidth,tx.includes(n),cut]}""", [lang, tab]))
                bx(all(x[1] and x[2] and not x[3] for x in res), f'экран {w}×{h}, {theme}: ru/en/fi — дробные видны, без выхода за край',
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
