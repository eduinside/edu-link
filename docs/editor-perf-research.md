# 페이지 편집기 속도 조사 (2026-12-06)

대상: `/dashboard/sites/:id` (`src/client/pages/SiteEditor.tsx`) 와 관련 서버 라우트.
범위: 조사·측정·제안까지. 코드는 고치지 않았다.

## 0. 한 줄 요약

느린 원인은 서버 계산이 아니라 **왕복 횟수와 일부러 넣은 대기 시간**이다.
한국 → Cloudflare LAX 엣지 HTTP 왕복이 약 200ms, 편집 한 번에 HTTP 2회(저장 + 미리보기)와 디바운스 0.5~1.3초가 겹쳐
**글을 고친 뒤 미리보기에 반영되기까지 약 1.1~2초**가 걸린다. 미리보기는 매번 iframe 전체를 새로 그려 유튜브·임베드도 다시 불러온다.

## 1. 측정

### 1.1 운영(dgedu.link) - 읽기 요청만, 2026-12-06 노트북(한국)에서 curl

| 항목 | 값 | 비고 |
|---|---|---|
| 엣지 | `CF-RAY …-LAX` | 무료 플랜 한국 트래픽이 LA 로 감 (§12.1 과 같음, 무료로는 못 바꿈) |
| TCP 연결 | 145~200ms | ≈ 네트워크 RTT |
| `/api/health` (D1 없음), 연결 재사용 | 200~370ms, 중간값 약 230ms | **HTTP 요청 1회의 바닥값** |
| `/api/notices` (D1 1회), 연결 재사용 | 240~410ms | health 대비 +20~40ms → **D1 쿼리 1회 ≈ 25ms** |
| `/dashboard/sites/1` HTML | TTFB 600ms(새 연결) | Worker 를 거치며 `reserved_slugs` 1회 조회 후 SPA 반환 |
| `assets/index-*.js` 첫 받기 | 0.65s, 159KB(br) | `max-age=31536000, immutable` → 두 번째부터 캐시 |

인증이 필요한 편집 API 는 운영에서 직접 재지 않았다(쓰기 금지·로그인 필요). 아래 운영 추정치는 **HTTP 1회 ≈ 200ms + D1 직렬 쿼리 수 × 25ms** 로 계산했다.

### 1.2 로컬(`npm run dev`, 시험 사이트 블록 42개) - 측정 후 삭제함

| 요청 | 로컬 시간 | 서버 D1 쿼리(직렬) | 운영 추정 |
|---|---|---|---|
| `GET /api/sites/:id` | 22~30ms | auth 1 + site 1 + pages 1 = **3** | ≈ 275ms |
| `GET /api/pages/:id` | 21~32ms (응답 6.7KB) | auth 1 + ownedPage 1 + sections 1 = **3** | ≈ 275ms |
| `PATCH /api/sections/:id` (본문) | 25~27ms | auth 1 + ownedSection 1 + UPDATE 1 + bumpRev 1 = **4** (이미지·파일은 +1) | ≈ 300ms |
| `GET /api/sites/:id/preview` | 31~35ms (응답 15KB) | auth 1 + owned 1 + site 1 + pages 1 + sections 1 = **5** | ≈ 325ms |
| 그 밖의 쓰기(추가·삭제·순서·복제) | - | 4~6, 일부 batch | ≈ 300~350ms |

로컬에서 서버 처리 자체는 20~35ms 로 가볍다. 운영 시간 대부분은 네트워크다.

### 1.3 편집기에서 실제로 오가는 요청 (브라우저 Resource Timing)

**편집기 열기** (dev 는 StrictMode 라 2배로 찍힘, 아래는 운영 기준으로 정리)
1. `GET /api/sites/:id` → 끝나야
2. `GET /api/pages/:homeId` (직렬)
3. `GET /preview?path=` - `useEffect([site?.id])` 가 바로 보냄
4. 2번이 끝나고 500ms 뒤 `GET /preview?path=home` - **같은 화면을 한 번 더 받음** (`selectPage` 안의 `schedulePreview`)

