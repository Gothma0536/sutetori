// ステトリ 掲示板の表示（/board/ 配下）。器のHTMLは build.py が生成した静的ページで、ここでは一覧・本文を差し込むだけ
import {
  BOARDS, BASE, LIMITS, esc, bodyHtml, fmtDate, isoDate, boardBySlug, carLabel, hasDB,
  htmlResponse, redirect, shell, fill, replaceAllText, flashHtml, unavailableHtml, reportForm,
  boardStats, threadList, recentReviews, threadItemsHtml, reviewItemHtml,
} from "../_lib/core.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const parts = url.pathname.split("/").filter(Boolean); // ["board", ...]
  try {
    if (parts.length === 1) return await boardTop(context, url);
    if (parts.length === 2 && boardBySlug(parts[1])) {
      if (!url.pathname.endsWith("/")) return redirect(url.pathname + "/" + url.search, 308);
      return await boardPage(context, url, boardBySlug(parts[1]));
    }
    if (parts.length === 3 && parts[1] === "t" && /^[1-9]\d{0,9}$/.test(parts[2])) {
      if (!url.pathname.endsWith("/")) return redirect(url.pathname + "/" + url.search, 308);
      return await threadPage(context, url, Number(parts[2]));
    }
  } catch (e) {
    console.error("board error", e && e.stack || e);
    return context.next();
  }
  return notFound(context);
}

async function notFound(context) {
  let html = await shell(context, "/board/t/_/");
  html = applyThreadMeta(html, "ページが見つかりません", "ページが見つかりません", "", "", "");
  html = fill(html, "thread", '<p class="bd-empty">お探しのスレッドは見つかりませんでした。削除されたか、URLが間違っている可能性があります。<br><a href="/board/">掲示板のトップへ戻る</a></p>');
  html = fill(html, "replyform", "");
  html = html.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex">');
  return htmlResponse(html, 404);
}

async function boardTop(context, url) {
  let html = await shell(context, "/board/");
  html = fill(html, "flash", flashHtml(url));
  if (!hasDB(context.env)) {
    html = fill(html, "latest", unavailableHtml());
    html = fill(html, "reviews", "");
    return htmlResponse(html);
  }
  const [stats, latest, reviews] = await Promise.all([
    boardStats(context.env), threadList(context.env, null, 10, 0), recentReviews(context.env, 5),
  ]);
  for (const b of BOARDS) {
    const s = stats[b.slug];
    const txt = s ? `スレッド ${s.n}件・最終更新 ${fmtDate(s.last)}` : "スレッドはまだありません";
    html = fill(html, "stat-" + b.slug, esc(txt));
  }
  html = fill(html, "latest", latest.length ? threadItemsHtml(latest, { showBoard: true }) : '<p class="bd-empty">まだスレッドがありません。</p>');
  html = fill(html, "reviews", reviews.length
    ? '<ul class="rv-list">' + reviews.map((r) => reviewItemHtml(r, { showStore: true, noReport: true })).join("") + "</ul>"
    : '<p class="bd-empty">まだ口コミがありません。<a href="/dealers/">ディーラー一覧</a>から店舗を選んで、最初の口コミを書いてみてください。</p>');
  return htmlResponse(html);
}

