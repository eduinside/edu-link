# HTML 공유 — 구현 계획서 v0.1

> 단일 `.html` 파일을 올려 `dgedu.link/{주소}`로 공유하는 기능(클로드 아티팩트와 비슷한 느낌).
> 작성: 2026-12-02. 근거: `src/server/index.ts`(catch-all `/:slug`), `routes/sites.ts`·`siteRender.ts`, `PagesTab.tsx`, `migrations/0009~0013`.

## 0. 운영자 결정 (2026-12-02)

| 항목 | 결정 |
|---|---|
| 위치 | 대시보드 **새 탭 'HTML 공유'**. UI는 '페이지 관리'(요약 카드 + 표 + 드로어)와 같은 모양 |
| 권한 | **Lv.3 고급사용자 이상 전부** (설문·페이지와 같은 기준) |
| 보여 주기 | **에듀링크 띠 + 격리된 내용**: 위쪽에 얇은 띠, 아래쪽 iframe에서 HTML 실행 |
| 격리 | **서브도메인 `u.dgedu.link` 추가**. 내용은 그곳에서만 서빙 |

### 왜 '페이지 관리' 확장이 아닌가
페이지 기능은 구조화된 섹션을 고정 템플릿으로 렌더링하며, "임의 HTML 주입 경로 없음"이 설계 원칙이다(`edulink-pages-plan.md` §5). 페이지 트리·섹션·스냅샷 생성 중 어느 것도 HTML 파일에 맞지 않는다. 같이 쓰는 부분은 아래뿐이다.
- `urls` 슬러그 풀 (`kind`에 `'html'` 추가). 슬러그 발급·예약어·커스텀 주소 검사는 기존 로직을 그대로 쓴다.
- R2 `MEDIA` 바인딩, 클릭 통계(`click_count`·`click_logs`), QR

## 1. 보안 모델 (핵심)

- 같은 출처(`dgedu.link`)에서 사용자 HTML을 실행하면 그 스크립트가 방문자의 `edulink_token`(SameSite=Lax) 쿠키가 실린 요청으로 `/api`를 호출할 수 있다. 따라서 **사용자 HTML은 절대 `dgedu.link` 출처에서 응답하지 않는다.**
- 내용 주소: `https://u.dgedu.link/{token}/v{n}`
  - `token`: 공유마다 무작위 16자. 슬러그를 바꿔도 내용 주소는 유지되고, 추측하기 어렵다.
  - `edulink_token`은 host-only 쿠키(domain 속성 없음)라 `u.dgedu.link`로 전송되지 않는다. **앞으로도 쿠키에 `Domain=.dgedu.link`를 붙이지 않는다**(이 기능의 전제).
- iframe: `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"`
  - `allow-same-origin`은 출처가 `u.dgedu.link`라 안전하다. localStorage를 쓰는 아티팩트형 앱이 동작한다.
  - `allow-top-navigation`은 주지 않는다(부모 페이지를 피싱 페이지로 바꾸는 것 차단).
