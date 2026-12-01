-- migrations/0014_html_share.sql
-- HTML 공유: 단일 .html 파일을 올려 dgedu.link/{slug} 로 공유 (docs/html-share-plan.md)
-- 본문은 R2(MEDIA, html/{token}/v{n}.html). 내용은 u.dgedu.link 에서만 서빙(출처 격리).
-- urls.kind 에 'html' 값을 추가로 사용한다(ALTER 불필요, site/survey 와 같은 방식).

CREATE TABLE IF NOT EXISTS html_shares (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url_id          INTEGER NOT NULL REFERENCES urls(id)  ON DELETE CASCADE,
    token           TEXT    NOT NULL UNIQUE,                -- u.dgedu.link/{token}/v{n}
    title           TEXT    NOT NULL,
    current_version INTEGER NOT NULL DEFAULT 1,
    is_public       INTEGER NOT NULL DEFAULT 1 CHECK(is_public IN (0,1)),
    blocked         INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)),  -- 관리자 차단
    blocked_reason  TEXT,
    report_count    INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS html_share_versions (
    share_id   INTEGER NOT NULL REFERENCES html_shares(id) ON DELETE CASCADE,
    version    INTEGER NOT NULL,
    r2_key     TEXT    NOT NULL,
    size       INTEGER NOT NULL,
    file_name  TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (share_id, version)
);

CREATE INDEX IF NOT EXISTS idx_html_shares_user ON html_shares(user_id);

ALTER TABLE urls ADD COLUMN html_share_id INTEGER;   -- kind='html' 일 때 html_shares.id (site_id 와 같은 역참조)
