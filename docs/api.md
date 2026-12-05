# API 레퍼런스

## 기본 정보

- **Base URL**: `https://dgedu.link`
- **응답 형식**: JSON (`Content-Type: application/json`)
- **인증**: `edulink_token` HttpOnly 쿠키 (로그인 후 자동 설정)

---

## 공개 API (인증 불필요)

### 시스템

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 헬스체크 |

### 공개 링크

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/links/public` | 최근 공개 링크 목록 (20개, 최신순) |
| GET | `/api/links/popular` | 인기 공개 링크 목록 (20개, 클릭수순) |

**응답 예시**
```json
{
  "success": true,
  "links": [
    {
      "slug": "EHLGmC",
      "custom_slug": "수학여행",
      "title": "2026 수학여행 안내",
      "original_url": "https://school.go.kr/notice/123",
      "click_count": 42,
      "created_at": "2026-05-25 10:00:00"
    }
  ]
}
```

### 공지사항

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/notices` | 전체 공지사항 (고정글 우선) |

### 유틸리티

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/fetch-title?url=<URL>` | 지정 URL의 og:title / title 추출 |
| POST | `/api/verify-password` | 비밀번호 보호 링크 비밀번호 검증 |

**POST /api/verify-password 요청**
```json
{ "slug": "EHLGmC", "password": "123456" }
```

### 설문 응답 제출 (공개, 인증 불필요)

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/survey/:slug/submit` | 설문 응답 제출 |

**POST /survey/:slug/submit 요청**
```json
{
  "answers": {
    "q_0": "홍길동",
    "q_1": "teacher@dge.go.kr",
    "q_2": ["선택지A", "선택지B"],
    "q_3": 4
  },
  "password": "123456"
}
```
- `answers` — 질문 ID(`q_0`, `q_1`, …)를 키로 하는 응답 맵
  - 단일선택: 문자열
  - 다중선택: 문자열 배열
  - 만족도: 숫자
  - 주소: `{ "zonecode": "41000", "address": "경기 어딘가", "detail": "101호" }` 객체
- `password` — 비밀번호 보호 설문일 경우에만 필수

**응답 (성공)**
```json
{ "success": true }
```

**응답 (실패 — 마감 / 한도 초과)**
```json
{ "success": false, "error": "closed" }
```

> 제출 시 `urls.response_count += 1`, `survey_responses` 테이블에 행 추가, IP SHA-256 해시 저장.  
> `survey_config.notify_email = true`이면 설문 소유자의 계정 이메일로 응답 내용 알림 메일(Resend)을 발송합니다.

---

## 인증 API

### OTP 로그인

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/check-email?email=<email>` | 이메일 존재 여부 확인 |
| POST | `/api/auth/otp/send` | OTP 코드 발송 |
| POST | `/api/auth/otp/verify` | OTP 검증 및 로그인 |
| POST | `/api/auth/logout` | 로그아웃 (쿠키 삭제) |

**POST /api/auth/otp/send 요청**
```json
{
  "email": "teacher@dge.go.kr",
  "name": "홍길동",        // 신규 사용자만 필수
  "affiliation": "대구○○초등학교"  // 신규 사용자만 필수
}
```

### 카카오 OAuth

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/kakao` | 카카오 로그인 시작 (리다이렉트) |
| GET | `/api/auth/kakao/callback` | 카카오 OAuth 콜백 처리 |

---

## 인증 필요 API (`edulink_token` 쿠키)

### 내 정보

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/me` | 현재 로그인 사용자 정보 |
| PATCH | `/api/auth/profile` | 이름·소속 수정 |

**PATCH /api/auth/profile 요청**
```json
{ "name": "홍길동", "affiliation": "대구광역시교육청" }
```

### 단축 링크 (level ≥ 1 필요)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/links` | 내 링크 목록 전체 (`kind='link'` 필터) |
| POST | `/api/links` | 단축 링크 생성 |
| PATCH | `/api/links/:id` | 링크 수정 |
| DELETE | `/api/links/:id` | 링크 삭제 |
| GET | `/api/links/check-slug` | 슬러그 중복 확인 |
| GET | `/api/links/:id/stats` | 일별 클릭 통계 (최근 30일) |

