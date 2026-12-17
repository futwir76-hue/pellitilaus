/* «Старый вид (1.x)» по ссылке /v/1.x/ — только просмотр (решение 45). build.py вставляет этот скрипт в
   публикуемую копию последней 1.x сразу после полосы #arcBar, до скриптов самой страницы; __ARC__ и __VERSION__ —
   версии архива и текущего выпуска. Запись в pellitilaus.v1 убирает сам build.py: в копии Store.save() вместо
   localStorage.setItem вызывает window.__arcRO() (отметка «Не сохранено»). Здесь основной ключ только читается.
   Состояние данных при загрузке (по сохранённой строке, до запуска старой страницы):
   ''        — старый вид покажет заказ как есть (или ключа нет);
   'partial' — v 1/2, но старый вид откроет его не полностью: группы, которые sanitizeGroups 1.x отбросит или
               обрежет (сверх 200, название > 60, код > 3 или с пробелом, id > 64, повтор id, лишние поля), или
               форма, которую 2.1.5 не открывает (storeCheck) — вывод заказа наружу отключён;
   'other'   — не читается, не JSON, не объект или v не 1/2 (повреждено, новее): старый вид покажет не этот заказ.
   После удачного «Открыть из PDF» (build.py вставляет в копию вызов window.__arcImported()) заказ в памяти собран
   по правилам 1.x и может быть неполным — вывод отключается до перезагрузки, что бы ни делали дальше.
   Вывод заказа наружу: PDF, PNG, «Отправить PDF», «Копировать текст» — нажатие перехватывается до обработчика
   страницы; картинки листа на экране — без меню долгого нажатия (класс arcNoOut). */
