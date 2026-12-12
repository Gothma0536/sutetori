// ステトリ ディーラー一覧（/dealers/）と店舗ごとの口コミページ（/dealers/<店舗ID>/）
// 器は build.py が生成した静的ページ。ここでは口コミの件数・平均評価・一覧を差し込み、
// 実在する口コミがある店舗にだけ構造化データの aggregateRating を加える
import {
  DEALERS, esc, hasDB, htmlResponse, shell, fill, flashHtml, unavailableHtml,
  reviewSummaryAll, reviewItemHtml, avgText, stars,
} from "../_lib/core.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const parts = url.pathname.split("/").filter(Boolean); // ["dealers", id?]
  try {
    if (parts.length === 1) return await listPage(context, url);
    if (parts.length === 2 && Object.prototype.hasOwnProperty.call(DEALERS, parts[1])) {
      if (!url.pathname.endsWith("/")) {
        return new Response(null, { status: 308, headers: { Location: url.pathname + "/" + url.search } });
      }
      return await storePage(context, url, parts[1]);
    }
  } catch (e) {
    console.error("dealers error", e && e.stack || e);
  }
  return context.next(); // 静的ファイルへ（失敗時も静的な器がそのまま表示される）
}

function miniHtml(s) {
  if (!s || !s.n) return '<span class="rv-mini is-zero">口コミ 0件</span>';
  return `<span class="rv-mini"><span class="rv-stars" aria-hidden="true">${stars(s.avg)}</span><b>${avgText(s.avg)}</b>（${s.n}件）</span>`;
}

async function listPage(context, url) {
  let html = await shell(context, "/dealers/");
  if (!hasDB(context.env)) return htmlResponse(html);
  const sum = await reviewSummaryAll(context.env);
  html = html.replace(/<!--RV:([a-z0-9-]+)-->/g, (m, id) => miniHtml(sum[id]));
  return htmlResponse(html);
}

async function storePage(context, url, id) {
  let html = await shell(context, `/dealers/${id}/`);
  html = fill(html, "flash", flashHtml(url));
  if (!hasDB(context.env)) {
    html = fill(html, "rv-summary", "");
    html = fill(html, "rv-list", unavailableHtml());
    return htmlResponse(html);
  }
  const { results } = await context.env.DB.prepare(
    `SELECT id, dealer_id, rating, use_type, name, car, body, created_at FROM reviews
      WHERE dealer_id = ?1 AND status = 'public' ORDER BY created_at DESC LIMIT 200`
  ).bind(id).all();
  const rows = results || [];
  const agg = await context.env.DB.prepare(
    `SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE dealer_id = ?1 AND status = 'public'`
  ).bind(id).first();
  const n = Number(agg && agg.n) || 0;
  if (n > 0) {
    const avg = Number(agg.avg);
    const dist = [5, 4, 3, 2, 1].map((s) => [s, rows.filter((r) => Number(r.rating) === s).length]);
    html = fill(html, "rv-summary", `<div class="rv-summary">
<p class="rv-score"><span class="rv-avg">${avgText(avg)}</span><span class="rv-stars" role="img" aria-label="5段階中 平均${avgText(avg)}">${stars(avg)}</span><span class="rv-n">口コミ ${n}件</span></p>
<ul class="rv-dist" aria-label="評価の内訳">${dist.map(([s, c]) => `<li><span>★${s}</span><span class="rv-bar"><i style="width:${rows.length ? Math.round((c / rows.length) * 100) : 0}%"></i></span><span>${c}件</span></li>`).join("")}</ul>
</div>`);
    html = fill(html, "rv-list", '<ul class="rv-list">' + rows.map((r) => reviewItemHtml(r)).join("") + "</ul>");
    // 構造化データ: 実在する口コミがあるときだけ aggregateRating を加える
    html = html.replace(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/, (m, json) => {
      try {
        const data = JSON.parse(json);
        const nodes = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
        const store = nodes.find((x) => x && x["@id"] && String(x["@id"]).endsWith("#store"));
        if (!store) return m;
        store.aggregateRating = {
          "@type": "AggregateRating",
          ratingValue: avgText(avg),
          reviewCount: n,
          bestRating: "5",
          worstRating: "1",
        };
        return '<script type="application/ld+json">\n' + JSON.stringify(data, null, 1).replace(/</g, "\\u003c") + "\n</script>";
      } catch (e) {
        return m;
      }
    });
  } else {
    html = fill(html, "rv-summary", "");
    html = fill(html, "rv-list", `<div class="rv-zero"><p>まだ口コミがありません。</p><p><a class="btn btn-primary" href="#review-form">最初の口コミを書く<span class="arr" aria-hidden="true">↓</span></a></p></div>`);
  }
  return htmlResponse(html);
}
