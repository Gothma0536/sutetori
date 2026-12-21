// ステトリ 管理画面「写真の審査」（/admin/photos/）。2026-12-13 第11次改修
// ログインは既存の /admin/ と共通（同じクッキー st_adm）。未ログインなら /admin/ のログイン画面へ送る。
//   GET  /admin/photos/?tab=pending|public|rejected  … 一覧（審査待ちが既定）
//   GET  /admin/photos/img/<id>                      … 審査用の画像（状態を問わず表示。ログイン必須）
//   POST /admin/photos/action                        … 承認・却下・非公開に戻す・削除（削除は R2 の画像も消す）
import { esc, fmtDate, htmlResponse, redirect, sameOrigin } from "../../_lib/core.js";
import { photoCarLabel, hasPhotos, adminAuthed, photoExtraItems } from "../../_lib/photos.js";

const TABS = [
  ["pending", "審査待ち"],
  ["public", "掲載中"],
  ["rejected", "却下・非公開"],
];
const STATUS_LABEL = { pending: "審査待ち", public: "掲載中", rejected: "却下・非公開" };

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  if (!env.ADMIN_PASSWORD) return page('<p class="bd-empty">管理パスワード（ADMIN_PASSWORD）が設定されていません。</p>', 503);
  if (request.method === "POST" && !sameOrigin(request)) return page("<p>送信元を確認できませんでした。</p>", 403);
  if (!(await adminAuthed(request, env))) {
    if (request.method === "GET" && path === "/admin/photos") return redirect("/admin/", 303);
    return page('<p>ログインが切れました。<a href="/admin/">ログインし直す</a></p>', 401);
  }
  if (!hasPhotos(env)) {
    return page('<p class="bd-empty">写真の保存先（R2 のバインディング PHOTOS）または D1 が設定されていません。作業記録の手順で R2 を作ってから使ってください。</p>', 503);
  }
  try {
    if (path === "/admin/photos/action" && request.method === "POST") return await action(context);
    const m = /^\/admin\/photos\/img\/([1-9]\d{0,9})$/.exec(path);
    if (m && request.method === "GET") return await image(context, Number(m[1]));
    if (path === "/admin/photos" && request.method === "GET") return await list(context, url);
  } catch (e) {
    console.error("admin photos error", e && e.stack || e);
    return page(`<p class="bd-empty">エラーが起きました: ${esc(String(e && e.message || e))}</p>`, 500);
  }
  return page('<p>ページが見つかりません。<a href="/admin/photos/">写真の審査へ</a></p>', 404);
}

