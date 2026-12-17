#!/usr/bin/env python3
"""Смоук-тест: подвал не перекрыт нижней панелью (этап 1.1, шаг 4, будущая 2.1.5).

Вызывается из dev/smoke_test.py (общий итог PASS · XFAIL · FAIL); отдельно — для быстрой проверки:
python3 build.py && python3 dev/smoke_footer.py

После прокрутки до конца каждой вкладки («Профиль», «Заказ», «Лист заказа», «Эскиз») номер версии и обе ссылки на
архивы («предыдущая версия», «Старый вид (1.x)») должны быть показаны, целиком в окне, выше нижней панели, а в центре
каждой ссылки — она сама (elementFromPoint), то есть нажатие попадает в неё, а не в панель. Размеры окна меняются без
перезагрузки страницы (проверка смены размера). Языки ru / en / fi, светлая и тёмная тема.
ИМИТАЦИЯ безопасной области телефона: Chromium не умеет задавать env(safe-area-inset-bottom), поэтому её значение
подставляется в переменную --sab (app.css: --sab = env(safe-area-inset-bottom), ею пользуются и панель, и подвал) — 34 px,
как у телефона с вырезом. Это не замена ручной проверки на телефоне.
"""
import asyncio, os, sys

TABS = ('profile', 'order', 'sheet', 'draw')
SIZES = ((390, 844), (360, 640), (430, 932), (768, 1024), (1280, 800))
IDS = ('ver', 'oldVer', 'old1')
SAFE_SIM = ':root{--sab:34px!important}'  # имитация env(safe-area-inset-bottom) = 34 px

# для каждой вкладки: прокрутить до конца и описать, что не так со ссылками подвала ('' — всё видно и нажимается)
PROBE = """async ([tabs, ids]) => {
  const out = [], bar = document.querySelector('#bar');
  for (const tab of tabs) {
    location.hash = tab;
    await new Promise(r => setTimeout(r, 120));
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bt = bar.getBoundingClientRect().top, W = innerWidth, H = innerHeight;
    for (const id of ids) {
      const e = document.getElementById(id);
      const rs = e ? e.getClientRects() : [];
      if (!e || !rs.length || e.closest('[hidden]')) { out.push(`${tab}:${id} скрыт`); continue; }
      const r = e.getBoundingClientRect();
      if (r.top < 0 || r.left < 0 || r.right > W + 0.5 || r.bottom > H + 0.5) { out.push(`${tab}:${id} вне окна (${Math.round(r.top)}..${Math.round(r.bottom)} из ${H})`); continue; }
      if (r.bottom > bt + 0.5) { out.push(`${tab}:${id} под панелью (низ ${Math.round(r.bottom)} > верх панели ${Math.round(bt)})`); continue; }
      // ссылка может переноситься на две строки — центр каждого куска строки должен попадать в неё саму
      for (const q of rs) {
        const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        if (!hit || !(hit === e || e.contains(hit))) { out.push(`${tab}:${id} перекрыт (${hit ? hit.id || hit.className || hit.tagName : 'ничего'})`); break; }
      }
    }
  }
  return out.join('; ');
}"""


async def footer(browser, url, check):
    errors = []
    ctx = await browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', is_mobile=True, has_touch=True)
    page = await ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    await page.goto(url)
    await page.wait_for_timeout(1200)

    async def lang(l):
        await page.evaluate("l=>{location.hash='profile';document.querySelector(`.lang [data-lang=\"${l}\"]`).click()}", l)
        await page.wait_for_timeout(150)

    # размер окна меняется без перезагрузки: одна и та же страница проходит все размеры подряд
    for w, h in SIZES:
        await page.set_viewport_size({'width': w, 'height': h})
        for l in ('ru', 'en', 'fi'):
            await lang(l)
            bad = await page.evaluate(PROBE, [list(TABS), list(IDS)])
            check(not bad, f'подвал {w}×{h} {l}: версия и обе ссылки видны и нажимаются на 4 вкладках', bad[:300])

    # нажатие по-настоящему проходит (проверка Playwright без перехода по ссылке), 390 × 844
    await page.set_viewport_size({'width': 390, 'height': 844})
    await lang('ru')
    bad = []
    for tab in TABS:
        await page.evaluate(f"location.hash='{tab}'")
        await page.wait_for_timeout(120)
        await page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        for i in ('oldVer', 'old1'):
            try:
                await page.click('#' + i, trial=True, timeout=1500)
            except Exception as e:
                bad.append(f'{tab}:{i} {str(e).splitlines()[0][:80]}')
    check(not bad, 'подвал 390×844: ссылки на архивы принимают нажатие (Playwright trial) на 4 вкладках', '; '.join(bad)[:300])

    # тёмная тема и смена размера окна с большого на маленький без перезагрузки
    await page.evaluate("document.querySelector('[data-act=\"theme\"]')?.click()")
    await page.set_viewport_size({'width': 1280, 'height': 800})
    await page.wait_for_timeout(150)
    await page.set_viewport_size({'width': 360, 'height': 640})
    bad = await page.evaluate(PROBE, [list(TABS), list(IDS)])
    check(not bad, 'подвал: после смены размера окна 1280×800 → 360×640 без перезагрузки (тёмная тема) всё видно', bad[:300])

    # ИМИТАЦИЯ безопасной области: панель выше на 34 px
    await page.add_style_tag(content=SAFE_SIM)
    for w, h in ((390, 844), (360, 640)):
        await page.set_viewport_size({'width': w, 'height': h})
        for l in ('ru', 'fi'):
            await lang(l)
            bad = await page.evaluate(PROBE, [list(TABS), list(IDS)])
            hb = await page.evaluate("Math.round(document.querySelector('#bar').getBoundingClientRect().height)")
            check(not bad and hb == 104, f'подвал {w}×{h} {l}, ИМИТАЦИЯ безопасной области 34 px: панель 104 px, всё видно и нажимается',
                  f'панель {hb}; {bad}'[:300])
    await ctx.close()
    check(not errors, 'подвал: нет ошибок в консоли', '; '.join(errors)[:300])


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
            await footer(browser, url, st.check)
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