운영 추정: HTML 0.6s(첫 연결) → API 0.55s(직렬 2회) → 미리보기 최종 반영까지 약 **1.4s**, 처음 방문이면 JS·CSS 받기 0.65s 추가.
(`path=home` 은 `selectPage` 가 `site` 가 아직 null 인 클로저로 경로를 만들어 생긴 것. 결과는 같지만 요청이 하나 더 나간다.)

**본문 블록에 글자 입력** (로컬 측정, 마지막 키 입력 기준)
- +800ms 자동저장 디바운스(`TextBody`) → `PATCH` (+41ms)
- 응답 후 +500ms 미리보기 디바운스(`schedulePreview`) → `GET preview` (15KB)
- iframe `srcDoc` 통째 교체 → 미리보기 문서 다시 해석, 글꼴 CSS·유튜브·임베드 iframe 다시 불러옴

운영 추정: 800 + 300 + 500 + 325 + iframe 재로드 ≈ **2.0s 이상**.
제목·링크·버튼 블록(`onBlur` 저장)은 디바운스 800ms 가 없어 ≈ **1.1s**.

**페이지 바꾸기**: `GET /pages/:id` 275ms 동안 이전 페이지 블록이 그대로 보이고(로딩 표시 없음), 미리보기는 +500ms + 325ms ≈ 1.1s 뒤.

### 1.4 클라이언트 렌더

- 블록 42개에서 편집기 전체 다시 그리기(사이트 제목 한 글자 입력 = `setTitleDraft`) **약 40ms** (dev 빌드 + StrictMode 이중 렌더, 운영 빌드는 이보다 훨씬 작을 것). DOM 약 1,400개.
- `SectionCard` 가 `memo` 가 아니고 `onSave` 등을 매번 새 함수로 넘겨 **저장 상태가 바뀔 때마다(saving→saved) 블록 전체가 다시 그려짐**. 블록마다 HeroUI `Tooltip` 4개(위·아래·복제·삭제) + `Chip`.
- 지금 블록 수(수십 개)에서는 체감 병목은 아니다. 100개 이상 페이지에서 사이트 제목 입력이 끊길 수 있는 정도.

### 1.5 번들 (`dist/client/assets`, 2026-12-06 00:14 빌드)

| 파일 | 원본 | gzip | brotli |
|---|---|---|---|
| `index-*.js` (Landing + **Dashboard 즉시 포함** + React·HeroUI·lucide) | 576KB | 160KB | 133KB |
| `index-*.css` (Tailwind 4 + `@heroui/styles` 전체) | 426KB | 43KB | 32KB |
| `SiteEditor-*.js` (지연 로딩) | 53KB | 15KB | 13KB |

편집기 주소로 바로 들어와도 Dashboard 코드까지 받는다. 다만 자산은 1년 캐시라 **처음 방문 때만** 0.5~0.7s 손해.
lucide 는 이름으로 가져오고 있어 트리 셰이킹은 되고 있다.

## 2. 병목 순위

| 순위 | 병목 | 근거 수치 | 체감 위치 |
|---|---|---|---|
| 1 | **저장 → 미리보기 반영에 HTTP 2회 + 디바운스 2단** | 본문 ≈2.0s, 제목·링크 ≈1.1s (그중 대기 1.3s/0.5s 는 일부러 넣은 시간) | 편집할 때마다 |
| 2 | **미리보기 iframe 통째 교체** | 15KB 문서 다시 해석, 유튜브·구글폼 임베드 매번 다시 로드·깜빡임 | 임베드·유튜브 있는 페이지 |
| 3 | **한국→LAX 왕복 200ms/요청** | TCP 145~200ms, health 230ms | 모든 요청 (무료 플랜에서 바꿀 수 없음 → 요청 수를 줄이는 수밖에 없음) |
| 4 | **열 때 직렬 요청 + 미리보기 중복** | site→page 직렬 0.55s, preview 2회 | 편집기 열기·페이지 바꾸기 |
| 5 | 요청마다 D1 직렬 3~5회 | 쿼리 1회 ≈25ms → 요청당 75~125ms | 모든 API |
| 6 | 첫 방문 번들 | JS 160KB gz(Dashboard 포함), CSS 43KB gz, 0.65s | 처음 한 번 |
| 7 | 블록 전체 다시 그리기 | 42블록 40ms(dev) | 블록 많은 페이지 |

