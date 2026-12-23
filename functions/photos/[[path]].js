// ステトリ「みんなの写真」（/photos/ 配下）
//   GET  /photos/              … 器（build.py が生成した静的ページ）に、承認済みの写真を差し込んで返す
//   GET  /photos/img/<id>.jpg  … 承認済みの写真だけを R2 から配信する（審査待ち・却下は 404）
//   POST /photos/submit        … 投稿の受付（必ず審査待ちで保存。公開は管理画面で承認したときだけ）
import {
  esc, clean, ipHash, sameOrigin, wantsJson, htmlResponse, jsonResponse, redirect, shell, fill,
} from "../_lib/core.js";
import {
  PHOTO_CARS, PHOTO_PREFS, PHOTO_EXTRA, PHOTO_FUEL, PHOTO_LIMITS, hasPhotos, parseFuel, sniff, cleanJpeg, cleanPng, photoHoldFlags, photoNameError, validEmail,
  photoRateCheck, photoCardHtml, photoFlashHtml, photoCarLabel,
} from "../_lib/photos.js";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean); // ["photos", ...]
  try {
    if (parts.length === 2 && parts[1] === "submit") {
      if (request.method !== "POST") return redirect("/photos/#submit", 303);
      return await submit(context);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405 });
    if (parts.length === 1) {
      if (!url.pathname.endsWith("/")) return redirect("/photos/" + url.search, 308);
      return await gallery(context, url);
    }
    if (parts.length === 2 && parts[1] === "list.json") return await listJson(context);
    if (parts.length === 3 && parts[1] === "img") return await image(context, parts[2]);
  } catch (e) {
    console.error("photos error", e && e.stack || e);
    if (parts.length === 2 && parts[1] === "submit") return fail(request, "サーバーで問題が起きたため、受け付けられませんでした。時間をおいてお試しください。", 500);
    return context.next();
  }
  return context.next();
}

