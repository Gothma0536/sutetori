// ステトリ 掲示板・口コミのフォーム補助（なくても投稿できる。JS があるときは入力を残したままエラーを表示する）
(function () {
  function msg(form, text, ok) {
    var p = form.querySelector('.bd-form-msg');
    if (!p) return;
    p.textContent = text;
    p.hidden = !text;
    p.className = 'bd-form-msg' + (ok ? ' is-ok' : '');
  }
  document.querySelectorAll('form[data-bd-form]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.fetch || !window.FormData) return;
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]');
      if (btn) btn.disabled = true;
      msg(form, '送信しています…', true);
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' }, credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return { ok: false, message: '送信に失敗しました。時間をおいてお試しください。' }; }); })
        .then(function (j) {
          if (j && j.ok) {
            msg(form, j.message || '送信しました。', true);
            if (j.redirect) {
              var u = new URL(j.redirect, location.href);
              if (u.pathname === location.pathname && u.search === location.search) location.reload();
              else location.href = u.href;
            }
          } else {
            msg(form, (j && j.message) || '送信できませんでした。', false);
            if (btn) btn.disabled = false;
          }
        })
        .catch(function () {
          msg(form, '通信に失敗しました。電波の良いところで、もう一度お試しください。', false);
          if (btn) btn.disabled = false;
        });
    });
  });
  // 文字数の表示
  document.querySelectorAll('textarea[maxlength][data-count]').forEach(function (ta) {
    var out = document.getElementById(ta.getAttribute('data-count'));
    if (!out) return;
    var max = +ta.getAttribute('maxlength');
    function upd() { out.textContent = ta.value.length + ' / ' + max + '文字'; }
    ta.addEventListener('input', upd);
    upd();
  });
  // 取り消せない操作の確認（管理画面）
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-confirm]');
    if (b && !window.confirm(b.getAttribute('data-confirm'))) e.preventDefault();
  });
})();
