# 명령(CLI)으로 에듀링크 관리하기 - Claude Code 에서 HTML·단축주소·설문·페이지 작업 계획 v0.2

> **목적**: Claude Code 같은 AI 코딩 도구가 웹 화면을 거치지 않고 명령으로 HTML 게시, 단축주소, 설문, 페이지(사이트) 만들기·고치기를 직접 하게 한다. 웹에서 한 칸씩 누르는 것보다 빠르고, 내용을 파일로 관리할 수 있게.
> 작성 2026-12-06. 계획만 — 구현 전. 바탕: `docs/html-publish-cli-plan.md`(HTML 명령 올리기), `docs/edulink-pages-plan.md`(§14 파일 블록, §15 복제, §16 마크다운), `src/server/routes/sites.ts`, `src/server/utils/apiKey.ts`.

---

## 0. 운영자 결정 (2026-12-06)

| 항목 | 결정 |
|---|---|
| 키 두 가지 | **단축주소용 키**(예전에 발급한 키) = 외부 연동의 단축주소 만들기만. **CLI용 키**(최근 HTML 게시용으로 만든 키) = HTML·단축주소·설문·페이지 관리 전부 |
| 예전 키(`all`) | 단축주소 만들기(`/api/v1/shorten`)만 되게 좁힌다 |
| 설문 응답 | CLI 로 받되 전화·이메일·주소 문항 값은 가려서 준다. 원본은 웹 CSV 에서만 |
| 페이지 게시 | 올리면 초안만 바뀜. `--publish` 일 때만 공개 화면에 게시 |
| Claude Code 연결 | **CLI + 스킬 파일**(SKILL.md) 함께 배포. 모든 명령에 `--json` 출력 |

## 1. 요약

1. **세션 API 를 `/api/v1/…` 에 한 번 더 붙인다.** `registerSiteRoutes(api)` 처럼 등록 함수가 Hono 인스턴스를 받으므로, CLI 키 인증 미들웨어를 단 `v1` 인스턴스에 같은 함수를 부르면 핸들러 복사 없이 키로 쓸 수 있다. 검증·한도·소유권 확인이 화면과 같다.
2. **env 는 그대로**: `EDULINK_API_KEY`, `EDULINK_SERVER`. HTML 올리기용으로 이미 `.env` 에 넣은 키가 곧 CLI용 키라서, 키를 바꿀 필요 없이 범위만 서버에서 넓어진다.
3. **명령 하나 `edulink.mjs`**(Node 18+, 의존성 0)와 **스킬 파일**을 `~/.claude/skills/edulink/` 에 두면 어느 프로젝트의 Claude Code 에서든 쓴다.
4. **페이지는 폴더로**: `site.json` + `pages/*.md`(마크다운 + `@image` 같은 블록 줄) + `assets/`. 다시 올리면 블록 id 를 맞춰 바뀐 것만 반영.
5. **Claude Code 가 안전하게**: `--dry-run --json` 으로 할 일을 먼저 보고, 지우기는 `--yes` 없이는 안 함, 충돌·한도 초과는 종료 코드로 구분.

---

## 2. 검토: 명령으로 어디까지 되나

### 2.1 지금 상태

| 기능 | 지금 API 키로 되는 것 | 세션(로그인) API 에만 있는 것 | 핸들러 위치 |
|---|---|---|---|
| 단축주소 | `POST /api/v1/shorten` 만들기 | 목록, 수정(주소·제목·공개·만료·비밀번호·사용자 주소·켜고 끄기), 삭제, 통계, 주소 확인 | `index.ts` 안에 바로 적힘 |
| 설문 | 없음 | 목록·만들기·수정·삭제, 응답 JSON·CSV | `index.ts` 안에 바로 적힘 |
| HTML 공유 | `GET/POST /api/v1/html`, `PUT /api/v1/html/:slug`(새 판) | 상세, 판 되돌리기, 수정(제목·공개·사용자 주소), 삭제 | `routes/htmlShares.ts` `registerHtmlShareRoutes(api)` |
| 페이지 | 없음 | 사이트·페이지·섹션 CRUD, 정렬, 복제, 그림·파일 올리기, 게시·게시 취소 | `routes/sites.ts` `register*Routes(api)` |
| QR | `GET /api/v1/qr` (공개) | - | `index.ts` |

### 2.2 결론: 네 기능 모두 가능

