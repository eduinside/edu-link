// base.css·brand-blue.css 의 @theme 값을 JS 객체(tokens.mjs)로 옮긴다 — Tailwind 3 사이트(ON싹 tailwind.config)용.
// 값은 CSS 한 벌이 정본이고 tokens.mjs 는 만들어지는 파일이다. CSS를 고치면 `node design/build-tokens.mjs`.
// `--check` 를 주면 쓰지 않고, 지금 tokens.mjs 가 CSS와 같은지만 본다(다르면 종료 코드 1).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
/** git 이 Windows에서 CRLF로 내려받아도 같게 보이도록 줄바꿈을 맞춘다 */
export const lf = (s) => s.replace(/\r\n/g, "\n");
const SOURCES = ["base.css", "brand-blue.css"];

/** @theme { ... } 안의 --이름: 값; 을 순서대로 */
export function themeVars(css) {
  const out = [];
  for (const block of css.matchAll(/@theme\s*\{([\s\S]*?)\n\}/g)) {
    const body = block[1].replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) out.push([m[1], m[2].replace(/\s+/g, " ").trim()]);
  }
  return out;
}

export function buildTokens() {
  const colors = {};
  const fontFamily = {};
  const other = {};
  for (const file of SOURCES) {
    for (const [name, value] of themeVars(readFileSync(resolve(DIR, file), "utf8"))) {
      if (name.startsWith("color-")) {
        // color-brand-600 → colors.brand[600], color-ink-soft → colors.ink.soft, color-ink → colors.ink.DEFAULT
        const [group, ...rest] = name.slice(6).split("-");
        const key = rest.join("-") || "DEFAULT";
        colors[group] ??= {};
        colors[group][key] = value;
      } else if (name.startsWith("font-")) {
        const v = value.startsWith("var(") ? null : value.split(",").map((s) => s.trim());
        if (v) fontFamily[name.slice(5)] = v;
      } else {
        other[name] = value;
      }
    }
  }
  // 한 단계뿐인 묶음(paper·surface·line·primary)은 문자열로
  for (const [k, v] of Object.entries(colors)) if (Object.keys(v).length === 1 && v.DEFAULT) colors[k] = v.DEFAULT;
  if (fontFamily.display === undefined && fontFamily.sans) fontFamily.display = fontFamily.sans;
  return { colors, fontFamily, other };
}

export function renderTokens() {
  const version = readFileSync(resolve(DIR, "VERSION"), "utf8").trim();
  const t = buildTokens();
  return (
    `// dgedu-design ${version} — edu-link/design/build-tokens.mjs 가 base.css·brand-blue.css 에서 만든 파일. 손으로 고치지 말 것.\n` +
    `// Tailwind 3: theme.extend.colors = { ...tokens.colors }, fontFamily = tokens.fontFamily\n` +
    `export const colors = ${JSON.stringify(t.colors, null, 2)};\n\n` +
    `export const fontFamily = ${JSON.stringify(t.fontFamily, null, 2)};\n\n` +
    `/** 그라디언트·그림자 등 CSS 값 그대로 */\n` +
    `export const extra = ${JSON.stringify(t.other, null, 2)};\n\n` +
    `export default { colors, fontFamily, extra };\n`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = resolve(DIR, "tokens.mjs");
  const next = renderTokens();
  if (process.argv.includes("--check")) {
    const same = existsSync(target) && lf(readFileSync(target, "utf8")) === next;
    console.log(same ? "✓ tokens.mjs 가 CSS와 같음" : "✗ tokens.mjs 가 CSS와 다름 — node design/build-tokens.mjs 로 다시 만들 것");
    process.exit(same ? 0 : 1);
  }
  writeFileSync(target, next);
  console.log("→ design/tokens.mjs");
}