**POST /api/links 요청**
```json
{
  "original_url": "https://school.go.kr/notice/123",
  "title": "수학여행 안내",           // 선택, 비어있으면 og:title 자동추출
  "description": "6학년 대상",        // 선택
  "custom_slug": "수학여행",          // 선택 (4~20자, 한글/영숫자/하이픈)
  "is_public": false,                 // 선택, 기본 false
  "expires_at": "2026-06-01 00:00:00", // 선택
  "password": "123456"                // 선택, 숫자 6자리
}
```

**POST /api/links 응답**
```json
{
  "success": true,
  "slug": "EHLGmC",
  "base_slug": "EHLGmC",
  "custom_slug": "수학여행",
  "title": "2026 수학여행 안내",
  "short_url": "https://dgedu.link/수학여행",
  "original_url": "https://school.go.kr/notice/123"
}
```

**GET /api/links/:id/stats 응답**
```json
{
  "success": true,
  "link": { "id": 1, "slug": "EHLGmC", ... },
  "daily_clicks": [
    { "date": "2026-05-24", "clicks": 5 },
    { "date": "2026-05-25", "clicks": 12 }
  ]
}
```

### 설문지 (고급사용자, level ≥ 3 필요)

> 대시보드 웹 API. CLI용 키로는 같은 경로가 `/api/v1/surveys…` 에 있다(응답의 개인정보 문항은 가림).

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/surveys` | 내 설문 목록 전체 |
| POST | `/api/surveys` | 설문 생성 |
| PATCH | `/api/surveys/:id` | 설문 수정 |
| DELETE | `/api/surveys/:id` | 설문 삭제 |
| GET | `/api/surveys/:id/responses` | 응답 그리드 (JSON) |
| GET | `/api/surveys/:id/responses.csv` | 응답 CSV 다운로드 (UTF-8 BOM) |

**POST /api/surveys 요청**
```json
{
  "title": "2026 만족도 조사",
  "custom_slug": "만족도조사",        // 선택
  "password": "123456",               // 선택
  "expires_at": "2026-06-30 00:00:00", // 선택
  "response_limit": 200,              // 선택, null=무제한
  "survey_config": {
    "title": "2026 만족도 조사",
    "intro": "안녕하세요! 설문에 참여해 주세요.",
    "outro": "감사합니다!",
    "theme": "indigo",               // indigo | emerald | rose | amber | sky
    "one_response_per_browser": true, // 선택, 기본 false
    "inactive_message": "이 설문은 종료되었습니다.", // 선택
    "notify_email": true,            // 선택, 기본 false — 응답 수신 시 소유자 이메일로 알림 발송
    "questions": [
      {
        "id": "q_0",
        "type": "short",             // short | long | single | multi | rating | phone | email | address
        "label": "성함을 입력해 주세요",
        "required": true,
        "description": "실명으로 입력해 주세요.",  // 선택
        "media_url": "",             // 선택 (YouTube / 이미지 / 동영상 URL)
        "options": [],               // type=single/multi일 때 선택지 배열
        "scale": 5                   // type=rating일 때 최대값 (5 또는 7)
      }
    ]
  }
}
```

**GET /api/surveys/:id/responses 응답**
```json
{
  "success": true,
  "questions": ["성함", "이메일", "만족도"],
  "responses": [
    {
      "id": 1,
      "submitted_at": "2026-05-28 10:00:00",
      "answers": ["홍길동", "teacher@dge.go.kr", "4"]
    }
  ]
}
```

**GET /api/surveys/:id/responses.csv**  
UTF-8 BOM CSV 파일 다운로드. 첫 행은 `제출일시, 질문1, 질문2, ...` 헤더.

### API Keys (고급사용자, level ≥ 3 필요)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/keys` | 내 API Key 목록 |
| POST | `/api/keys` | API Key 신규 발급 |
| DELETE | `/api/keys/:id` | API Key 폐기 |

---

### 페이지 / EduLink Pages (고급사용자, level ≥ 3 필요)

모든 편집 라우트는 세션 인증 + `level ≥ 3` + 대상 사이트 소유권(`user_id`)을 서버에서 재확인합니다.

