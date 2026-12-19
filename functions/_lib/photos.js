// ステトリ「みんなの写真」の共通処理（2026-12-13 第11次改修。Cloudflare Pages Functions＋D1＋R2）
// 正本: build/photos/functions/_lib/photos.js（build.py が PHOTOS_LIVE のときだけ出力先へ複製する。出力先は直接編集しない）
// 画像は R2（バインディング PHOTOS）、投稿の情報は D1（バインディング DB の photos 表）に置く。
// 投稿はすべて「審査待ち（pending）」で受け付け、管理画面で承認したものだけを公開する。
import { esc, hmacHex, timingSafeEqual, NG_WORDS, RESERVED_NAME_WORDS } from "./core.js";
import { PHOTO_CARS, PHOTO_PREFS, PHOTO_STORY, PHOTO_EXTRA, PHOTO_FUEL } from "./photo_catalog.js";

export { PHOTO_CARS, PHOTO_PREFS, PHOTO_EXTRA, PHOTO_FUEL };

export const PHOTO_LIMITS = {
  name: 20,             // 表示名の最大文字数
  comment: PHOTO_STORY.max,     // コメント（この車を選んだ理由・暮らしの変化）の最大文字数（第12次改修で 120 → build.py の PHOTO_STORY_MAX）
  commentMin: PHOTO_STORY.min,
  email: 254,
  fileBytes: 6 * 1024 * 1024,   // 受け付ける画像の上限（JS で縮小済みなら通常 0.3〜0.8MB。JS なしの原寸送信の受け皿）
  requestBytes: 6 * 1024 * 1024 + 64 * 1024,
  maxEdge: 6000,        // 縦横の上限（これを超える画像は受け付けない）
  minEdge: 400,         // 短辺がこれ未満の画像は小さすぎるとして受け付けない
  intervalMs: 60000,    // 同一IPの連続投稿の間隔
  dayMax: 5,            // 同一IPの24時間あたりの投稿上限
  perPage: 24,          // ギャラリー1ページの件数
};

export function photoCarLabel(key) {
  const c = PHOTO_CARS.find((c) => c.key === key);
  return c ? c.label : "";
}
export function hasPhotos(env) {
  return !!(env && env.DB && typeof env.DB.prepare === "function" && env.PHOTOS && typeof env.PHOTOS.put === "function");
}

// ---------------- 画像の判定とメタデータの除去 ----------------
// 形式は先頭のバイト列で判定する（ファイル名や Content-Type は信用しない）
export function sniff(u8) {
  if (u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return "jpeg";
  if (u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 &&
      u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a) return "png";
  return "";
}

// JPEG: SOS（画像データの始まり）までのマーカーを読み、APP1（Exif・XMP＝撮影位置などを含みうる）などのメタデータと COM を落とす。
// APP0（JFIF）・APP2 の ICC プロファイル・APP14（Adobe）は残す。寸法は SOF から読む。壊れたファイルは null を返す
export function cleanJpeg(u8) {
  let i = 2, w = 0, h = 0;
  const keep = [u8.subarray(0, 2)];
  while (i + 4 <= u8.length) {
    if (u8[i] !== 0xff) return null;
    let m = u8[i + 1];
    if (m === 0xff) { i++; continue; }           // 詰め物
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { keep.push(u8.subarray(i, i + 2)); i += 2; continue; }
    if (m === 0xd9) return null;                 // 画像データの前に終端
    const len = (u8[i + 2] << 8) | u8[i + 3];
    if (len < 2 || i + 2 + len > u8.length) return null;
    const seg = u8.subarray(i, i + 2 + len);
    if (m === 0xda) {                            // SOS 以降はそのまま
      keep.push(u8.subarray(i));
      break;
    }
    if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      h = (u8[i + 5] << 8) | u8[i + 6];
      w = (u8[i + 7] << 8) | u8[i + 8];
    }
    // 残す: APP2 の ICC プロファイル（色の再現）と APP14 Adobe（色変換の指定）。それ以外の APPn と COM は落とす
    const isIcc = m === 0xe2 && len > 13 && String.fromCharCode(...seg.subarray(4, 15)) === "ICC_PROFILE";
    const drop = ((m >= 0xe1 && m <= 0xef) && !isIcc && m !== 0xee) || m === 0xfe;
    if (!drop) keep.push(seg);
    i += 2 + len;
  }
  if (!w || !h) return null;
  return { bytes: concat(keep), width: w, height: h, mime: "image/jpeg", ext: "jpg" };
}