## 3. 개선안

난이도: 하(반나절 이하) / 중(1~2일) / 상(그 이상). 무료 티어 영향은 Workers 100,000 요청/일·요청당 CPU 10ms, D1 읽기 5백만 행/일·쓰기 10만 행/일·호출당 쿼리 50회(무료, `batch()` 는 1회로 셈) 기준 (2026-12-06 공식 문서 확인).

### A. 미리보기를 브라우저에서 그리기 ★

`siteRender.ts` 의 `renderPage`·`renderSection`·`renderNav`·`buildThemeVars`·`renderMarkdown` 등(148~466행)은 D1·Hono 를 쓰지 않는 순수 문자열 함수다. `src/shared/siteRender.ts` 같은 공용 모듈로 옮기면 편집기가 이미 가진 `site`·`pages`·`sections`(서버가 정규화해서 돌려준 content)로 바로 HTML 을 만들 수 있다.

- 효과: 미리보기용 HTTP 요청 0회. 저장 응답을 기다리지 않고 입력 즉시(또는 150~300ms 디바운스) 반영 → **1.1~2.0s → 0.2~0.3s**. 디자인 패널 실시간 미리보기도 서버 왕복 없이 됨.
- 난이도: 중. 주의점 - 방문자 수(`click_count`)는 미리보기에서 0 또는 생략, 서버 공개 렌더와 같은 함수를 쓰므로 결과가 어긋날 일이 없음. 낙관적 반영이라 서버 정규화(예: 유튜브 주소 → videoId)를 클라이언트 표시가 앞지를 수 있음 → 저장 응답 content 로 한 번 더 그리면 됨. SiteEditor 청크 +8~10KB 예상.
- 무료 티어: **편집 1회당 Worker 요청 1회·D1 읽기 5회 절약**, 서버 CPU(HTML 생성) 절약. 이로움만 있음.
- 안전: 렌더 함수가 이미 escape·sanitize 를 하므로 같은 결과. iframe 은 지금처럼 `srcDoc`.

### B. 미리보기 iframe 을 통째로 바꾸지 말고 본문만 갈아 끼우기

iframe 을 한 번만 로드해 두고, 바뀐 블록 HTML 만 `postMessage` 로 보내 해당 `<section data-id>` 만 교체(테마가 바뀌면 그때만 전체 교체). 서버 렌더에 블록마다 `data-sec-id` 표시가 필요.

- 효과: 깜빡임·스크롤 튐 없음, 유튜브·임베드가 매번 다시 로드되지 않음. A 와 같이 하면 체감이 가장 큼.
- 난이도: 중 (A 다음에 하면 하~중).
- 무료 티어: 영향 없음.

### C. 미리보기 디바운스 없애기 / 저장 응답에 미리보기 담기 (A 를 당장 못 할 때)

- C1. `markSaved()` → `schedulePreview()` 의 500ms 대기를 0~100ms 로. 저장은 이미 디바운스(본문 800ms) 되어 있어 중복 대기다. **효과 -0.4~0.5s, 난이도 하(한 줄).**
- C2. 섹션 PATCH 가 같은 요청에서 초안 HTML 을 같이 돌려주기(`?preview=1`). **효과 -HTTP 1회(≈325ms), 난이도 하~중**, Worker 요청 절반.
- A 를 하면 C 는 필요 없어진다.

### D. 편집기 열기 요청 줄이기

