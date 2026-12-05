# 배포 및 운영

## 인프라 구성

| 리소스 | 이름 | ID |
|---|---|---|
| Cloudflare Worker | `edu-link` | — |
| D1 Database | `edu-link-db` | `e5fa6f54-6063-48f9-9cf3-0517381dd005` |
| KV Namespace | `URL_CACHE` | `8acabbbf2c7c43eaaf876f0c27cc2bd1` |
| R2 Bucket | `edulink-pages-media` (바인딩 `MEDIA`) | — |
| Images 바인딩 | `IMAGES` (업로드 이미지 WebP 변환) | — |
| 프로덕션 도메인 | `dgedu.link` | — |
| Worker 기본 URL | `edu-link.parkjh85.workers.dev` | — |
| GA4 측정 ID | `G-T9GZNBEXJ0` | — |

---

## Worker Secrets (환경 변수)

아래 시크릿은 **절대 코드/파일에 직접 작성하지 않고** Wrangler CLI로만 설정합니다.

```bash
# Resend 이메일 발송 API Key
npx wrangler secret put RESEND_API_KEY

# JWT 세션 쿠키 서명 시크릿
npx wrangler secret put JWT_SECRET

# 카카오 OAuth 클라이언트 ID (선택)
npx wrangler secret put KAKAO_CLIENT_ID

# 승급 요청 하루 묶음 메일 받는 주소 (선택, 없으면 parkjh85@gmail.com)
npx wrangler secret put ADMIN_NOTIFY_EMAIL
```

현재 등록된 시크릿 확인:
```bash
npx wrangler secret list
```

> **주의**: `RESEND_API_KEY`는 `re_` 접두사로 시작하는 Resend API 키. 로컬 개발 환경에서는 `debug_otp` 필드로 OTP를 직접 반환하므로 실제 이메일 발송은 프로덕션(`dgedu.link`)에서만 동작.

---

## 배포 절차

### 일반 배포

```bash
# 빌드 + 배포 한 번에
npm run deploy

# 개별 실행
npm run build          # Vite 빌드 (dist/client/, dist/edu_link/)
npx wrangler deploy    # Cloudflare에 업로드
```

### 개발 서버

```bash
# Vite dev server (HMR, 빠른 반복 개발용)
npm run dev

# Wrangler dev (D1·KV 에뮬레이션 포함, 로컬 Worker 실행)
npm run wrangler:dev
```

### Git 연동

```bash
git add .
git commit -m "feat: ..."
git push origin main
```

현재는 수동 배포 방식. GitHub Actions 등 CI/CD 파이프라인은 미구성.

---

## D1 데이터베이스 관리

### 마이그레이션 실행

```bash
# 원격 (프로덕션)
npx wrangler d1 execute edu-link-db --remote --file=migrations/000X_name.sql

# 로컬
npx wrangler d1 execute edu-link-db --local --file=migrations/000X_name.sql
```

### 쿼리 직접 실행

```bash
npx wrangler d1 execute edu-link-db --remote --command="SELECT COUNT(*) FROM urls"
```

### 데이터 백업

```bash
npx wrangler d1 export edu-link-db --remote --output=backup_$(date +%Y%m%d).sql
```

---

## R2 (페이지 이미지) 관리

페이지 기능의 이미지 업로드는 R2 버킷 `edulink-pages-media`(바인딩 `MEDIA`)를 사용합니다. `wrangler.jsonc`의 `r2_buckets`에 등록되어 있으며, **버킷 자체는 1회 생성이 필요**합니다. 업로드된 이미지는 저장 전 **Images 바인딩(`IMAGES`)으로 WebP로 변환**하여 저장합니다(원본 포맷 무관, 애니메이션 GIF는 애니메이션 WebP로 보존).

```bash
# 버킷 생성 (최초 1회)
npx wrangler r2 bucket create edulink-pages-media

# 객체 목록/삭제 (특정 사이트 미디어)
npx wrangler r2 object list edulink-pages-media --prefix "sites/12/"
```