(function () {
  var KEY = 'pellitilaus.v1',
    ARC = '__ARC__',
    CUR = '__VERSION__';
  var T = {
    ru: {
      title: 'Старый вид v{a} — только просмотр',
      ro: 'Изменения здесь не сохраняются: после перезагрузки или выхода они пропадут. Ваши данные — в v{v}.',
      dirty: '● Не сохранено',
      partial:
        'Заказ показан не полностью: старый вид не открывает часть сохранённых данных (группы, названия). ' +
        'PDF, картинка и копирование текста здесь отключены — делайте их в v{v}.',
      other: 'Сохранённые данные старый вид не открывает — здесь не ваш заказ. Ваши данные не тронуты, они в v{v}.',
      imported:
        'Заказ открыт из PDF в старом виде и может быть показан не полностью. PDF, картинка и копирование текста ' +
        'отключены до перезагрузки — делайте их в v{v}.',
      off: 'Отключено: старый вид может показывать заказ не полностью. PDF, картинку и текст делайте в v{v}.',
    },
    en: {
      title: 'Old look v{a} — view only',
      ro: 'Changes here are not saved: they are lost on reload or exit. Your data is in v{v}.',
      dirty: '● Not saved',
      partial:
        'The order is shown incompletely: the old look cannot open part of the saved data (groups, names). ' +
        'PDF, image and text copy are disabled here — make them in v{v}.',
      other: 'The old look cannot open the saved data — this is not your order. Your data is untouched in v{v}.',
      imported:
        'The order was opened from PDF in the old look and may be shown incompletely. PDF, image and text copy are ' +
        'disabled until reload — make them in v{v}.',
      off: 'Disabled: the old look may show the order incompletely. Make the PDF, image and text in v{v}.',
    },
    fi: {
      title: 'Vanha näkymä v{a} — vain katselu',
      ro: 'Muutoksia ei tallenneta: ne katoavat, kun sivu ladataan uudelleen tai suljetaan. Tietosi ovat versiossa v{v}.',
      dirty: '● Ei tallennettu',
      partial:
        'Tilaus näkyy puutteellisena: vanha näkymä ei avaa osaa tallennetuista tiedoista (ryhmät, nimet). ' +
        'PDF, kuva ja tekstin kopiointi eivät ole käytössä — tee ne versiossa v{v}.',
      other:
        'Vanha näkymä ei avaa tallennettuja tietoja — tämä ei ole tilauksesi. Tietosi ovat tallessa versiossa v{v}.',
      imported:
        'Tilaus avattiin PDF:stä vanhassa näkymässä ja voi näkyä puutteellisena. PDF, kuva ja tekstin kopiointi ' +
        'eivät ole käytössä ennen uudelleenlatausta — tee ne versiossa v{v}.',
      off: 'Ei käytössä: vanha näkymä voi näyttää tilauksen puutteellisena. Tee PDF, kuva ja teksti versiossa v{v}.',
    },
  };
  var isObj = function (o) {
    return !!o && typeof o === 'object' && !Array.isArray(o);
  };
  var str = function (v, n, re) {
    return v == null || (typeof v === 'string' && v.length <= n && !(re && re.test(v)));
  };
  // форма — как storeCheck в 2.1.5 (src/js/storage.js): то, что 2.1.5 не открывает, старый вид покажет искажённо
  var profOk = function (p) {
    return (
      isObj(p) &&
      Array.isArray(p.segs) &&
      p.segs.length > 0 &&
      Array.isArray(p.bends) &&
      p.bends.every(isObj) &&
      (p.dims == null || (Array.isArray(p.dims) && p.dims.every(isObj)))
    );
  };
  function shapeOk(d) {
    var o = d.order;
    if (
      o != null &&
      !(
        isObj(o) &&
        isObj(o.head) &&
        (!('sample' in o) || typeof o.sample === 'boolean') &&
        Array.isArray(o.items) &&
        o.items.every(function (it) {
          return isObj(it) && profOk(it.prof);
        })
      )
    )
      return false;
    if (d.lib != null && !(Array.isArray(d.lib) && d.lib.every(profOk))) return false;
    if (d.prof != null && !profOk(d.prof)) return false;
    return ['item', 'price', 'sheet', 'angFreq'].every(function (k) {
      return d[k] == null || isObj(d[k]);
    });
  }
  // группы, которые sanitizeGroups 1.x оставит как есть (createdAt без значения она заполняет — это не потеря)
  var GK = ['id', 'createdAt', 'name', 'code', 'kind'];
  function groupsKept(o) {
    if (o == null || o.groups == null) return true;
    if (!Array.isArray(o.groups) || o.groups.length > 200) return false;
    var seen = {};
    return o.groups.every(function (g) {
      if (!isObj(g) || typeof g.id !== 'string' || g.id === '' || g.id.length > 64 || seen['_' + g.id]) return false;
      seen['_' + g.id] = 1;
      return (
        Object.keys(g).every(function (k) {
          return GK.indexOf(k) >= 0;
        }) &&
        str(g.createdAt, 40) &&
        str(g.name, 60) &&
        str(g.code, 3, /\s/) &&
        (g.kind == null || g.kind === 'open' || g.kind === 'plain')
      );
    });
  }
  function check() {
    var raw, d;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      return 'other';
    }
    if (raw === null) return '';
    try {
      d = JSON.parse(raw);
    } catch (e) {
      return 'other';
    }
    if (!isObj(d) || (d.v !== 1 && d.v !== 2)) return 'other';
    return shapeOk(d) && groupsKept(d.order) ? '' : 'partial';
  }
  var state = check(),
    dirty = false,
    imported = false,
    tried = false;
  var bar = document.getElementById('arcBar');
  // вывод заказа наружу отключён: заказ при загрузке открыт не полностью или после импорта PDF (до перезагрузки)
  var blocked = function () {
    return state === 'partial' || imported;
  };
  var css = document.createElement('style');
  css.textContent =
    '.arcNoOut #pages img{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;pointer-events:none}';
  document.head.appendChild(css);
  function render() {
    var l = document.documentElement.lang,
      t = T[l] || T.fi;
    var f = function (s) {
      return s.replace('{a}', ARC).replace(/\{v\}/g, CUR);
    };
    var k = tried && blocked() ? 'off' : imported ? 'imported' : state;
    bar.setAttribute('lang', T[l] ? l : 'fi');
    bar.querySelector('.t').textContent = f(t.title);
    bar.querySelector('.ro').textContent = (dirty ? t.dirty + ' · ' : '') + f(t.ro);
    var w = bar.querySelector('.w');
    w.hidden = !k;
    w.textContent = k ? f(t[k]) : '';
    bar.dataset.state = state;
    bar.dataset.out = blocked() ? 'off' : '';
    document.documentElement.classList.toggle('arcNoOut', blocked());
  }
  render();
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  // Store.save() копии: записи нет, только отметка
  window.__arcRO = function () {
    if (!dirty) {
      dirty = true;
      bar.dataset.dirty = '1';
      render();
    }
  };
  // удачный «Открыть из PDF» (отмена выбора и отказ импорта сюда не доходят): до перезагрузки — без вывода
  window.__arcImported = function () {
    imported = true;
    render();
  };
  // PDF, PNG, «Отправить PDF», «Копировать текст» — перехват нажатия до обработчика страницы (логика 1.x не меняется)
  document.addEventListener(
    'click',
    function (e) {
      if (!blocked() || !e.target.closest) return;
      if (!e.target.closest('[data-act="pdf"],[data-act="png"],[data-act="sharePdf"],[data-act="copy"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      tried = true;
      render();
      var w = bar.querySelector('.w');
      w.style.outline = '3px solid #ffd400';
      setTimeout(function () {
        w.style.outline = '';
      }, 1500);
    },
    true
  );
})();
