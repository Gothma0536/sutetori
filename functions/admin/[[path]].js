// ステトリ 掲示板の簡易管理画面（/admin/）
// パスワードは Cloudflare Pages の環境変数（シークレット）ADMIN_PASSWORD。リポジトリには置かない。
// ログイン後は署名付きクッキー（8時間）。操作はすべて POST・同一オリジンのみ受け付ける。
import {
  DEALERS, esc, bodyHtml, fmtDate, boardBySlug, carLabel, useLabel, hasDB, hmacHex, timingSafeEqual,
  ipHash, htmlResponse, redirect, sameOrigin, stars,
} from "../_lib/core.js";

const COOKIE = "st_adm";
const SESSION_MS = 8 * 3600 * 1000;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_MAX = 8;

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/admin";
  if (!env.ADMIN_PASSWORD) {
    return page("管理画面", '<p class="bd-empty">管理パスワード（環境変数 ADMIN_PASSWORD）が設定されていないため、管理画面は使えません。</p>', 503);
  }
  if (!hasDB(env)) {
    return page("管理画面", '<p class="bd-empty">データベース（D1 のバインディング DB）が設定されていません。</p>', 503);
  }
  if (request.method === "POST" && !sameOrigin(request)) return page("管理画面", "<p>送信元を確認できませんでした。</p>", 403);
  if (path === "/admin/login" && request.method === "POST") return login(context);
  if (path === "/admin/logout" && request.method === "POST") {
    return redirect("/admin/", 303, cookie("", 0));
  }
  if (!(await authed(request, env))) return loginPage();
  if (path === "/admin/action" && request.method === "POST") return action(context);
  if (path === "/admin" && request.method === "GET") return dashboard(context, url);
  return page("管理画面", '<p>ページが見つかりません。<a href="/admin/">管理画面へ</a></p>', 404);
}

// ---------- 認証 ----------
function cookie(value, maxAgeSec) {
  return { "Set-Cookie": `${COOKIE}=${value}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}` };
}
async function sign(env, exp) {
  return await hmacHex(env.ADMIN_PASSWORD, "admin-session." + exp);
}
async function authed(request, env) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})`));
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now())) return false;
  return timingSafeEqual(m[2], await sign(env, exp));
}
async function login(context) {
  const { request, env } = context;
  const ih = await ipHash(request, env);
  const now = Date.now();
  const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_fails WHERE ip_hash = ?1 AND at > ?2")
    .bind(ih, now - FAIL_WINDOW_MS).first();
  if (Number(fails && fails.n) >= FAIL_MAX) {
    return loginPage("ログインの失敗が続いたため、15分ほど受け付けを止めています。", 429);
  }
  const form = await request.formData();
  const pw = String(form.get("password") || "");
  if (!timingSafeEqual(pw, env.ADMIN_PASSWORD)) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO admin_fails (ip_hash, at) VALUES (?1, ?2)").bind(ih, now),
      env.DB.prepare("DELETE FROM admin_fails WHERE at < ?1").bind(now - 24 * 3600 * 1000),
    ]);
    return loginPage("パスワードが違います。", 401);
  }
  const exp = now + SESSION_MS;
  return redirect("/admin/", 303, cookie(`${exp}.${await sign(env, exp)}`, SESSION_MS / 1000));
}

// ---------- 画面 ----------
function page(title, inner, status = 200, headers = {}) {
  return htmlResponse(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}｜ステトリ</title><link rel="stylesheet" href="/assets/css/style.css"><script src="/assets/js/board.js" defer></script></head>
<body class="adm"><header class="adm-top"><div class="wrap"><p class="adm-brand"><a href="/admin/">ステトリ 管理画面</a></p><span><a class="adm-site" href="/admin/photos/">写真の審査</a>　<a class="adm-site" href="/board/">掲示板を見る</a></span></div></header>
<main class="wrap adm-main" id="content">${inner}</main></body></html>`, status, { "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY", ...headers });
}
function loginPage(msg = "", status = 200) {
  return page("ログイン", `<h1 class="adm-h1">ログイン</h1>
${msg ? `<p class="bd-flash bd-flash-hold" role="alert">${esc(msg)}</p>` : ""}
<form method="post" action="/admin/login" class="bd-form adm-login">
<label class="bd-field"><span class="bd-label">管理パスワード</span><input type="password" name="password" required autocomplete="current-password"></label>
<button type="submit" class="btn btn-primary">ログイン</button>
</form>`, status);
}

