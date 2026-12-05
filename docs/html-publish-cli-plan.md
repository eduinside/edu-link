# HTML 공유 - 로컬에서 바로 올리기(CLI) 계획 v0.1

> 로컬 프로젝트가 만든 단일 HTML 을 명령 한 줄로 `dgedu.link/{주소}` 에 올린다(새 판). 작성 2026-12-02.
> 바탕: `docs/html-share-plan.md`(HTML 공유), 기존 API 키(`api_keys`, `/api/v1/shorten`).

## 0. 운영자 결정 (2026-12-02)

- API 키에 **범위(scope)** 를 단다. HTML 전용 키는 HTML 올리기·목록만 되고 단축주소는 못 만든다.
- 기존 키는 모두 `all` 로 둔다(지금처럼 동작).

## 1. 데이터

```sql
-- migrations/0016_api_key_scopes.sql
ALTER TABLE api_keys ADD COLUMN scopes TEXT NOT NULL DEFAULT 'all';  -- 'all' | 'html'
```

- `all`: 기존 모든 v1 API. `html`: `/api/v1/html*` 만.
- `/api/v1/shorten` 은 `all` 키만 받는다(HTML 전용 키로 부르면 403).

## 2. API (`/api/v1/html`, API 키 인증, 분당 20회)

| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/api/v1/html` | 키 주인의 HTML 공유 목록 |
| POST | `/api/v1/html` | multipart `file`, `title?`, `slug?`(원하는 주소), `publish?` → 새로 만들기 |
| PUT | `/api/v1/html/:slug` | multipart `file` → 그 주소(기본·원하는 주소 모두)의 새 판. 내 것만 |

- 검사·한도(Lv.3 2MB·하루 20번)·판 5개 보관·캐시 삭제는 대시보드 올리기와 **같은 함수**(`htmlShares.ts` 의 `createShare`/`replaceShareFile`)를 쓴다.
- 키 주인이 Lv.3 미만이 되면 거부. 성공 시 `api_keys.last_used_at` 갱신.

## 3. 올리기 명령 `scripts/edulink-publish.mjs`

- Node 18+ 내장 `fetch`/`FormData`/`Blob` 만 사용(의존성 없음). 정본은 edu-link, 각 프로젝트는 복사해 쓴다.
- 설정 순서: 명령 인자 > 프로젝트의 `edulink.json` > 환경 변수.
  - `edulink.json`: `{ "file": "dist/반편성.html", "slug": "ws2027", "title"?: "...", "server"?: "https://dgedu.link" }`
  - 키: 환경 변수 `EDULINK_API_KEY` 또는 프로젝트 `.env` 의 같은 이름(키관리.exe 로 관리, 커밋 금지).
- 동작: `slug` 가 있으면 PUT(새 판) → 404 면 POST 로 새로 만들기. `slug` 가 없으면 POST 하고 받은 주소를 `edulink.json` 에 적는다.
- 옵션: `--file`, `--slug`, `--title`, `--draft`(미게시로 새로 만들기), `--server`, `--dry-run`.
- 출력 예: `2번째 판으로 바꿨습니다: https://dgedu.link/ws2027`

## 4. 화면

- 개발자 도구 > 새 API Key 발급에 '쓸 수 있는 범위' 선택: `HTML 올리기 전용`(기본) / `전체(단축주소 포함)`.
- 키 목록에 범위 표시, 안내 상자에 `/api/v1/html` 사용법 추가.

## 5. 단계

1. 0016 마이그레이션 + 키 발급·조회에 scopes + shorten 범위 확인
2. `createShare`/`replaceShareFile` 공용화 + `/api/v1/html`
3. `scripts/edulink-publish.mjs`
4. 개발자 도구 화면
5. 로컬 시험(wrangler dev) → 반편성 도우미 프로젝트에 `edulink.json`·`npm run publish` 연결

## 6. 진행 기록

- 2026-12-02 1~4단계 구현: `0016_api_key_scopes.sql`, `utils/apiKey.ts`(범위 검사, vitest), 키 발급 `scopes`, `/api/v1/shorten` 범위 확인, `createShareFromForm`/`replaceShareFromForm` 공용화, `/api/v1/html`(GET/POST/PUT), `scripts/edulink-publish.mjs`, 개발자 도구 범위 선택·사용법.
  - 로컬 확인: html 키로 shorten 403, 키 없음 401, 주소 지정 새로 만들기 → `edulink.json` 기록 → 같은 주소 새 판, all 키로 대시보드에서 만든 파일 새 판, 틀린 키 401, HTML 아님 400, `--draft` 미게시, `--dry-run`.
  - 주의: 본문을 읽기 전에 응답(401·404)하면 wrangler dev 에서 같은 연결의 다음 요청이 503 이 됐다 → v1 PUT 은 본문을 먼저 읽고, 인증 실패 때도 본문을 비운다.
- 2026-12-02 배포: 원격 D1 0016 적용, `npm run deploy`(버전 8bc83741). 운영 확인: 사이트·/api/health·/dashboard/apikeys·/ws2027 200, `/api/v1/html` 키 없음 401·틀린 키 401, u.dgedu.link 내용 200·/api 404.
  - 학교망(인증서를 바꾸는 보안 장치)에서는 wrangler 로그인 갱신이 실패한다 → 핫스폿 등 다른 망에서 배포.
- 2026-12-02 HTML 공유 탭에 '파일을 올리는 두 가지 방법' 안내(접기) 추가: 화면/명령 비교, 키 발급(개발자 도구로 이동)·스크립트 받기·`.env`/`edulink.json` 예시·옵션·키 주의. 스크립트는 `dgedu.link/tools/edulink-publish.mjs` 로 받는다(`scripts/copy-tools.mjs` prebuild 복사, `run_worker_first` 에서 `/tools/*` 제외, `public/tools/` 는 git 제외).
- 2026-12-06 키 범위 바뀜: `all`→`shorten`(단축주소만), `html`→`cli`(전체 관리, 0017). 전체 관리 명령은 `docs/pages-cli-plan.md`.