- D1. `GET /api/sites/:id` 가 홈(또는 `?page=`) 페이지 sections 를 같이 돌려주기 → site→page 직렬 제거. **-275ms**, 난이도 하.
- D2. `useEffect([site?.id])` 의 즉시 미리보기와 `selectPage` 의 예약 미리보기 중 하나만. **미리보기 1회 절약**, 난이도 하.
- D3. 페이지 바꿀 때 받은 sections 를 `Map<pageId, sections>` 에 보관해 다시 돌아오면 바로 표시(뒤에서 새로 받기). 페이지 바꾸는 중 로딩 표시. 난이도 하.
- D4. `/dashboard/*` 같은 앱 경로는 `handleSiteSubPage` 에서 `reserved_slugs` 조회 전에 바로 SPA 로(또는 `run_worker_first` 에서 `!/dashboard/*` 제외해 Worker 를 아예 안 거치게). HTML **-25ms~-1 Worker 요청**, 난이도 하. 단 `/dashboard` 라는 단축주소 슬러그가 예약어로 막혀 있는지 확인 필요(예약 목록에 있으면 동작 같음).
- 무료 티어: 모두 요청·쿼리를 줄이는 쪽.

### E. 서버 쿼리 줄이기

- E1. 인증 사용자 조회 캐시: `authMiddleware` 가 요청마다 `users` SELECT. JWT 에 `id`·`level` 을 넣거나, isolate 메모리 `Map`(email → user, 30~60초 TTL)으로 건너뛰기. **요청마다 -25ms, D1 읽기 -1**. 난이도 하~중. 등급을 내렸을 때 최대 TTL 만큼 늦게 반영되는 점은 감수 또는 관리자 변경 시 짧은 TTL.
- E2. 쓰기 라우트를 `DB.batch()` 로 묶기: `UPDATE site_sections … WHERE id=? AND page_id IN (SELECT … WHERE s.user_id=?)` + `bumpRev` 를 한 batch 로 → 소유 확인·쓰기·rev 를 1왕복. 단 `normalizeSectionContent` 에 타입이 필요하므로 클라이언트가 type 을 보내고 WHERE 에 `type=?` 조건을 넣는 식. **쓰기마다 -50~75ms**, 난이도 중.
- E3. `bumpRev` 를 `waitUntil` 로 응답 뒤에 처리: -25ms, 난이도 하. 다만 게시 필요 표시가 rev 에 기대므로 실패 시 표시가 틀릴 수 있음 → E2(batch) 쪽이 깔끔.
- 무료 티어: D1 읽기 감소. 쓰기 행 수는 그대로.
- 효과가 200ms HTTP 왕복에 비해 작다(요청당 최대 -100ms). A·C·D 다음.

### F. 첫 방문 번들 줄이기

- `App.tsx` 에서 `Dashboard`(3천 줄대)·`Landing` 도 `lazy` 로. 편집기 직접 진입 시 index JS 160KB gz 에서 크게 줄 것(정확한 값은 빌드 후 확인 필요). 난이도 하.
- CSS 426KB 는 `@heroui/styles` 전체 가져오기 영향이 큼. 쓰는 컴포넌트만 가져오는 방식은 HeroUI 버전 확인 필요, 난이도 중.
- 효과: 처음 방문 한 번 0.3~0.5s. 캐시 후엔 0. 무료 티어 영향 없음(정적 자산은 Worker 요청에 안 셈).

### G. 블록 많은 페이지 렌더

- `SectionCard` 를 `React.memo` + `useCallback`(id 로 받는 콜백), `IconBtn` 의 HeroUI `Tooltip` 을 `title` 속성이나 CSS 툴팁으로. 저장 상태 표시(`SaveIndicator`)·`titleDraft` 를 별도 컴포넌트 상태로 분리.
- 효과: 지금 블록 수에선 작음(42블록 40ms, dev). 100블록 이상에서 입력 끊김 예방. 난이도 하~중. 무료 티어 영향 없음.

### 하지 않을 것

- 한국 엣지 사용(유료 플랜·Argo) - 무료 티어 제약상 제외.
- Smart Placement 끄기 - 요청당 D1 직렬 3~5회라 Worker 가 D1 근처에 있는 편이 유리. 현재 D1 1회 ≈25ms 로 이미 괜찮다. 유지.
- 편집기 데이터를 KV 에 캐시 - 쓰기 직후 읽기라 KV 전파 지연(최대 60초)과 맞지 않고 KV 쓰기 한도(무료 1,000/일)도 빠듯.