- 내용 응답 헤더:
  - `Content-Security-Policy: frame-ancestors https://dgedu.link` (다른 사이트에 끼워 넣기 차단)
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`
  - `Cache-Control: public, max-age=60` (게시 해제·차단이 곧바로 반영되도록 짧게. 미리보기는 `private, no-store`)
  - 공개 접근은 **현재 판만**. 이전 판·비공개 판은 API가 발급한 1시간 서명(`?p=만료.HMAC`)이 있을 때만 열린다(소유자 미리보기).
  - iframe 밖에서 직접 열면(`Sec-Fetch-Dest: document`) `dgedu.link/{slug}`로 302. 띠(신고 버튼)를 거치게 한다.
- 스크립트·CDN은 막지 않는다(격리된 출처라 위험이 내용 안에 머문다).
- 남은 위험과 대응
  - 모든 공유가 `u.dgedu.link` 한 출처를 같이 쓴다 → 공유끼리 localStorage가 보인다. v1에서는 받아들인다. 공유마다 서브도메인을 쓰려면 2단계 와일드카드 인증서가 필요해 무료 플랜 밖이다.
  - 피싱(교육청 도메인 신뢰 악용) → 띠에 '사용자가 올린 파일' 표시 + 신고 버튼 + 관리자 차단(§5). Lv.3 전원 허용이므로 차단 수단은 v1에 꼭 넣는다.

## 2. 데이터 모델

```sql
-- migrations/0014_html_share.sql
CREATE TABLE IF NOT EXISTS html_shares (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url_id          INTEGER NOT NULL REFERENCES urls(id)  ON DELETE CASCADE,
  token           TEXT    NOT NULL UNIQUE,           -- u.dgedu.link/{token}
  title           TEXT    NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 1,
  is_public       INTEGER NOT NULL DEFAULT 1 CHECK(is_public IN (0,1)),
  blocked         INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)),  -- 관리자 차단
  blocked_reason  TEXT,
  report_count    INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS html_share_versions (
  share_id   INTEGER NOT NULL REFERENCES html_shares(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  r2_key     TEXT    NOT NULL,                       -- html/{token}/v{version}.html
  size       INTEGER NOT NULL,
  file_name  TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (share_id, version)
);
CREATE INDEX IF NOT EXISTS idx_html_shares_user ON html_shares(user_id);
ALTER TABLE urls ADD COLUMN html_share_id INTEGER;   -- kind='html'일 때 역참조 (site_id 패턴)
```

- D1 `edu-link-db`는 edu-kit과 같이 쓴다. 새 테이블·nullable 컬럼 추가뿐이라 edu-kit 영향은 없음(구현 시 edu-kit 쿼리에서 `urls.*` 의존 여부만 확인).
- 본문은 R2(`MEDIA` 버킷, `html/` 접두사)에 둔다. D1 행 크기 제한을 피하기 위해서다.
- 판 보관: 최근 **5판**. 새로 올리면 가장 오래된 판의 R2 객체와 행을 지운다.

## 3. API (`routes/htmlShares.ts`, `HTML_MIN_LEVEL = 3`)

| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/api/html-shares` | 내 목록 (슬러그·판·크기·클릭 수·상태) |
| POST | `/api/html-shares` | multipart `file`, `title`, `custom_slug?` → urls 행 + html_shares + v1 |
| PUT | `/api/html-shares/:id/file` | 새 판 올리기 (같은 주소에서 내용 갱신) |
| POST | `/api/html-shares/:id/restore/:version` | 이전 판을 현재 판으로 |
| PATCH | `/api/html-shares/:id` | 제목·공개 여부·커스텀 주소 |
| DELETE | `/api/html-shares/:id` | 삭제 (R2 객체 모두 + urls 행) |
| GET | `/api/links/:url_id/stats` | 최근 30일 접속 (기존 링크 통계 API 그대로 사용) |
| POST | `/api/html-shares/report` | 비로그인 신고 (`rateLimit` 미들웨어, IP 해시당 하루 n회) |
| GET/PATCH | `/api/admin/html-shares` | Lv.4: 전체 목록·신고 수 정렬·차단/해제 |

업로드 검증
- 크기 ≤ **2MB**, 확장자 `.html`/`.htm`, UTF-8 디코딩 가능해야 함. 앞부분에 `<html`, `<!doctype`, `<body`, `<script`, `<div` 중 하나가 있어야 한다(대략적인 HTML 확인).
- Lv.3 하루 업로드 횟수 제한(KV 카운터, `mediaPolicyFor` 패턴 재사용), Lv.4 무제한.
- 모든 변경 요청에서 소유자를 서버에서 다시 확인한다.

## 4. 공개 라우팅

1. **호스트 분기 (index.ts 맨 앞 미들웨어)**: `Host === 'u.dgedu.link'`이면 `GET /:token/v:n`만 처리하고 나머지는 404. API·SPA·리다이렉트는 이 호스트에서 절대 응답하지 않는다.
   - 차단·비공개·삭제된 공유는 404 (공유 정보는 KV `html:{token}` → `{shareId, currentVersion, ok}` 캐시, 실패 시 D1).
2. **`/:slug`에 `kind === 'html'` 분기**(site 분기 옆): 띠 + iframe 껍데기 HTML을 렌더한다.
   - 띠: 제목 · '에듀링크 사용자가 올린 파일' · 전체 화면(iframe `requestFullscreen`. 내용 주소를 새 탭으로 열면 띠로 되돌아오므로) · 신고
   - 비공개/차단이면 안내 화면 (차단: '관리자가 공개를 중지한 파일입니다').
   - iframe `src`는 현재 판 주소 → 새 판을 올리면 주소가 바뀌어 캐시 문제 없음.
   - 클릭 통계는 기존 링크와 같은 `waitUntil` 기록.
3. 하위 경로(`/:slug/:p1`)는 html에서 쓰지 않는다(단일 파일).

## 5. 대시보드 UI (`HtmlShareTab.tsx`, PagesTab 구조 복사)

- 사이드 메뉴: `{ key: 'html', label: 'HTML 공유', Icon: FileCode2, show: level >= 3 }`. '페이지 관리' 아래에 두고, Lv.3 미만 접근 시 처리(Dashboard.tsx:357)에 `'html'`을 추가한다.
- 요약 카드 4개: 전체 · 공개 중 · 총 접속 · 최근 올린 날
- 올리기 카드: 파일 끌어 놓기/고르기 + 제목(파일 `<title>`로 자동 채움) + 주소(선택) + [올리기]
- 목록 표: 제목 · 주소 · 판(v3) · 크기 · 상태(공개/비공개/차단) · 접속 · 수정일 · 동작(주소 복사·열기·QR·새 파일 올리기·자세히·삭제)
- 자세히 드로어: 미리보기 iframe · 30일 접속 그래프 · 판 기록(올린 시각·크기·[이 판으로 되돌리기]) · 공개 전환 · 삭제
- 관리자 모드: 'HTML 공유' 카드 하나 추가(신고 많은 순, 차단/해제)
- 화면 문구는 CLAUDE.md '화면 글투' 기준을 따른다.

## 6. 인프라

- Cloudflare DNS에 `u.dgedu.link` 추가 + Worker 연결. **배포 전 현재 `dgedu.link` 연결 방식(대시보드 커스텀 도메인인지 wrangler `routes`인지)을 확인한 뒤** 같은 방식으로 추가한다. wrangler에 `routes`를 처음 넣으면 기존 연결이 바뀔 수 있다.
- 로컬 개발: `?__host=u` 쿼리 또는 `u.localhost` 로 호스트 분기를 시험한다.
- 무료 티어: R2 저장(2MB × 5판 × 사용자 수)과 Class B 읽기는 무료 한도 안. 판 주소가 immutable이라 엣지 캐시가 대부분을 받는다.

## 7. 단계

1. 마이그레이션 0014 + `htmlShares.ts` API + 업로드 검증 vitest
2. `u.dgedu.link` 호스트 분기·내용 서빙 + `/:slug` html 껍데기
3. `HtmlShareTab.tsx` + Dashboard 메뉴 연결
4. 신고·관리자 차단
5. `docs/api.md`·`database.md`·`architecture.md`, STATUS/CHANGELOG 갱신

## 8. 진행 기록

- 2026-12-02 1단계 완료: `0014_html_share.sql`, `utils/htmlShare.ts`(검사·제목·토큰, vitest 12개), `routes/htmlShares.ts`(목록·상세·올리기·새 판·되돌리기·수정·삭제). `/:slug`에서 `kind='html'`은 2단계 전까지 SPA로 넘긴다(placeholder 주소로 리다이렉트되는 것 방지).
- 운영자 추가 요구(2026-12-02): 다른 링크처럼 **QR·주소 바꾸기·게시/게시 해제**가 돼야 한다. QR은 기존 `/qr/:slug`가 kind와 상관없이 동작. 게시/게시 해제는 `is_public` 전환(PATCH)으로 처리하고 3단계 UI에서 페이지 관리와 같은 버튼으로 보여 준다.
- 첫 시험 파일: `LOCAL/local-class-assign/dist/반편성.html` (1.1MB, localStorage 사용 → 2MB 한도·서브도메인 격리 방식으로 동작해야 함).
- 2026-12-02 2단계 완료: `routes/htmlRender.ts` — 내용 host 미들웨어(`u.` + 메인 host, 로컬은 `u.localhost:포트`), 띠+iframe 껍데기, 미리보기 서명, 클릭 기록. `GET /api/html-shares/:id/preview?v=` 추가.
  - 로컬 확인(wrangler dev, 반편성.html 1.1MB): 껍데기 200, iframe 내용 200·CSP frame-ancestors, 직접 열기 302→껍데기, 이전 판·u 호스트의 /api·/ 404, 게시 해제 시 껍데기·내용 404(미리보기는 200), 되돌리기, QR 200, 부모→iframe 접근 SecurityError, iframe 출처 localStorage 동작.
  - 남은 인프라 작업: Cloudflare에 `u.dgedu.link` 연결(운영자 확인 후). 현재 wrangler.jsonc 에 routes 가 없으므로 `dgedu.link`는 대시보드 커스텀 도메인으로 붙어 있는 것으로 보이며, `u.dgedu.link`도 같은 방식(Workers → edu-link → 설정 → 도메인 추가)으로 붙인다.
  - 원격 D1 에 0014 마이그레이션 적용 필요(배포 전).
- 2026-12-02 3단계 완료: `HtmlShareTab.tsx`(요약 카드·끌어 놓기 올리기·표·통계/관리 드로어), 사이드 메뉴 'HTML 공유'(Lv.3+). PagesTab 의 `SummaryCard`·`StatsBarChart`·`QrDrawer`·`fmtDate` 를 export 해 같이 쓴다.
  - 표 동작: 주소 복사 · 열기(미게시면 미리보기) · QR · 통계·관리 · 새 파일로 바꾸기 · 게시/게시 해제 · 삭제.
  - 드로어: 제목·원하는 주소 바꾸기(기존 `/api/links/check-slug` 로 중복 확인) · 30일 접속 · 판 기록(미리보기·되돌리기) · 게시/해제 · 삭제.
  - 올리기에 '올리면 바로 게시' 선택 추가(API `publish=0` 이면 미게시로 저장).
  - 로컬 확인: 한글 파일명 올리기(브라우저 FormData 는 정상), 미게시 → 껍데기 404 → 표에서 게시 → 200, 한글 주소로 바꾸기 후 새 주소·기본 주소 모두 200, iframe 안 localStorage 동작.
- 2026-12-02 4단계 완료: `0015_html_share_reports.sql`, `POST /api/html-report`(비로그인, 분당 10회, 같은 IP·파일 하루 1번), 띠 '신고' 창, `/api/admin/html-shares`(목록·신고 내역·공개 중지/풀기·신고 비우기), 최고관리자 모드 'HTML 공유' 하위 탭. 로컬 확인: 신고 접수·중복 무시·잘못된 사유 400, 공개 중지 시 껍데기 410·내용 404, 풀면 200.
- 2026-12-02 5단계: `docs/api.md`·`database.md`·`architecture.md`, 프로젝트·워크스페이스 CLAUDE.md 갱신.
- 2026-12-02 배포: 원격 D1 에 0014·0015 적용, `npm run deploy`(버전 5e1e9ff7). dgedu.link 정상(/, /api/health, /dashboard/html 200). **`u.dgedu.link` 는 아직 DNS 없음 → 대시보드에서 Workers 사용자 지정 도메인으로 추가해야 내용이 보인다.** wrangler 배포 출력에 workers.dev 만 나오므로 dgedu.link 도 대시보드 사용자 지정 도메인으로 붙어 있다(→ wrangler.jsonc 에 routes 를 넣으면 이 연결이 바뀔 수 있으니 넣지 말 것).