**사이트**

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/sites` | 내 사이트 목록 (click_count·page_count·게시 상태 포함) |
| POST | `/api/sites` | 사이트 생성 (base_slug 자동발급, 선택 custom_slug) |
| GET | `/api/sites/:id` | 사이트 상세 (테마 + 페이지 트리 + `click_count`). `?with=sections` 면 첫 페이지(홈, 없으면 맨 앞) 블록과 `sections_page_id` 도 함께 (편집기 첫 화면, D1 batch 1회) |
| PATCH | `/api/sites/:id` | title / custom_slug(주소변경) / is_public / home_page_id / theme |
| DELETE | `/api/sites/:id` | 사이트 삭제 (페이지·섹션·스냅샷·urls·R2·KV 회수) |
| POST | `/api/sites/:id/publish` | 게시 — 전 경로 렌더 → 스냅샷 교체 + `published_rev` 갱신 |
| POST | `/api/sites/:id/unpublish` | 게시 취소 — 스냅샷 삭제 + `published_rev=0`(미게시). 초안은 유지 |
| GET | `/api/sites/:id/preview?path=&theme=` | 소유자 초안 미리보기(HTML, no-store). 편집기는 2026-12 부터 쓰지 않고 브라우저에서 `src/shared/siteTemplate.ts` 로 직접 그린다 (외부·확인용으로 남겨 둠) |
| POST | `/api/sites/:id/media` | 이미지 업로드(multipart) → WebP 변환(Images 바인딩) → R2 → `/media/....webp` URL 반환 |

`/api/sites/:id/media`는 회원 등급별로 다른 정책을 적용한다(초과 시 각각 400 / 429):

| 등급 | 파일당 최대 용량 | 일일 업로드 개수 |
|---|---|---|
| level 3(고급사용자) | 5MB | 30장/일 (KST 자정 리셋) |
| level 4(최고관리자) | 10MB | 무제한 |

성공 응답에는 `remaining`(당일 남은 업로드 가능 수, 무제한이면 `null`)이 포함된다. 실패한 업로드(용량 초과·변환 실패)는 일일 한도를 차감하지 않는다.

**페이지**

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/sites/:id/pages` | 페이지 생성 (title·slug·parent_id, depth ≤ 1 검증) |
| GET | `/api/pages/:id` | 페이지 + 섹션 |
| PATCH | `/api/pages/:id` | title / slug / 이동(parent_id) |
| DELETE | `/api/pages/:id` | 페이지 + 하위·섹션 삭제 |
| POST | `/api/pages/reorder` | 형제 페이지 정렬 `{ order: [id, ...] }` |

**섹션**

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/pages/:id/sections` | 섹션 추가 (type: text·heading·image·youtube·link·embed·divider·file). `file` 은 페이지당 1개(넘으면 400, 방금 올린 객체 삭제) |
| PATCH | `/api/sections/:id` | 섹션 content 수정 (image·file 교체 시 이전 R2 객체 삭제) |
| DELETE | `/api/sections/:id` | 섹션 삭제 (image·file 이면 R2 객체도 삭제) |
| POST | `/api/sections/:id/duplicate` | 섹션 복제(원본 바로 아래, 페이지 안 sort 다시 매김). image 는 R2 객체를 새 키로 복사. file 은 400(페이지당 1개) |
| POST | `/api/sections/reorder` | 페이지 내 섹션 정렬 `{ page_id, order: [id, ...] }` |
| POST | `/api/sites/:id/files` | 파일 블록용 업로드. multipart `file`, 10MB까지, 확장자 화이트리스트(문서·zip·7z·그림·mp3·m4a·wav·mp4). R2 `sites/{id}/files/{uuid}`, `Content-Disposition: attachment`. Lv.3 하루 10개(KV `file_quota:{userId}:{KST날짜}`), Lv.4 무제한. 응답 `{ url, name, size, remaining }` |

> 공개 페이지는 별도 인증 없이 `GET /{siteSlug}[/{상위}[/{하위}]]`로 게시 스냅샷을 서빙합니다(§리다이렉트 참조).

---

### HTML 공유 (고급사용자, level ≥ 3 필요)

단일 `.html` 파일을 올려 `dgedu.link/{slug}`로 공유. 계획·보안 모델은 `docs/html-share-plan.md`.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/html-shares` | 내 목록 (현재 판 크기·판 수·클릭 수 포함) |
| GET | `/api/html-shares/:id` | 상세 + 판 기록(`versions`) |
| POST | `/api/html-shares` | multipart `file`, `title?`, `custom_slug?`, `publish?`(`0`이면 미게시). Lv.3 2MB·하루 20번, Lv.4 5MB·무제한 (KV `html_quota:{userId}:{KST날짜}`) |
| PUT | `/api/html-shares/:id/file` | 새 판 올리기 (주소 그대로, 최근 5판 보관) |
| POST | `/api/html-shares/:id/restore/:version` | 이전 판을 현재 판으로 |
| PATCH | `/api/html-shares/:id` | `title` / `is_public`(게시·게시 해제) / `custom_slug` |
| DELETE | `/api/html-shares/:id` | 삭제 (R2 `html/{token}/` 전부 + urls 행 회수) |
| GET | `/api/html-shares/:id/preview?v=` | 소유자 미리보기 주소 (1시간 HMAC 서명, 비공개·이전 판도 열림) |

