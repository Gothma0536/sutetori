// ステトリ: トップのヒーロー（2026-12-23 オーナー写真への差し替え）
// /photos/list.json（掲載中の写真の id・表示名・車種・都道府県だけ）を取得し、コラージュの3枠へランダムに割り当てる。
//   3件以上: ランダムに3枚（重複なし）／1〜2件: あるだけ表示し、空き枠は「あなたの愛車も載せませんか」の募集パネル
//   0件・取得失敗: 最初から入っているブランドパネルのまま（何も書き換えない）
(function () {
  var box = document.querySelector("[data-hero-owners]");
  if (!box || !window.fetch) return;
  var base = box.getAttribute("data-base") || "";   // トップなら "" （相対パスの接頭辞）
  var SLOTS = ["hc-main", "hc-sea", "hc-door"];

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
  function photoSlot(slot, p) {
    var a = el("a", "hc hc-ph " + slot);
    a.href = base + "photos/";
    // トリミングしない見せ方: 下に同じ写真をぼかして敷き（装飾・読み上げ対象外）、上に写真全体を contain で置く
    var src = "/photos/img/" + p.id + ".jpg";
    var bg = el("img", "hc-bg");
    bg.src = src; bg.alt = ""; bg.setAttribute("aria-hidden", "true"); bg.decoding = "async";
    if (slot !== "hc-main") bg.loading = "lazy";
    a.appendChild(bg);
    var img = el("img", "hc-fg");
    img.src = src;
    img.alt = p.name + "さんの" + p.car;
    img.decoding = "async";
    if (slot === "hc-main") img.setAttribute("fetchpriority", "high"); else img.loading = "lazy";
    a.appendChild(img);
    return a;
  }
  function recruitSlot(slot) {
    var a = el("a", "hc hc-rec " + slot);
    a.href = base + "photos/";
    var s = el("span", "hc-rec-in");
    s.appendChild(el("span", "hc-rec-t", "あなたの愛車も載せませんか"));
    var go = el("span", "hc-rec-go", "写真を送る");
    go.appendChild(el("span", "arr", "→"));
    go.lastChild.setAttribute("aria-hidden", "true");
    s.appendChild(go);
    a.appendChild(s);
    return a;
  }

  fetch("/photos/list.json", { headers: { Accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); })
    .then(function (d) {
      var list = d && d.photos;
      if (!Array.isArray(list)) return;
      list = list.filter(function (p) { return p && Number(p.id) > 0 && p.name && p.car; });
      if (!list.length) return;
      var pick = shuffle(list.slice()).slice(0, 3);
      var frag = document.createDocumentFragment();
      SLOTS.forEach(function (slot, i) { frag.appendChild(pick[i] ? photoSlot(slot, pick[i]) : recruitSlot(slot)); });
      box.textContent = "";
      box.appendChild(frag);
      box.classList.add("is-photos");
      box.removeAttribute("aria-hidden");
      var note = document.querySelector("[data-hero-note]");
      if (note) {
        var who = el("span", "hero-note-who", "オーナー：" + pick.map(function (p) { return p.name + "さん"; }).join("・"));
        note.appendChild(who);
        note.hidden = false;
      }
    })
    .catch(function () { /* 失敗時はブランドパネルのまま */ });
})();
