# 등급 올리기 요청 메일 알림 (plan)

2026-12-06 작성·같은 날 고침. 사용자가 등급 올리기(승급)를 요청하면 운영자가 메일로 바로 받아 본다.

## 0. 바뀐 경위

- 처음(커밋 158190f): 매일 16:00 KST cron 으로 그날 요청을 모아 한 통. 배포했지만 계정 무료 cron 5개 한도가 차서 예약 등록이 실패했고, 에듀팀 매시 cron 을 끄고 자리를 마련해 등록했다.
- 같은 날 운영자 결정: cron 묶음 대신 **요청이 들어올 때마다 바로** 한 통. cron·`scheduled` 처리기를 걷어 냈다.
- `notified_at` 칸(0018, 운영 DB 적용됨)은 운영자 결정으로 그대로 두고 **실시간 메일 발송 기록**으로 쓴다.
- 에듀팀 cron 은 운영자 결정으로 꺼 둔 채 둔다(에듀팀 닫기 계획에도 끄기로 돼 있음).

## 1. 목표

- 승급 요청이 저장되면 그 자리에서 운영자 `parkjh85@gmail.com` (시크릿 `ADMIN_NOTIFY_EMAIL` 로 바꿀 수 있음)에게 한 통.
- 메일은 `c.executionCtx.waitUntil` 로 보내 요청 응답을 늦추지 않는다. 메일이 실패해도 요청 저장은 성공 그대로.
- 무료 티어 안: Resend 무료 한도(하루 100통, 월 3,000통). 승급 요청은 한 사람이 대기 중 1건만 낼 수 있어(기존 검사) 많아야 하루 몇 통.

## 2. 지금 구조

- 요청 저장: `POST /api/auth/upgrade-request` → `upgrade_requests` 테이블(0008).
- 관리자 화면: 대시보드 관리자 탭 '승급 요청' (`GET/PATCH /api/admin/upgrade-requests`), 주소 `https://dgedu.link/dashboard/admin`.
- 메일: OTP·설문 응답 알림과 같이 Resend(`fetch https://api.resend.com/emails`), 보내는 주소 `에듀링크 <noreply@dgedu.link>`, 시크릿 `RESEND_API_KEY`.
- 운영(`dgedu.link`) 요청에서만 보낸다. 로컬·미리보기 주소에서는 보내지 않는다(OTP·설문 알림과 같은 규칙).

## 3. 발송 기록 - `notified_at`

`upgrade_requests.notified_at TEXT` (0018). Resend 가 2xx 를 돌려주면 그 요청 행에 `datetime('now')` 를 적는다.
비어 있는 대기 요청 = 메일이 안 나간 요청(키 없음·Resend 오류). 관리자 화면에서 놓칠 일은 없으니 재발송은 하지 않는다.
0018 이 기존 행을 `created_at` 으로 채웠으므로 2026-12-06 이전 요청도 비어 있지 않다.

### 공용 D1 영향 (edu-kit / dgedu-kit)

`edu-link-db` 는 dgedu-kit 과 같이 쓴다. dgedu-kit 코드에는 `upgrade_requests` 를 읽거나 쓰는 곳이 없다(2026-12-06 grep). 칸 추가(NULL 허용)라 기존 INSERT·SELECT 는 그대로 동작한다.

## 4. 구현

- `src/server/utils/upgradeNotify.ts`
  - `buildUpgradeRequestMail(row, pendingTotal)` - 제목·HTML·글 본문. 사용자 입력(이름·사유 등)은 HTML 이스케이프. 시각은 KST.
  - `sendUpgradeRequestMail(env, row, { fetcher })` - 키 확인 → 대기 중 건수 조회 → Resend 발송 → 성공하면 `notified_at` 기록. 오류는 밖으로 던지지 않고 로그(`[승급 알림]`)와 결과값으로만 알린다.
- `src/server/index.ts` 승급 요청 API: INSERT 성공 뒤 `c.executionCtx.waitUntil(sendUpgradeRequestMail(...))`. 요청자 정보는 로그인 사용자(`c.get('user')`)에서, id 는 `meta.last_row_id`.
- `wrangler.jsonc`: `"triggers": { "crons": [] }` - 빈 배열이어야 배포 때 이미 등록된 `0 7 * * *` 예약이 지워진다.

### 메일 내용 (한국어, 엠대시 대신 `-`)

- 제목: `[에듀링크] 등급 올리기 요청 - 홍길동 (1-일반회원 → 3-고급사용자)`
- 본문: 이름, 이메일, 소속, 현재 등급 → 요청 등급, 사유, 요청 시각(KST), 지금 대기 중인 요청 전체 건수, 관리자 화면 링크.

## 5. 키·배포

- `RESEND_API_KEY`: 운영에는 OTP 메일용으로 등록돼 있음. `npx wrangler secret list` 로 확인.
- 보내는 주소 `noreply@dgedu.link` 는 OTP 메일과 같아 Resend 도메인 확인이 끝난 상태로 본다.
- 배포: `npm run deploy` 한 번. 새 코드가 올라가고, `crons: []` 때문에 예약 `0 7 * * *` 도 함께 지워진다. 0018 은 이미 운영 DB 에 적용돼 있어 DB 작업은 없다.
- 확인: 시험 계정으로 승급 요청을 내 메일이 오는지, Workers Logs 의 `[승급 알림] 요청 #N 메일 발송`.

## 6. 시험

- `test/upgradeNotify.spec.ts` (vitest-pool-workers 의 실제 D1, fetch 는 가짜 함수 주입)
  - 한 건을 바로 보내고 그 요청에만 `notified_at` 기록, 대기 중 건수 표시.
  - Resend 실패·fetch 예외 시 기록하지 않고 오류를 밖으로 내지 않음.
  - 키가 없으면 보내지 않음, `ADMIN_NOTIFY_EMAIL` 이 있으면 그 주소로.
  - 본문 HTML 이스케이프, KST 시각.
- API 라우트(로그인 미들웨어 포함)를 거치는 시험은 없다. 운영에서 시험 계정으로 한 번 확인한다.
