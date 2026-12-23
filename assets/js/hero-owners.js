// ステトリ: トップのヒーロー（2026-12-23 オーナー写真への差し替え／2026-12-24 「大1枚＋右列2枠」のトリミングなし割り付けへ変更）
// /photos/list.json（掲載中の写真の id・表示名・車種・都道府県・幅・高さ）を取得し、写真を2枚までランダムに選んで並べる。
//   枠の形は写真の縦横比から CSS の calc で割り付ける（写真はトリミングしない・ぼかし背景も使わない）。
//   PC: 左に大判1枚、右に縦積み2枠（写真1枚＋募集パネル）。スマホ: 大判を横幅いっぱい、その下に小2枠を横並び。
//   2件以上: ランダムに2枚（重複なし）。大判は縦横比の大きい（横長寄りの）方＝ヒーローが高くなりすぎないように
//   1件: 大判＋右列は（ブランドパネル＋募集パネル）
//   0件・取得失敗: 最初から入っているブランドパネルのまま（何も書き換えない）
//   幅・高さが取れない写真: 画像を先に読んで実寸を測る。それも無理なら 3:4 の枠に全体表示（contain）で収める
(function () {
  var box = document.querySelector("[data-hero-owners]");
  if (!box || !window.fetch) return;
  var hero = box.closest ? box.closest(".hero-photo") : null;
  if (!hero) return;
  var base = box.getAttribute("data-base") || "";   // トップなら "" （相対パスの接頭辞）
  var FALLBACK_RATIO = 0.75;                        // 寸法が取れないときの枠の縦横比（3:4）

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function src(p) { return "/photos/img/" + p.id + ".jpg"; }
  // 写真の縦横比（幅/高さ）。list.json の width/height が無ければ画像を読んで測る（4秒で諦める）
  function ratioOf(p) {
    var w = Number(p.width), h = Number(p.height);
    if (w > 0 && h > 0) return Promise.resolve({ r: w / h, w: w, h: h, known: true });
    return new Promise(function (resolve) {
      var done = false, img = new Image();
      function fin(v) { if (!done) { done = true; resolve(v); } }
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) fin({ r: img.naturalWidth / img.naturalHeight, w: img.naturalWidth, h: img.naturalHeight, known: true });
        else fin({ r: FALLBACK_RATIO, known: false });
      };
      img.onerror = function () { fin({ r: FALLBACK_RATIO, known: false }); };
      setTimeout(function () { fin({ r: FALLBACK_RATIO, known: false }); }, 4000);
      img.src = src(p);
    });
  }
  function photoSlot(slot, p, dim, main) {
    var a = el("a", "hc hc-ph " + slot + (dim.known ? "" : " hc-unk"));
    a.href = base + "photos/";
    var img = el("img");
    img.src = src(p);
    img.alt = p.name + "さんの" + p.car;
    img.decoding = "async";
    if (dim.known) { img.width = dim.w; img.height = dim.h; }
    if (main) img.setAttribute("fetchpriority", "high");
    a.appendChild(img);
    return a;
  }
  function recruitSlot(slot) {
    var a = el("a", "hc hc-rec " + slot);
    a.href = base + "photos/";
    var s = el("span", "hc-rec-in");
    var t = el("span", "hc-rec-t", "あなたの愛車も");
    t.appendChild(el("br"));
    t.appendChild(document.createTextNode("載せませんか"));
    s.appendChild(t);
    var go = el("span", "hc-rec-go", "写真を送る");
    go.appendChild(el("span", "arr", "→"));
    go.lastChild.setAttribute("aria-hidden", "true");
    s.appendChild(go);
    a.appendChild(s);
    return a;
  }
  // 掲載が1件のときの右上の枠: 最初から入っているブランドパネル（ロゴ＋副題）を小さく使い回す
  function brandSlot(slot) {
    var orig = box.querySelector(".hc-brand");
    var d = orig ? orig.cloneNode(true) : el("div", "hc hc-brand");
    d.className = "hc hc-brand hc-brand-s " + slot;
    return d;
  }

  fetch("/photos/list.json", { headers: { Accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); })
    .then(function (d) {
      var list = d && d.photos;
      if (!Array.isArray(list)) return;
      list = list.filter(function (p) { return p && Number(p.id) > 0 && p.name && p.car; });
      if (!list.length) return;
      var pick = shuffle(list.slice()).slice(0, 2);
      return Promise.all(pick.map(ratioOf)).then(function (dims) {
        // 大判は縦横比の大きい方（横長寄り）。同じなら元の（ランダムな）順
        if (pick.length === 2 && dims[1].r > dims[0].r) { pick.reverse(); dims.reverse(); }
        var a = dims[0].r, b = pick.length === 2 ? dims[1].r : a;
        var frag = document.createDocumentFragment();
        frag.appendChild(photoSlot("hc-main", pick[0], dims[0], true));
        frag.appendChild(pick[1] ? photoSlot("hc-s1", pick[1], dims[1], false) : brandSlot("hc-s1"));
        frag.appendChild(recruitSlot("hc-s2"));
        hero.style.setProperty("--a", a.toFixed(5));
        hero.style.setProperty("--b", b.toFixed(5));
        box.textContent = "";
        box.appendChild(frag);
        box.classList.add("is-photos");
        box.classList.remove("hc-fallback");
        box.removeAttribute("aria-hidden");
        hero.classList.add("is-jg");
        // 大判が正方形〜横長（a≧1）のとき: スマホ幅では写真が低くて見出しが載り切らないので、見出しを写真の上の濃紺の帯に出す（CSS の .is-wide）
        if (a >= 1) hero.classList.add("is-wide");
        var note = document.querySelector("[data-hero-note]");
        if (note) {
          var who = el("span", "hero-note-who", "オーナー：" + pick.map(function (p) { return p.name + "さん"; }).join("・"));
          note.appendChild(who);
          note.hidden = false;
          box.appendChild(note);   // 注記は写真の枠の中（大判の左下）に置く。位置の基準を枠にそろえるため
        }
      });
    })
    .catch(function () { /* 失敗時はブランドパネルのまま */ });
})();
