# 화면 부품 레시피 (dgedu-design)

에듀포털 `docs/DESIGN-TOKENS.md` §6 레시피를 dgedu.link 계열 공개 사이트용으로 줄였다. 복사해서 쓴다.
바탕은 `bg-paper`, 면은 `bg-surface`, 글자는 `text-ink`/`text-ink-soft`, 테두리는 `border-line`(규칙: [base.css](base.css) 머리 주석).

## 0. 기본값 한눈에

| 무엇 | 값 |
|---|---|
| 페이지 바탕 | `bg-paper` (그라디언트·유리 효과 쓰지 않음) |
| 카드 | `rounded-xl border border-line bg-surface shadow-sm` |
| 모달 | `rounded-2xl bg-surface shadow-xl` |
| 단추·입력 모서리 | `rounded-lg` |
| 배지·칩 | `rounded-full` |
| 본문 글자 | `text-sm`(14px) 이상, 어린이 화면 `text-base`(16px) 이상 |
| 보조 글자 | `text-xs`(12px) 이상, 색은 `text-ink-soft` |
| 아이콘·placeholder | `text-ink-faint` (읽어야 하는 글에는 쓰지 않음) |
| 호버 바탕 | `hover:bg-slate-50` / `hover:bg-slate-100` |
| 전환 | `transition-colors` |
| 그림자 위계 | 카드 `shadow-sm` → 모달·팝오버 `shadow-xl` → 드로어 `shadow-2xl` |

## 1. 단추

```tsx
// 주요 — 저장·만들기·보내기 (한 화면에 하나)
"inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"

// 보조 — 취소·돌아가기·다른 선택
"inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-slate-50"

// 위험 — 지우기
"inline-flex h-10 items-center gap-1.5 rounded-lg bg-danger-50 px-4 text-sm font-semibold text-danger-600 transition-colors hover:bg-danger-100"

// 글자 단추
"text-sm font-medium text-brand-600 hover:underline"

// 아이콘 단추 (aria-label 필수, 폰에서 누르기 쉽게 최소 36px)
"grid size-9 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-slate-100 hover:text-ink"

// 작은 단추(목록 안)
"inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ..."
```

## 2. 입력

```tsx
// 글 입력
"h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-faint focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"

// 아이콘이 앞에 붙는 입력: 입력에 pl-9, 아이콘은
"pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"

// 여러 줄
"min-h-28 w-full resize-y rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"

// 이름표·도움말·오류
"block text-sm font-medium text-ink"          // label
"mt-1 text-xs text-ink-soft"                   // 도움말
"mt-1 text-xs font-medium text-danger-600"     // 오류
```

폰(640px 이하)에서는 입력 글자가 자동으로 16px이 된다(base.css) — iOS 확대 방지.

## 3. 카드·구역

```tsx
// 카드
"rounded-xl border border-line bg-surface p-5 shadow-sm"

// 눌러서 여는 카드 (키보드로도 열리게 role/tabIndex 또는 <a>/<button>)
"rounded-xl border border-line bg-surface shadow-sm transition-colors hover:border-brand-200"

// 구역 머리 + 몸
"flex items-center gap-2 border-b border-line px-5 py-4"   // 머리
"text-sm font-bold text-ink"                               // 제목
"space-y-4 p-5"                                            // 몸

// 목록 줄
"flex items-center gap-3 px-5 py-3 text-sm text-ink border-b border-line last:border-0"
```

## 4. 배지·칩

상태는 색만으로 말하지 않는다 — 글자나 아이콘을 같이.

```tsx
"rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700"      // 브랜드·선택
"rounded-full bg-success-50 px-2 py-0.5 text-xs font-medium text-success-700"  // 성공·완료
"rounded-full bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-700"  // 주의·대기
"rounded-full bg-danger-50 px-2 py-0.5 text-xs font-medium text-danger-700"    // 위험
"rounded-full bg-info-50 px-2 py-0.5 text-xs font-medium text-info-700"        // 안내
"rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-ink-soft"      // 중립
```

## 5. 알림 띠·빈 화면·불러오는 중

```tsx
// 알림 띠 (성공·주의·위험·안내 같은 꼴)
"flex gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-sm leading-relaxed text-warning-700"

// 빈 화면
"grid place-items-center p-10 text-center"
"mb-3 text-ink-faint"                             // 아이콘(size-10)
"text-base font-semibold text-ink"                // 제목
"mt-1.5 text-sm leading-relaxed text-ink-soft"    // 설명 + 할 수 있는 일 단추 하나

// 불러오는 중 / 실패
"py-20 text-center text-sm font-semibold text-ink-soft"   // "…불러오는 중…"
// 실패하면 이유 한 줄 + '다시 시도' 보조 단추
```

## 6. 모달·머리띠

```tsx
// 모달
"fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"     // 덮개
"w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl"               // 창

// 머리띠 (평면 흰 띠 — 유리 효과 쓰지 않음)
"sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-line bg-surface px-4"
```

## 7. 하지 않을 것

- 페이지 바탕 그라디언트(`#e0f2fe → #faf5ff` 등), `backdrop-filter` 유리 효과 — 구형 느낌, 저사양 PC에서 느림.
- `text-[9px]`·`text-[10px]` 같은 작은 글자.
- 브랜드 파랑 옆에 indigo·purple 강조.
- 인라인 `style={{ color: "#..." }}` 로 색 직접 쓰기 — 토큰 이름을 쓴다(나중에 색·다크 모드를 바꿀 수 없게 된다).
