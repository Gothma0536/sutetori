// プレビュー（*.pages.dev）で配信したときは検索エンジンに載せない。
// 静的ファイルには Cloudflare が自動で noindex を付けるが、Functions が返すページには付かないため、ここで補う。
// 本番ドメイン（sutetori.gothamvisuals.jp）では何もしない。_routes.json の対象URLにだけ働く
export async function onRequest(context) {
  const res = await context.next();
  const host = new URL(context.request.url).hostname;
  if (!host.endsWith(".pages.dev")) return res;
  const out = new Response(res.body, res);
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}
