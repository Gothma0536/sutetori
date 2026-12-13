// ステトリ 掲示板・口コミの投稿受付（/api/thread・/api/reply・/api/review・/api/report）
// 通常の投稿は即時公開。NGワード・URL過多・連絡先らしき記載は「保留」にして管理画面で承認する。
// JS ありのフォームは JSON で、JS なしのフォームは 303 リダイレクト（エラー時は案内ページ）で応答する
import {
  BOARDS, CARS, USE_TYPES, DEALERS, LIMITS, DEFAULT_NAME, esc, clean, hasDB, ipHash, holdReason, nameError,
  rateCheck, wantsJson, sameOrigin, htmlResponse, jsonResponse, redirect, boardBySlug,
} from "../_lib/core.js";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const action = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, message: "POST only" }, 405);
  }
  if (!sameOrigin(request)) return fail(request, "送信元を確認できませんでした。ページを開き直してからお試しください。", 403);
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > LIMITS.requestBytes) return fail(request, "送信内容が大きすぎます。本文を短くしてください。", 413);
  if (!hasDB(context.env)) return fail(request, "掲示板は準備中です。公開まで、もうしばらくお待ちください。", 503);
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return fail(request, "送信内容を読み取れませんでした。", 400);
  }
  try {
    if (action === "thread") return await postThread(context, form);
    if (action === "reply") return await postReply(context, form);
    if (action === "review") return await postReview(context, form);
    if (action === "report") return await postReport(context, form);
  } catch (e) {
    console.error("api error", e && e.stack || e);
    return fail(request, "サーバーで問題が起きたため、投稿できませんでした。時間をおいてお試しください。", 500);
  }
  return fail(request, "不明な操作です。", 404);
}

// ---------- 応答 ----------
function done(request, location, message, status = "ok") {
  if (wantsJson(request)) return jsonResponse({ ok: true, status, message, redirect: location });
  return redirect(location);
}
function fail(request, message, code = 400) {
  if (wantsJson(request)) return jsonResponse({ ok: false, message }, code);
  return htmlResponse(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>投稿できませんでした｜ステトリ</title><link rel="stylesheet" href="/assets/css/style.css"></head>
<body><main class="wrap bd-fail" id="content"><p class="page-fr" lang="en">Sorry</p><h1>投稿できませんでした</h1><p>${esc(message)}</p><p>ブラウザの「戻る」で入力画面に戻ると、書いた内容が残っていることが多いです。</p><p><a class="btn btn-ghost" href="/board/">掲示板のトップへ</a></p></main></body></html>`, code);
}
// ハニーポット（人には見えない入力欄）に何か入っていたら、ボットとみなして保存せずに成功のふりをする
function isBot(form) {
  return clean(form.get("website"), 200) !== "";
}

// ---------- 共通の入力チェック ----------
function readCommon(form) {
  const body = clean(form.get("body"), LIMITS.body);
  let name = clean(form.get("name"), LIMITS.name).replace(/\s+/g, " ");
  const car = String(form.get("car") || "");
  if (body.length < LIMITS.bodyMin) return { error: `本文を${LIMITS.bodyMin}文字以上で書いてください。` };
  if (body.length > LIMITS.body) return { error: `本文は${LIMITS.body}文字以内で書いてください。` };
  if (name.length > LIMITS.name) return { error: `ハンドル名は${LIMITS.name}文字以内にしてください。` };
  if (name) {
    const ne = nameError(name);
    if (ne) return { error: ne };
  }
  if (car && !CARS.some((c) => c.key === car)) return { error: "車種の選択が正しくありません。" };
  return { body, name: name || DEFAULT_NAME, car: car || null };
}

async function guard(context) {
  const ih = await ipHash(context.request, context.env);
  const now = Date.now();
  const rate = await rateCheck(context.env, ih, now);
  return { ih, now, rate };
}

// ---------- スレッドを立てる ----------
async function postThread(context, form) {
  const { request, env } = context;
  const board = boardBySlug(String(form.get("board") || ""));
  if (!board) return fail(request, "板の指定が正しくありません。");
  if (isBot(form)) return done(request, `/board/${board.slug}/?m=pending`, "投稿を受け付けました。", "hold");
  const title = clean(form.get("title"), LIMITS.title).replace(/\s+/g, " ");
  if (title.length < 2) return fail(request, "タイトルを2文字以上で書いてください。");
  if (title.length > LIMITS.title) return fail(request, `タイトルは${LIMITS.title}文字以内で書いてください。`);
  const c = readCommon(form);
  if (c.error) return fail(request, c.error);
  const g = await guard(context);
  if (g.rate) return fail(request, g.rate, 429);
  const hold = holdReason(title, c.body, c.name) + (/(https?:\/\/|www\.)/i.test(title) ? "／タイトルにURL" : "");
  const status = hold ? "pending" : "public";
  const t = await env.DB.prepare(
    "INSERT INTO threads (board, title, created_at, bumped_at) VALUES (?1, ?2, ?3, ?3)"
  ).bind(board.slug, title, g.now).run();
  const tid = t.meta.last_row_id;
  const p = await env.DB.prepare(
    `INSERT INTO posts (thread_id, is_op, name, car, body, status, hold_reason, ip_hash, created_at)
     VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  ).bind(tid, c.name, c.car, c.body, status, hold || null, g.ih, g.now).run();
  if (status === "pending") {
    return done(request, `/board/${board.slug}/?m=pending`, "投稿を受け付けました。内容を確認したうえで公開します。", "hold");
  }
  return done(request, `/board/t/${tid}/?m=posted#p-${p.meta.last_row_id}`, "スレッドを立てました。");
}

