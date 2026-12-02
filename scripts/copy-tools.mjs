// 내려받기용 도구를 public/tools/ 로 복사한다(prebuild). 정본은 scripts/ 에 둔다.
// dgedu.link/tools/edulink-publish.mjs 로 받는다(HTML 공유 탭 안내). wrangler.jsonc run_worker_first 에서 /tools/* 를 뺐다.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "public/tools");
mkdirSync(out, { recursive: true });
cpSync(resolve(root, "scripts/edulink-publish.mjs"), resolve(out, "edulink-publish.mjs"));
console.log("→ public/tools/edulink-publish.mjs");
