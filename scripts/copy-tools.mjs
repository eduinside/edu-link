// 내려받기용 도구를 public/tools/ 로 복사한다(prebuild). 정본은 scripts/ 에 둔다.
// - dgedu.link/tools/edulink-publish.mjs      : HTML 올리기 전용(예전 명령, 그대로 유지)
// - dgedu.link/tools/edulink/edulink.mjs      : 에듀링크 명령 도구(HTML·단축주소·설문·페이지) docs/pages-cli-plan.md
// - dgedu.link/tools/edulink/SKILL.md         : Claude Code 스킬
// wrangler.jsonc run_worker_first 에서 /tools/* 를 뺐다.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "public/tools");
mkdirSync(resolve(out, "edulink"), { recursive: true });
cpSync(resolve(root, "scripts/edulink-publish.mjs"), resolve(out, "edulink-publish.mjs"));
cpSync(resolve(root, "scripts/edulink/edulink.mjs"), resolve(out, "edulink/edulink.mjs"));
cpSync(resolve(root, "scripts/edulink/SKILL.md"), resolve(out, "edulink/SKILL.md"));
console.log("→ public/tools/edulink-publish.mjs, public/tools/edulink/{edulink.mjs,SKILL.md}");
