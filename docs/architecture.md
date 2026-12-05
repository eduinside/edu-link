# 아키텍처

## 전체 구조

```
사용자 브라우저
      │
      ▼
Cloudflare Edge (글로벌 PoP)
      │
      ├─ run_worker_first: true ──▶ Workers Runtime (src/server/index.ts)
      │                                     │
      │                            ┌────┬───┼───┬────┐
      │                            ▼    ▼   ▼   ▼    ▼
      │                           D1   KV   R2 Resend …
      │                        (SQLite)(캐시)(이미지)(메일)
      │
      └─ 정적 자산 ──▶ Cloudflare Assets (dist/client/)
                         React SPA (React Router)
```

### 핵심 설계 포인트

**`run_worker_first: true`**
wrangler.jsonc의 핵심 설정. 이 옵션 없이는 Cloudflare가 모든 요청에 대해 SPA index.html을 먼저 반환하여 `/:slug` 리다이렉트가 전혀 동작하지 않음. 이 옵션으로 모든 요청이 Worker를 먼저 통과한 뒤, Worker가 `ASSETS.fetch()`로 넘겨야만 정적 파일이 서빙됨.

---

## 파일 구조

```
edu-link/
├── src/
│   ├── server/
│   │   ├── index.ts              # Hono 앱 — 모든 API 라우트 및 리다이렉트/페이지 서빙
│   │   ├── env.d.ts              # Cloudflare 바인딩 타입 정의
│   │   ├── db/
│   │   │   └── schema.sql        # D1 전체 스키마 (정규화)
│   │   ├── middleware/
│   │   │   ├── auth.ts           # JWT + Cloudflare Access + 모의권한 미들웨어 (users 행 30초 isolate 캐시)
│   │   │   └── rateLimit.ts      # In-Memory 기반 Rate Limiter
│   │   ├── routes/
│   │   │   ├── sites.ts          # 페이지: 사이트/페이지/섹션/미디어/게시 API
│   │   │   └── siteRender.ts     # 페이지: 공개 렌더·게시 스냅샷·초안 미리보기 (템플릿은 src/shared/siteTemplate.ts)
│   │   └── utils/
│   │       └── slug.ts           # 슬러그 생성/검증 유틸
│   ├── shared/
│   │   └── siteTemplate.ts       # 페이지 HTML 템플릿(순수 함수) — 서버 공개 렌더와 편집기 미리보기가 함께 씀
│   └── client/
│       ├── main.tsx              # React 진입점
│       ├── App.tsx               # React Router (탭별 /dashboard/:tab, 첫 화면·대시보드·편집기 모두 lazy)
│       └── pages/
│           ├── Landing.tsx       # 메인 페이지 (단축주소 생성 + 공개 링크 목록)
│           ├── Dashboard.tsx     # 사용자 대시보드 (링크·설문·페이지 관리 + 통계)
│           ├── SurveyTab.tsx     # 설문 관리 탭
│           ├── PagesTab.tsx      # 페이지 관리 탭 (요약카드·표·QR 드로워)
│           ├── SiteEditor.tsx    # 페이지 전용 편집기 (/dashboard/sites/:id, lazy)
│           └── NotFound.tsx      # 404 + 슬러그 full-reload 처리
├── migrations/                   # D1 마이그레이션 SQL 파일
├── docs/                         # 개발 문서 (이 폴더)
├── index.html                    # Vite SPA 진입점 (GA4 태그 포함)
├── wrangler.jsonc                # Cloudflare Workers 배포 설정
├── vite.config.ts                # Vite 빌드 설정
└── package.json
```

---

## 요청 흐름

### 1. 단축주소 리다이렉트 (`GET /abc123`)

```
브라우저 GET /abc123
    │
    ▼ Worker 진입 (run_worker_first)
    │
    ├─ KV.get('abc123') → HIT? ──▶ 307 redirect (Location: original_url)
    │                                   └─ Cache-Control: no-store
    │
    └─ KV MISS → D1 쿼리
        (base_slug OR custom_slug OR slug)
            │
            ├─ 없음 → ASSETS.fetch() → SPA → NotFound 렌더
            │
            ├─ 비밀번호 있음 → 비밀번호 입력 HTML 반환 (inline HTML)
            │
            ├─ 만료됨 → 비활성화 처리 후 / 리다이렉트
            │
            └─ 정상 → click_count++ & click_logs INSERT (waitUntil)
                        KV 캐싱 (만료/비밀번호 없는 경우만)
                        307 redirect
```

### 2. SPA 라우팅 (`GET /dashboard`, `GET /`)

```
브라우저 GET /dashboard
    │
    ▼ Worker 진입
    │
    ├─ reserved_slugs 체크 → 'dashboard' 예약됨
    │
    └─ ASSETS.fetch() → dist/client/index.html → React Router가 /dashboard 렌더
```

### 3. 외부 API 요청 (`POST /api/v1/shorten`)

```
외부 앱 POST /api/v1/shorten
  + Header: x-api-key: edulink_<key>
    │
    ▼ Worker → Hono 라우터
    │
    ├─ app.post('/api/v1/shorten', handler)  ← app에 직접 등록 (서브라우터 우회)
    │   └─ api.use('*', ...) 에서 /api/v1/ 경로는 authMiddleware 건너뜀
    │
    ├─ x-api-key SHA-256 해시 → D1 api_keys 조회 → level ≥ 3 확인
    ├─ 슬러그 생성/검증
    ├─ D1 INSERT (urls 테이블)
    └─ KV 캐싱 (만료/비밀번호 없는 경우)
        └─ { success: true, slug, short_url, original_url } 반환
```

