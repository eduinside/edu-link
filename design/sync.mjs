// 공통 디자인 파일을 사이트 저장소로 복사한다(복사본은 그 사이트에 커밋 — CF Pages 빌드는 옆 폴더를 못 읽는다).
// 사이트 폴더에서:
//   node ../edu-link/design/sync.mjs app/styles/dgedu                 base.css + brand-blue.css 복사
//   node ../edu-link/design/sync.mjs app/styles/dgedu --check         복사본이 정본과 같은지만(다르면 종료 코드 1)
//   옵션: --no-brand (브랜드층은 사이트가 자기 색으로), --tokens (Tailwind 3용 tokens.mjs 도)
// 복사본 맨 위에 버전 줄을 붙인다. 검사는 그 줄을 빼고 비교한다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lf, renderTokens } from "./build-tokens.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--"));
if (!target) {
  console.error("사용: node ../edu-link/design/sync.mjs <복사할 폴더> [--check] [--no-brand] [--tokens]");
  process.exit(2);
}
const check = args.includes("--check");
const files = ["base.css"];
if (!args.includes("--no-brand")) files.push("brand-blue.css");
if (args.includes("--tokens")) files.push("tokens.mjs");

const version = readFileSync(resolve(DIR, "VERSION"), "utf8").trim();
const outDir = resolve(process.cwd(), target);

// 정본 tokens.mjs 가 CSS와 어긋나 있으면 먼저 멈춘다
if (lf(readFileSync(resolve(DIR, "tokens.mjs"), "utf8")) !== renderTokens()) {
  console.error("✗ edu-link/design/tokens.mjs 가 CSS와 다름 — edu-link에서 node design/build-tokens.mjs 먼저");
  process.exit(1);
}

const header = (file) => {
  const c = file.endsWith(".mjs") ? ["//", ""] : ["/*", " */"];
  return `${c[0]} dgedu-design ${version} — edu-link/design/${file} 복사본. 손으로 고치지 말 것(정본을 고치고 design:sync).${c[1]}\n`;
};
const HEAD_RE = /^(\/\*|\/\/) dgedu-design [^\n]*\n/;
const strip = (s) => s.replace(HEAD_RE, "");
// tokens.mjs 처럼 정본에 이미 버전 줄이 있는 파일은 그대로 복사하고 통째로 비교한다
const ownHeader = (src) => HEAD_RE.test(src);

let bad = 0;
if (!check) mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const src = lf(readFileSync(resolve(DIR, file), "utf8"));
  const dest = resolve(outDir, file);
  const rel = relative(process.cwd(), dest).replaceAll("\\", "/");
  if (check) {
    if (!existsSync(dest)) { console.error(`✗ ${rel} 없음`); bad++; continue; }
    const cur = lf(readFileSync(dest, "utf8"));
    if ((ownHeader(src) ? cur : strip(cur)) !== src) { console.error(`✗ ${rel} 가 정본과 다름 (npm run design:sync)`); bad++; continue; }
    const v = cur.match(/^(?:\/\*|\/\/) dgedu-design (\S+)/)?.[1];
    console.log(`✓ ${rel}${v === version ? "" : ` (버전 줄 ${v} → ${version}, 내용은 같음)`}`);
  } else {
    writeFileSync(dest, ownHeader(src) ? src : header(file) + src);
    console.log(`→ ${rel}`);
  }
}
if (check) console.log(bad ? `✗ 정본과 다른 파일 ${bad}개` : `✓ dgedu-design ${version} 과 같음`);
process.exit(bad ? 1 : 0);