const TABS = [
  ["pending", "保留キュー"],
  ["reported", "通報あり"],
  ["posts", "投稿（スレッド・返信）"],
  ["reviews", "店舗の口コミ"],
  ["hidden", "非表示中"],
];
const STATUS_LABEL = { public: "公開中", pending: "保留", hidden: "非表示" };

async function dashboard(context, url) {
  const { env } = context;
  const tab = TABS.some(([k]) => k === url.searchParams.get("tab")) ? url.searchParams.get("tab") : "pending";
  const counts = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM posts WHERE status = 'pending') + (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS pending,
      (SELECT COUNT(*) FROM posts WHERE report_count > 0 AND reports_cleared = 0) + (SELECT COUNT(*) FROM reviews WHERE report_count > 0 AND reports_cleared = 0) AS reported,
      (SELECT COUNT(*) FROM posts) AS posts, (SELECT COUNT(*) FROM reviews) AS reviews,
      (SELECT COUNT(*) FROM posts WHERE status = 'hidden') + (SELECT COUNT(*) FROM reviews WHERE status = 'hidden') AS hidden`).first();
  let posts = [], reviews = [];
  const P = `SELECT p.*, t.title, t.board FROM posts p JOIN threads t ON t.id = p.thread_id`;
  const R = `SELECT * FROM reviews`;
  if (tab === "pending") {
    posts = (await env.DB.prepare(`${P} WHERE p.status = 'pending' ORDER BY p.id DESC LIMIT 100`).all()).results;
    reviews = (await env.DB.prepare(`${R} WHERE status = 'pending' ORDER BY id DESC LIMIT 100`).all()).results;
  } else if (tab === "reported") {
    posts = (await env.DB.prepare(`${P} WHERE p.report_count > 0 AND p.reports_cleared = 0 ORDER BY p.report_count DESC, p.id DESC LIMIT 100`).all()).results;
    reviews = (await env.DB.prepare(`${R} WHERE report_count > 0 AND reports_cleared = 0 ORDER BY report_count DESC, id DESC LIMIT 100`).all()).results;
  } else if (tab === "posts") {
    posts = (await env.DB.prepare(`${P} ORDER BY p.id DESC LIMIT 100`).all()).results;
  } else if (tab === "reviews") {
    reviews = (await env.DB.prepare(`${R} ORDER BY id DESC LIMIT 100`).all()).results;
  } else if (tab === "hidden") {
    posts = (await env.DB.prepare(`${P} WHERE p.status = 'hidden' ORDER BY p.id DESC LIMIT 100`).all()).results;
    reviews = (await env.DB.prepare(`${R} WHERE status = 'hidden' ORDER BY id DESC LIMIT 100`).all()).results;
  }
  // 通報の理由（対象ごとにまとめる）
  const reasons = {};
  const ids = [...(posts || []).filter((p) => p.report_count > 0).map((p) => ["post", p.id]), ...(reviews || []).filter((r) => r.report_count > 0).map((r) => ["review", r.id])];
  if (ids.length) {
    const { results } = await env.DB.prepare(
      `SELECT target_type, target_id, reason, COUNT(*) AS n FROM reports WHERE resolved = 0 GROUP BY target_type, target_id, reason`
    ).all();
    for (const r of results || []) {
      const k = r.target_type + ":" + r.target_id;
      (reasons[k] = reasons[k] || []).push(`${r.reason}×${r.n}`);
    }
  }
  const flash = { ok: "操作しました。", gone: "対象が見つかりませんでした（すでに削除済みの可能性があります）。" }[url.searchParams.get("m")] || "";
  const nav = TABS.map(([k, label]) => `<a href="/admin/?tab=${k}"${k === tab ? ' aria-current="page"' : ""}>${label}<span class="adm-n">${Number(counts[k]) || 0}</span></a>`).join("");
  const items = [
    ...(posts || []).map((p) => postCard(p, reasons["post:" + p.id], tab)),
    ...(reviews || []).map((r) => reviewCard(r, reasons["review:" + r.id], tab)),
  ];
  return page("管理画面", `<div class="adm-head"><h1 class="adm-h1">掲示板の管理</h1>
<form method="post" action="/admin/logout"><button type="submit" class="bd-btn-sub">ログアウト</button></form></div>
${flash ? `<p class="bd-flash bd-flash-ok" role="status">${esc(flash)}</p>` : ""}
<nav class="adm-tabs" aria-label="表示の切り替え">${nav}</nav>
${items.length ? `<div class="adm-list">${items.join("")}</div>` : '<p class="bd-empty">該当する投稿はありません。</p>'}
<p class="adm-note">「削除」は元に戻せません（スレッドの最初の投稿を削除すると、スレッドごと返信も消えます）。迷うときは「非表示」にしてください。非表示はいつでも「公開に戻す」で戻せます。</p>`);
}

function buttons(type, id, status, reported, tab) {
  const b = [];
  const btn = (op, label, cls = "") => `<button type="submit" name="op" value="${op}" class="bd-btn-sub ${cls}"${op === "delete" ? ' data-confirm="完全に削除します。元に戻せません。よろしいですか？"' : ""}>${label}</button>`;
  if (status === "pending") { b.push(btn("approve", "承認して公開", "is-go")); b.push(btn("hide", "却下（非表示）")); }
  if (status === "public") b.push(btn("hide", "非表示にする"));
  if (status === "hidden") b.push(btn("approve", "公開に戻す", "is-go"));
  if (reported) b.push(btn("clear", "通報を確認済みにする"));
  b.push(btn("delete", "削除", "is-danger"));
  return `<form method="post" action="/admin/action" class="adm-actions"><input type="hidden" name="type" value="${type}"><input type="hidden" name="id" value="${id}"><input type="hidden" name="tab" value="${tab}">${b.join("")}</form>`;
}
function metaLine(x, extra) {
  return `<p class="adm-meta"><span class="adm-st st-${esc(x.status)}">${STATUS_LABEL[x.status] || esc(x.status)}</span>${extra}<span>${esc(x.name)}</span>${x.car ? `<span>${esc(carLabel(x.car))}</span>` : ""}<span>${fmtDate(x.created_at)}</span><span class="adm-ip" title="IPのハッシュ（同じ人の連投の目安）">ID ${esc(String(x.ip_hash || "").slice(0, 8))}</span></p>`;
}
function flags(x, reasons) {
  const f = [];
  if (x.hold_reason) f.push(`<span class="adm-flag">保留理由: ${esc(x.hold_reason)}</span>`);
  if (x.report_count > 0 && !x.reports_cleared) f.push(`<span class="adm-flag is-red">通報 ${Number(x.report_count)}件${reasons ? "（" + esc(reasons.join("、")) + "）" : ""}</span>`);
  return f.length ? `<p class="adm-flags">${f.join("")}</p>` : "";
}
function postCard(p, reasons, tab) {
  const b = boardBySlug(p.board);
  const where = p.is_op ? `スレッド作成「${esc(p.title)}」` : `返信 → 「${esc(p.title)}」`;
  const link = p.status === "public" ? ` <a href="/board/t/${p.thread_id}/#p-${p.id}">表示</a>` : "";
  return `<article class="adm-item"><p class="adm-where"><span class="bd-chip">${esc(b ? b.name : p.board)}</span>${where}${link}</p>
${metaLine(p, p.is_official ? '<span class="bd-official">編集部</span>' : "")}${flags(p, reasons)}
<div class="adm-body">${bodyHtml(p.body)}</div>${buttons("post", p.id, p.status, p.report_count > 0 && !p.reports_cleared, tab)}</article>`;
}
function reviewCard(r, reasons, tab) {
  const d = DEALERS[r.dealer_id];
  const link = r.status === "public" ? ` <a href="/dealers/${esc(r.dealer_id)}/#rv-${r.id}">表示</a>` : "";
  return `<article class="adm-item"><p class="adm-where"><span class="bd-chip">口コミ</span>${esc(d ? d[0] : r.dealer_id)}（${esc(d ? d[1] : "")}）${link}</p>
${metaLine(r, `<span class="rv-stars">${stars(r.rating)}</span>${r.use_type ? `<span>${esc(useLabel(r.use_type))}</span>` : ""}`)}${flags(r, reasons)}
<div class="adm-body">${bodyHtml(r.body)}</div>${buttons("review", r.id, r.status, r.report_count > 0 && !r.reports_cleared, tab)}</article>`;
}

// ---------- 操作 ----------
async function action(context) {
  const { request, env } = context;
  const form = await request.formData();
  const type = String(form.get("type") || "");
  const id = parseInt(String(form.get("id") || ""), 10);
  const op = String(form.get("op") || "");
  const tab = String(form.get("tab") || "pending").replace(/[^a-z]/g, "");
  const back = (m) => redirect(`/admin/?tab=${tab}&m=${m}`);
  if (!["post", "review"].includes(type) || !id) return back("gone");
  const table = type === "post" ? "posts" : "reviews";
  const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?1`).bind(id).first();
  if (!row) return back("gone");
  const now = Date.now();
  if (op === "approve") {
    await env.DB.prepare(`UPDATE ${table} SET status = 'public', hold_reason = NULL WHERE id = ?1`).bind(id).run();
    if (type === "post") {
      // 保留から公開したときは、スレッドの並び順（最終更新）を公開時刻に合わせる
      await env.DB.prepare("UPDATE threads SET bumped_at = MAX(bumped_at, ?1) WHERE id = ?2").bind(now, row.thread_id).run();
    }
  } else if (op === "hide") {
    await env.DB.prepare(`UPDATE ${table} SET status = 'hidden' WHERE id = ?1`).bind(id).run();
  } else if (op === "clear") {
    await env.DB.batch([
      env.DB.prepare(`UPDATE ${table} SET reports_cleared = 1 WHERE id = ?1`).bind(id),
      env.DB.prepare("UPDATE reports SET resolved = 1 WHERE target_type = ?1 AND target_id = ?2").bind(type, id),
    ]);
  } else if (op === "delete") {
    if (type === "post" && row.is_op) {
      const { results } = await env.DB.prepare("SELECT id FROM posts WHERE thread_id = ?1").bind(row.thread_id).all();
      const pids = (results || []).map((r) => r.id);
      const stmts = pids.map((pid) => env.DB.prepare("DELETE FROM reports WHERE target_type = 'post' AND target_id = ?1").bind(pid));
      stmts.push(env.DB.prepare("DELETE FROM posts WHERE thread_id = ?1").bind(row.thread_id));
      stmts.push(env.DB.prepare("DELETE FROM threads WHERE id = ?1").bind(row.thread_id));
      await env.DB.batch(stmts);
    } else {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM reports WHERE target_type = ?1 AND target_id = ?2").bind(type, id),
        env.DB.prepare(`DELETE FROM ${table} WHERE id = ?1`).bind(id),
      ]);
    }
  } else {
    return back("gone");
  }
  return back("ok");
}
