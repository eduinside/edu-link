---
name: edulink
description: 에듀링크(dgedu.link)에서 HTML 공유 올리기, 단축주소 만들기·관리, 설문 만들기·응답 보기, 페이지(사이트) 만들기·고치기·게시를 명령으로 한다. 사용자가 에듀링크·dgedu.link·단축주소·설문·교육 페이지 게시를 부탁할 때 쓴다.
---

# 에듀링크 명령 도구 (edulink.mjs)

웹 대시보드 대신 `node ~/.claude/skills/edulink/edulink.mjs …` 로 작업한다. 결과를 읽을 때는 항상 `--json` 을 붙인다.

## 준비 확인

```
node ~/.claude/skills/edulink/edulink.mjs whoami --json
```

- 키는 환경 변수 또는 현재 폴더 `.env` 의 `EDULINK_API_KEY`(에듀링크 > 개발자 도구 > 'CLI용' 키). **키 값을 읽거나 대화·파일·명령 인자에 적지 않는다.** 없다는 오류가 나면 사용자에게 키를 발급해 `.env` 에 넣어 달라고 한다.
- `whoami` 결과의 `limits` 가 오늘 남은 한도(그림·파일·HTML)와 크기 제한, 쓸 수 있는 블록이다. 숫자를 짐작하지 말고 여기서 읽는다.
- `cli.version` 이 이 파일 판보다 새로우면 사용자에게 알리고 `cli.url` 에서 받아 바꾼다.

## 안전 규칙

- **게시(`--publish`, `site publish`)·지우기(`--yes`)·공개 전환(`--public`)은 사용자가 그렇게 해 달라고 했을 때만** 한다. 지우는 명령은 `--yes` 없이 먼저 실행해 무엇이 지워지는지 보여 준 뒤 사용자 확인을 받는다(종료 코드 4).
- 큰 변경(사이트 처음 올리기, 페이지 여러 개 고치기, CSV 일괄)은 `--dry-run --json` 결과를 먼저 요약해 보여 준다.
- 설문 응답은 전화·이메일·주소 문항이 `(가림)` 으로 온다. 이름·학번 같은 다른 답도 대화에 옮겨 적지 말고 집계·요약만 전한다. 원본이 필요하면 웹 대시보드 CSV 를 쓰라고 안내한다.
- 종료 코드: 0 성공 · 1 오류 · 2 충돌(편집기에서 바뀜) · 3 하루 한도 초과 · 4 `--yes` 필요. `--json` 출력의 `error.message` 를 그대로 사용자에게 전한다.

## 명령

```
whoami                                    키·한도 확인
site new <폴더> --title 제목 [--slug 주소]   뼈대 만들기(형식 예시 포함)
site check [폴더]                          형식·한도 검사(보내지 않음)
site push [폴더] [--dry-run] [--page 키] [--publish] [--force] [--prune --yes]
site pull <주소|id> [폴더]                  웹에서 만든 사이트를 폴더로 가져오기
site list | open | publish | unpublish <주소|id|폴더> | delete <주소|id> --yes

html list | publish --file a.html [--slug 주소 --title 제목 --draft]
html update <주소> [--title --slug --public --private] | versions <주소> | restore <주소> <판> | delete <주소> --yes

link list [--search 말] | create <URL> [--slug 주소 --title 제목 --expires 2026-12-31 --password 123456]
link update <주소> [--url --title --slug --active false --expires none --password none]
link delete <주소> --yes | stats <주소> | import links.csv [--dry-run]   (CSV 열: url,slug,title,description,expires_at,password)

survey list | push survey.json [--dry-run] | pull <주소> [파일]
survey open|close <주소> | delete <주소> --yes | results <주소> --json

qr <주소|URL> -o qr.png
```

- `<주소>` 는 dgedu.link/ 뒤의 주소(slug) 또는 숫자 id.
- 주소(slug)는 4~20자 영숫자·한글·하이픈.

## 페이지(사이트) 폴더 형식

```
site/
  site.json            사이트 설정 + 페이지 트리(배열 순서 = 메뉴 순서)
  pages/home.md        페이지마다 파일 하나 (기본 경로 pages/<slug>.md, 하위는 pages/<부모>/<slug>.md)
  assets/              그림·파일 (로컬 파일만. 인터넷 그림은 받아서 여기에 둔다)
  .edulink/state.json  명령이 쓰는 상태 - 고치지 않는다
```

`site.json`:

```json
{
  "title": "3학년 2반 알림",
  "slug": "dg-3-2",
  "public": true,
  "home": "home",
  "theme": { "colors": { "primary": "#2563eb" }, "header": { "navPosition": "top" } },
  "pages": [
    { "slug": "home", "title": "홈" },
    { "slug": "notice", "title": "알림장", "icon": "📢", "children": [ { "slug": "week-01", "title": "1주차" } ] }
  ]
}
```

