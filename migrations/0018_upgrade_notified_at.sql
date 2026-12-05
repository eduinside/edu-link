-- migrations/0018_upgrade_notified_at.sql
-- 승급 요청 메일 알림 (docs/upgrade-notify-plan.md §3)
--   notified_at: 운영자에게 요청 메일을 보낸 시각(UTC). NULL = 메일이 안 나감.
--   (처음엔 하루 묶음 메일의 '아직 안 알림' 표시였고, 2026-12-06 실시간 메일로 바꾸며 발송 기록으로 씀.
--    운영 DB 에는 2026-12-06 적용됨 - 이 파일의 SQL 은 바꾸지 않는다.)
-- 기존 요청은 이미 관리자 화면에 있으니 알린 것으로 채운다.
-- edu-link-db 는 dgedu-kit 과 공유하지만 dgedu-kit 은 upgrade_requests 를 쓰지 않는다.
ALTER TABLE upgrade_requests ADD COLUMN notified_at TEXT;
UPDATE upgrade_requests SET notified_at = created_at WHERE notified_at IS NULL;