## 4. 추천 순서

| 순서 | 할 일 | 예상 효과 | 난이도 |
|---|---|---|---|
| 1 | **C1 미리보기 디바운스 500ms 제거 + D2 중복 미리보기 제거** | 편집마다 -0.5s, 열 때 요청 1회 감소 | 하 (바로) |
| 2 | **A 미리보기 브라우저 렌더** | 편집 → 미리보기 1.1~2.0s → 0.3s 이하, 편집당 Worker 요청 절반 | 중 |
| 3 | **B 미리보기 부분 교체** | 깜빡임·임베드 재로드 없음 | 중 (A 이후 하~중) |
| 4 | D1 + D3 + D4 열기·페이지 전환 | 열기 -0.3s, 페이지 재방문 즉시 | 하 |
| 5 | E1 인증 조회 캐시, E2 쓰기 batch | API 마다 -25~100ms, 다른 화면(대시보드)도 빨라짐 | 하~중 |
| 6 | F Dashboard 지연 로딩 | 첫 방문 -0.3~0.5s | 하 |
| 7 | G 블록 렌더 최적화 | 블록 많은 페이지 대비 | 하~중 |

1 은 A 를 하면 의미가 줄지만 한 줄짜리라 먼저 넣어도 손해가 없다. 2·3 을 하면 저장(PATCH)은 화면 반응과 상관없는 배경 작업이 되므로 저장 왕복 시간(E)은 '저장됨' 표시 속도에만 영향을 준다.

## 5. 측정 방법 메모 (다시 잴 때)

- 운영 바닥값: `curl -w "%{url_effective} %{time_starttransfer}\n"` 로 한 연결에서 `/api/health` 와 `/api/notices` 를 번갈아 요청해 차이를 봄.
- 로컬: `x-mock-role: developer` 헤더로 `POST /api/sites` → 블록 40개 추가 → 각 API `curl -w %{time_total}` 5회. 끝나고 `DELETE /api/sites/:id`.
- 편집기: 브라우저에서 `localStorage.mock_role='developer'` 후 `performance.getEntriesByType('resource')` 로 `/api/` 요청 시작 시각·길이 확인. dev 는 `React.StrictMode` 때문에 effect·요청이 두 번 찍힘에 유의.

## 6. 구현 결과 (2026-12-06, 같은 날 적용)

추천 순서대로 A·B·D·E·F·G 를 넣었다. C(미리보기 디바운스·저장 응답에 미리보기)는 A 로 필요 없어졌다.

| 안 | 바꾼 곳 | 내용 |
|---|---|---|
| A | `src/shared/siteTemplate.ts`(새), `siteRender.ts`, `SiteEditor.tsx` | 템플릿 순수 함수를 공용 모듈로 옮기고 편집기가 브라우저에서 그림. 서버 `/preview` 는 남겨 두었지만 편집기는 안 씀. 입력 중(본문·임베드·제목·버튼 이름·주소)에도 저장 전 임시본으로 바로 반영 |
| B | `SiteEditor.tsx` `PreviewFrame`·`patchPreviewSections` | 미리보기 문서는 블록마다 `data-sec-id` 상자(`display:contents`). 머리·메뉴·디자인이 그대로면 바뀐 블록만 교체, 아니면 통째로 다시 그리되 같은 페이지면 스크롤 유지. 공개 HTML 에는 표시 없음 |
| D | `sites.ts` GET `/sites/:id?with=sections`, GET `/pages/:id`, `SiteEditor.tsx`, `wrangler.jsonc` | 열 때 사이트·페이지·첫 페이지 블록을 요청 1회·D1 batch 1회로. 페이지별 블록 보관(다시 들어오면 즉시, 뒤에서 새로 받되 그 사이 편집이 있으면 덮지 않음). `/dashboard`·`/dashboard/*` 는 Worker 를 거치지 않고 정적 자산이 바로 SPA 를 냄 |
| E | `middleware/auth.ts`, `index.ts`, `sites.ts` | users 행 30초 isolate 캐시(등급·프로필 변경 시 `clearUserCache()`, 다른 isolate 는 최대 30초 늦게). 섹션 추가·수정·삭제·복제·순서, 페이지 수정·순서 쓰기 + `bumpRev` 를 batch 1회로. 섹션 소유 확인이 content 도 같이 읽어 이미지·파일 교체·삭제·복제 때 SELECT 1회 줄임. 페이지 순서 바꾸기의 페이지마다 소유 확인(N회) → 1회 |
| F | `App.tsx` | Landing·Dashboard 도 lazy |
| G | `SiteEditor.tsx` | `SectionCard` memo + 값이 바뀌지 않는 동작 묶음(`cardHandlers`) → 저장 표시가 바뀌어도 블록 카드를 다시 그리지 않음 |

