// ステトリ 掲示板・口コミの共通処理（Cloudflare Pages Functions／D1）
// 正本: build/board/functions/_lib/core.js（build.py が出力先へ複製する。出力先のファイルは直接編集しない）
// catalog.js は build.py が生成する（板・車種・利用の種類・店舗の一覧）
import { BOARDS, CARS, USE_TYPES, DEALERS, BASE } from "./catalog.js";

export { BOARDS, CARS, USE_TYPES, DEALERS, BASE };

// ---------------- 設定値 ----------------
export const LIMITS = {
  title: 60,          // スレッドタイトルの最大文字数
  body: 2000,         // 本文の最大文字数
  bodyMin: 5,         // 本文の最小文字数
  name: 20,           // ハンドル名の最大文字数
  urlsMax: 2,         // 本文中のURLがこの数を超えたら保留
  intervalMs: 30000,  // 同一IPの連続投稿の間隔（ミリ秒）
  hourMax: 10,        // 同一IPの1時間あたりの投稿上限
  reviewSameStoreDays: 30, // 同一IPから同じ店舗への口コミの間隔（日）
  repliesMax: 500,    // 1スレッドの返信上限
  perPage: 20,        // スレッド一覧の1ページの件数
  requestBytes: 24000,
};
export const DEFAULT_NAME = "名無しのオーナー";
export const OFFICIAL_NAME = "ステトリ編集部";

// 本文・タイトルに含まれていたら「保留」にする語（即時公開しない。管理画面で承認・却下する）
export const NG_WORDS = [
  "死ね", "しね", "殺す", "ころす", "消えろ", "ガイジ", "キチガイ", "基地外", "クズ", "ゴミ店", "詐欺",
  "出会い", "副業", "稼げる", "高収入", "カジノ", "オンラインカジノ", "バイナリー", "FX自動", "仮想通貨", "暗号資産",
  "LINE追加", "ライン追加", "友だち追加", "LINE ID", "ライン交換", "アダルト", "エロ", "無修正",
];
// ハンドル名に使えない語（編集部・運営のなりすまし防止）
export const RESERVED_NAME_WORDS = ["編集部", "管理人", "管理者", "運営", "ステトリ", "公式", "sutetori", "admin"];

// ---------------- 小物 ----------------
export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// 本文の表示（エスケープ＋改行。URLはリンクにしない＝スパム・フィッシング対策）
export function bodyHtml(s) {
  return esc(s).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/\n/g, "<br>");
}
export function fmtDate(ms) {
  const d = new Date(Number(ms) + 9 * 3600 * 1000); // 日本時間
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export function isoDate(ms) {
  return new Date(Number(ms)).toISOString();
}
export function stars(n) {
  const r = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return "★★★★★".slice(0, r) + "☆☆☆☆☆".slice(0, 5 - r);
}
export function boardBySlug(slug) {
  return BOARDS.find((b) => b.slug === slug) || null;
}
export function carLabel(key) {
  const c = CARS.find((c) => c.key === key);
  return c ? c.label : "";
}
export function useLabel(key) {
  const u = USE_TYPES.find((u) => u.key === key);
  return u ? u.label : "";
}
export function hasDB(env) {
  return !!(env && env.DB && typeof env.DB.prepare === "function");
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// IPアドレスはそのまま保存せず、秘密の塩を混ぜたハッシュの先頭だけを保存する（連投判定・荒らし対応のため）
export async function ipHash(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "0.0.0.0";
  const salt = (env && (env.IP_SALT || env.ADMIN_PASSWORD)) || "sutetori-board";
  return (await sha256hex(salt + "|" + ip.split(",")[0].trim())).slice(0, 24);
}
export function timingSafeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// ---------------- 入力の整形と判定 ----------------
export function clean(s, max) {
  let t = String(s == null ? "" : s).replace(/\r\n?/g, "\n");
  t = t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "");
  t = t.replace(/[ \t]+\n/g, "\n").trim();
  return max ? t.slice(0, max + 1) : t;
}
export function countUrls(s) {
  const m = String(s).match(/(https?:\/\/|www\.)[^\s]+/gi);
  return m ? m.length : 0;
}
// 保留にする理由を返す（なければ空文字）。保留＝即時公開せず、管理画面で承認するまで非表示
export function holdReason(...texts) {
  const all = texts.join("\n");
  const low = all.toLowerCase();
  const reasons = [];
  const hit = NG_WORDS.filter((w) => low.includes(w.toLowerCase()));
  if (hit.length) reasons.push("NGワード: " + hit.slice(0, 3).join("、"));
  if (countUrls(all) > LIMITS.urlsMax) reasons.push(`URLが${LIMITS.urlsMax}件超`);
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(all)) reasons.push("メールアドレスらしき記載");
  if (/0[789]0[-\s]?\d{4}[-\s]?\d{4}/.test(all)) reasons.push("携帯電話番号らしき記載");
  return reasons.join("／");
}
export function nameError(name) {
  const low = name.toLowerCase();
  if (RESERVED_NAME_WORDS.some((w) => low.includes(w.toLowerCase()))) {
    return "そのハンドル名は使えません（「編集部」「運営」「公式」などを含む名前は、なりすまし防止のため使えません）。";
  }
  return "";
}

