-- migrations/0018_upgrade_notified_at.sql
-- 승급 요청 메일 알림 (docs/upgrade-notify-plan.md §3)
--   notified_at: 운영자에게 하루 묶음 메일로 알린 시각(UTC). NULL = 아직 알리지 않음.
-- 기존 요청은 이미 관리자 화면에 있으니 알린 것으로 채운다(첫 메일에 한꺼번에 다시 보내지 않게).
-- edu-link-db 는 dgedu-kit 과 공유하지만 dgedu-kit 은 upgrade_requests 를 쓰지 않는다.
ALTER TABLE upgrade_requests ADD COLUMN notified_at TEXT;
UPDATE upgrade_requests SET notified_at = created_at WHERE notified_at IS NULL;