// ---------- ギャラリー ----------
async function gallery(context, url) {
  const { env } = context;
  let html = await shell(context, "/photos/");
  html = fill(html, "flash", photoFlashHtml(url));
  if (!hasPhotos(env)) {
    html = fill(html, "gallery", '<p class="ph-empty"><strong>写真の受け付けは準備中です。</strong>もうしばらくお待ちください。</p>');
    html = fill(html, "formstate", '<p class="bd-flash bd-flash-hold">写真の受け付けは準備中です。</p>');
    return htmlResponse(html);
  }
  const page = Math.max(1, Math.min(500, parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const { results } = await env.DB.prepare(
    `SELECT id, name, car, pref, comment, reason, fuel_kmpl, good_points, bad_points, gear, width, height, mime, created_at, approved_at FROM photos
      WHERE status = 'public' ORDER BY approved_at DESC, id DESC LIMIT ?1 OFFSET ?2`
  ).bind(PHOTO_LIMITS.perPage + 1, (page - 1) * PHOTO_LIMITS.perPage).all();
  const rows = results || [];
  const more = rows.length > PHOTO_LIMITS.perPage;
  const list = rows.slice(0, PHOTO_LIMITS.perPage);
  let body;
  if (list.length) {
    body = '<ul class="ph-grid">' + list.map((p, i) => photoCardHtml(p, i)).join("") + "</ul>";
    if (page > 1 || more) {
      body += '<nav class="bd-pager" aria-label="ページ送り">'
        + (page > 1 ? `<a class="btn btn-ghost" href="./${page > 2 ? "?page=" + (page - 1) : ""}#gallery">← 新しい掲載</a>` : "<span></span>")
        + `<span class="bd-pager-n">${page}ページ目</span>`
        + (more ? `<a class="btn btn-ghost" href="./?page=${page + 1}#gallery">前の掲載 →</a>` : "<span></span>")
        + "</nav>";
    }
  } else if (page === 1) {
    body = '<div class="ph-empty"><p class="ph-empty-h">最初のオーナーを募集中です</p>'
      + '<p>まだ掲載しているオーナーはいません。ベルランゴ／リフター／ドブロの写真と、この車とのことを数行、送ってください。</p>'
      + '<p><a class="btn btn-primary" href="#submit">写真とコメントを送る<span class="arr" aria-hidden="true">↓</span></a></p></div>';
  } else {
    body = '<p class="ph-empty">このページに掲載しているオーナーはいません。<a href="./">最初のページへ</a></p>';
  }
  html = fill(html, "gallery", body);
  html = fill(html, "formstate", "");
  if (page > 1) html = html.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">');
  return htmlResponse(html);
}

// ---------- 掲載中写真の一覧（トップのヒーロー用・2026-12-23） ----------
// 返す項目は id・表示名・車種ラベル・都道府県・写真の幅と高さ（px）だけ（メールアドレス・コメント・IP等は返さない）。status='public' のみ。
// 幅・高さ（2026-12-24 追加）はヒーローの枠を写真の縦横比どおりに割り付けるためのもの（値は受付時に画像本体から読んだ photos.width/height）
// 画像のURLは /photos/img/<id>.jpg（拡張子が mime と違っても配信側は Content-Type を正しく返す）
async function listJson(context) {
  const { env } = context;
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" };
  if (!hasPhotos(env)) return new Response(JSON.stringify({ photos: [] }), { headers });
  const { results } = await env.DB.prepare(
    "SELECT id, name, car, pref, width, height FROM photos WHERE status = 'public' ORDER BY approved_at DESC, id DESC LIMIT 100"
  ).all();
  const photos = (results || []).map((p) => ({
    id: Number(p.id), name: String(p.name || ""), car: photoCarLabel(p.car), pref: String(p.pref || ""),
    width: Number(p.width) || 0, height: Number(p.height) || 0,
  }));
  return new Response(context.request.method === "HEAD" ? null : JSON.stringify({ photos }), { headers });
}

// ---------- 画像の配信（承認済みのみ） ----------
async function image(context, file) {
  const { env, request } = context;
  const m = /^([1-9]\d{0,9})\.(jpg|png)$/.exec(file);
  if (!m || !hasPhotos(env)) return new Response("Not Found", { status: 404 });
  const row = await env.DB.prepare("SELECT r2_key, mime FROM photos WHERE id = ?1 AND status = 'public'").bind(Number(m[1])).first();
  if (!row) return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const obj = await env.PHOTOS.get(row.r2_key);
  if (!obj) return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const headers = new Headers({
    "Content-Type": row.mime || "image/jpeg",
    // 非公開に戻したときに長く残らないよう、端末・CDN とも1時間までにしておく
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  });
  if (obj.httpEtag) headers.set("ETag", obj.httpEtag);
  if (request.method === "HEAD") return new Response(null, { headers });
  return new Response(obj.body, { headers });
}

// ---------- 投稿の受付 ----------
function done(request, location, message) {
  if (wantsJson(request)) return jsonResponse({ ok: true, status: "hold", message, redirect: location });
  return redirect(location);
}
function fail(request, message, code = 400) {
  if (wantsJson(request)) return jsonResponse({ ok: false, message }, code);
  return htmlResponse(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>送信できませんでした｜ステトリ</title><link rel="stylesheet" href="/assets/css/style.css"></head>
<body><main class="wrap bd-fail" id="content"><p class="page-fr" lang="en">Sorry</p><h1>写真を送信できませんでした</h1><p>${esc(message)}</p><p>ブラウザの「戻る」で入力画面に戻ると、書いた内容が残っていることが多いです（写真はもう一度選び直してください）。</p><p><a class="btn btn-ghost" href="/photos/#submit">「みんなの写真」へ戻る</a></p></main></body></html>`, code);
}

async function submit(context) {
  const { request, env } = context;
  if (!sameOrigin(request)) return fail(request, "送信元を確認できませんでした。ページを開き直してからお試しください。", 403);
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > PHOTO_LIMITS.requestBytes) return fail(request, "写真のファイルが大きすぎます（6MBまで）。", 413);
  if (!hasPhotos(env)) return fail(request, "写真の受け付けは準備中です。もうしばらくお待ちください。", 503);
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return fail(request, "送信内容を読み取れませんでした。", 400);
  }
  // ハニーポット（人には見えない入力欄）に何か入っていたら、保存せずに受け付けたふりをする
  if (clean(form.get("website"), 200) !== "") return done(request, "/photos/?m=photo#top-flash", "受け付けました。");

  const name = clean(form.get("name"), PHOTO_LIMITS.name).replace(/\s+/g, " ");
  const car = String(form.get("car") || "");
  const pref = String(form.get("pref") || "");
  // コメントは数行書ける欄なので、空行は1つまで残す（3つ以上続く改行を2つに詰める）
  const comment = clean(form.get("comment"), PHOTO_LIMITS.comment).replace(/\n{3,}/g, "\n\n");
  const email = clean(form.get("email"), PHOTO_LIMITS.email);
  // 2026-12-19 任意の5項目（購入理由・実燃費・良かった点・不満点・おすすめ用品）。空欄は null で保存する
  const extra = {};
  for (const f of PHOTO_EXTRA) {
    if (f.key === "fuel_kmpl") continue;
    const v = clean(form.get(f.key), f.max + 50).replace(/\n{3,}/g, "\n\n");
    if (v.length > f.max) return fail(request, `${f.label}は${f.max}文字以内で書いてください。`);
    // ブラウザ自動入力でメールアドレス単体が入った任意項目は保存しない（公開欄への混入防止）
    extra[f.key] = (!v || validEmail(v) || (email && v.toLowerCase() === email.toLowerCase())) ? null : v;
  }
  // 2026-12-21 Instagramアカウント名（任意・非公開）。先頭の@を外し、半角英数字・ドット・アンダースコアの1〜30文字だけ保存する。
  // 形式に合わない値（メールアドレス形式を含む）は null にして保存しない（応募自体は失敗させない）
  const igRaw = clean(form.get("ig_username"), 60).replace(/^@+/, "");
  const igUsername = /^[A-Za-z0-9._]{1,30}$/.test(igRaw) ? igRaw : null;
  const fuel = parseFuel(form.get("fuel_kmpl"));
  if (Number.isNaN(fuel)) return fail(request, `実燃費は${PHOTO_FUEL.min}〜${PHOTO_FUEL.max}の数字（km/L）で書いてください（例: 15.2）。空欄でも送れます。`);
  if (!name) return fail(request, "表示名を書いてください。");
  if (name.length > PHOTO_LIMITS.name) return fail(request, `表示名は${PHOTO_LIMITS.name}文字以内にしてください。`);
  const ne = photoNameError(name);
  if (ne) return fail(request, ne);
  if (!PHOTO_CARS.some((c) => c.key === car)) return fail(request, "車種を選んでください。");
  if (!PHOTO_PREFS.includes(pref)) return fail(request, "お住まいの都道府県を選んでください。");
  if (comment.length < PHOTO_LIMITS.commentMin) return fail(request, `コメントを${PHOTO_LIMITS.commentMin}文字以上で書いてください（この車を選んだ理由や、乗ってからのことなど）。`);
  if (comment.length > PHOTO_LIMITS.comment) return fail(request, `コメントは${PHOTO_LIMITS.comment}文字以内で書いてください。`);
  if (email && (email.length > PHOTO_LIMITS.email || !validEmail(email))) return fail(request, "メールアドレスの形が正しくありません（任意の欄なので、空欄でも送れます）。");
  for (const k of ["agree_own", "agree_plate", "agree_use"]) {
    if (String(form.get(k) || "") !== "1") return fail(request, "応募条件の3つの確認欄に、すべてチェックを入れてください。");
  }
  const file = form.get("photo");
  if (!file || typeof file === "string" || !file.size) return fail(request, "写真を選んでください。");
  if (file.size > PHOTO_LIMITS.fileBytes) return fail(request, "写真のファイルが大きすぎます（6MBまで）。", 413);
  const raw = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(raw);
  if (!kind) return fail(request, "JPEG または PNG の写真を選んでください。", 415);
  const img = kind === "jpeg" ? cleanJpeg(raw) : cleanPng(raw);
  if (!img) return fail(request, "写真のファイルを読み取れませんでした。別の写真でお試しください。", 415);
  const long = Math.max(img.width, img.height), short = Math.min(img.width, img.height);
  if (long > PHOTO_LIMITS.maxEdge) return fail(request, `写真の縦横が大きすぎます（長い辺${PHOTO_LIMITS.maxEdge}px まで）。`, 413);
  if (short < PHOTO_LIMITS.minEdge) return fail(request, `写真が小さすぎます（短い辺${PHOTO_LIMITS.minEdge}px 以上の写真を送ってください）。`);

  const ih = await ipHash(request, env);
  const now = Date.now();
  const rate = await photoRateCheck(env, ih, now);
  if (rate) return fail(request, rate, 429);

  const d = new Date(now + 9 * 3600 * 1000);
  const key = `photos/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${img.ext}`;
  await env.PHOTOS.put(key, img.bytes, { httpMetadata: { contentType: img.mime } });
  const flags = photoHoldFlags(name, comment, extra.reason || "", extra.good_points || "", extra.bad_points || "", extra.gear || "");
  try {
    await env.DB.prepare(
      `INSERT INTO photos (status, name, car, pref, comment, email, r2_key, mime, width, height, bytes, flags, consent, ip_hash, created_at,
                          reason, fuel_kmpl, good_points, bad_points, gear, ig_username)
       VALUES ('pending', ?1, ?2, ?13, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, ?11, ?12, ?14, ?15, ?16, ?17, ?18, ?19)`
    ).bind(name, car, comment, email || null, key, img.mime, img.width, img.height, img.bytes.length, flags || null, ih, now, pref,
      extra.reason, fuel, extra.good_points, extra.bad_points, extra.gear, igUsername).run();
  } catch (e) {
    // D1 に書けなかったときは、R2 に置いた画像を残さない（宙に浮いた画像を作らない）
    try { await env.PHOTOS.delete(key); } catch (e2) { /* noop */ }
    throw e;
  }
  return done(request, "/photos/?m=photo#top-flash", "写真を受け付けました。編集部で確認してから掲載します。");
}
