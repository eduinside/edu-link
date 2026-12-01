-- migrations/0015_html_share_reports.sql
-- HTML 공유 신고 (비로그인). 관리자가 사유를 보고 공개 중지를 결정한다.
CREATE TABLE IF NOT EXISTS html_share_reports (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    share_id   INTEGER NOT NULL REFERENCES html_shares(id) ON DELETE CASCADE,
    reason     TEXT    NOT NULL,              -- phishing | harmful | privacy | etc
    detail     TEXT,
    ip_hash    TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_html_share_reports_share ON html_share_reports(share_id, created_at);
