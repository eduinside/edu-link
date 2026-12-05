-- migrations/0017_api_key_purpose.sql
-- API 키 쓸 곳 두 가지로 정리 (docs/pages-cli-plan.md §3)
--   예전 단축링크용 키('all')  → 'shorten' : /api/v1/shorten 만
--   HTML 올리기용 키('html')   → 'cli'     : HTML·단축주소·설문·페이지 관리 전부
-- 컬럼 기본값 'all' 은 그대로 둔다(발급 코드가 항상 값을 넣고, 읽을 때 'all' 은 'shorten' 으로 본다).
UPDATE api_keys SET scopes = 'shorten' WHERE scopes = 'all' OR scopes IS NULL OR scopes = '';
UPDATE api_keys SET scopes = 'cli' WHERE scopes = 'html';
