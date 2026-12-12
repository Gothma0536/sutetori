// ステトリ: 軽量な補助スクリプト（表示の補助のみ。なくても全コンテンツが読める設計）
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  // 数字や状態が変わった要素を一瞬だけ淡くして、変化に気づけるようにする（第10次改修）
  function tick(el, cls) {
    if (!el || reduce.matches) return;
    cls = cls || 'is-tick';
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    // 非表示の親の中では animationend が来ないので、時間で確実に外す
    clearTimeout(el.__tick);
    el.__tick = setTimeout(function () { el.classList.remove(cls); }, 700);
  }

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
    var ready = false;
    function apply() {
      var b = brandSel.value, p = prefSel.value, shown = 0;
      sections.forEach(function (sec) {
        var secShown = 0, brandOk = (b === 'all' || sec.getAttribute('data-brand') === b);
        sec.querySelectorAll('.dl-pref').forEach(function (g) {
          var ok = brandOk && (p === 'all' || g.getAttribute('data-pref') === p);
          var was = g.hidden;
          g.hidden = !ok;
          if (ready && was && ok) tick(g, 'is-shown');
          if (ok) secShown += g.querySelectorAll('.dl-item').length;
        });
        var idx = sec.querySelector('.dl-index');
        if (idx) idx.hidden = (p !== 'all');
        sec.hidden = !secShown;
        shown += secShown;
      });
      if (countEl) {
        var msg = (b === 'all' && p === 'all') ? '全' + total + '件を表示しています。' : '全' + total + '件中 ' + shown + '件を表示しています。';
        if (countEl.textContent !== msg) { countEl.textContent = msg; if (ready) tick(countEl); }
      }
      if (emptyEl) emptyEl.style.display = shown ? 'none' : 'block';
    }
    brandSel.addEventListener('change', apply);
    prefSel.addEventListener('change', apply);
    apply();
    ready = true;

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
          var nb = t.querySelector('.jm-c b');
          if (nb.textContent !== String(n)) { nb.textContent = n; tick(nb); }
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

  // 調べものメニュー（トップ）: 見出し＋開くボタンの形に畳む（第10次改修）。
  // 畳むのは CSS の html.js のときだけなので、JSが無い環境では開いたまま読める。リンクは常に DOM に残る
  var menuBtn = document.querySelector('.menu-toggle');
  var menuPanel = document.getElementById('menu-panel');
  if (menuBtn && menuPanel) {
    var setMenu = function (open) {
      menuPanel.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    menuBtn.addEventListener('click', function () { setMenu(!menuPanel.classList.contains('is-open')); });
    // 「調べものメニュー ↓」ボタンなど #menu への移動では開いた状態で見せる
    document.querySelectorAll('a[href="#menu"]').forEach(function (a) {
      a.addEventListener('click', function () { setMenu(true); });
    });
    if (location.hash === '#menu') setMenu(true);
    window.addEventListener('hashchange', function () { if (location.hash === '#menu') setMenu(true); });
  }

  // スクロールに合わせた穏やかな表示（第10次改修）。
  // 初期表示で画面内にあるものは対象にしない（読み込み直後に消えて現れる「ちらつき」を出さない）。
  // 掲示板・口コミ（data-motion="quiet"）と reduced-motion では何もしない。表示し終えたらクラスを外して元の状態に戻す
  if ('IntersectionObserver' in window && !reduce.matches && document.body.getAttribute('data-motion') !== 'quiet') {
    var RV = '.intro,.topnews,.tldr,main section > h2.sec,main .sec-lead,.table-scroll,.note-box,.card,.wl-card,.check-list li,'
           + '.two-col .panel,.faq-item,.buy-item,.jm-sec,.dl-toc,.src';
    var io = new IntersectionObserver(function (entries) {
      var i = 0;
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        io.unobserve(el);
        el.style.setProperty('--rv-d', (Math.min(i++, 4) * 0.07) + 's');
        el.classList.add('is-in');
        setTimeout(function () { el.classList.remove('rv', 'is-in'); el.style.removeProperty('--rv-d'); }, 1300);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
    var vh = window.innerHeight;
    document.querySelectorAll(RV).forEach(function (el) {
      if (el.closest('.menu-panel')) return;
      var r = el.getBoundingClientRect();
      if (!r.height || r.top < vh) return;
      el.classList.add('rv');
      io.observe(el);
    });
  }
})();