- **페이지·HTML**: 등록 함수를 v1 인스턴스에 그대로 붙인다(핸들러 수정 없음).
- **단축주소·설문**: 핸들러를 `routes/links.ts`·`routes/surveys.ts` 의 `registerLinkRoutes(api)`·`registerSurveyRoutes(api)` 로 **옮기기만**(동작 그대로) 하면 같은 방식으로 붙는다.
- **열지 않을 것**: API 키 관리(`/keys`), 프로필·로그인·등업(`/auth/*`), 관리자 API. v1 인스턴스에 등록하지 않는다.

### 2.3 코드에서 확인한 주의점

- **설문 `PATCH` 는 부분 수정이 아니다**: `title ?? ''`, `is_active` 미지정 시 1, `response_limit` 미지정 시 null 로 덮는다. 명령이 제목만 바꾸려다 다른 값이 지워진다 → 서버를 '보낸 필드만 바꾸기'로 고친다(화면이 전체를 보내고 있는지 확인 후).
- **단축주소 만들기**: v1 `shorten` 은 외부 연동 호환으로 그대로 두고, CLI 는 세션 쪽(`/api/v1/links`, 제목 자동 가져오기·사용자 주소 처리 포함)을 쓴다.
- **요율 제한**은 `x-api-key` 헤더로만 키를 구분한다. `Authorization: Bearer` 로 오면 IP 기준이 된다 → `readApiKey` 로 둘 다 본다.
- **CORS**(`/api/v1/*`) `allowMethods` 에 `PATCH`·`PUT` 이 없다. Node 명령은 상관없지만 같이 넣는다.

---

## 3. 키 두 가지

### 3.1 범위 값과 이전

| 키 | 범위 값 | 되는 것 | 예전 값에서 |
|---|---|---|---|
| 단축주소용 | `shorten` | `POST /api/v1/shorten` | `all` → `shorten` |
| CLI용 | `cli` | `/api/v1/html*`, `/api/v1/shorten`, 새 관리 경로 전부(§6.1) | `html` → `cli` |

```sql
-- migrations/0017_api_key_purpose.sql
UPDATE api_keys SET scopes = 'shorten' WHERE scopes = 'all';
UPDATE api_keys SET scopes = 'cli'     WHERE scopes = 'html';
-- 컬럼 기본값 'all' 은 SQLite 에서 바꾸기 번거로우므로 그대로 두고, 발급 코드가 항상 값을 넣는다(읽을 때 'all' 은 'shorten' 으로 본다)
```

- **이전 전 확인**: `all` 키로 `edulink-publish.mjs`(`/api/v1/html`)를 쓰는 프로젝트가 없는지 `last_used_at` 과 운영자 기억으로 확인. 있으면 그 프로젝트 `.env` 를 CLI용 키로 바꾼다.
- `utils/apiKey.ts`: `ApiKeyScope = 'shorten' | 'cli'`. `scopeAllows` 는 `cli` 면 모두, `shorten` 이면 `shorten` 만. 이전 전 값(`all`·`html`)이 남아 있어도 `all`→`shorten`, `html`→`cli` 로 읽는다(배포·마이그레이션 순서 사고 방지). vitest 표 갱신.
- `POST /api/v1/shorten`: `shorten` 또는 `cli`.
- `/api/v1/html*`: `cli` (지금 `html` 검사 자리).
- 발급 화면(개발자 도구): '쓸 곳' 선택 두 가지 — `CLI(Claude Code 등에서 HTML·단축주소·설문·페이지 관리)`(기본) / `단축주소 만들기(다른 사이트에서 연동)`. 목록에 표시.
- D1 은 edu-kit 과 공유 — `api_keys` 를 edu-kit 이 읽는지 확인(CLAUDE.md 규칙).

### 3.2 env (이름 그대로)

| 변수 | 쓰임 | 읽는 순서 |
|---|---|---|
| `EDULINK_API_KEY` | CLI용 키 | 환경 변수 > 현재 폴더 `.env` (`edulink-publish.mjs` 의 `readEnvKey` 그대로) |
| `EDULINK_SERVER` | 서버 (기본 `https://dgedu.link`, 로컬 시험 `http://localhost:8787`) | `--server` > 설정 파일 > 환경 변수 |

- 어느 프로젝트에서든 쓰려면 사용자 환경 변수 `EDULINK_API_KEY` 를 한 번 두는 것이 편하다(키관리.exe 로 관리). 프로젝트 `.env` 가 있으면 그것이 먼저.
- 키는 커밋 금지. 스킬 파일에도 '키 값을 대화·파일·명령 인자에 적지 말 것'을 적는다(인자로 받는 옵션 자체를 두지 않는다).

### 3.3 v1 인증 미들웨어

```ts
// src/server/middleware/apiKeyAuth.ts (새 파일)
// verifyApiKey(db, token, 'cli', 3) 성공 → c.set('user', owner.user) → 세션 핸들러가 그대로 동작
// 성공 시 api_keys.last_used_at 갱신(waitUntil)
```

