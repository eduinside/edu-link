// 공통 디자인 파일 점검 — edu-link에서 `node design/check.mjs`.
// ① tokens.mjs 가 CSS와 같은지 ② Tailwind 4로 실제 컴파일해서 의미 이름 유틸리티(bg-paper, text-ink-soft …)와
// 바탕 규칙(초점 테두리·keep-all)이 만들어지는지 본다. 공통 파일을 고친 뒤 sync 전에 돌린다.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lf, renderTokens } from "./build-tokens.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✓" : "✗"} ${msg}`); if (!cond) fail++; };

ok(lf(readFileSync(resolve(DIR, "tokens.mjs"), "utf8")) === renderTokens(), "tokens.mjs 가 CSS와 같음");

// edu-link 의 tailwindcss(4.x)로 컴파일
const require = createRequire(resolve(DIR, "../package.json"));
const twPath = require.resolve("tailwindcss");
const twMod = await import(pathToFileURL(twPath).href);
const tw = twMod.compile ? twMod : twMod.default; // require 경로(lib.js)는 CommonJS라 default 아래에 있다
const twDir = dirname(require.resolve("tailwindcss/package.json"));

const input = `@import "tailwindcss";\n@import "./base.css";\n@import "./brand-blue.css";\n`;
const compiler = await tw.compile(input, {
  base: DIR,
  async loadStylesheet(id, base) {
    const path = id === "tailwindcss" ? resolve(twDir, "index.css") : resolve(base, id);
    return { path, base: dirname(path), content: readFileSync(path, "utf8") };
  },
});

const candidates = [
  "bg-paper", "bg-surface", "text-ink", "text-ink-soft", "text-ink-faint", "border-line",
  "bg-brand-600", "hover:bg-brand-700", "text-brand-700", "ring-brand-100", "bg-primary",
  "bg-success-50", "text-success-700", "bg-danger-50", "text-danger-600", "bg-warning-100", "text-warning-700",
  "bg-info-50", "text-info-700", "font-sans", "shadow-primary-soft", "text-slate-500",
];
const css = compiler.build(candidates);
for (const c of candidates) {
  const sel = "." + c.replace(/:/g, "\\:");
  ok(css.includes(sel), `유틸리티 ${c}`);
}
ok(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-brand-500\)/.test(css), "초점 테두리(:focus-visible) 규칙");
ok(/word-break:\s*keep-all/.test(css), "어절 단위 줄바꿈(keep-all)");
ok(css.includes("--color-paper: #f3f5f9"), "변수 --color-paper 출력");

console.log(fail ? `✗ ${fail}건 실패` : "✓ 공통 디자인 파일 점검 통과");
process.exit(fail ? 1 : 0);
