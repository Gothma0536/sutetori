// ステトリ: 軽量な補助スクリプト（表示の補助のみ。なくても全コンテンツが読める設計）
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  // 横スクロールが残る表（PC幅で列が多い場合）に、右端の影で「続きがある」ことを示す
  document.querySelectorAll('.table-scroll').forEach(function (el) {
    function update() {
      var max = el.scrollWidth - el.clientWidth;
      el.style.boxShadow = (max > 4 && el.scrollLeft < max - 4) ? 'inset -18px 0 14px -14px rgba(15,35,80,.3)' : '';
    }
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });

  // ハンバーガーメニュー（スマホ・タブレット）
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('global-nav');
  if (toggle && nav) {
    var mq = window.matchMedia('(max-width: 1099px)');
    function setOpen(open) {
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    }
    toggle.addEventListener('click', function () { setOpen(!nav.classList.contains('open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !e.target.closest('.site-header')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); toggle.focus(); }
    });
    var onChange = function () { if (!mq.matches) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener(onChange);
  }

  // ディーラー一覧の絞り込み（ブランド／都道府県）
  var brandSel = document.getElementById('dl-brand');
  var prefSel = document.getElementById('dl-pref');
  if (brandSel && prefSel) {
    var sections = Array.prototype.slice.call(document.querySelectorAll('.dl-brand'));
    var countEl = document.getElementById('dl-count');
    var emptyEl = document.getElementById('dl-empty');
    var total = countEl ? countEl.getAttribute('data-total') : '';
    function apply() {
      var b = brandSel.value, p = prefSel.value, shown = 0;
      sections.forEach(function (sec) {
        var secShown = 0, brandOk = (b === 'all' || sec.getAttribute('data-brand') === b);
        sec.querySelectorAll('.dl-pref').forEach(function (g) {
          var ok = brandOk && (p === 'all' || g.getAttribute('data-pref') === p);
          g.hidden = !ok;
          if (ok) secShown += g.querySelectorAll('.dl-item').length;
        });
        var idx = sec.querySelector('.dl-index');
        if (idx) idx.hidden = (p !== 'all');
        sec.hidden = !secShown;
        shown += secShown;
      });
      if (countEl) countEl.textContent = (b === 'all' && p === 'all') ? '全' + total + '件を表示しています。' : '全' + total + '件中 ' + shown + '件を表示しています。';
      if (emptyEl) emptyEl.style.display = shown ? 'none' : 'block';
    }
    brandSel.addEventListener('change', apply);
    prefSel.addEventListener('change', apply);
    apply();

    // エリアから探す（都道府県タイル地図）: 都道府県の絞り込みと連動する
    var map = document.getElementById('jm');
    if (map) {
      var tiles = Array.prototype.slice.call(map.querySelectorAll('.jm-t'));
      var resetBtn = document.getElementById('jm-reset');
      var basis = document.getElementById('jm-basis');
      var filterBox = document.getElementById('dl-filter');
      var KEY = { all: 'n', peugeot: 'np', citroen: 'nc', fiat: 'nf' };
      var LABEL = { all: '3ブランド合計', peugeot: 'プジョー', citroen: 'シトロエン', fiat: 'フィアット' };
      var syncMap = function () {
        var b = brandSel.value, p = prefSel.value;
        tiles.forEach(function (t) {
          var pref = t.getAttribute('data-pref');
          var n = parseInt(t.getAttribute('data-' + (KEY[b] || 'n')), 10) || 0;
          var href = t.getAttribute('data-href');
          t.querySelector('.jm-c b').textContent = n;
          if (n && href) {
            t.setAttribute('href', href);
            t.classList.remove('is-zero');
            t.setAttribute('aria-label', pref + ' ' + n + '件');
          } else {
            t.removeAttribute('href');
            t.classList.add('is-zero');
            t.setAttribute('aria-label', pref + ' 0件（掲載なし）');
          }
          if (pref === p) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
        });
        if (basis) basis.textContent = LABEL[b] || LABEL.all;
        if (resetBtn) resetBtn.hidden = (p === 'all');
      };
      map.addEventListener('click', function (e) {
        var t = e.target.closest('.jm-t');
        if (!t || !t.hasAttribute('href')) return;
        var pref = t.getAttribute('data-pref');
        var ok = Array.prototype.some.call(prefSel.options, function (o) { return o.value === pref; });
        if (!ok) return;                       // 選択肢に無い場合は通常のページ内リンクとして動かす
        e.preventDefault();
        prefSel.value = pref;
        apply();
        syncMap();
        if (filterBox) {
          var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          filterBox.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        }
        if (countEl) {
          countEl.setAttribute('tabindex', '-1');
          try { countEl.focus({ preventScroll: true }); } catch (err) { countEl.focus(); }
        }
      });
      if (resetBtn) resetBtn.addEventListener('click', function () {
        prefSel.value = 'all';
        apply();
        syncMap();
      });
      brandSel.addEventListener('change', syncMap);
      prefSel.addEventListener('change', syncMap);
      syncMap();
    }
  }
})();