async function boardPage(context, url, board) {
  let html = await shell(context, `/board/${board.slug}/`);
  html = fill(html, "flash", flashHtml(url));
  if (!hasDB(context.env)) {
    html = fill(html, "threads", unavailableHtml());
    html = fill(html, "reviews", "");
    return htmlResponse(html);
  }
  const page = Math.max(1, Math.min(1000, parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const rows = await threadList(context.env, board.slug, LIMITS.perPage + 1, (page - 1) * LIMITS.perPage);
  const more = rows.length > LIMITS.perPage;
  const list = rows.slice(0, LIMITS.perPage);
  let body = list.length ? threadItemsHtml(list) : (page === 1
    ? '<p class="bd-empty">この板にはまだスレッドがありません。下のフォームから最初のスレッドを立ててみてください。</p>'
    : '<p class="bd-empty">このページにはスレッドがありません。</p>');
  if (page > 1 || more) {
    body += '<nav class="bd-pager" aria-label="ページ送り">'
      + (page > 1 ? `<a class="btn btn-ghost" href="./${page > 2 ? "?page=" + (page - 1) : ""}">← 新しいスレッド</a>` : "<span></span>")
      + `<span class="bd-pager-n">${page}ページ目</span>`
      + (more ? `<a class="btn btn-ghost" href="./?page=${page + 1}">古いスレッド →</a>` : "<span></span>")
      + "</nav>";
  }
  html = fill(html, "threads", body);
  if (board.slug === "dealers") {
    const reviews = await recentReviews(context.env, 10);
    html = fill(html, "reviews", reviews.length
      ? '<ul class="rv-list">' + reviews.map((r) => reviewItemHtml(r, { showStore: true })).join("") + "</ul>"
      : '<p class="bd-empty">まだ口コミがありません。<a href="/dealers/">ディーラー一覧</a>で店舗を選ぶと、その店舗のページから口コミを書けます。</p>');
  }
  if (page > 1) html = html.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">');
  return htmlResponse(html);
}

function applyThreadMeta(html, title, h1, boardName, boardSlug, desc) {
  const full = title + "｜ステトリ掲示板";
  html = replaceAllText(html, "{{TITLE}}", esc(full));
  html = replaceAllText(html, "{{DESC}}", esc(desc || "ステトリ掲示板（ベルランゴ／リフター／ドブロ オーナーの掲示板）のスレッドです。"));
  html = replaceAllText(html, "{{H1}}", esc(h1));
  html = replaceAllText(html, "{{BOARD_NAME}}", esc(boardName || "掲示板"));
  html = replaceAllText(html, "{{BOARD_SLUG}}", esc(boardSlug || ""));
  return html;
}

async function threadPage(context, url, id) {
  if (!hasDB(context.env)) {
    let html = await shell(context, "/board/t/_/");
    html = applyThreadMeta(html, "掲示板は準備中です", "掲示板は準備中です", "", "", "");
    html = fill(html, "thread", unavailableHtml());
    html = fill(html, "replyform", "");
    return htmlResponse(html, 503);
  }
  const t = await context.env.DB.prepare(
    `SELECT t.id, t.board, t.title, t.created_at FROM threads t JOIN posts p ON p.thread_id = t.id AND p.is_op = 1
      WHERE t.id = ?1 AND p.status = 'public'`
  ).bind(id).first();
  if (!t) return notFound(context);
  const board = boardBySlug(t.board) || BOARDS[0];
  const { results } = await context.env.DB.prepare(
    `SELECT id, is_op, name, car, body, is_official, created_at FROM posts
      WHERE thread_id = ?1 AND status = 'public' ORDER BY id ASC LIMIT ${LIMITS.repliesMax + 1}`
  ).bind(id).all();
  const posts = results || [];
  const op = posts.find((p) => p.is_op) || posts[0];
  const desc = String(op ? op.body : "").replace(/\s+/g, " ").slice(0, 110);
  let html = await shell(context, "/board/t/_/");
  html = applyThreadMeta(html, t.title, t.title, board.name, board.slug, desc);
  html = replaceAllText(html, `${BASE}/board/t/_/`, `${BASE}/board/t/${t.id}/`);
  html = replaceAllText(html, 'name="thread_id" value=""', `name="thread_id" value="${t.id}"`);
  html = fill(html, "flash", flashHtml(url));
  const items = posts.map((p, i) => {
    const car = carLabel(p.car);
    return `<article class="bd-post${p.is_op ? " is-op" : ""}" id="p-${p.id}">
<header class="bd-post-head"><span class="bd-no">${i + 1}</span><span class="bd-name">${p.is_official ? '<span class="bd-official">編集部</span>' : ""}${esc(p.name)}</span>${car ? `<span class="bd-car">${esc(car)}</span>` : ""}<time datetime="${isoDate(p.created_at)}">${fmtDate(p.created_at)}</time></header>
<div class="bd-post-body">${bodyHtml(p.body)}</div>
${p.is_official ? "" : reportForm("post", p.id)}
</article>`;
  }).join("");
  html = fill(html, "thread", `<div class="bd-posts">${items}</div>`);
  if (posts.length > LIMITS.repliesMax) {
    html = fill(html, "replyform", '<p class="bd-empty">このスレッドは返信の上限に達したため、これ以上書き込めません。新しいスレッドを立ててください。</p>');
  }
  const ld = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    headline: t.title,
    text: op ? op.body : "",
    url: `${BASE}/board/t/${t.id}/`,
    datePublished: isoDate(t.created_at),
    author: { "@type": "Person", name: op ? op.name : "" },
    commentCount: Math.max(0, posts.length - 1),
    isPartOf: { "@type": "WebPage", url: `${BASE}/board/${board.slug}/`, name: board.name },
  };
  html = html.replace("</head>", `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n</head>`);
  return htmlResponse(html);
}