- `index.ts`: `const v1 = new Hono(); v1.use('*', rateLimit(60/분), apiKeyAuth); registerSiteRoutes(v1); …; app.route('/api/v1', v1);` 기존 `/api/v1/shorten`·`/qr`·`/resource-stats`·`/html` 과 경로가 겹치지 않는다(`/html` ≠ `/html-shares`).
- 세션 `user` 에는 `affiliation` 이 있고 키 주인에는 없다. 옮기는 핸들러가 `affiliation` 을 안 쓰는지 확인.

---

## 4. Claude Code 에서 쓰기 좋게 (설계 원칙)

웹보다 효율적이려면 AI 가 **한 번에 많이**, **결과를 정확히 읽고**, **실수 없이** 할 수 있어야 한다.

| 원칙 | 구체 |
|---|---|
| 묻지 않는다 | 명령은 입력을 기다리지 않는다(Claude Code 셸은 대화형 입력 불가). 필요한 것이 없으면 바로 오류로 끝남 |
| `--json` | 모든 명령이 `{ ok, data, error: { code, message }, warnings }` 한 덩어리를 표준 출력에. 사람용 출력은 기본(`O`/`X`/`-` 머리표 + 한국어) |
| 종료 코드 | 0 성공 · 1 오류(입력·서버) · 2 충돌(편집기에서 바뀜) · 3 한도 초과(그림·파일 하루 개수) · 4 확인 필요(`--yes` 없이 지우기 등) |
| 먼저 계획 보기 | `--dry-run` 은 만들기·바꾸기·지우기·올릴 파일 목록을 보여 주고 아무것도 보내지 않음. 스킬에 '큰 변경은 dry-run 결과를 사용자에게 보여 준 뒤 실행'을 적음 |
| 지우기 안전장치 | 지우는 명령·`--prune` 은 `--yes` 가 없으면 대상만 보여 주고 종료 코드 4 |
| 주소로 가리킨다 | id 대신 주소(slug)로도 지정: `link update ws2027 …`, `site push`, `survey results 만족도조사`. 숫자면 id, 아니면 주소 |
| 한 번에 여러 개 | `link import links.csv`, 사이트 전체 push, `survey push survey.json` |
| 한 쪽만 빨리 | `site push --page notice` 로 페이지 하나만 반영 |
| 다시 실행해도 안전 | 같은 내용으로 다시 push 하면 바뀐 것 0. 중간에 끊기면 다시 실행해 이어 감 |
| 규칙을 물어볼 수 있게 | `edulink whoami --json` 이 등급·오늘 남은 한도·블록 종류·크기 제한·허용 확장자를 서버 값 그대로 돌려줌 → 스킬에 숫자를 박지 않음 |
| 버전 알림 | `whoami` 응답에 최신 명령 버전 → 낡았으면 경고와 받는 주소 |

### 4.1 스킬 파일

- 위치: `dgedu.link/tools/edulink/SKILL.md` 와 `edulink.mjs` 를 한 폴더로 배포 → 사용자는 `~/.claude/skills/edulink/` 에 둔다(사용자 단위라 모든 프로젝트에서 보임). 정본은 이 저장소 `tools/edulink/`(가칭).
- 설치를 쉽게: `node edulink.mjs install-skill` → 자기 자신과 SKILL.md 를 `~/.claude/skills/edulink/` 에 복사.
- SKILL.md 내용(짧게):
  - 언제 쓰나: 사용자가 에듀링크(dgedu.link)에 HTML 올리기·단축주소·설문·페이지 작업을 부탁할 때
  - 준비: `EDULINK_API_KEY` 확인은 `whoami` 로(키 값은 보지도 적지도 않음)
  - 명령표와 예시, 페이지 파일 형식(§5), `--json`·종료 코드
  - 안전 규칙: 게시(`--publish`)·지우기(`--yes`)·공개 전환은 사용자가 말했을 때만. 큰 변경은 `--dry-run` 결과를 먼저 보여 줌. 설문 응답은 개인정보 문항이 가려져 오며, 원본을 다른 곳으로 옮기지 않음
  - 사용자 대상 글(페이지 본문·설문 문구)은 워크스페이스 화면 글투 규칙을 따른다(엠대시 대신 `-` 등) — 운영자가 원하면 넣음
- 프로젝트 CLAUDE.md 에는 한 줄만: `에듀링크 작업은 edulink 스킬 사용`.

---

## 5. 페이지 입력 형식 (사이트 폴더)