function page(inner, status = 200) {
  return htmlResponse(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>写真の審査｜ステトリ</title><link rel="stylesheet" href="/assets/css/style.css"><script src="/assets/js/board.js" defer></script></head>
<body class="adm"><header class="adm-top"><div class="wrap"><p class="adm-brand"><a href="/admin/">ステトリ 管理画面</a></p><a class="adm-site" href="/photos/">写真ページを見る</a></div></header>
<main class="wrap adm-main" id="content">${inner}</main></body></html>`, status, { "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY" });
}

async function list(context, url) {
  const { env } = context;
  const tab = TABS.some(([k]) => k === url.searchParams.get("tab")) ? url.searchParams.get("tab") : "pending";
  const counts = await env.DB.prepare(`SELECT
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'public' THEN 1 ELSE 0 END) AS public,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected FROM photos`).first() || {};
  const order = tab === "public" ? "approved_at DESC, id DESC" : "id DESC";
  const { results } = await env.DB.prepare(`SELECT * FROM photos WHERE status = ?1 ORDER BY ${order} LIMIT 100`).bind(tab).all();
  const rows = results || [];
  const flash = { ok: "操作しました。", gone: "対象が見つかりませんでした（すでに削除済みの可能性があります）。" }[url.searchParams.get("m")] || "";
  const nav = `<a href="/admin/">掲示板・口コミ</a>` + TABS.map(([k, label]) =>
    `<a href="/admin/photos/?tab=${k}"${k === tab ? ' aria-current="page"' : ""}>写真: ${label}<span class="adm-n">${Number(counts[k]) || 0}</span></a>`).join("");
  return page(`<div class="adm-head"><h1 class="adm-h1">写真の審査</h1>
<form method="post" action="/admin/logout"><button type="submit" class="bd-btn-sub">ログアウト</button></form></div>
${flash ? `<p class="bd-flash bd-flash-ok" role="status">${esc(flash)}</p>` : ""}
<nav class="adm-tabs" aria-label="表示の切り替え">${nav}</nav>
<div class="adm-check"><p><strong>承認の前に確認すること</strong></p><ul>
<li>ナンバープレートが読める状態で写っていないか（隠してあれば可）。</li>
<li>人の顔・表札・住所が分かる景色など、個人や場所が特定されるものが写っていないか。</li>
<li>本人が撮った写真に見えるか（カタログ写真・他サイトの転載らしきものは承認しない）。</li>
<li>写真の向き（横倒しになっていないか）と、表示名・コメントの内容（市区町村・勤務先・家族の名前など、個人や場所が特定される記載がないか）。任意の項目（購入理由・実燃費・良かった点・不満点・おすすめ用品）も公開されるので、同じように確認してください。</li>
</ul><p>一つでも当てはまれば「却下」にしてください。却下した写真は公開されず、画像も配信されません。不要になったら「削除」で画像ごと消せます。</p></div>
${rows.length ? `<div class="adm-list">${rows.map((p) => card(p, tab)).join("")}</div>` : '<p class="bd-empty">該当する写真はありません。</p>'}
<p class="adm-note">「削除」は元に戻せません（データベースの記録と、保存してある画像の両方を消します）。迷うときは「却下」にしてください。</p>`);
}

function card(p, tab) {
  const btn = (op, label, cls = "") => `<button type="submit" name="op" value="${op}" class="bd-btn-sub ${cls}"${op === "delete" ? ' data-confirm="写真を完全に削除します（画像も消えます）。元に戻せません。よろしいですか？"' : ""}>${label}</button>`;
  const b = [];
  if (p.status === "pending") { b.push(btn("approve", "承認して掲載", "is-go")); b.push(btn("reject", "却下")); }
  if (p.status === "public") b.push(btn("reject", "非公開に戻す"));
  if (p.status === "rejected") b.push(btn("approve", "承認して掲載", "is-go"));
  b.push(btn("delete", "削除", "is-danger"));
  const link = p.status === "public" ? ` <a href="/photos/#ph-${p.id}">ページで見る</a>` : "";
  const kb = Math.round(Number(p.bytes) / 1024);
  return `<article class="adm-item adm-photo">
<a class="adm-photo-img" href="/admin/photos/img/${p.id}" target="_blank" rel="noopener"><img src="/admin/photos/img/${p.id}" alt="投稿 #${p.id} の写真" loading="lazy" width="${Number(p.width)}" height="${Number(p.height)}"></a>
<div class="adm-photo-info">
<p class="adm-where"><span class="bd-chip">写真 #${p.id}</span>${esc(photoCarLabel(p.car))}・${p.pref ? esc(p.pref) : "都道府県なし"}${link}</p>
<p class="adm-meta"><span class="adm-st st-${p.status === "public" ? "public" : p.status === "pending" ? "pending" : "hidden"}">${STATUS_LABEL[p.status] || esc(p.status)}</span><span>${esc(p.name)}</span><span>${fmtDate(p.created_at)}</span><span>${Number(p.width)}×${Number(p.height)}・${kb}KB</span><span class="adm-ip" title="IPのハッシュ（同じ人の連投の目安）">ID ${esc(String(p.ip_hash || "").slice(0, 8))}</span></p>
${p.flags ? `<p class="adm-flags"><span class="adm-flag">注意: ${esc(p.flags)}</span></p>` : ""}
<div class="adm-body">${esc(p.comment)}</div>
${extraHtml(p)}<p class="adm-meta"><span>連絡先（非公開）: ${p.email ? esc(p.email) : "なし"}</span>${p.ig_username ? `<span>Instagram（非公開）: @${esc(p.ig_username)}</span>` : ""}<span>応募条件への同意: ${p.consent ? "あり" : "なし"}</span></p>
<form method="post" action="/admin/photos/action" class="adm-actions"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="tab" value="${tab}">${b.join("")}</form>
</div></article>`;
}

// 2026-12-19 任意の5項目（入力があるものだけ。空なら「なし」と1行で示す）
function extraHtml(p) {
  const items = photoExtraItems(p);
  if (!items.length) return '<p class="adm-meta"><span>任意の項目（購入理由・実燃費・良かった点・不満点・おすすめ用品）: なし</span></p>\n';
  return '<dl class="adm-extra">' + items.map((it) => `<div><dt>${esc(it.label)}</dt><dd>${esc(it.value)}</dd></div>`).join("") + "</dl>\n";
}

async function image(context, id) {
  const { env } = context;
  const row = await env.DB.prepare("SELECT r2_key, mime FROM photos WHERE id = ?1").bind(id).first();
  const obj = row && await env.PHOTOS.get(row.r2_key);
  if (!obj) return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(obj.body, { headers: {
    "Content-Type": row.mime || "image/jpeg", "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff",
  } });
}

async function action(context) {
  const { request, env } = context;
  const form = await request.formData();
  const id = parseInt(String(form.get("id") || ""), 10);
  const op = String(form.get("op") || "");
  const tab = String(form.get("tab") || "pending").replace(/[^a-z]/g, "");
  const back = (m) => redirect(`/admin/photos/?tab=${tab}&m=${m}`);
  if (!id) return back("gone");
  const row = await env.DB.prepare("SELECT id, r2_key FROM photos WHERE id = ?1").bind(id).first();
  if (!row) return back("gone");
  if (op === "approve") {
    await env.DB.prepare("UPDATE photos SET status = 'public', approved_at = ?1 WHERE id = ?2").bind(Date.now(), id).run();
  } else if (op === "reject") {
    await env.DB.prepare("UPDATE photos SET status = 'rejected', approved_at = NULL WHERE id = ?1").bind(id).run();
  } else if (op === "delete") {
    await env.PHOTOS.delete(row.r2_key);
    await env.DB.prepare("DELETE FROM photos WHERE id = ?1").bind(id).run();
  } else {
    return back("gone");
  }
  return back("ok");
}