### 6.1 검증 (로컬 `npm run dev`, 블록 33개 시험 사이트 - 끝나고 삭제)

| 항목 | 전 | 후 |
|---|---|---|
| 편집기 열 때 API 요청 | 4회 (site → page 직렬, preview 2회) | **1회** (`/sites/:id?with=sections`) |
| 본문 입력 → 미리보기 반영 | 800 + 저장 + 500 + preview (운영 추정 ≈2.0s) | **155ms, 요청 0회** (저장 PATCH 는 800ms 뒤 따로 1회) |
| 블록 추가·삭제·순서 바꾸기 후 미리보기 | 저장 후 500ms + preview 요청, iframe 통째 교체 | 저장 요청만, 같은 문서에서 해당 블록만 교체 (유튜브 iframe 그대로 - 같은 DOM 객체임을 확인) |
| 디자인 색 바꾸기 | 400ms 뒤 preview 요청 | 요청 0회, 스크롤 위치 유지, 닫으면(저장 안 함) 원래 디자인으로 |
| 페이지 다시 들어오기 | 매번 GET 기다림(빈 화면 없이 이전 페이지 블록이 보임) | 보관본 즉시 표시 + 뒤에서 GET 1회 |
| PATCH 섹션 서버 D1 왕복 | 4 (auth·소유·UPDATE·rev) | **2** (소유, UPDATE+rev batch). auth 는 캐시 적중 시 0 |
| GET page 서버 D1 왕복 | 3 | **1~2** (batch 1 + auth 캐시 미스 시 1) |
| 편집기 직접 진입 JS (gzip) | index 160KB + 편집기 15KB ≈ 175KB | index 104KB + 편집기 23KB + 공용 8KB ≈ **136KB** |

- 브라우저 미리보기와 서버 `/preview` 결과를 비교해 `<main>`·머리·`<style>` 이 글자 단위로 같음을 확인.
- 공개 HTML(게시 스냅샷)이 바뀌지 않았는지: 고치기 전 `siteRender.ts`(HEAD) 와 새 `renderPage` 를 같은 자료(블록 8종, 사이드 메뉴, 하위 페이지, 빈 페이지)로 그려 **완전히 같음** 확인. 테스트 `test/siteTemplate.spec.ts` 추가.
- 다른 사용자(모의 admin)로 사이트·페이지 조회, 섹션 수정, 페이지 순서 바꾸기 → 모두 404 (소유 조건 유지). 쓰기마다 rev 증가 확인.
- `npm test` 44개 통과, `npm run build` 성공.
- 운영 추정: 편집 1회당 Worker 요청 2 → 1, D1 쿼리 9 → 2~3. 페이지 편집 화면 열기 Worker 요청 5(HTML 포함) → 1.

### 6.2 남은 것·주의

- 운영 배포 후 실측은 아직(배포는 운영자 결정). 배포 뒤 같은 방법(§5)으로 확인할 것.
- 사용자 캐시: 관리자가 등급을 내려도 다른 isolate 에서는 최대 30초 예전 등급으로 동작할 수 있다.
- CSS 426KB(`@heroui/styles` 전체)는 손대지 않음(첫 방문 1회, gzip 44KB).