// ---------- 返信 ----------
async function postReply(context, form) {
  const { request, env } = context;
  const tid = parseInt(String(form.get("thread_id") || ""), 10);
  if (!tid) return fail(request, "返信先のスレッドが見つかりません。");
  const t = await env.DB.prepare(
    `SELECT t.id, t.board, (SELECT COUNT(*) FROM posts r WHERE r.thread_id = t.id) AS n
       FROM threads t JOIN posts p ON p.thread_id = t.id AND p.is_op = 1 WHERE t.id = ?1 AND p.status = 'public'`
  ).bind(tid).first();
  if (!t) return fail(request, "返信先のスレッドが見つかりません（削除された可能性があります）。", 404);
  if (isBot(form)) return done(request, `/board/t/${tid}/?m=pending`, "投稿を受け付けました。", "hold");
  if (Number(t.n) > LIMITS.repliesMax) return fail(request, "このスレッドは返信の上限に達しました。新しいスレッドを立ててください。");
  const c = readCommon(form);
  if (c.error) return fail(request, c.error);
  const g = await guard(context);
  if (g.rate) return fail(request, g.rate, 429);
  const hold = holdReason(c.body, c.name);
  const status = hold ? "pending" : "public";
  const p = await env.DB.prepare(
    `INSERT INTO posts (thread_id, is_op, name, car, body, status, hold_reason, ip_hash, created_at)
     VALUES (?1, 0, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  ).bind(tid, c.name, c.car, c.body, status, hold || null, g.ih, g.now).run();
  if (status === "pending") {
    return done(request, `/board/t/${tid}/?m=pending#reply`, "投稿を受け付けました。内容を確認したうえで公開します。", "hold");
  }
  await env.DB.prepare("UPDATE threads SET bumped_at = ?1 WHERE id = ?2").bind(g.now, tid).run();
  return done(request, `/board/t/${tid}/?m=posted#p-${p.meta.last_row_id}`, "返信しました。");
}

// ---------- 店舗の口コミ ----------
async function postReview(context, form) {
  const { request, env } = context;
  const did = String(form.get("dealer_id") || "");
  if (!Object.prototype.hasOwnProperty.call(DEALERS, did)) return fail(request, "店舗の指定が正しくありません。");
  if (isBot(form)) return done(request, `/dealers/${did}/?m=pending`, "投稿を受け付けました。", "hold");
  const rating = parseInt(String(form.get("rating") || ""), 10);
  if (!(rating >= 1 && rating <= 5)) return fail(request, "総合評価（★1〜5）を選んでください。");
  const use = String(form.get("use_type") || "");
  if (use && !USE_TYPES.some((u) => u.key === use)) return fail(request, "利用の種類の選択が正しくありません。");
  const c = readCommon(form);
  if (c.error) return fail(request, c.error);
  const g = await guard(context);
  if (g.rate) return fail(request, g.rate, 429);
  const dup = await env.DB.prepare(
    "SELECT id FROM reviews WHERE dealer_id = ?1 AND ip_hash = ?2 AND created_at > ?3 LIMIT 1"
  ).bind(did, g.ih, g.now - LIMITS.reviewSameStoreDays * 86400 * 1000).first();
  if (dup) return fail(request, `同じ店舗への口コミは${LIMITS.reviewSameStoreDays}日に1回までにしています。`, 429);
  const hold = holdReason(c.body, c.name);
  const status = hold ? "pending" : "public";
  const r = await env.DB.prepare(
    `INSERT INTO reviews (dealer_id, rating, use_type, name, car, body, status, hold_reason, ip_hash, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
  ).bind(did, rating, use || null, c.name, c.car, c.body, status, hold || null, g.ih, g.now).run();
  if (status === "pending") {
    return done(request, `/dealers/${did}/?m=pending#reviews`, "口コミを受け付けました。内容を確認したうえで公開します。", "hold");
  }
  return done(request, `/dealers/${did}/?m=reviewed#rv-${r.meta.last_row_id}`, "口コミを投稿しました。");
}

// ---------- 通報 ----------
async function postReport(context, form) {
  const { request, env } = context;
  const type = String(form.get("type") || "");
  const id = parseInt(String(form.get("id") || ""), 10);
  const reason = clean(form.get("reason"), 40) || "その他";
  if (!["post", "review"].includes(type) || !id) return fail(request, "通報の対象が見つかりません。");
  const table = type === "post" ? "posts" : "reviews";
  const target = await env.DB.prepare(`SELECT id FROM ${table} WHERE id = ?1`).bind(id).first();
  if (!target) return fail(request, "通報の対象が見つかりません（すでに削除された可能性があります）。", 404);
  const ih = await ipHash(request, env);
  const dup = await env.DB.prepare(
    "SELECT id FROM reports WHERE target_type = ?1 AND target_id = ?2 AND ip_hash = ?3 LIMIT 1"
  ).bind(type, id, ih).first();
  if (!dup) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO reports (target_type, target_id, reason, ip_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)")
        .bind(type, id, reason, ih, Date.now()),
      env.DB.prepare(`UPDATE ${table} SET report_count = report_count + 1 WHERE id = ?1`).bind(id),
    ]);
  }
  // 戻り先: 同じサイト内の元ページ（なければ掲示板トップ）
  let back = "/board/";
  try {
    const ref = new URL(request.headers.get("Referer") || "");
    if (ref.host === new URL(request.url).host) back = ref.pathname;
  } catch (e) { /* noop */ }
  return done(request, `${back}?m=reported`, "通報を受け付けました。編集部で内容を確認します。");
}
