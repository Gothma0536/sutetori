// ステトリ: 軽量な補助スクリプト（表示の補助のみ。なくても全コンテンツが読める設計）
(function () {
  document.documentElement.classList.add('js');

  // 横スクロール可能な表に、右端のシャドウで「スクロールできる」ことを示す
  document.querySelectorAll('.table-scroll').forEach(function (el) {
    function update() {
      var max = el.scrollWidth - el.clientWidth;
      el.style.boxShadow = (max > 4 && el.scrollLeft < max - 4)
        ? 'inset -18px 0 14px -14px rgba(20,41,79,.35)' : 'none';
    }
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });

  // ハンバーガーメニュー（スマホ）
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('global-nav');
  if (toggle && nav) {
    function setOpen(open) {
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    }
    toggle.addEventListener('click', function () {
      setOpen(!nav.classList.contains('open'));
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !e.target.closest('.site-header')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); toggle.focus(); }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 860) setOpen(false);
    });
  }

  // ディーラー一覧の絞り込み（ブランド／都道府県）
  var brandSel = document.getElementById('dl-brand');
  var prefSel = document.getElementById('dl-pref');
  if (brandSel && prefSel) {
    var sections = Array.prototype.slice.call(document.querySelectorAll('.dl-brand'));
    var countEl = document.getElementById('dl-count');
    // 都道府県セレクトの選択肢を、掲載データから生成する
    var prefs = [];
    document.querySelectorAll('.dl-pref').forEach(function (g) {
      if (prefs.indexOf(g.getAttribute('data-pref')) === -1) prefs.push(g.getAttribute('data-pref'));
    });
    prefs.forEach(function (p) {
      var o = document.createElement('option');
      o.value = p; o.textContent = p;
      prefSel.appendChild(o);
    });
    function apply() {
      var b = brandSel.value, p = prefSel.value, shown = 0;
      sections.forEach(function (sec) {
        var secShown = 0;
        sec.querySelectorAll('.dl-pref').forEach(function (g) {
          var ok = (b === 'all' || sec.getAttribute('data-brand') === b) &&
                   (p === 'all' || g.getAttribute('data-pref') === p);
          g.style.display = ok ? '' : 'none';
          if (ok) secShown += g.querySelectorAll('.dl-item').length;
        });
        sec.style.display = secShown ? '' : 'none';
        shown += secShown;
      });
      if (countEl) countEl.textContent = '全' + countEl.getAttribute('data-total') + '件中 ' + shown + '件を表示';
    }
    brandSel.addEventListener('change', apply);
    prefSel.addEventListener('change', apply);
  }
})();