- Images 바인딩은 `wrangler.jsonc`의 `images.binding: "IMAGES"`로 활성화되며 별도 리소스 생성 없이 바로 사용 가능(로컬 `wrangler dev`에서도 과금 없이 동작).
- 공개 서빙은 Worker의 `/media/*` 프록시가 담당(별도 public bucket/커스텀 도메인 불필요).
- 이미지 섹션 삭제·교체, 페이지 삭제(하위 페이지 포함), 사이트 삭제 시 해당 R2 객체가 자동 정리됨(사이트 삭제는 `sites/{id}/` 프리픽스 전체를 커서로 순회하며 삭제).

---

## KV 관리

```bash
# KV 항목 조회
npx wrangler kv key list --binding=URL_CACHE

# 특정 키 삭제 (캐시 무효화)
npx wrangler kv key delete --binding=URL_CACHE "EHLGmC"

# 로컬 KV 초기화 (테스트용)
rm -rf .wrangler/state/v3/kv/
```

---

## wrangler.jsonc 주요 설정

```jsonc
{
  "name": "edu-link",
  "main": "src/server/index.ts",
  "compatibility_date": "2026-05-25",
  "compatibility_flags": ["nodejs_compat", "global_fetch_strictly_public"],
  "assets": {
    "directory": "./dist/client",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": true   // ← 리다이렉트 동작의 핵심 설정
  }
}
```

**`run_worker_first: true` 필수 이유**
이 옵션 없이는 Cloudflare가 `/:slug` 경로를 Worker에 전달하기 전에 SPA index.html(200)을 반환. 결과적으로 단축주소 리다이렉트가 전혀 동작하지 않음.

### Cron 트리거 - 승급 요청 하루 묶음 메일

`"triggers": { "crons": ["0 7 * * *"] }` (07:00 UTC = 16:00 KST). Worker `scheduled` 처리기가 지난번 알림 뒤 새로 들어온 대기 중 승급 요청을 모아 운영자에게 Resend 메일 한 통을 보낸다. 새 요청이 없으면 보내지 않는다. 자세한 것은 `docs/upgrade-notify-plan.md`.

- 배포 전 `migrations/0018_upgrade_notified_at.sql` 원격 적용 필요(빠지면 cron 만 실패).
- 로컬 시험: `.dev.vars` 에 `RESEND_API_KEY` → `npx wrangler dev --test-scheduled` → `curl "http://localhost:8787/__scheduled?cron=0+7+*+*+*"` (키가 있으면 실제로 메일이 나간다).
- 확인: 대시보드 Workers > edu-link > Settings > Triggers, 실행 기록은 Workers Logs 의 `[승급 알림]`.

---

## 롤백

Cloudflare 대시보드 → Workers & Pages → edu-link → Deployments 탭에서 이전 버전으로 원클릭 롤백 가능. 각 배포는 Version ID로 관리됨.

---

## 모니터링

- **Cloudflare 대시보드** → Workers → edu-link → Analytics: 요청 수, 오류율, CPU 시간
- **Observability 로그**: `wrangler.jsonc`에 `observability.enabled: true` 설정 → Workers Logs에서 `console.log/error` 확인 가능
- **Source Maps**: `upload_source_maps: true` 설정으로 에러 스택트레이스가 원본 TypeScript 라인 기준으로 표시
- **GA4**: `G-T9GZNBEXJ0` — 프론트엔드 페이지뷰 및 사용자 행동 분석

---

## 체크리스트 (신규 환경 구성 시)

- [ ] `npx wrangler secret put RESEND_API_KEY`
- [ ] `npx wrangler secret put JWT_SECRET`
- [ ] 승급 요청 메일용 `0018_upgrade_notified_at.sql` 적용 (cron 은 배포 때 함께 등록)
- [ ] D1 초기 스키마 적용: `npx wrangler d1 execute edu-link-db --remote --file=src/server/db/schema.sql`
- [ ] 초기 마이그레이션 순서대로 실행 (0001 → 0011)
- [ ] `users` 테이블에 `affiliation` 컬럼 추가: `ALTER TABLE users ADD COLUMN affiliation TEXT NOT NULL DEFAULT ''`
- [ ] **페이지 기능**: R2 버킷 생성 `npx wrangler r2 bucket create edulink-pages-media`
- [ ] **페이지 기능**: 마이그레이션 0010·0011 적용(사이트/스냅샷 테이블)
- [ ] 초기 최고관리자 등급 수동 설정: `UPDATE users SET level = 4 WHERE email = 'admin@example.com'`
- [ ] 도메인 DNS 설정 (dgedu.link → Worker 라우팅)
