// dgedu-design 2026.11.1 — edu-link/design/build-tokens.mjs 가 base.css·brand-blue.css 에서 만든 파일. 손으로 고치지 말 것.
// Tailwind 3: theme.extend.colors = { ...tokens.colors }, fontFamily = tokens.fontFamily
export const colors = {
  "ink": {
    "DEFAULT": "#1f2937",
    "soft": "#56617a",
    "faint": "#9aa4b5"
  },
  "paper": "#f3f5f9",
  "surface": "#ffffff",
  "line": "#e2e6ee",
  "success": {
    "50": "#ecfdf5",
    "100": "#d1fae5",
    "200": "#a7f3d0",
    "400": "#34d399",
    "500": "#10b981",
    "600": "#059669",
    "700": "#047857",
    "DEFAULT": "#059669"
  },
  "danger": {
    "50": "#fff1f2",
    "100": "#ffe4e6",
    "200": "#fecdd3",
    "400": "#fb7185",
    "500": "#f43f5e",
    "600": "#e11d48",
    "700": "#be123c",
    "DEFAULT": "#e11d48"
  },
  "warning": {
    "50": "#fffbeb",
    "100": "#fef3c7",
    "200": "#fde68a",
    "400": "#fbbf24",
    "500": "#f59e0b",
    "600": "#d97706",
    "700": "#b45309",
    "DEFAULT": "#d97706"
  },
  "info": {
    "50": "#f0f9ff",
    "100": "#e0f2fe",
    "200": "#bae6fd",
    "400": "#38bdf8",
    "500": "#0ea5e9",
    "600": "#0284c7",
    "700": "#0369a1",
    "DEFAULT": "#0284c7"
  },
  "brand": {
    "50": "#eef6ff",
    "100": "#e7f1ff",
    "200": "#c7e0ff",
    "300": "#9ccaff",
    "400": "#5fa8ff",
    "500": "#3692ff",
    "600": "#1f7af0",
    "700": "#1763d0",
    "800": "#184fa6",
    "900": "#1a4382"
  },
  "primary": "#1f7af0"
};

export const fontFamily = {
  "sans": [
    "\"Pretendard Variable\"",
    "Pretendard",
    "-apple-system",
    "BlinkMacSystemFont",
    "\"Apple SD Gothic Neo\"",
    "\"Malgun Gothic\"",
    "\"맑은 고딕\"",
    "system-ui",
    "sans-serif"
  ],
  "mono": [
    "ui-monospace",
    "SFMono-Regular",
    "\"SF Mono\"",
    "\"Cascadia Mono\"",
    "Menlo",
    "Consolas",
    "monospace"
  ],
  "display": [
    "\"Pretendard Variable\"",
    "Pretendard",
    "-apple-system",
    "BlinkMacSystemFont",
    "\"Apple SD Gothic Neo\"",
    "\"Malgun Gothic\"",
    "\"맑은 고딕\"",
    "system-ui",
    "sans-serif"
  ]
};

/** 그라디언트·그림자 등 CSS 값 그대로 */
export const extra = {
  "gradient-wordmark": "linear-gradient(135deg, #3692ff 0%, #1f7af0 60%, #1763d0 100%)",
  "shadow-primary-soft": "0 6px 18px rgb(31 122 240 / 0.2)"
};

export default { colors, fontFamily, extra };