// 同一IPの投稿間隔・1時間の上限（スレッド・返信・口コミを合算）
export async function rateCheck(env, ih, now) {
  const row = await env.DB.prepare(
    `SELECT
       (SELECT MAX(created_at) FROM posts WHERE ip_hash = ?1) AS lp,
       (SELECT MAX(created_at) FROM reviews WHERE ip_hash = ?1) AS lr,
       (SELECT COUNT(*) FROM posts WHERE ip_hash = ?1 AND created_at > ?2) +
       (SELECT COUNT(*) FROM reviews WHERE ip_hash = ?1 AND created_at > ?2) AS n`
  ).bind(ih, now - 3600 * 1000).first();
  const last = Math.max(Number(row && row.lp) || 0, Number(row && row.lr) || 0);
  if (last && now - last < LIMITS.intervalMs) {
    return `続けて投稿するときは${LIMITS.intervalMs / 1000}秒ほど間をあけてください。`;
  }
  if (row && Number(row.n) >= LIMITS.hourMax) {
    return "短い時間に多くの投稿があったため、しばらく投稿を受け付けられません。時間をおいてお試しください。";
  }
  return "";
}

// ---------------- 応答 ----------------
export function wantsJson(request) {
  return (request.headers.get("Accept") || "").includes("application/json");
}
export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // 古いブラウザ等は Origin を付けないことがある
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch (e) {
    return false;
  }
}
export function htmlResponse(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...extra,
    },
  });
}
export function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
export function redirect(location, status = 303, extra = {}) {
  return new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", ...extra } });
}

// 生成済みの静的な器（ヘッダー・フッター入りのHTML）を取得する
export async function shell(context, path) {
  const url = new URL(path, context.request.url);
  const res = await context.env.ASSETS.fetch(new Request(url.toString(), { method: "GET" }));
  if (!res.ok) throw new Error("shell not found: " + path + " " + res.status);
  return await res.text();
}
// <!--S:name-->…<!--/S:name--> の範囲を差し替える
export function fill(html, name, content) {
  const a = `<!--S:${name}-->`, b = `<!--/S:${name}-->`;
  const i = html.indexOf(a), j = html.indexOf(b);
  if (i < 0 || j < 0) return html;
  return html.slice(0, i + a.length) + content + html.slice(j);
}
export function replaceAllText(html, from, to) {
  return html.split(from).join(to);
}

export const FLASH = {
  posted: ["ok", "投稿しました。"],
  pending: ["hold", "投稿を受け付けました。内容を確認したうえで公開します（公開まで少し時間がかかることがあります）。"],
  reviewed: ["ok", "口コミを投稿しました。ご協力ありがとうございます。"],
  reported: ["ok", "通報を受け付けました。編集部で内容を確認します。"],
};
export function flashHtml(url) {
  const m = new URL(url).searchParams.get("m");
  const f = m && FLASH[m];
  if (!f) return "";
  return `<p class="bd-flash bd-flash-${f[0]}" role="status">${esc(f[1])}</p>`;
}
export function unavailableHtml() {
  return '<p class="bd-empty">掲示板は準備中です。公開まで、もうしばらくお待ちください。</p>';
}

// 通報フォーム（各投稿・口コミの下に付ける。JSなしでも送れる）
export function reportForm(type, id) {
  return `<details class="bd-report"><summary>通報する</summary>
<form method="post" action="/api/report" class="bd-report-form" data-bd-form>
<input type="hidden" name="type" value="${esc(type)}"><input type="hidden" name="id" value="${esc(id)}">
<label>理由<select name="reason">
<option value="個人情報">個人情報が書かれている</option>
<option value="誹謗中傷">誹謗中傷・攻撃的</option>
<option value="事実と異なる">事実と異なる内容</option>
<option value="スパム・宣伝">スパム・宣伝</option>
<option value="その他">その他</option>
</select></label>
<button type="submit" class="bd-btn-sub">通報を送る</button>
<p class="bd-form-msg" role="alert" hidden></p>
</form></details>`;
}