```
site/
  site.json                    ← 사이트 설정 + 페이지 트리(순서 포함)
  pages/
    home.md
    notice.md
    notice/week-01.md          ← notice 의 하위 페이지
  assets/
    campus.jpg
    11월-가정통신문.hwpx
  .edulink/state.json          ← 명령이 쓰는 상태(id·해시). 사람·AI 는 고치지 않음
```

- `node edulink.mjs site new site/ --title "3학년 2반 알림"` → 위 뼈대와 예시 블록을 만든다(AI 가 형식을 바로 보고 채우기 좋게).

### 5.1 `site.json`

```jsonc
{
  "title": "3학년 2반 알림",
  "slug": "dg-3-2",              // 사용자 주소(선택). 비우면 자동 주소
  "public": true,                // --publish 때 is_public 로 맞춤
  "home": "home",                // 홈 페이지 slug (기본: 첫 페이지)
  "theme": { "colors": { "primary": "#2563eb" }, "header": { "navPosition": "top" } },  // normalizeTheme 모양
  "pages": [
    { "slug": "home",   "title": "홈" },                         // file 기본값: pages/home.md
    { "slug": "notice", "title": "알림장", "icon": "📢",
      "children": [ { "slug": "week-01", "title": "1주차" } ] }   // file 기본값: pages/notice/week-01.md
  ]
}
```

- JSON(내장 `JSON.parse`)으로 의존성 0. 페이지 순서 = 배열 순서. 하위 페이지는 `children`.

### 5.2 페이지 파일 `pages/*.md`

머리말(선택, `key: value` 한 줄씩)로 `title`·`icon` 을 적을 수 있다. **마크다운 줄 = 본문(text) 블록**, **`@` 로 시작하는 줄 = 다른 블록**.

~~~~markdown
---
title: 알림장
---
이번 주 준비물은 **색연필**입니다.
- 월: 체육복
- 수: 리코더