- 접속 통계는 `GET /api/links/:url_id/stats`, QR 은 `/qr/{slug}` 를 그대로 쓴다.
- 신고(비로그인): `POST /api/html-report` `{ token, reason: phishing|harmful|privacy|etc, detail? }` — IP 분당 10회, 같은 IP·파일은 하루 1번으로 센다.

#### 로컬에서 바로 올리기 (API 키, 분당 20회) — `docs/html-publish-cli-plan.md`

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/v1/html` | 키 주인의 목록 (`url` 포함) |
| POST | `/api/v1/html` | multipart `file`, `title?`, `slug?`, `publish?` → 새로 만들기 |
| PUT | `/api/v1/html/:slug` | multipart `file` → 그 주소(내 것)에 새 판 |

- 'CLI용' 키(`cli`)가 필요하다. 아래 'OpenAPI v1' 의 키 두 가지 참고.
- 명령 도구: `scripts/edulink/edulink.mjs`(전체 관리) 또는 예전 `scripts/edulink-publish.mjs`(HTML 만). 둘 다 `.env` 의 `EDULINK_API_KEY`.

## 관리자 API (level = 4 필요)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/admin/domains` | 허용 도메인 목록 |
| POST | `/api/admin/domains` | 허용 도메인 추가 |
| DELETE | `/api/admin/domains/:id` | 허용 도메인 삭제 |
| GET | `/api/admin/users` | 전체 사용자 목록 |
| PATCH | `/api/admin/users/:id` | 사용자 등급 변경 (본인 제외) |
| GET | `/api/admin/stats` | 플랫폼 전체 콘텐츠 현황 — 단축링크(웹) / API 생성 링크 / 설문 / 페이지 수 (전체 회원 합산) |
| POST | `/api/admin/notices` | 공지사항 등록 |
| DELETE | `/api/admin/notices/:id` | 공지사항 삭제 |
| GET | `/api/admin/html-shares` | HTML 공유 전체 (신고 많은 순, 올린 사람 포함) |
| GET | `/api/admin/html-shares/:id/reports` | 신고 내역 |
| PATCH | `/api/admin/html-shares/:id` | `{ blocked, reason? }` 공개 중지·풀기 / `{ reset_reports: true }` 신고 비우기 |

---

## OpenAPI v1 (외부 연동, API Key 인증)

- **인증 헤더**: `x-api-key: edulink_<key>` (또는 `Authorization: Bearer edulink_<key>`)
- **키 두 가지** (`POST /api/keys` 의 `scopes`, 기본 `cli`. 0017 마이그레이션으로 옛 `all`→`shorten`, `html`→`cli`):
  - `shorten` '단축주소 만들기': `POST /api/v1/shorten` 만. 다른 v1 은 403.
  - `cli` 'CLI용': `/api/v1/*` 전부(단축주소 만들기 포함).
- **Rate Limit**: 관리 경로 키당 분당 120회, `/api/v1/html` 분당 20회(+ 등급 하루 한도), `/api/v1/qr` 분당 30회.

### CLI 관리 경로 (`cli` 키, `src/server/routes/v1.ts`)

세션 `/api/...` 핸들러를 그대로 다시 붙인 것이라 요청·응답·검사·한도가 대시보드와 같다. 경로만 `/api/v1` 아래.

