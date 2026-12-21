-- ステトリ 掲示板・口コミ D1 スキーマ（2026-12-12 第6次改修）
-- 適用: Cloudflare ダッシュボード → D1 → sutetori-board → Console に全文を貼って実行
--   （または API: POST /accounts/{account_id}/d1/database/{database_id}/query に sql として送る）
-- 何度実行しても壊れない（IF NOT EXISTS／案内スレッドは無いときだけ入れる）

CREATE TABLE IF NOT EXISTS threads (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  board      TEXT    NOT NULL,             -- purchase / trouble / daily / dealers
  title      TEXT    NOT NULL,
  created_at INTEGER NOT NULL,             -- UNIX ミリ秒
  bumped_at  INTEGER NOT NULL              -- 最終返信（公開分）の時刻。一覧の並び順
);
CREATE INDEX IF NOT EXISTS idx_threads_board ON threads (board, bumped_at DESC);
CREATE INDEX IF NOT EXISTS idx_threads_bumped ON threads (bumped_at DESC);

-- 投稿（スレッドの最初の投稿 is_op=1 と返信 is_op=0）。スレッドの公開状態は最初の投稿の status に従う
CREATE TABLE IF NOT EXISTS posts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id       INTEGER NOT NULL REFERENCES threads(id),
  is_op           INTEGER NOT NULL DEFAULT 0,
  name            TEXT    NOT NULL,
  car             TEXT,                    -- berlingo / rifter / doblo / considering / other
  body            TEXT    NOT NULL,
  status          TEXT    NOT NULL DEFAULT 'public',   -- public / pending（保留）/ hidden（非表示）
  hold_reason     TEXT,
  is_official     INTEGER NOT NULL DEFAULT 0,          -- 1 = ステトリ編集部（管理側で入れたものだけ）
  ip_hash         TEXT,                    -- IPそのものは保存しない（塩付きハッシュの先頭24桁）
  report_count    INTEGER NOT NULL DEFAULT 0,
  reports_cleared INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_thread ON posts (thread_id, status, id);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts (status);
CREATE INDEX IF NOT EXISTS idx_posts_ip ON posts (ip_hash, created_at);

