// ステトリ: 軽量な補助スクリプト（表示の補助のみ。なくても全コンテンツが読める設計）
(function () {
  // 横スクロール可能な表に、右端のシャドウで「スクロールできる」ことを示す
  document.querySelectorAll('.table-scroll').forEach(function (el) {
    function update() {
      var max = el.scrollWidth - el.clientWidth;
      el.style.boxShadow = (max > 4 && el.scrollLeft < max - 4)
        ? 'inset -18px 0 14px -14px rgba(90,70,40,.35)' : 'none';
    }
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });
})();