> **구현 노트**: Hono에서 `api.use('*', authMiddleware())`가 `/api/*` 전체에 적용되므로,
> v1 엔드포인트를 `app.post('/api/v1/shorten', ...)` 으로 app에 직접 등록하고
> `api.use` 미들웨어에서 `/api/v1/` 경로를 명시적으로 skip 처리.

### 4. API 요청 (`POST /api/links`)

```
브라우저 POST /api/links
    │
    ▼ Worker → Hono 라우터
    │
    ├─ api.use('*', authMiddleware()) → JWT 쿠키 검증
    │
    └─ api.post('/links', handler)
        ├─ level 체크 (≥ 2 필요)
        ├─ custom_slug 중복/형식 검증
        ├─ base_slug 자동 생성 (6자 랜덤, 최대 10회 시도)
        ├─ og:title 자동 추출 (4초 timeout, best-effort)
        ├─ D1 INSERT
        └─ KV 캐싱 (만료/비밀번호 없는 경우)
```

### 5. 페이지: 게시 & 공개 서빙

```
편집(초안)                        게시(POST /api/sites/:id/publish)
  D1 site_pages/site_sections  →  전 경로 렌더 → site_snapshots 교체
  rev += 1 (공개 영향 없음)         published_rev = rev, KV pub:{slug}:{path} 적재
       │                                  │
  GET /api/sites/:id/preview        공개 GET /{slug}[/{p1}[/{p2}]]
  (소유자, D1 실시간 렌더)           ├─ KV pub:{slug}:{path} HIT ─▶ HTML (D1 0회)
                                    ├─ MISS → D1 site_snapshots (is_public=1)
                                    │         → HTML + KV 재적재(waitUntil)
                                    └─ 미게시/비공개/미스 → 404 안내
                                    + click_count++, Cache-Control 60s
```

- 편집은 `rev`만 올리고 공개(스냅샷)는 불변 → `rev > published_rev`면 편집기에 "게시 필요" 표시.
- 이미지는 `POST /api/sites/:id/media`로 업로드 → **Images 바인딩(`IMAGES`)이 WebP로 변환** → R2 저장 → `/media/*`(Worker 프록시)로 서빙. 섹션 삭제·교체, 페이지 삭제(하위 포함), 사이트 삭제 시 해당 R2 객체 정리(사이트 삭제는 프리픽스 전체를 커서로 순회).


### 6. HTML 공유: 출처 분리 서빙

```
dgedu.link/{slug}  (kind='html')                 u.dgedu.link/{token}/v{n}
  띠(제목·전체 화면·신고)                          ← 맨 앞 미들웨어가 host 'u.' 를 잡아 이것만 응답
  <iframe sandbox="allow-scripts allow-same-origin   KV html:{token} → D1 (공개·차단 아님·현재 판)
     allow-forms allow-popups ..." src=u...>  ───▶  R2 html/{token}/v{n}.html
                                                   CSP frame-ancestors https://dgedu.link
```

- 사용자 HTML 은 메인 출처에서 절대 실행하지 않는다. `edulink_token` 은 host-only 쿠키라 `u.` 로 가지 않으며, **쿠키에 `Domain=.dgedu.link` 를 붙이면 이 격리가 깨진다.**
- `allow-same-origin` 은 출처가 `u.dgedu.link` 라 안전하고, 덕분에 localStorage 를 쓰는 앱이 동작한다. 모든 공유가 한 출처를 같이 쓰므로 공유끼리 localStorage 가 보이는 점은 받아들인 위험.

---

## 슬러그 이중 구조

| 필드 | 설명 | 예시 |
|---|---|---|
| `base_slug` | 항상 자동 생성 6자리 랜덤, 불변 | `EHLGmC` |
| `custom_slug` | 사용자 직접 지정, 선택 사항 | `수학여행` |
| `slug` | 레거시 호환용 (= base_slug) | `EHLGmC` |

두 슬러그 모두 독립적으로 접속 가능. QR 코드는 항상 `base_slug` 기준으로 생성하여 커스텀 슬러그 변경과 무관하게 유지.

---

## 캐싱 전략

| 레이어 | 대상 | TTL |
|---|---|---|
| KV (`URL_CACHE`) | 만료·비밀번호 없는 활성 링크 URL | 영구 (링크 삭제/수정 시 즉시 무효화) |
| KV (`URL_CACHE`) | 페이지 게시 스냅샷 `pub:{slug}:{path}` | 7일 (게시/미공개/삭제 시 갱신·삭제) |
| R2 (`MEDIA`) | 페이지 업로드 이미지 `/media/*` | public, max-age=1y, immutable |
| KV | OTP 코드 | 300초 (5분) |
| In-Memory | Rate Limit 카운터 | windowSec |
| CF Assets | 정적 파일 (JS/CSS) | Vite 해시명으로 장기 캐시 |
| qrserver.com 프록시 | QR PNG | public, max-age=86400 |

---

## Rate Limiting

`src/server/middleware/rateLimit.ts` — In-Memory 방식

- 기본: IP당 분당 60회
- OpenAPI v1(`/api/v1/*`): API Key당 분당 15회
- Edge 노드별로 독립 동작하며 메모리 초과 시 방어용 초기화 로직 존재
- 응답 헤더: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`