@heading 학교 행사 {level=3 bg}
@image assets/campus.jpg {alt="봄 교정" caption="4월 교정" width=wide}
@youtube https://youtu.be/dQw4w9WgXcQ {start=30 title="학예회 영상"}
@link [참가 신청하기](https://forms.gle/xxxx) {style=button align=center newtab=true}
@divider
@text {format=plain}
이 블록은 마크다운 변환 없이 글자 그대로 보입니다.
@embed
```html
<iframe src="https://padlet.com/..." width="100%" height="480"></iframe>
```
@file assets/11월-가정통신문.hwpx {caption="11월 가정통신문" name="11월 가정통신문.hwpx"}
~~~~

| 블록 | 쓰는 법 | content | 미리 검사 (서버와 같은 기준) |
|---|---|---|---|
| text | 일반 마크다운 줄들. 새 본문 블록으로 끊으려면 `@text` | `{ text, format }` | 20000자. 지원: `#`~`###`(h2~h4), `-`·`1.` 목록, `>`, `**`·`*`·`_`, `[이름](주소)`, 그냥 적은 주소(§16). 표·그림·코드는 안 됨 |
| heading | `@heading 제목 {level=2\|3 bg}` | `{ text, level, bg }` | 300자, 비면 오류 |
| image | `@image 로컬경로 {alt caption width=full\|wide\|normal}` | `{ url:/media/…, alt, caption, width }` | jpg·png·webp·gif, Lv.3 5MB(Lv.4 10MB). 올리면 WebP. 로컬 파일만(외부 주소 불가) |
| youtube | `@youtube 주소또는ID {start title}` | `{ videoId, title, start }` | youtube.com·youtu.be 또는 11자 ID |
| link | `@link [이름](주소) {style=button\|link align=left\|center\|right newtab}` | `{ label, url, style, newTab, align }` | http/https, 이름 200자 |
| embed | `@embed` 다음 ```` ```html ```` 코드 울타리 | `{ html }` | 20000자 |
| divider | `@divider` (또는 본문 밖 `---` 한 줄) | `{}` | - |
| file | `@file 로컬경로 {caption name}` | `{ url:/media/sites/{id}/files/…, name, size, caption }` | **페이지당 1개**, 10MB, 허용 확장자 목록 |

- 본문 속 `#` 은 지금 렌더대로 본문 안 소제목. 제목 블록은 `@heading` 으로만 → **pull 한 파일을 그대로 push 하면 바뀐 것 0**(왕복 보장).
- 글자 그대로 `@` 로 시작하는 줄은 `\@`.
- 크기·확장자·하루 개수는 `whoami` 응답 값으로 검사(스크립트에 숫자를 박지 않음).

### 5.3 구조 검사 (`site check`, 서버에 보내지 않음)

- 페이지 **2단계까지**(`children` 안의 `children` 오류, 서버 `MAX_DEPTH = 1`).
- 페이지·사이트 slug 4~20자 영숫자·한글·하이픈(`faq` 같은 3자 미리 잡음), 같은 부모 아래 중복 금지. 예약어·다른 사람과 중복은 서버 오류를 그대로 전달.
- 페이지당 `@file` 1개, 로컬 파일 존재·크기·확장자, 글 길이.
- 올릴 그림·파일 개수 ↔ 오늘 남은 한도. 넘으면 시작 전에 종료 코드 3.
- `--json` 이면 서버에 보낼 모양(블록 목록)까지 출력.

---

## 6. 서버 쪽 필요한 것

### 6.1 CLI 키 엔드포인트 (`/api/v1`, 세션 핸들러 재사용)

| 기능 | 경로 (세션 `/api/…` 와 같은 모양) |
|---|---|
| 페이지 | `GET/POST /sites`, `GET/PATCH/DELETE /sites/:id`, `POST /sites/:id/pages`, `GET/PATCH/DELETE /pages/:id`, `POST /pages/reorder`, `POST /pages/:id/sections`, `PATCH/DELETE /sections/:id`, `POST /sections/:id/duplicate`, `POST /sections/reorder`, `POST /sites/:id/media`, `POST /sites/:id/files`, `POST /sites/:id/publish`, `POST /sites/:id/unpublish` |
| HTML | `GET /html-shares`, `GET/PATCH/DELETE /html-shares/:id`, `PUT /html-shares/:id/file`, `POST /html-shares/:id/restore/:version` (기존 `/api/v1/html` 유지) |
| 단축주소 | `GET/POST /links`, `PATCH/DELETE /links/:id`, `GET /links/:id/stats`, `GET /links/check-slug` |
| 설문 | `GET/POST /surveys`, `PATCH/DELETE /surveys/:id`, **v1 전용** `GET /surveys/:id/responses`(가림, §6.2) |
| 공통 | **새** `GET /whoami` → 이름·등급·키 종류·오늘 남은 한도(그림·파일·HTML)·제한값(크기·허용 확장자·블록 종류)·최신 명령 버전 |

- 주소로 찾기: 명령이 목록(`GET /links` 등)에서 주소 → id 를 찾는다. 서버 변경 불필요.
- 초안 미리보기(`/sites/:id/preview`)는 v1 에 열지 않는다. 명령은 편집기 주소(`https://dgedu.link/dashboard/sites/:id`)를 출력.
- 설문 CSV(`responses.csv`)는 v1 에 열지 않는다.

### 6.2 설문 응답 가리기

- v1 전용 핸들러(세션 핸들러를 붙이지 않고 따로): 설문의 `survey_config.questions` 에서 유형이 `phone`·`email`·`address` 인 문항의 답을 `"(가림)"` 으로 바꿔 보낸다. 빈 답은 빈 값 그대로(응답률 분석용).
- 응답에 `masked: ["q_2", "q_5"]` 를 같이 줘서 AI 가 무엇이 가려졌는지 알게 한다.
- 한계: 이름을 `short` 문항으로 받는 등 유형이 개인정보 유형이 아닌 문항은 가려지지 않는다 → 스킬에 '이름·학번 같은 답은 대화에 옮겨 적지 말고 집계만'을 적고, 설문 만들 때 이름은 개인정보 유형을 쓰도록 안내하는 것은 다음 과제.

### 6.3 한도와 무료 티어

- **요청 수**: 10쪽·블록 50개 사이트 처음 만들기 ≈ 80~100 요청, 다시 올리기는 바뀐 블록 수만큼. v1 관리 경로 요율 **분당 60회**(HTML 20회와 따로). 명령은 429 에 `Retry-After` 만큼 기다렸다 다시 보낸다.
- **요율 저장소**: 메모리 카운터라 KV 쓰기 없음 — 그대로.
- **KV 쓰기**: 업로드 1건마다 하루 한도 카운터 1회. 다시 올리지 않는 설계(§7.4)가 KV·R2·이미지 변환을 아끼는 핵심.
- **R2·Images**: 그림은 올릴 때 WebP 변환. 같은 파일이면 다시 올리지 않음. pull 은 R2 읽기만.
- **구현 전 확인**: Workers·KV·R2·D1·Images 무료 한도를 공식 `/platform/limits/` 문서에서 다시 확인해 적는다(AGENTS.md 지시, 위 수치는 코드 기준 추정).

### 6.4 (선택, 나중) 묶음 엔드포인트

`PUT /api/v1/pages/:id/blocks` — 원하는 블록 목록(있으면 id)과 `base_rev` 를 받아 서버가 차이를 계산해 D1 batch 한 번으로 반영. 요청 수가 문제 되면 그때 만든다.

---

## 7. 페이지 동기화

### 7.1 명령

```
node edulink.mjs site new <폴더> --title 제목
node edulink.mjs site check [<폴더>]
node edulink.mjs site push [<폴더>] [--page notice] [--publish] [--prune --yes] [--force] [--dry-run] [--json]
node edulink.mjs site pull <주소> [<폴더>]      # 웹에서 만든 사이트를 폴더로 (처음 가져오기·충돌 해결)
node edulink.mjs site list | publish | unpublish | open
```

### 7.2 상태 파일 `.edulink/state.json`

```jsonc
{
  "server": "https://dgedu.link", "siteId": 12, "rev": 37,   // 마지막 push/pull 직후 sites.rev
  "pages": {
    "notice": { "id": 81,
      "blocks": [ { "id": 501, "type": "text", "hash": "…" },
                  { "id": 502, "type": "image", "hash": "…", "src": "sha256(로컬 파일)", "url": "/media/sites/12/…webp" } ] }
  }
}
```

- 비밀 정보 없음(id·해시뿐) → 커밋해도 된다(다른 PC·다른 세션에서 이어 가기).
- 요청 하나 성공할 때마다 저장 → 끊겨도 다시 실행하면 이어 감.

### 7.3 처음 만들기

1. `POST /sites`(title, custom_slug). 서버가 `home` 페이지와 기본 블록 2개를 자동으로 만든다 → 로컬 첫 페이지(또는 `home`)에 맞추고 기본 블록은 7.4 로 지우거나 바꾼다.
2. 페이지를 부모부터 `POST /sites/:id/pages`, 순서 `POST /pages/reorder`.
3. 페이지마다 블록 반영(7.4), 테마·홈 `PATCH /sites/:id`.
4. `--publish` 면 `POST /sites/:id/publish` + `public: true` 면 `is_public=1`(공개 서빙은 `is_public=1 AND published_rev>0` 일 때만 — `siteRender.ts`). 결과로 공개 주소 출력.

### 7.4 다시 올리기 - 블록 id 매칭

**전량 교체를 쓰지 않는 이유**: 섹션을 지우면 서버가 그 그림·파일의 R2 객체도 지운다. 다 지우고 다시 만들면 바뀌지 않은 그림까지 다시 올려야 하고 Lv.3 그림 하루 30장·파일 10개 한도를 금방 쓴다.

페이지 하나:
1. 로컬 블록 ↔ 서버 블록(`GET /pages/:id`)을 내용 해시로 짝짓기(가장 긴 공통 순서). 같으면 그대로.
2. 남은 것 중 같은 종류·같은 자리는 '수정'(그림 설명만 바뀌면 다시 올리지 않고 `PATCH`).
3. 짝 없는 서버 블록 **먼저 삭제**(파일 블록 '페이지당 1개' 자리 비우기).
4. 로컬 파일 해시가 바뀐 그림·파일만 업로드 → 수정 블록 `PATCH`(서버가 옛 R2 객체 삭제) → 새 블록 `POST`.
5. `POST /sections/reorder`.

- 같은 그림을 블록 두 개에 쓰면 두 번 올린다(블록마다 R2 객체를 따로 가져야 한쪽 삭제 때 안 깨짐 — §15 와 같은 이유).
- 로컬에서 사라진 페이지는 **지우지 않고 알림만**. `--prune --yes` 일 때만 `DELETE /pages/:id`. 페이지 안 블록이 사라진 것은 '편집'이라 지운다.
- slug·제목·아이콘·부모가 바뀐 페이지는 `PATCH /pages/:id`(파일 경로가 같으면 같은 페이지). 파일을 옮기면 새 페이지로 보고 알림.

### 7.5 게시

| 경우 | 동작 |
|---|---|
| (기본) | 초안만 바꿈. 공개 화면 그대로. 끝에 편집기 주소 출력 |
| `--publish` | 모든 단계가 성공했을 때만 게시. 하나라도 실패하면 게시 안 함 |

### 7.6 편집기에서 손으로 고친 내용과 충돌

- 시작 때 `GET /sites/:id` 의 `rev` 를 상태 파일과 비교. 같으면 진행.
- 다르면 페이지별로 서버 블록 해시 ↔ 상태 파일 해시 비교.
  - 서버만 바뀐 페이지 → 건너뛰고 `pull` 권함(경고).
  - 로컬·서버 둘 다 바뀐 페이지 → **멈춤, 종료 코드 2**. `--json` 에 바뀐 페이지 목록. `pull` 로 가져오거나 `--force` 로 로컬로 덮음.
- 자동 합치기 없음. `rev` 확인과 쓰기 사이 틈은 막지 않음(1인 운영). 필요하면 §6.4 의 `base_rev`.
- `pull` 은 로컬 파일을 덮는다 → git 폴더에서 쓰라고 안내. 그림·파일은 공개 `/media/…` 로 내려받음(그림은 WebP).

---

## 8. 단축주소·HTML·설문 명령

```
# 단축주소
edulink link list [--search 말] | create <주소> [--slug x --title t --expires 2026-12-31 --password 123456 --public]
edulink link update <slug|id> [--url … --title … --slug … --active false] | delete <slug|id> --yes
edulink link stats <slug|id> | import links.csv [--dry-run]      # 열: url,slug,title,expires_at
edulink qr <slug> -o qr.png                                      # 공개 /api/v1/qr

# HTML 공유 (publish 는 지금 edulink-publish.mjs 와 같은 동작, edulink.json 그대로 읽음)
edulink html list | publish [--file … --slug … --draft] | update <slug> [--title … --public false --slug …]
edulink html versions <slug> | restore <slug> <판> | delete <slug> --yes

# 설문
edulink survey list | push survey.json [--dry-run] | pull <slug> [survey.json]
edulink survey close <slug> | open <slug> | delete <slug> --yes
edulink survey results <slug> [--json]                           # 개인정보 문항 가림
```

- 설문 정의 `survey.json` 은 `survey_config` 와 같은 모양(제목·안내·마무리 말·테마·문항 `short|long|single|multi|rating|phone|email|address`) + `slug`·`password`·`expires_at`·`response_limit`. 상태는 같은 폴더 `.edulink/state.json` 의 `surveys`.
- 응답이 있는 설문의 문항을 지우거나 id 를 바꾸면 응답과 어긋남 → 경고 후 `--yes` 필요.
- `edulink-publish.mjs` 는 그대로 둔다(이미 복사해 쓰는 프로젝트 호환).

---

## 9. 단계 (각 단계 따로 검증·커밋)

| Step | 내용 | 확인 |
|---|---|---|
| 1 | 키 두 가지: 0017 마이그레이션(`all`→`shorten`, `html`→`cli`), `apiKey.ts` 범위, shorten·html v1 검사 자리, 발급 화면 '쓸 곳' 선택 | vitest(범위 표, 옛 값 읽기), 로컬: `shorten` 키로 `/api/v1/html` 403·`shorten` 200, `cli` 키로 둘 다 200. 운영 적용 전 `all` 키 사용처 확인 |
| 2 | `apiKeyAuth` + `v1` 인스턴스에 페이지 등록 함수 + `GET /whoami` + 요율 120/분(`readApiKey`) + CORS 메서드 | wrangler dev curl: 키 없음 401, `shorten` 키 403, `cli` 키로 사이트 목록 200, 남의 사이트 404 |
| 3 | `edulink.mjs` 뼈대(설정·env·요청·429 재시도·`--json`·종료 코드) + `whoami`·`site list`·`site pull` | 운영 사이트 2~3개 pull |
| 4 | 형식 파서·`site new`·`site check`·**왕복 시험**(pull 한 폴더를 `--dry-run` push → 바뀐 것 0) | 파서 단위 시험 |
| 5 | `site push` 처음 만들기 + 업로드 + `--publish` | 블록 8종 시험 사이트 → 편집기·공개 화면 비교 |
| 6 | 다시 올리기(차이 반영·충돌·`--prune`·`--force`·`--page`·이어 하기) | 순서 바꾸기·그림 설명만(업로드 0)·파일 바꾸기·편집기에서 고친 뒤 push → 종료 코드 2 |
| 7 | 스킬 파일 + `install-skill` + 배포(`/tools/edulink/`) | 새 Claude Code 세션에서 "에듀링크에 이 폴더로 사이트 만들어 줘" → dry-run → push 까지 사람 손 없이 되는지 |
| 8 | HTML 관리: `registerHtmlShareRoutes` v1 + `html …` | 판 되돌리기·제목·삭제 |
| 9 | 단축주소: `routes/links.ts` 로 옮김(동작 그대로) → v1 → `link …`·CSV | 화면 회귀(목록·수정·삭제·통계) + 명령 |
| 10 | 설문: `routes/surveys.ts` 로 옮김 + `PATCH` 부분 수정 + v1(응답 가림) → `survey …` | 화면 회귀, 제목만 바꿔도 다른 값 유지, 가림 확인 |
| 11 | 문서: 대시보드 안내(개발자 도구·페이지 탭), `docs/api.md`, CHANGELOG·STATUS | 운영 whoami |

- 1~7 이 페이지 + Claude Code 연결의 핵심. 8~10 은 서로 독립(순서 바꿔도 됨). 9·10 은 `index.ts` 를 크게 건드리므로 다른 작업과 겹치지 않을 때.
- 스킬(7)은 페이지만 되어도 먼저 배포하고, 8~10 이 끝날 때마다 명령표를 늘린다.

---

## 10. 하지 않을 것

- 키로 키 만들기·지우기, 프로필·등업, 관리자 API.
- 로컬과 편집기 내용 자동 합치기.
- 외부 그림 주소 그대로 쓰기(`/media/…` 만 허용하는 서버 규칙 유지).
- 설문 응답 원본(개인정보 문항 포함)을 CLI 로 내보내기.
- 외부 패키지(스크립트 의존성 0).

---

## 11. 정해 둔 기본안 (운영자가 바꾸자고 하면 바꿈)

| 항목 | 기본안 |
|---|---|
| 제목 블록 표기 | `@heading` 줄로만(왕복 보장). 본문 속 `#` 은 본문 안 소제목 |
| 사라진 페이지 | `--prune --yes` 때만 삭제 |
| 충돌 | 멈춤(종료 코드 2) + `pull`/`--force` 선택 |
| 상태 파일 | 커밋 허용(id 만 있음) |
| 설문 `PATCH` | 서버를 '보낸 필드만 바꾸기'로 고침 |
| `edulink-publish.mjs` | 그대로 유지 |
| 명령·배포 | `edulink.mjs` + `SKILL.md`, `dgedu.link/tools/edulink/`, 설치는 `install-skill` |
| v1 관리 요율 | 분당 120회(키별, 메모리 제한기. 시험 중 60회는 사이트 한 번 올리기에도 걸려 올림) |
| 페이지 본문에 화면 글투 규칙 | 넣지 않음(운영자 결정 2026-12-06: 글투는 AI 쪽 일이라 CLI·스킬에는 넣지 않는다) |
| 명령 위치 | `scripts/edulink/edulink.mjs`·`SKILL.md`(정본) → prebuild 가 `public/tools/edulink/` 로 복사 |

---

## 12. 진행 기록

- 2026-12-06 v0.1 작성(페이지 CLI 계획 + 네 기능 검토).
- 2026-12-06 v0.2: 운영자 결정 반영 — 목적을 'Claude Code 에서 직접 작업'으로, 키를 단축주소용(`shorten`)·CLI용(`cli`) 두 가지로, 설문 응답 개인정보 문항 가림, 기본 초안·`--publish` 게시, CLI + 스킬 파일. Claude Code 설계 원칙(§4) 추가.
- 2026-12-06 구현·배포(브랜치 `feat/edulink-cli`):
  - 키: 0017 마이그레이션(`all`→`shorten`, `html`→`cli`), `apiKey.ts` `canonicalScope`·`scopeAllows`, 발급 화면 '쓸 곳'(기본 CLI용).
  - 서버: `routes/v1.ts` (`buildV1App`, 키 인증 → `c.var.user`, `/whoami`, 설문 응답 가림, 응답 CSV 404), 단축주소·설문 핸들러를 `routes/links.ts`·`routes/surveys.ts` 로 옮김. 설문 `PATCH` 는 보낸 필드만 바꿈, 단축주소 `PATCH` 도 빠진 필드 유지.
  - 명령: `scripts/edulink/edulink.mjs` 0.1.0(사이트·HTML·단축주소·설문·QR, `--json`, 종료 코드 0~4), `SKILL.md`, `npm run test:cli`(11개).
  - 대시보드: 개발자 도구에 `CliGuideCard`(받기·준비·부탁 예시·명령·페이지 형식·알아 두기).
  - 로컬 확인: 범위(단축주소 키 403·CLI 키 200·키 없음 401·공개 qr 200), 사이트 처음 올리기→다시 올리기 0건→pull 왕복 0건→설명만 바꾸기 업로드 0→그림·파일 바꾸기→충돌 2·`--force`·pull→`--publish`→`--prune` 4/`--yes`, 단축주소·CSV·통계·QR, HTML 판·되돌리기, 설문 push·가림·부분 수정·응답 있는 문항 삭제 4.
- 2026-12-06 운영 시험(두 키·네 기능 통과, 시험 항목은 모두 지움). 고친 것: `site publish <폴더>` 가 `site.json` 의 `public` 을 무시하고 늘 공개하던 것 → `site push --publish` 와 같은 규칙(`applySitePublic`), `public: false` 면 경고. 명령 0.1.1.
