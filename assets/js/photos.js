// ステトリ「みんなの写真」の投稿フォーム補助（2026-12-13 第11次改修）
// 1) 選んだ写真をブラウザの中で長辺1600pxの JPEG に縮小する（通信量の節約。撮影位置などの Exif 情報もここで落ちる）
// 2) 縮小した写真をプレビューし、送信は fetch で行う（入力を残したままエラーを表示できる）
// JS が動かない環境では、フォームはそのまま送信される（サーバー側でも Exif を取り除く）
(function () {
  var MAX_EDGE = 1600, QUALITY = 0.86, MAX_BYTES = 6 * 1024 * 1024;
  var form = document.querySelector('form[data-ph-form]');
  if (!form || !window.fetch || !window.FormData || !window.URL || !document.createElement('canvas').toBlob) return;
  var input = form.querySelector('input[type=file]');
  var box = form.querySelector('.ph-preview');
  var img = box && box.querySelector('img');
  var info = box && box.querySelector('.ph-preview-info');
  var msgEl = form.querySelector('.bd-form-msg');
  var btn = form.querySelector('button[type=submit]');
  var resized = null, busy = null, lastUrl = null;

  function msg(text, ok) {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.hidden = !text;
    msgEl.className = 'bd-form-msg' + (ok ? ' is-ok' : '');
  }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.round(n / 1024) + 'KB'; }
  function decode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return viaImg(file); });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (ok, ng) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok(im); };
      im.onerror = function () { URL.revokeObjectURL(u); ng(new Error('decode')); };
      im.src = u;
    });
  }
  function shrink(file) {
    return decode(file).then(function (src) {
      var w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
      if (!w || !h) throw new Error('size');
      var s = Math.min(1, MAX_EDGE / Math.max(w, h));
      var cw = Math.round(w * s), ch = Math.round(h * s);
      var c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      var x = c.getContext('2d');
      x.fillStyle = '#fff';           // PNG の透明部分は白にする
      x.fillRect(0, 0, cw, ch);
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, 0, 0, cw, ch);
      if (src.close) src.close();
      return new Promise(function (ok, ng) {
        c.toBlob(function (b) { b ? ok({ blob: b, w: cw, h: ch, ow: w, oh: h }) : ng(new Error('encode')); }, 'image/jpeg', QUALITY);
      });
    });
  }

  input.addEventListener('change', function () {
    resized = null;
    msg('', true);
    var f = input.files && input.files[0];
    if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = null; }
    if (!f) { if (box) box.hidden = true; return; }
    if (!/^image\/(jpeg|png)$/.test(f.type) && !/\.(jpe?g|png)$/i.test(f.name)) {
      msg('JPEG または PNG の写真を選んでください。', false);
      input.value = '';
      if (box) box.hidden = true;
      return;
    }
    msg('写真を縮小しています…', true);
    busy = shrink(f).then(function (r) {
      resized = r;
      lastUrl = URL.createObjectURL(r.blob);
      if (img) { img.src = lastUrl; img.width = r.w; img.height = r.h; }
      if (info) info.textContent = r.ow + '×' + r.oh + ' → ' + r.w + '×' + r.h + '（' + kb(r.blob.size) + '）に縮小して送ります。';
      if (box) box.hidden = false;
      msg('', true);
    }).catch(function () {
      resized = null;
      if (box) box.hidden = true;
      if (f.size > MAX_BYTES) {
        msg('この写真はブラウザで縮小できず、ファイルも大きすぎます（6MBまで）。別の写真でお試しください。', false);
      } else {
        msg('', true);
      }
    });
  });

  // コメントと任意項目の文字数（2026-12-19: 任意の欄にも効くよう、data-count の付いた欄すべてに）
  Array.prototype.forEach.call(form.querySelectorAll('textarea[maxlength][data-count]'), function (ta) {
    var out = document.getElementById(ta.getAttribute('data-count'));
    var max = +ta.getAttribute('maxlength');
    var upd = function () { if (out) out.textContent = ta.value.length + ' / ' + max + '文字'; };
    ta.addEventListener('input', upd);
    upd();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!form.reportValidity || form.reportValidity()) send();
  });
  function send() {
    if (btn) btn.disabled = true;
    msg('写真を準備しています…', true);
    Promise.resolve(busy).catch(function () {}).then(function () {
      var fd = new FormData(form);
      var f = input.files && input.files[0];
      if (resized) {
        fd.set('photo', resized.blob, 'photo.jpg');
      } else if (!f) {
        throw new Error('nofile');
      } else if (f.size > MAX_BYTES) {
        throw new Error('big');
      }
      msg('送信しています…（通信状況によっては数十秒かかります）', true);
      return fetch(form.action, { method: 'POST', body: fd, headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    }).then(function (r) {
      return r.json().catch(function () {
        return { ok: false, message: r.status === 413 ? '写真のファイルが大きすぎます（6MBまで）。' : '送信に失敗しました。時間をおいてお試しください。' };
      });
    }).then(function (j) {
      if (j && j.ok) {
        msg(j.message || '受け付けました。', true);
        form.reset();
        if (box) box.hidden = true;
        if (j.redirect) location.href = new URL(j.redirect, location.href).href;
      } else {
        msg((j && j.message) || '送信できませんでした。', false);
        if (btn) btn.disabled = false;
      }
    }).catch(function (err) {
      var m = err && err.message;
      msg(m === 'nofile' ? '写真を選んでください。' : m === 'big' ? '写真のファイルが大きすぎます（6MBまで）。' : '通信に失敗しました。電波の良いところで、もう一度お試しください。', false);
      if (btn) btn.disabled = false;
    });
  }
})();