// ---------------- 読み出し ----------------
export async function boardStats(env) {
  const { results } = await env.DB.prepare(
    `SELECT t.board AS board, COUNT(*) AS n, MAX(t.bumped_at) AS last
       FROM threads t JOIN posts p ON p.thread_id = t.id AND p.is_op = 1
      WHERE p.status = 'public' GROUP BY t.board`
  ).all();
  const out = {};
  for (const r of results || []) out[r.board] = { n: Number(r.n), last: Number(r.last) };
  return out;
}
export async function threadList(env, board, limit, offset) {
  const where = board ? "AND t.board = ?1" : "";
  const stmt = env.DB.prepare(
    `SELECT t.id, t.board, t.title, t.created_at, t.bumped_at, p.name, p.car, p.is_official,
            (SELECT COUNT(*) FROM posts r WHERE r.thread_id = t.id AND r.is_op = 0 AND r.status = 'public') AS replies
       FROM threads t JOIN posts p ON p.thread_id = t.id AND p.is_op = 1
      WHERE p.status = 'public' ${where}
      ORDER BY t.bumped_at DESC LIMIT ${Number(limit)} OFFSET ${Number(offset) || 0}`
  );
  const { results } = await (board ? stmt.bind(board) : stmt).all();
  return results || [];
}
export async function reviewSummaryAll(env) {
  const { results } = await env.DB.prepare(
    `SELECT dealer_id, COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE status = 'public' GROUP BY dealer_id`
  ).all();
  const out = {};
  for (const r of results || []) out[r.dealer_id] = { n: Number(r.n), avg: Number(r.avg) };
  return out;
}
export async function recentReviews(env, limit) {
  const { results } = await env.DB.prepare(
    `SELECT id, dealer_id, rating, use_type, name, car, body, created_at FROM reviews
      WHERE status = 'public' ORDER BY created_at DESC LIMIT ${Number(limit)}`
  ).all();
  return results || [];
}

// ---------------- 部品の描画 ----------------
export function threadItemsHtml(rows, opts = {}) {
  if (!rows.length) return "";
  return '<ul class="bd-threads">' + rows.map((t) => {
    const b = boardBySlug(t.board);
    const car = carLabel(t.car);
    return `<li class="bd-thread"><a class="bd-thread-title" href="/board/t/${t.id}/">${esc(t.title)}</a>
<p class="bd-thread-meta">${opts.showBoard && b ? `<span class="bd-chip">${esc(b.name)}</span>` : ""}${car ? `<span class="bd-car">${esc(car)}</span>` : ""}<span>${t.is_official ? '<span class="bd-official">編集部</span>' : ""}${esc(t.name)}</span><span>返信 ${Number(t.replies)}</span><span><time datetime="${isoDate(t.bumped_at)}">${fmtDate(t.bumped_at)}</time> 更新</span></p></li>`;
  }).join("") + "</ul>";
}
export function reviewItemHtml(r, opts = {}) {
  const d = DEALERS[r.dealer_id];
  const use = useLabel(r.use_type), car = carLabel(r.car);
  const store = opts.showStore && d ? `<p class="rv-store"><a href="/dealers/${esc(r.dealer_id)}/">${esc(d[0])}</a><span>${esc(d[1])}</span></p>` : "";
  return `<li class="rv-item" id="rv-${r.id}">${store}
<p class="rv-head"><span class="rv-stars" role="img" aria-label="5段階中${Number(r.rating)}">${stars(r.rating)}</span>${use ? `<span class="bd-chip">${esc(use)}</span>` : ""}${car ? `<span class="bd-car">${esc(car)}</span>` : ""}</p>
<div class="rv-body">${bodyHtml(r.body)}</div>
<p class="rv-meta"><span>${esc(r.name)}</span><time datetime="${isoDate(r.created_at)}">${fmtDate(r.created_at)}</time></p>
${opts.noReport ? "" : reportForm("review", r.id)}</li>`;
}
export function avgText(avg) {
  return (Math.round(Number(avg) * 10) / 10).toFixed(1);
}
