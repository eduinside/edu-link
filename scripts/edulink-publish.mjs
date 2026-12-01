#!/usr/bin/env node
// edulink-publish.mjs - 로컬 HTML 파일을 에듀링크 HTML 공유(dgedu.link/주소)에 올린다.
// 정본: edu-link/scripts/edulink-publish.mjs (docs/html-publish-cli-plan.md). 다른 프로젝트는 복사해 쓴다.
// Node 18+ 내장 fetch/FormData/Blob 만 사용(의존성 없음).
//
// 사용:
//   node edulink-publish.mjs                      # edulink.json 설정대로
//   node edulink-publish.mjs --file dist/a.html --slug my-quiz [--title 제목] [--draft] [--dry-run]
// 키: 환경 변수 EDULINK_API_KEY 또는 현재 폴더 .env 의 EDULINK_API_KEY (HTML 올리기 전용 범위 키 권장)
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const CONFIG = 'edulink.json';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'draft' || k === 'dry-run' || k === 'help') { out[k] = true; continue; }
    out[k] = argv[++i];
  }
  return out;
}

async function exists(p) { try { await access(p); return true; } catch { return false; } }

async function readEnvKey() {
  if (process.env.EDULINK_API_KEY) return process.env.EDULINK_API_KEY.trim();
  if (!(await exists('.env'))) return '';
  const txt = await readFile('.env', 'utf8');
  const m = /^\s*EDULINK_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m.exec(txt);
  return m ? m[1].trim() : '';
}

function fail(msg) { console.error('X ' + msg); process.exit(1); }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('node edulink-publish.mjs [--file 경로] [--slug 주소] [--title 제목] [--draft] [--server https://dgedu.link] [--dry-run]');
    return;
  }
  const cfg = (await exists(CONFIG)) ? JSON.parse(await readFile(CONFIG, 'utf8')) : {};
  const file = args.file || cfg.file;
  let slug = args.slug || cfg.slug || '';
  const title = args.title || cfg.title || '';
  const server = (args.server || cfg.server || process.env.EDULINK_SERVER || 'https://dgedu.link').replace(/\/+$/, '');
  if (!file) fail(`올릴 파일이 없습니다. --file 로 주거나 ${CONFIG} 에 "file" 을 적어 주세요.`);
  if (!(await exists(file))) fail(`파일이 없습니다: ${file}`);
  const key = await readEnvKey();
  if (!key && !args['dry-run']) fail('EDULINK_API_KEY 가 없습니다. 에듀링크 > 개발자 도구에서 HTML 올리기 전용 키를 받아 .env 에 넣어 주세요.');

  const bytes = await readFile(file);
  const name = path.basename(file);
  console.log(`- ${name} (${(bytes.length / 1024).toFixed(0)}KB) -> ${server}/${slug || '(새 주소)'}`);
  if (args['dry-run']) { console.log('- dry-run: 보내지 않았습니다.'); return; }

  const form = () => {
    const f = new FormData();
    f.append('file', new Blob([bytes], { type: 'text/html' }), name);
    return f;
  };
  const headers = { 'x-api-key': key };

  let res, data;
  if (slug) {
    res = await fetch(`${server}/api/v1/html/${encodeURIComponent(slug)}`, { method: 'PUT', headers, body: form() });
    data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      console.log(`O ${data.version}번째 판으로 바꿨습니다: ${data.url}`);
      return;
    }
    if (res.status !== 404) fail(`${res.status} ${data.error || '올리지 못했습니다.'}`);
    console.log(`- ${slug} 주소의 내 파일이 없어 새로 만듭니다.`);
  }

  const f = form();
  if (title) f.append('title', title);
  if (slug) f.append('slug', slug);
  if (args.draft) f.append('publish', '0');
  res = await fetch(`${server}/api/v1/html`, { method: 'POST', headers, body: f });
  data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) fail(`${res.status} ${data.error || '올리지 못했습니다.'}`);
  console.log(`O 새로 올렸습니다${args.draft ? '(미게시)' : ''}: ${data.url}`);

  if (!cfg.slug || cfg.slug !== data.slug) {
    const next = { ...cfg, file, slug: data.slug };
    await writeFile(CONFIG, JSON.stringify(next, null, 2) + '\n', 'utf8');
    console.log(`- ${CONFIG} 에 주소(${data.slug})를 적었습니다. 다음부터는 같은 주소에 새 판으로 올라갑니다.`);
  }
}

main().catch((e) => fail(e?.message || String(e)));
