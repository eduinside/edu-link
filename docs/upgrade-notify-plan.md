# 등급 올리기 요청 메일 알림 (plan)

2026-12-06 작성. 사용자가 등급 올리기(승급)를 요청하면 운영자가 하루 한 번 메일로 받아 본다.

## 1. 목표

- 매일 **16:00 KST(07:00 UTC)** 에, 지난번 알림 뒤 새로 들어온 승급 요청을 모아 **한 통**으로 보낸다.
- 받는 사람: 운영자 `parkjh85@gmail.com` (시크릿 `ADMIN_NOTIFY_EMAIL` 로 바꿀 수 있음).
- 새 요청이 없으면 보내지 않는다.
- 무료 티어 안: Workers cron(무료 플랜은 **계정당** cron 트리거 5개. 같은 계정이라면 dgedu-agent 2개·dgedu-team 1개(닫는 중)에 이것 1개를 더해 4개), Resend 무료 한도(하루 100통) 중 하루 최대 1통.

## 2. 지금 구조

- 요청 저장: `POST /api/auth/upgrade-request` → `upgrade_requests` 테이블(0008).
  칸: `id, user_id, current_level, requested_level, reason, status(pending/approved/rejected), reviewed_by, reviewed_at, created_at(UTC)`.
- 관리자 화면: 대시보드 관리자 탭 '승급 요청' (`GET/PATCH /api/admin/upgrade-requests`), 주소 `https://dgedu.link/dashboard/admin`.
- 메일: OTP·설문 응답 알림이 이미 Resend(`fetch https://api.resend.com/emails`)로 `에듀링크 <noreply@dgedu.link>` 에서 나간다. 시크릿 `RESEND_API_KEY` 는 `env.d.ts` 에 있음.
- Worker 진입점은 `export default app`(Hono) 하나 → `scheduled` 처리기가 없다.

## 3. 새 요청 고르는 방법 - `notified_at` 칸

`upgrade_requests.notified_at TEXT` (NULL = 아직 알리지 않음) 를 더한다 (마이그레이션 0018).

- 고르기: `status = 'pending' AND notified_at IS NULL`. 오후 4시 전에 이미 승인·거절한 요청은 알릴 필요가 없으니 뺀다.
- 표시: Resend 가 성공(2xx)했을 때만, **고른 id 목록**에만 `notified_at = datetime('now')` 를 적는다
  (`WHERE id IN (SELECT value FROM json_each(?))`). 고른 뒤 들어온 요청은 다음 날로 넘어간다.
- 실패하면 표시하지 않으므로 다음 날 다시 묶여 나간다(놓치지 않음).
- 기존 행: 마이그레이션에서 `notified_at = created_at` 로 채운다. 이미 관리자 화면에 있던 요청을 첫 메일에 한꺼번에 다시 보내지 않기 위함.

발송 시각 하나만 기록(KV·설정 테이블)하는 방법보다 나은 점: 실패한 발송 재시도, 요청별 기록, KV 지연 일관성 문제 없음.

### 공용 D1 영향 (edu-kit / dgedu-kit)

`edu-link-db` 는 dgedu-kit 과 같이 쓴다. dgedu-kit 코드에는 `upgrade_requests` 를 읽거나 쓰는 곳이 없다(2026-12-06 grep). 칸 추가(NULL 허용, 기본값 없음)라 기존 INSERT·SELECT 는 그대로 동작한다.

## 4. 구현

- `src/server/utils/upgradeNotify.ts`
  - `findNewUpgradeRequests(db)` - 새 요청 + 요청자 이름·이메일·소속(JOIN users), 최대 200건.
  - `buildUpgradeDigest(rows, pendingTotal)` - 제목·HTML·글 본문. 사용자 입력(이름·사유 등)은 HTML 이스케이프. 시각은 KST.
  - `runUpgradeDigest(env, { fetcher, now })` - 고르기 → 없으면 끝 → Resend 발송 → 성공하면 `notified_at` 표시. 결과(`{ sent, count, reason }`)를 돌려주고 로그를 남긴다.
- `src/server/index.ts`: `export default { fetch: app.fetch, scheduled }` 로 바꾸고 `scheduled` 에서 `ctx.waitUntil(runUpgradeDigest(env))`.
- `wrangler.jsonc`: `"triggers": { "crons": ["0 7 * * *"] }`.
- `env.d.ts`: `ADMIN_NOTIFY_EMAIL?: string` (선택).

### 메일 내용 (한국어, 엠대시 대신 `-`)

- 제목: `[에듀링크] 등급 올리기 요청 N건 (12월 6일)`
- 본문: 요청마다 이름, 이메일, 소속, 현재 등급 → 요청 등급(예: '2-인증사용자 → 3-고급사용자'), 사유, 요청 시각(KST).
  끝에 지금 대기 중인 요청 전체 건수, 관리자 화면 링크 `https://dgedu.link/dashboard/admin`.

## 5. 키·배포

- `RESEND_API_KEY`: 프로덕션에는 OTP 메일용으로 이미 등록돼 있을 것 → `npx wrangler secret list` 로 확인, 없으면 `npx wrangler secret put RESEND_API_KEY`.
- 로컬 시험: `.dev.vars` 에 `RESEND_API_KEY=...` (커밋 금지, 키관리.exe 로 관리) 후
  `npx wrangler dev --test-scheduled` → `curl "http://localhost:8787/__scheduled?cron=0+7+*+*+*"`.
- 보내는 주소 `noreply@dgedu.link` 는 OTP 메일이 이미 쓰고 있어 Resend 도메인 확인이 끝난 상태로 본다. Resend 대시보드 Domains 에서 `dgedu.link` Verified 확인.
- 순서: ① `npx wrangler d1 execute edu-link-db --remote --file=migrations/0018_upgrade_notified_at.sql` ② `npm run deploy` (cron 트리거는 배포 때 함께 등록) ③ Cloudflare 대시보드 Workers > edu-link > Settings > Triggers 에서 cron 확인.
  ①을 빼고 배포하면 cron 이 `no such column: notified_at` 로 실패한다(메일만 안 나가고 다른 기능은 영향 없음).

## 6. 시험

- `test/upgradeNotify.spec.ts` (vitest-pool-workers 의 실제 D1 사용, fetch 는 가짜 함수 주입)
  - 새 요청이 없으면 보내지 않음.
  - 새 요청을 한 통으로 보내고 `notified_at` 표시, 다시 돌리면 안 보냄.
  - 이미 처리된 요청·이미 알린 요청은 빠짐.
  - Resend 실패 시 표시하지 않음(다음 날 재시도).
  - 키가 없으면 보내지 않음.
  - 본문 HTML 이스케이프, KST 시각.