| 경로 | 같은 세션 API |
|---|---|
| `GET /api/v1/whoami` | (CLI 전용) 키 주인 등급, 오늘 남은 그림·파일·HTML 한도, 크기 제한, 블록 종류, 최신 명령 판 |
| `/api/v1/links…` | `/api/links…` (목록·만들기·수정·삭제·통계) |
| `/api/v1/surveys…` | `/api/surveys…` — 단 `GET /surveys/:id/responses` 는 전화·이메일·주소 문항을 `(가림)` 으로 바꿔 돌려주고, `responses.csv` 는 404(웹에서만) |
| `/api/v1/sites…`, `/pages…`, `/sections…` | 페이지(사이트) API 전부(그림·파일 올리기, 게시 포함) |
| `/api/v1/html-shares…` | `/api/html-shares…` (판 목록·되돌리기·수정·삭제) |

- 공개 `/api/v1/qr`·`/api/v1/resource-stats` 는 키 없이 그대로.
- 명령 도구와 Claude Code 스킬: `dgedu.link/tools/edulink/edulink.mjs`, `SKILL.md` (정본 `scripts/edulink/`). 계획 `docs/pages-cli-plan.md`.

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/v1/shorten` | 단축주소 생성 |

**POST /api/v1/shorten 요청**
```json
{
  "original_url": "https://school.go.kr/notice/123",
  "slug": "notice-123",       // 선택 (4~20자, 한글/영숫자/하이픈)
  "is_public": false,          // 선택, 기본 false
  "title": "공지 링크",        // 선택
  "description": "메모",       // 선택
  "expires_at": "2026-12-31 00:00:00",  // 선택
  "password": "123456"         // 선택, 숫자 6자리
}
```

**POST /api/v1/shorten 응답 (성공)**
```json
{
  "success": true,
  "slug": "aB3kR9",
  "short_url": "https://dgedu.link/aB3kR9",
  "original_url": "https://school.go.kr/notice/123"
}
```

**연동 예시 — ssac-app (`functions/api/shorten.ts`)**
```typescript
const res = await fetch("https://dgedu.link/api/v1/shorten", {
  method: "POST",
  headers: {
    "x-api-key": env.EDULINK_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ original_url: url, is_public: false }),
});
const data = await res.json(); // { success, short_url, slug, original_url }
```

---

## QR 코드

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/qr/:slug` | QR 코드 PNG 이미지 (600×600, ECC High) |

Worker가 api.qrserver.com에서 PNG를 프록시하여 반환. `Cache-Control: public, max-age=86400`.  
단축주소와 설문지 모두 동일한 슬러그 기반 QR 코드를 사용합니다.

---

## 리다이렉트 / 설문 진입 / 페이지 서빙

- `GET /{slug}` 가 `kind='html'` 이면 띠(제목·전체 화면·신고) + sandbox iframe 껍데기를 응답. 미게시 404, 공개 중지 410 안내.
- 내용은 **`u.{host}`(운영 `u.dgedu.link`)** 에서만: `GET /{token}/v{n}`. 공개는 현재 판만, 직접 열면 껍데기로 302, `?p=` 미리보기 서명이 있으면 이전·비공개 판도 응답. 이 host 의 다른 경로(API·SPA)는 모두 404.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/:slug` | 단축주소 리다이렉트(307) · 설문 · 페이지 홈 — `kind`로 분기 |
| GET | `/:slug/:p1` · `/:slug/:p1/:p2` | 페이지 하위 경로 (게시 스냅샷) |
| GET | `/media/*` | 페이지 이미지 R2 프록시(불변 캐시) |

- `kind = 'link'` — 비밀번호 없으면 307 리다이렉트, 있으면 PIN 입력 HTML 반환.
- `kind = 'survey'` — 비밀번호 없으면 설문 HTML 반환, 있으면 PIN 검증 후 설문 표시. URL은 변하지 않음.
- `kind = 'site'` — 게시 스냅샷 서빙(KV `pub:{slug}:{path}` → D1 `site_snapshots`). 응답 헤더 `Cache-Control: public, max-age=60, stale-while-revalidate=600`, 조회수 집계. 미게시·비공개·경로 미스는 404 안내.
- 만료 또는 비활성화된 항목은 종료 안내 HTML 반환 (커스텀 메시지 지원).
- 응답 한도 초과 설문은 마감 안내 HTML 반환.