-- 店舗の口コミ。dealer_id は build/dealer_ids.json の店舗ID（例: citroen-matsuyama）
CREATE TABLE IF NOT EXISTS reviews (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  dealer_id       TEXT    NOT NULL,
  rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  use_type        TEXT,                    -- purchase / service / consult / other
  name            TEXT    NOT NULL,
  car             TEXT,
  body            TEXT    NOT NULL,
  status          TEXT    NOT NULL DEFAULT 'public',
  hold_reason     TEXT,
  ip_hash         TEXT,
  report_count    INTEGER NOT NULL DEFAULT 0,
  reports_cleared INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_dealer ON reviews (dealer_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_ip ON reviews (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT    NOT NULL,            -- post / review
  target_id   INTEGER NOT NULL,
  reason      TEXT,
  ip_hash     TEXT,
  resolved    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports (target_type, target_id);

CREATE TABLE IF NOT EXISTS admin_fails (
  ip_hash TEXT    NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_fails ON admin_fails (ip_hash, at);

-- 初期データ: ステトリ編集部の掲示板案内スレッド（1件だけ。口コミの初期データは入れない＝0件）
INSERT INTO threads (board, title, created_at, bumped_at)
SELECT 'daily', '【はじめにお読みください】ステトリ掲示板の使い方', 1797044400000, 1797044400000
WHERE NOT EXISTS (SELECT 1 FROM posts WHERE is_official = 1);
INSERT INTO posts (thread_id, is_op, name, car, body, status, is_official, created_at)
SELECT (SELECT MAX(id) FROM threads WHERE title = '【はじめにお読みください】ステトリ掲示板の使い方'),
       1, 'ステトリ編集部', NULL,
'ステトリ掲示板へようこそ。ベルランゴ／リフター／ドブロのオーナーと、購入を検討中の方のための掲示板です。会員登録なしで、どなたでも書き込めます。

■板（カテゴリ）
・納車・購入の相談
・警告灯・トラブルの相談
・ふだんの使い方・雑談
・ディーラー・整備工場の口コミ（店舗ごとの口コミは「ディーラー一覧」の各店舗ページから書けます）

■書き込むときのお願い
・個人情報（氏名・電話番号・住所の詳細など）は書かないでください。
・誹謗中傷や、特定の人を攻撃する書き込みはしないでください。
・ご自身の体験や、確かめた事実に基づいて書いてください。
・店舗の口コミでは、スタッフ個人の名前は書かないでください。

■削除・非表示について
上のお願いに反する書き込みや、事実と異なる内容、宣伝・スパムは、編集部の判断で非表示または削除します。気になる書き込みを見つけたら、各投稿の「通報する」からお知らせください。

警告灯の意味は「警告灯辞典」、消耗品の数値は「スペック表」にもまとめています。あわせてご利用ください。
ステトリは非公式のファンサイトで、メーカー・ディーラーとは関係ありません。',
       'public', 1, 1797044400000
WHERE NOT EXISTS (SELECT 1 FROM posts WHERE is_official = 1);

-- ステトリ「みんなの写真」D1 スキーマ（2026-12-13 第11次改修）
-- 掲示板と同じ D1（sutetori-board）に表を1つ足す。何度実行しても壊れない（IF NOT EXISTS）。初期データは入れない（0件から始める）
-- 適用: API POST /accounts/{account_id}/d1/database/{database_id}/query に sql として送る（またはダッシュボードの D1 Console に貼る）
CREATE TABLE IF NOT EXISTS photos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  status      TEXT    NOT NULL DEFAULT 'pending',  -- pending（審査待ち）/ public（掲載中）/ rejected（却下・非公開）
  name        TEXT    NOT NULL,                    -- 表示名（公開）
  car         TEXT    NOT NULL,                    -- berlingo / berlingo_long / rifter / rifter_long / doblo / doblo_maxi
  pref        TEXT    NOT NULL DEFAULT '',         -- お住まいの都道府県（公開。第12次改修で追加。表記は build.py の PREF_ORDER）
  comment     TEXT    NOT NULL,                    -- コメント＝この車を選んだ理由・暮らしの変化など（公開。20〜400字）
  email       TEXT,                                -- 連絡先（任意・非公開。管理画面にだけ表示）
  r2_key      TEXT    NOT NULL,                    -- R2（バインディング PHOTOS）上の画像のキー
  mime        TEXT    NOT NULL,                    -- image/jpeg / image/png
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  bytes       INTEGER NOT NULL,
  flags       TEXT,                                -- 審査のときの注意（NGワード・URL・連絡先らしき記載）
  consent     INTEGER NOT NULL DEFAULT 0,          -- 応募条件3点（自分で撮影／ナンバー等を隠した／サイト・Instagramでの紹介）への同意
  ip_hash     TEXT,                                -- IPそのものは保存しない（塩付きハッシュの先頭24桁）
  created_at  INTEGER NOT NULL,                    -- UNIX ミリ秒
  approved_at INTEGER,                             -- 承認した時刻（掲載の並び順）
  -- 2026-12-19 写真項目の拡張（任意・公開。どれも NULL 可。既存の本番表には migrate-20261219-photo-extra.sql で足す）
  reason      TEXT,                                -- 購入理由（200字まで）
  fuel_kmpl   REAL,                                -- 実燃費 km/L（オーナー申告。3〜40、小数第1位）
  good_points TEXT,                                -- 良かった点（200字まで）
  bad_points  TEXT,                                -- 不満点（200字まで）
  gear        TEXT,                                -- おすすめ用品（150字まで）
  -- 2026-12-21 Instagramアカウント名（任意・非公開。サイトには出さない。本番D1には ALTER TABLE photos ADD COLUMN ig_username TEXT で追加済み）
  ig_username TEXT                                 -- 半角英数字・ドット・アンダースコア1〜30字、先頭@なし。形式不正は NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_status ON photos (status, approved_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_photos_ip ON photos (ip_hash, created_at);