- `public`: 게시했을 때 공개 주소에서 보일지(기본 true). `false` 면 게시본은 만들지만 공개 주소는 404(편집기의 '게시 중단'과 같음). 게시할 때(`site push --publish`, `site publish <폴더>`)에 적용되고, 그냥 `site push` 로는 바뀌지 않는다. `site publish <주소|id>` 처럼 폴더 없이 게시하면 공개로 한다.
- 페이지는 2단계까지(하위 페이지의 하위 불가). theme.colors 키: primary·bg·text·muted·accent(#색). header.navPosition: top|side|right.

페이지 파일: **마크다운 줄 = 본문 블록**, **`@` 로 시작하는 줄 = 다른 블록**.

~~~~
이번 주 준비물은 **색연필**입니다.
- 월: 체육복

@heading 학교 행사 {level=3 bg}
@image assets/campus.jpg {alt="봄 교정" caption="4월 교정" width=wide}
@youtube https://youtu.be/영상ID {start=30 title="학예회"}
@link [참가 신청하기](https://forms.gle/…) {style=button align=center}
@divider
@text {format=plain}
마크다운 변환 없이 글자 그대로 보이는 본문
@embed
```html
<iframe src="https://padlet.com/…" width="100%" height="480"></iframe>
```
@file assets/가정통신문.hwpx {caption="11월 가정통신문"}
~~~~

- 본문 마크다운: `#`·`##`·`###` 소제목, `-`·`1.` 목록, `>` 인용, `**굵게**`, `*기울임*`, `[이름](주소)`, 그냥 적은 주소. 표·그림·코드 블록은 안 된다(그림은 `@image`).
- 큰 제목 블록은 `@heading`(level 2 또는 3, `bg` 는 배경 띠). 본문을 두 블록으로 나누려면 `@text` 한 줄.
- `@image` 는 jpg·png·webp·gif(올리면 WebP 로 바뀜). `@file` 은 **페이지마다 1개**, 10MB 까지, 문서·압축·그림·소리·영상 형식(`whoami` 의 `limits.file.ext`).
- 글자 그대로 `@` 로 시작하는 줄은 `\@`.
- 머리말로 제목을 적어도 된다: 파일 맨 위 `---` / `title: 제목` / `---`.

## 작업 흐름

- **새 사이트**: `site new` → 파일 채우기 → `site check` → `site push --dry-run --json` 요약 → `site push` → 편집기 주소(`editor`)를 사용자에게 → 게시하라고 하면 `site publish <폴더>`.
- **웹에서 만든 사이트 고치기**: `site pull <주소> <폴더>` → 파일 고치기 → `site push <폴더>`.
- **다시 올리기**는 바뀐 블록만 반영한다(바뀌지 않은 그림은 다시 올리지 않음). 로컬에서 지운 페이지는 `--prune --yes` 때만 서버에서 지운다.
- **충돌(종료 코드 2)**: 편집기에서 바뀐 페이지를 로컬에서도 고친 경우. 사용자에게 알리고 `site pull`(서버 내용 가져오기) 또는 `--force`(로컬로 덮기) 중 고르게 한다.
- **한도(종료 코드 3)**: 그림 하루 30장·파일 10개(등급 3). 다음 날 같은 명령을 다시 실행하면 이어서 올라간다.

## 설문 파일 (survey.json)

```json
{
  "title": "2026 만족도 조사",
  "slug": "manjok2026",
  "intro": "설문에 참여해 주세요.",
  "outro": "감사합니다.",
  "theme": "indigo",
  "one_response_per_browser": true,
  "response_limit": 200,
  "expires_at": "2026-12-31 23:59:59",
  "questions": [
    { "type": "single", "label": "만족하셨나요?", "required": true, "options": ["예", "아니요"] },
    { "type": "rating", "label": "점수", "scale": 5 },
    { "type": "long", "label": "하고 싶은 말" }
  ]
}
```

- 문항 type: short·long·single·multi·rating·phone·email·address. theme: indigo·emerald·rose·amber·sky.
- 문항 `id` 는 처음 올릴 때 명령이 채워 파일에 적는다. 응답과 문항을 잇는 열쇠라 바꾸지 않는다.

## HTML 올리기

- 프로젝트에 `edulink.json` (`{ "file": "dist/index.html", "slug": "주소" }`) 이 있으면 `html publish` 만으로 같은 주소에 새 판이 올라간다. 없으면 `--file`·`--slug`.
- 등급 3 은 파일당 2MB, 하루 20번. 판 5개까지 보관, `html restore` 로 되돌린다.
