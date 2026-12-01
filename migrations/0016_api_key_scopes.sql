-- migrations/0016_api_key_scopes.sql
-- API 키 범위: 'all'(기존 v1 전부) | 'html'(HTML 공유 올리기·목록만). docs/html-publish-cli-plan.md
ALTER TABLE api_keys ADD COLUMN scopes TEXT NOT NULL DEFAULT 'all';