// PNG: テキスト・Exif・時刻のチャンク（tEXt／zTXt／iTXt／eXIf／tIME）を落とす。寸法は IHDR から読む
export function cleanPng(u8) {
  let i = 8, w = 0, h = 0, end = false;
  const keep = [u8.subarray(0, 8)];
  while (i + 12 <= u8.length) {
    const len = ((u8[i] << 24) >>> 0) + (u8[i + 1] << 16) + (u8[i + 2] << 8) + u8[i + 3];
    const type = String.fromCharCode(u8[i + 4], u8[i + 5], u8[i + 6], u8[i + 7]);
    if (i + 12 + len > u8.length) return null;
    if (type === "IHDR") {
      w = ((u8[i + 8] << 24) >>> 0) + (u8[i + 9] << 16) + (u8[i + 10] << 8) + u8[i + 11];
      h = ((u8[i + 12] << 24) >>> 0) + (u8[i + 13] << 16) + (u8[i + 14] << 8) + u8[i + 15];
    }
    if (!["tEXt", "zTXt", "iTXt", "eXIf", "tIME"].includes(type)) keep.push(u8.subarray(i, i + 12 + len));
    i += 12 + len;
    if (type === "IEND") { end = true; break; }
  }
  if (!end || !w || !h) return null;
  return { bytes: concat(keep), width: w, height: h, mime: "image/png", ext: "png" };
}

function concat(parts) {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---------------- 入力の判定 ----------------
export function photoHoldFlags(...texts) {
  const all = texts.join("\n");
  const low = all.toLowerCase();
  const reasons = [];
  const hit = NG_WORDS.filter((w) => low.includes(w.toLowerCase()));
  if (hit.length) reasons.push("NGワード: " + hit.slice(0, 3).join("、"));
  if (/(https?:\/\/|www\.)/i.test(all)) reasons.push("URLを含む");
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(all)) reasons.push("メールアドレスらしき記載");
  if (/0[789]0[-\s]?\d{4}[-\s]?\d{4}/.test(all)) reasons.push("携帯電話番号らしき記載");
  return reasons.join("／");
}
export function photoNameError(name) {
  const low = name.toLowerCase();
  if (RESERVED_NAME_WORDS.some((w) => low.includes(w.toLowerCase()))) {
    return "その表示名は使えません（「編集部」「運営」「公式」などを含む名前は、なりすまし防止のため使えません）。";
  }
  return "";
}
// 2026-12-19 写真項目の拡張: 実燃費（km/L）の読み取り。空欄は null、読めない・範囲外は NaN を返す。
// 全角の数字・小数点と、末尾の「km/L」は許す（例: 「１５．２」「15.2km/L」）。小数第1位に丸めて保存する
export function parseFuel(v) {
  let s = String(v == null ? "" : v).trim()
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[．。，,]/g, ".")
    .replace(/\s*(km|ｋｍ|キロ)\s*[/／]?\s*(l|ｌ|L|Ｌ|リットル)?\s*$/i, "")
    .trim();
  if (!s) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return NaN;
  const n = Math.round(Number(s) * 10) / 10;
  if (!(n >= PHOTO_FUEL.min && n <= PHOTO_FUEL.max)) return NaN;
  return n;
}
export function fmtFuel(n) {
  const x = Number(n);
  return n == null || n === "" || !isFinite(x) || x <= 0 ? "" : x.toFixed(1) + " km/L";
}
// 任意の5項目を「見出し・中身」の組にする（空の項目は出さない）。カードと管理画面で共用
export function photoExtraItems(p) {
  const out = [];
  for (const f of PHOTO_EXTRA) {
    const v = f.key === "fuel_kmpl" ? fmtFuel(p[f.key]) : String(p[f.key] || "").trim();
    if (v) out.push({ key: f.key, label: f.label, value: v });
  }
  return out;
}

