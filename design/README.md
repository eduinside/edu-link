# dgedu-design — dgedu.link 계열 공통 디자인 파일

Codeit 계열 사이트가 같이 쓰는 디자인 토큰의 **정본**. 배경·결정은 [../docs/design-unify-plan.md](../docs/design-unify-plan.md).

| 파일 | 내용 |
|---|---|
| [base.css](base.css) | **공통층** — 중립(`ink/paper/surface/line`)·상태색(success·danger·warning·info)·글꼴 이름·바탕 규칙(초점 테두리, 어절 줄바꿈, 폰 입력 16px, 움직임 줄이기)·공통 유틸(`.dg-hl`, `.dg-scroll`) |
| [brand-blue.css](brand-blue.css) | **브랜드층** — Codeit 파랑 `brand-50~900`·`primary`·`gradient-wordmark`·`shadow-primary-soft` |
| [tokens.mjs](tokens.mjs) | 위 값의 JS판(Tailwind 3 `tailwind.config`용). **만들어지는 파일** — `node design/build-tokens.mjs` |
| [RECIPES.md](RECIPES.md) | 단추·입력·카드·배지·알림 띠·모달 레시피 |
| [sync.mjs](sync.mjs) | 사이트로 복사·검사 |
| [check.mjs](check.mjs) | 정본 점검(tokens.mjs 일치 + Tailwind 4 실제 컴파일) |
| `VERSION` | 날짜 버전. 공통 파일을 바꾸면 올린다(`2026.11.1` → `2026.11.2`) |

## 쓰는 사이트

| 사이트 | 저장소 | 받는 파일 | 상태 |
|---|---|---|---|
| dgedu.link | edu-link | `design/`을 직접 import | 6단계에서 연결 |
| kit.dgedu.link | dgedu-kit | base + brand-blue → `app/styles/dgedu/` | 4단계에서 연결 |
| dic.dgedu.link | dgedu-dic | base + brand-blue → `app/styles/dgedu/` | 5단계에서 연결 |
| ssac.dgedu.link | dgedu-ssac | base(값은 tokens.mjs) + 자기 그린 브랜드층 | 나중(Tailwind 3) |
| team.dgedu.link | dgedu-team | 미정 | 나중 |
| map.dgedu.link | edu-maps | base 일부 + 자기 초록 브랜드층 | 나중(다크 모드 있음) |

ADS 계열(수업나래·온에듀·대구교육지도)은 쓰지 않는다. 에듀포털은 이 값의 출처라 복사본을 받지 않는다 — **portal 토큰을 바꾸면 여기도 같이 볼 것**(반대도).

## 사이트에서 쓰는 법 (Tailwind 4)

```jsonc
// package.json — 사이트 폴더 옆에 edu-link 가 있어야 한다(로컬 전용, 복사본은 커밋)
"design:sync": "node ../edu-link/design/sync.mjs app/styles/dgedu",
"design:check": "node ../edu-link/design/sync.mjs app/styles/dgedu --check"
```

```css
/* app/styles/main.css */
@import "tailwindcss";
@import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css"; /* 글꼴 조각(npm pretendard@1.3.9) */
@import "./dgedu/base.css";
@import "./dgedu/brand-blue.css";
@import "./site.css"; /* 사이트만의 것 */
```

- 글꼴은 `pretendard` 패키지(1.3.9 고정)의 조각 CSS를 import한다 → Vite가 조각을 `/assets/`에 해시 이름으로 낸다. 서버가 HTML을 직접 만드는 곳(edu-link 교사 사이트)만 `/fonts/pretendard-1.3.9/` 고정 주소(edu-link `scripts/copy-fonts.mjs`).
- `/assets/*` 를 1년 `immutable` 캐시(`public/_headers`).
- 브랜드 색이 다르면 `brand-blue.css` 대신 같은 변수 이름으로 `brand-<색>.css` 를 사이트에 두고 `sync.mjs … --no-brand`.
- Tailwind 3 사이트: `sync.mjs … --tokens` 로 `tokens.mjs` 를 받아 `theme.extend.colors`·`fontFamily` 에 펼치고, base.css 의 `@layer base` 규칙은 사이트 CSS에 옮긴다(Tailwind 3는 `@theme` 를 모른다).

## 공통 파일을 바꿀 때

1. `base.css`/`brand-blue.css` 고치기 → `node design/build-tokens.mjs` → `node design/check.mjs`
2. `VERSION` 올리기
3. 각 사이트에서 `npm run design:sync` → 화면 확인 → 사이트별로 커밋·배포
4. 값 하나만 바꿔도 세 사이트 화면이 함께 바뀐다 — 배포 전에 세 사이트 모두 확인
