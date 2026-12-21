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