export function validEmail(s) {
  return /^[^\s@<>"']{1,64}@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(s);
}

// 同一IPの投稿間隔・24時間の上限（写真の投稿だけで数える）
export async function photoRateCheck(env, ih, now) {
  const row = await env.DB.prepare(
    `SELECT MAX(created_at) AS last,
            SUM(CASE WHEN created_at > ?2 THEN 1 ELSE 0 END) AS n
       FROM photos WHERE ip_hash = ?1`
  ).bind(ih, now - 86400 * 1000).first();
  const last = Number(row && row.last) || 0;
  if (last && now - last < PHOTO_LIMITS.intervalMs) {
    return `続けて投稿するときは${PHOTO_LIMITS.intervalMs / 1000}秒ほど間をあけてください。`;
  }
  if (row && Number(row.n) >= PHOTO_LIMITS.dayMax) {
    return `写真の投稿は1日${PHOTO_LIMITS.dayMax}枚までにしています。時間をおいてお試しください。`;
  }
  return "";
}

// ---------------- 表示 ----------------
export function photoImgUrl(p) {
  return `/photos/img/${Number(p.id)}.${p.mime === "image/png" ? "png" : "jpg"}`;
}
export function fmtDay(ms) {
  const d = new Date(Number(ms) + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
}
// 第12次改修: 1件＝1人のオーナーのカード（写真・表示名・車種・都道府県・コメント）。2026-12-19: 任意の5項目（入力があるものだけ）を追加
export function photoCardHtml(p, i) {
  const car = photoCarLabel(p.car);
  const pref = PHOTO_PREFS.includes(p.pref) ? p.pref : "";
  const w = Number(p.width) || 1600, h = Number(p.height) || 1200;
  const day = fmtDay(p.approved_at || p.created_at);
  const id = Number(p.id);
  return `<li class="ph-card" id="ph-${id}"><article aria-labelledby="ph-${id}-n">
<a class="ph-img" href="${photoImgUrl(p)}"><img src="${photoImgUrl(p)}" width="${w}" height="${h}" alt="${esc(p.name)}さんの${esc(car)}" loading="${i < 3 ? "eager" : "lazy"}" decoding="async"></a>
<div class="ph-body">
<header class="ph-head"><h3 class="ph-name" id="ph-${id}-n">${esc(p.name)} <span>さん</span></h3>
<p class="ph-meta"><span class="bd-car">${esc(car)}</span>${pref ? `<span class="ph-pref">${esc(pref)}</span>` : ""}</p></header>
${p.comment ? `<p class="ph-comment">${esc(p.comment)}</p>` : ""}
${photoExtraHtml(p)}<p class="ph-day">掲載 <time datetime="${new Date(Number(p.approved_at || p.created_at)).toISOString()}">${day}</time></p>
</div></article></li>`;
}

// 任意の5項目（入力されたものだけ）。実燃費はオーナーの申告値であることを添える
export function photoExtraHtml(p) {
  const items = photoExtraItems(p);
  if (!items.length) return "";
  return '<dl class="ph-facts">' + items.map((it) =>
    `<div class="ph-fact ph-fact-${it.key.replace(/_/g, "-")}"><dt>${esc(it.label)}</dt><dd>${esc(it.value)}${it.key === "fuel_kmpl" ? '<span class="ph-self">（オーナー申告）</span>' : ""}</dd></div>`
  ).join("") + "</dl>\n";
}

export const PHOTO_FLASH = {
  photo: ["hold", "写真を受け付けました。ありがとうございます。編集部で応募条件に合うかを確認してから掲載します（掲載まで数日かかることがあります）。"],
};
export function photoFlashHtml(url) {
  const m = new URL(url).searchParams.get("m");
  const f = m && PHOTO_FLASH[m];
  if (!f) return "";
  return `<p class="bd-flash bd-flash-${f[0]}" role="status">${esc(f[1])}</p>`;
}

// ---------------- 管理画面の認証（/admin/ と同じクッキー st_adm を検証する） ----------------
const COOKIE = "st_adm";
export async function adminAuthed(request, env) {
  if (!env || !env.ADMIN_PASSWORD) return false;
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})`));
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now())) return false;
  return timingSafeEqual(m[2], await hmacHex(env.ADMIN_PASSWORD, "admin-session." + exp));
}
