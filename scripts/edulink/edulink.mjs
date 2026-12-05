#!/usr/bin/env node
// edulink.mjs - 에듀링크(dgedu.link) 명령 도구: HTML 공유·단축주소·설문·페이지(사이트)를 명령으로 관리한다.
// Claude Code 같은 AI 도구가 웹 화면 대신 쓰도록 만들었다. docs/pages-cli-plan.md
// 정본: edu-link/scripts/edulink/edulink.mjs (+ SKILL.md). 배포: https://dgedu.link/tools/edulink/edulink.mjs
// Node 18+ 내장 기능만 사용(의존성 없음).
//
// 키: 환경 변수 EDULINK_API_KEY 또는 현재 폴더 .env 의 EDULINK_API_KEY (개발자 도구에서 발급한 'CLI용' 키)
// 서버: --server > edulink.json "server" > 환경 변수 EDULINK_SERVER > https://dgedu.link
// 도움말: node edulink.mjs help
import { readFile, writeFile, mkdir, stat, readdir, access, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.1.1';

// ── 종료 코드 ────────────────────────────────────────────────
const EXIT = { OK: 0, ERROR: 1, CONFLICT: 2, QUOTA: 3, CONFIRM: 4 };

class CliError extends Error {
  constructor(message, { code = 'error', exit = EXIT.ERROR, details } = {}) {
    super(message);
    this.code = code; this.exit = exit; this.details = details;
  }
}

// ── 인자 ─────────────────────────────────────────────────────
const BOOL_FLAGS = new Set(['json', 'yes', 'dry-run', 'force', 'publish', 'prune', 'draft', 'help', 'public', 'private', 'quiet']);
export function parseArgs(argv) {
  const pos = []; const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const k = a.slice(2);
      if (BOOL_FLAGS.has(k)) { flags[k] = true; continue; }
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { flags[k] = true; continue; }
      flags[k] = v; i++;
      continue;
    }
    if (a === '-o') { flags.out = argv[++i]; continue; }
    pos.push(a);
  }
  return { pos, flags };
}
const boolOf = (v) => (v === undefined ? undefined : !(v === false || v === 'false' || v === '0' || v === 'no'));

// ── 출력 ─────────────────────────────────────────────────────
const ctx = { json: false, warnings: [], logs: [] };
function log(msg) { if (ctx.json) ctx.logs.push(msg); else console.log(msg); }
function warn(msg) { ctx.warnings.push(msg); if (!ctx.json) console.log('! ' + msg); }

// ── 파일 도우미 ──────────────────────────────────────────────
async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function readJson(p) {
  try { return JSON.parse(await readFile(p, 'utf8')); }
  catch (e) { throw new CliError(`${p} 를 읽지 못했습니다: ${e.message}`, { code: 'bad_json' }); }
}
async function writeJson(p, obj) { await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(obj, null, 2) + '\n', 'utf8'); }
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const short = (s) => sha(s).slice(0, 16);
const toPosix = (p) => p.split(path.sep).join('/');

// ── 설정·키 ──────────────────────────────────────────────────
async function readEnvKey() {
  if (process.env.EDULINK_API_KEY) return process.env.EDULINK_API_KEY.trim();
  if (!(await exists('.env'))) return '';
  const txt = await readFile('.env', 'utf8');
  const m = /^\s*EDULINK_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m.exec(txt);
  return m ? m[1].trim() : '';
}
async function loadProjectConfig() { return (await exists('edulink.json')) ? readJson('edulink.json') : {}; }

let SERVER = 'https://dgedu.link';
let KEY = '';
async function initConfig(flags) {
  const cfg = await loadProjectConfig();
  SERVER = String(flags.server || cfg.server || process.env.EDULINK_SERVER || 'https://dgedu.link').replace(/\/+$/, '');
  KEY = await readEnvKey();
  return cfg;
}
function needKey() {
  if (!KEY) throw new CliError('EDULINK_API_KEY 가 없습니다. 에듀링크 > 개발자 도구에서 \'CLI용\' 키를 발급해 환경 변수나 .env 에 넣어 주세요.', { code: 'no_key' });
}

// ── 서버 요청 ────────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(method, p, { json, form, raw } = {}) {
  needKey();
  const url = p.startsWith('http') ? p : `${SERVER}${p}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const headers = { 'x-api-key': KEY };
    let body;
    if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form();
    let res;
    try { res = await fetch(url, { method, headers, body }); }
    catch (e) { throw new CliError(`서버에 연결하지 못했습니다(${SERVER}): ${e.message}`, { code: 'network' }); }
    // 분당 요청 한도: Retry-After 만큼 기다렸다가 다시
    if (res.status === 429 && res.headers.get('retry-after')) {
      const wait = Math.min(60, Number(res.headers.get('retry-after')) || 5);
      await res.arrayBuffer().catch(() => {});
      if (!ctx.json) console.log(`- 요청이 많아 ${wait}초 기다립니다…`);
      await sleep(wait * 1000);
      continue;
    }
    if (raw) {
      if (!res.ok) throw new CliError(`${res.status} ${await res.text().catch(() => '')}`.slice(0, 300), { code: 'http_' + res.status });
      return res;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const msg = data.error || `요청이 실패했습니다 (${res.status})`;
      if (res.status === 429) throw new CliError(msg, { code: 'quota', exit: EXIT.QUOTA });
      if (res.status === 401) throw new CliError(msg, { code: 'unauthorized' });
      if (res.status === 403) throw new CliError(msg, { code: 'forbidden' });
      if (res.status === 404) throw new CliError(msg, { code: 'not_found' });
      throw new CliError(msg, { code: 'http_' + res.status });
    }
    return data;
  }
  throw new CliError('요청이 너무 많아 멈췄습니다. 잠시 뒤 다시 실행해 주세요.', { code: 'rate_limited' });
}

let whoamiCache = null;
async function whoami() {
  if (!whoamiCache) whoamiCache = await api('GET', '/api/v1/whoami');
  return whoamiCache;
}

function confirmOrStop(flags, what, items) {
  if (flags.yes) return;
  throw new CliError(`${what}. 정말 하려면 --yes 를 붙여 다시 실행하세요.`, { code: 'confirm', exit: EXIT.CONFIRM, details: items });
}

// ── 주소(slug)·id 찾기 ───────────────────────────────────────
const isId = (s) => /^\d+$/.test(String(s));
const slugOf = (r) => r.custom_slug || r.base_slug || r.slug;
function findByRef(list, ref, label) {
  const hit = isId(ref) ? list.find((r) => String(r.id) === String(ref))
    : list.find((r) => [r.custom_slug, r.base_slug, r.slug].includes(String(ref).normalize('NFC')));
  if (!hit) throw new CliError(`${label} '${ref}' 을(를) 내 목록에서 찾지 못했습니다.`, { code: 'not_found' });
  return hit;
}

// =============================================================
// whoami / install-skill
// =============================================================
async function cmdWhoami() {
  const d = await whoami();
  if (!ctx.json) {
    const L = d.limits;
    const n = (v) => (v === null ? '무제한' : v);
    log(`O ${d.user.name} (등급 ${d.user.level}) · 키: CLI용 · 서버 ${SERVER}`);
    log(`- 오늘 남은 한도: 그림 ${n(L.image.remaining)} · 파일 ${n(L.file.remaining)} · HTML ${n(L.html.remaining)}`);
    log(`- 크기 제한: 그림 ${(L.image.maxBytes / 1048576)}MB · 파일 ${(L.file.maxBytes / 1048576)}MB(페이지당 ${L.file.perPage}개) · HTML ${(L.html.maxBytes / 1048576)}MB`);
    if (d.cli && d.cli.version !== VERSION) warn(`새 명령 판(${d.cli.version})이 있습니다. 지금 ${VERSION}. 받기: ${d.cli.url}`);
  }
  return d;
}

async function cmdInstallSkill() {
  const dest = path.join(os.homedir(), '.claude', 'skills', 'edulink');
  await mkdir(dest, { recursive: true });
  const self = fileURLToPath(import.meta.url);
  await copyFile(self, path.join(dest, 'edulink.mjs'));
  const localSkill = path.join(path.dirname(self), 'SKILL.md');
  if (await exists(localSkill)) await copyFile(localSkill, path.join(dest, 'SKILL.md'));
  else {
    const res = await fetch(`${SERVER}/tools/edulink/SKILL.md`);
    if (!res.ok) throw new CliError(`SKILL.md 를 받지 못했습니다 (${res.status})`);
    await writeFile(path.join(dest, 'SKILL.md'), await res.text(), 'utf8');
  }
  log(`O Claude Code 스킬을 설치했습니다: ${dest}`);
  log('- 새 Claude Code 세션부터 "에듀링크에 …" 같은 부탁에 이 스킬이 쓰입니다.');
  return { dir: dest };
}

// =============================================================
// 단축주소
// =============================================================
async function listLinks() { return (await api('GET', '/api/v1/links')).links; }

async function cmdLink(sub, pos, flags) {
  if (sub === 'list') {
    let links = await listLinks();
    if (flags.search) { const q = String(flags.search).toLowerCase(); links = links.filter((l) => `${l.title} ${l.original_url} ${slugOf(l)}`.toLowerCase().includes(q)); }
    const rows = links.map((l) => ({ id: l.id, slug: slugOf(l), url: `${SERVER}/${slugOf(l)}`, original_url: l.original_url, title: l.title, clicks: l.click_count, active: !!l.is_active, expires_at: l.expires_at, password: !!l.password }));
    if (!ctx.json) rows.forEach((r) => log(`${r.active ? ' ' : 'x'} ${r.url}  ${r.clicks}회  ${r.title || ''}  → ${r.original_url}`));
    return rows;
  }
  if (sub === 'create') {
    const original_url = pos[0] || flags.url;
    if (!original_url) throw new CliError('줄일 주소가 필요합니다: link create https://… [--slug 주소]');
    const body = { original_url, custom_slug: flags.slug, title: flags.title, description: flags.desc, expires_at: flags.expires, password: flags.password, is_public: !!flags.public };
    const d = await api('POST', '/api/v1/links', { json: body });
    log(`O 만들었습니다: ${d.short_url}${d.title ? '  (' + d.title + ')' : ''}`);
    return d;
  }
  if (sub === 'update') {
    const l = findByRef(await listLinks(), pos[0], '단축주소');
    const body = {};
    if (flags.url !== undefined) body.original_url = flags.url;
    if (flags.title !== undefined) body.title = flags.title;
    if (flags.desc !== undefined) body.description = flags.desc;
    if (flags.slug !== undefined) body.custom_slug = flags.slug === true ? '' : flags.slug;
    if (flags.active !== undefined) body.is_active = boolOf(flags.active);
    if (flags.public) body.is_public = true;
    if (flags.private) body.is_public = false;
    if (flags.expires !== undefined) body.expires_at = flags.expires === true || flags.expires === 'none' ? '' : flags.expires;
    if (flags.password !== undefined) body.password = flags.password === true || flags.password === 'none' ? '' : flags.password;
    if (!Object.keys(body).length) throw new CliError('바꿀 것이 없습니다. --url --title --slug --active false --expires --password 중 하나를 주세요.');
    await api('PATCH', `/api/v1/links/${l.id}`, { json: body });
    log(`O 바꿨습니다: ${SERVER}/${body.custom_slug || slugOf(l)}`);
    return { id: l.id, changed: Object.keys(body) };
  }
  if (sub === 'delete') {
    const l = findByRef(await listLinks(), pos[0], '단축주소');
    confirmOrStop(flags, `단축주소 ${SERVER}/${slugOf(l)} (→ ${l.original_url}) 를 지웁니다`, [{ id: l.id, slug: slugOf(l) }]);
    await api('DELETE', `/api/v1/links/${l.id}`);
    log(`O 지웠습니다: ${slugOf(l)}`);
    return { id: l.id, deleted: true };
  }
  if (sub === 'stats') {
    const l = findByRef(await listLinks(), pos[0], '단축주소');
    const d = await api('GET', `/api/v1/links/${l.id}/stats`);
    if (!ctx.json) { log(`${SERVER}/${slugOf(l)}  누적 ${d.link.click_count}회`); d.daily_clicks.forEach((r) => log(`  ${r.date}  ${r.clicks}`)); }
    return d;
  }
  if (sub === 'import') {
    const file = pos[0];
    if (!file) throw new CliError('CSV 파일이 필요합니다: link import links.csv (열: url,slug,title,description,expires_at,password)');
    const rows = parseCsv(await readFile(file, 'utf8'));
    const out = [];
    for (const r of rows) {
      const original_url = r.url || r.original_url;
      if (!original_url) { out.push({ ok: false, error: 'url 이 비었습니다', row: r }); continue; }
      if (flags['dry-run']) { out.push({ ok: true, dryRun: true, original_url, slug: r.slug || '(자동)' }); continue; }
      try {
        const d = await api('POST', '/api/v1/links', { json: { original_url, custom_slug: r.slug || undefined, title: r.title || undefined, description: r.description || undefined, expires_at: r.expires_at || undefined, password: r.password || undefined } });
        out.push({ ok: true, short_url: d.short_url, original_url });
        log(`O ${d.short_url} → ${original_url}`);
      } catch (e) {
        out.push({ ok: false, original_url, error: e.message });
        log(`X ${original_url}: ${e.message}`);
      }
    }
    if (flags['dry-run']) log(`- dry-run: ${out.length}개를 만들 예정입니다(보내지 않음).`);
    const failed = out.filter((x) => !x.ok).length;
    if (failed) throw new CliError(`${out.length}개 중 ${failed}개는 만들지 못했습니다(나머지는 만들어짐).`, { code: 'partial', details: out });
    return out;
  }
  throw new CliError('link 하위 명령: list | create | update | delete | stats | import');
}

export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim() !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// =============================================================
// QR
// =============================================================
async function cmdQr(pos, flags) {
  const ref = pos[0];
  if (!ref) throw new CliError('qr <주소 또는 https://…> [-o qr.png] [--size 600]');
  const data = /^https?:\/\//.test(ref) ? ref : `${SERVER}/${ref}`;
  const out = flags.out || 'qr.png';
  const res = await fetch(`${SERVER}/api/v1/qr?data=${encodeURIComponent(data)}&size=${encodeURIComponent(flags.size || 600)}`);
  if (!res.ok) throw new CliError(`QR 을 만들지 못했습니다 (${res.status})`);
  await writeFile(out, Buffer.from(await res.arrayBuffer()));
  log(`O QR 을 저장했습니다: ${out}  (${data})`);
  return { file: out, data };
}

// =============================================================
// HTML 공유
// =============================================================
async function listHtml() { return (await api('GET', '/api/v1/html-shares')).shares; }

async function cmdHtml(sub, pos, flags, cfg) {
  if (sub === 'list') {
    const rows = (await listHtml()).map((h) => ({ id: h.id, slug: slugOf(h), url: `${SERVER}/${slugOf(h)}`, title: h.title, version: h.current_version, public: !!h.is_public, blocked: !!h.blocked, clicks: h.click_count, updated_at: h.updated_at }));
    if (!ctx.json) rows.forEach((r) => log(`${r.public ? ' ' : 'x'} ${r.url}  ${r.version}판  ${r.title || ''}${r.blocked ? '  (차단됨)' : ''}`));
    return rows;
  }
  if (sub === 'publish') return htmlPublish(flags, cfg);
  const h = findByRef(await listHtml(), pos[0], 'HTML 공유');
  if (sub === 'update') {
    const body = {};
    if (flags.title !== undefined) body.title = flags.title;
    if (flags.public) body.is_public = true;
    if (flags.private) body.is_public = false;
    if (flags.slug !== undefined) body.custom_slug = flags.slug === true ? '' : flags.slug;
    if (!Object.keys(body).length) throw new CliError('바꿀 것이 없습니다. --title --slug --public --private 중 하나를 주세요.');
    await api('PATCH', `/api/v1/html-shares/${h.id}`, { json: body });
    log(`O 바꿨습니다: ${SERVER}/${body.custom_slug || slugOf(h)}`);
    return { id: h.id, changed: Object.keys(body) };
  }
  if (sub === 'versions') {
    const d = await api('GET', `/api/v1/html-shares/${h.id}`);
    if (!ctx.json) d.versions.forEach((v) => log(`${v.version === h.current_version ? '*' : ' '} ${v.version}판  ${v.created_at}  ${(v.size / 1024).toFixed(0)}KB  ${v.file_name || ''}`));
    return d.versions;
  }
  if (sub === 'restore') {
    const ver = pos[1];
    if (!ver) throw new CliError('되돌릴 판 번호가 필요합니다: html restore <주소> <판>');
    const d = await api('POST', `/api/v1/html-shares/${h.id}/restore/${ver}`);
    log(`O ${ver}판으로 되돌렸습니다: ${SERVER}/${slugOf(h)}`);
    return d;
  }
  if (sub === 'delete') {
    confirmOrStop(flags, `HTML 공유 ${SERVER}/${slugOf(h)} (${h.title}) 를 판까지 모두 지웁니다`, [{ id: h.id, slug: slugOf(h) }]);
    await api('DELETE', `/api/v1/html-shares/${h.id}`);
    log(`O 지웠습니다: ${slugOf(h)}`);
    return { id: h.id, deleted: true };
  }
  throw new CliError('html 하위 명령: list | publish | update | versions | restore | delete');
}

// edulink-publish.mjs 와 같은 동작
async function htmlPublish(flags, cfg) {
  const file = flags.file || cfg.file;
  let slug = flags.slug || cfg.slug || '';
  const title = flags.title || cfg.title || '';
  if (!file) throw new CliError('올릴 파일이 없습니다. --file 로 주거나 edulink.json 에 "file" 을 적어 주세요.');
  if (!(await exists(file))) throw new CliError(`파일이 없습니다: ${file}`);
  const bytes = await readFile(file);
  const name = path.basename(file);
  log(`- ${name} (${(bytes.length / 1024).toFixed(0)}KB) -> ${SERVER}/${slug || '(새 주소)'}`);
  if (flags['dry-run']) { log('- dry-run: 보내지 않았습니다.'); return { dryRun: true, file, slug }; }
  const form = (extra = {}) => () => {
    const f = new FormData();
    f.append('file', new Blob([bytes], { type: 'text/html' }), name);
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') f.append(k, v);
    return f;
  };
  if (slug) {
    try {
      const d = await api('PUT', `/api/v1/html/${encodeURIComponent(slug)}`, { form: form() });
      log(`O ${d.version}번째 판으로 바꿨습니다: ${d.url}`);
      return d;
    } catch (e) {
      if (e.code !== 'not_found') throw e;
      log(`- ${slug} 주소의 내 파일이 없어 새로 만듭니다.`);
    }
  }
  const d = await api('POST', '/api/v1/html', { form: form({ title, slug, publish: flags.draft ? '0' : undefined }) });
  log(`O 새로 올렸습니다${flags.draft ? '(미게시)' : ''}: ${d.url}`);
  if (cfg.slug !== d.slug) {
    await writeJson('edulink.json', { ...cfg, file, slug: d.slug });
    log(`- edulink.json 에 주소(${d.slug})를 적었습니다.`);
  }
  return d;
}

// =============================================================
// 설문
// =============================================================
const SURVEY_META_KEYS = ['slug', 'password', 'expires_at', 'response_limit', 'active'];
const QUESTION_TYPES = ['short', 'long', 'single', 'multi', 'rating', 'phone', 'email', 'address'];
async function listSurveys() { return (await api('GET', '/api/v1/surveys')).surveys; }

async function loadState(dir) {
  const p = path.join(dir, '.edulink', 'state.json');
  return (await exists(p)) ? readJson(p) : {};
}
async function saveState(dir, state) { await writeJson(path.join(dir, '.edulink', 'state.json'), state); }

export function validateSurvey(def) {
  const errors = [];
  if (!def || typeof def !== 'object') return ['설문 파일이 JSON 객체가 아닙니다.'];
  if (!String(def.title || '').trim()) errors.push('title(설문 제목)이 필요합니다.');
  if (!Array.isArray(def.questions) || !def.questions.length) errors.push('questions(문항) 배열이 필요합니다.');
  const ids = new Set();
  (def.questions || []).forEach((q, i) => {
    const at = `questions[${i}]`;
    if (!QUESTION_TYPES.includes(q.type)) errors.push(`${at}.type 은 ${QUESTION_TYPES.join('|')} 중 하나여야 합니다.`);
    if (!String(q.label || '').trim()) errors.push(`${at}.label(질문)이 필요합니다.`);
    if ((q.type === 'single' || q.type === 'multi') && (!Array.isArray(q.options) || q.options.length < 1)) errors.push(`${at}.options(선택지)가 필요합니다.`);
    if (q.type === 'rating' && q.scale !== undefined && ![5, 7].includes(Number(q.scale))) errors.push(`${at}.scale 은 5 또는 7 입니다.`);
    if (q.id) { if (ids.has(q.id)) errors.push(`${at}.id '${q.id}' 가 겹칩니다.`); ids.add(q.id); }
  });
  if (def.password && !/^\d{6}$/.test(String(def.password))) errors.push('password 는 숫자 6자리입니다.');
  return errors;
}

async function cmdSurvey(sub, pos, flags) {
  if (sub === 'list') {
    const rows = (await listSurveys()).map((s) => ({ id: s.id, slug: slugOf(s), url: `${SERVER}/${slugOf(s)}`, title: s.title, responses: s.response_count, limit: s.response_limit, active: !!s.is_active, expires_at: s.expires_at }));
    if (!ctx.json) rows.forEach((r) => log(`${r.active ? ' ' : 'x'} ${r.url}  응답 ${r.responses}${r.limit ? '/' + r.limit : ''}  ${r.title}`));
    return rows;
  }
  if (sub === 'push') {
    const file = pos[0];
    if (!file) throw new CliError('survey push <survey.json>');
    const def = await readJson(file);
    const errors = validateSurvey(def);
    if (errors.length) throw new CliError('설문 파일에 고칠 곳이 있습니다:\n  ' + errors.join('\n  '), { code: 'invalid', details: errors });
    // 문항 id 가 없으면 채워서 파일에 적는다(응답과 문항을 잇는 열쇠라 한 번 정하면 바꾸지 않는다)
    let filled = false;
    const used = new Set(def.questions.map((q) => q.id).filter(Boolean));
    let n = 0;
    for (const q of def.questions) { if (!q.id) { while (used.has(`q_${n}`)) n++; q.id = `q_${n}`; used.add(q.id); filled = true; } }
    const dir = path.dirname(path.resolve(file));
    const key = path.basename(file);
    const state = await loadState(dir);
    state.surveys = state.surveys || {};
    const config = {};
    for (const [k, v] of Object.entries(def)) if (!SURVEY_META_KEYS.includes(k)) config[k] = v;
    const body = { title: def.title, survey_config: config, custom_slug: def.slug || null, password: def.password || null, expires_at: def.expires_at || null, response_limit: def.response_limit ?? null };
    let existing = null;
    if (state.surveys[key]) existing = (await listSurveys()).find((s) => s.id === state.surveys[key]) || null;
    if (!existing && def.slug) existing = (await listSurveys()).find((s) => slugOf(s) === def.slug) || null;
    if (flags['dry-run']) {
      log(`- dry-run: ${existing ? `설문 ${slugOf(existing)} 를 고칩니다` : '새 설문을 만듭니다'} (문항 ${def.questions.length}개, 보내지 않음)`);
      return { dryRun: true, action: existing ? 'update' : 'create', id: existing?.id };
    }
    if (filled) { await writeJson(file, def); log('- 문항 id 를 채워 파일에 적었습니다.'); }
    if (existing) {
      // 응답이 있는데 문항이 사라지면 응답과 어긋난다
      let oldCfg = {}; try { oldCfg = JSON.parse(existing.survey_config || '{}'); } catch { /* noop */ }
      const oldIds = (oldCfg.questions || []).map((q) => q.id);
      const gone = oldIds.filter((id) => !used.has(id));
      if (existing.response_count > 0 && gone.length) confirmOrStop(flags, `응답이 ${existing.response_count}개 있는 설문에서 문항 ${gone.join(', ')} 이(가) 빠집니다`, gone);
      if (def.active !== undefined) body.is_active = !!def.active;
      await api('PATCH', `/api/v1/surveys/${existing.id}`, { json: body });
      state.surveys[key] = existing.id;
      await saveState(dir, state);
      log(`O 설문을 고쳤습니다: ${SERVER}/${def.slug || slugOf(existing)}`);
      return { id: existing.id, action: 'update', url: `${SERVER}/${def.slug || slugOf(existing)}` };
    }
    const d = await api('POST', '/api/v1/surveys', { json: body });
    state.surveys[key] = Number(d.id);
    await saveState(dir, state);
    log(`O 설문을 만들었습니다: ${SERVER}/${d.slug}`);
    return { id: Number(d.id), action: 'create', url: `${SERVER}/${d.slug}` };
  }
  const s = findByRef(await listSurveys(), pos[0], '설문');
  if (sub === 'pull') {
    let cfg = {}; try { cfg = JSON.parse(s.survey_config || '{}'); } catch { /* noop */ }
    const def = { ...cfg, title: s.title || cfg.title, slug: s.custom_slug || undefined, password: s.password || undefined, expires_at: s.expires_at || undefined, response_limit: s.response_limit ?? undefined, active: !!s.is_active };
    const file = pos[1] || `${slugOf(s)}.survey.json`;
    await writeJson(file, def);
    const dir = path.dirname(path.resolve(file));
    const state = await loadState(dir);
    state.surveys = { ...(state.surveys || {}), [path.basename(file)]: s.id };
    await saveState(dir, state);
    log(`O ${file} 에 적었습니다.`);
    return { file, id: s.id };
  }
  if (sub === 'close' || sub === 'open') {
    await api('PATCH', `/api/v1/surveys/${s.id}`, { json: { is_active: sub === 'open' } });
    log(`O ${sub === 'open' ? '다시 열었습니다' : '닫았습니다'}: ${SERVER}/${slugOf(s)}`);
    return { id: s.id, active: sub === 'open' };
  }
  if (sub === 'delete') {
    confirmOrStop(flags, `설문 ${SERVER}/${slugOf(s)} (${s.title}, 응답 ${s.response_count}개) 를 응답까지 지웁니다`, [{ id: s.id, slug: slugOf(s) }]);
    await api('DELETE', `/api/v1/surveys/${s.id}`);
    log(`O 지웠습니다: ${slugOf(s)}`);
    return { id: s.id, deleted: true };
  }
  if (sub === 'results') {
    const d = await api('GET', `/api/v1/surveys/${s.id}/responses`);
    if (!ctx.json) {
      log(`${d.survey.title}  응답 ${d.responses.length}개${d.masked.length ? `  (가린 문항: ${d.masked.join(', ')})` : ''}`);
      for (const q of d.survey.questions) {
        const vals = d.responses.map((r) => r.answers[q.id]).filter((v) => v !== undefined && v !== null && v !== '');
        if (['single', 'multi', 'rating'].includes(q.type)) {
          const cnt = {};
          vals.flat().forEach((v) => { cnt[v] = (cnt[v] || 0) + 1; });
          log(`- ${q.label}: ` + Object.entries(cnt).map(([k, v]) => `${q.type === 'rating' ? k + '점' : k} ${v}명`).join(' · '));
        } else log(`- ${q.label}: 답 ${vals.length}개`);
      }
      log('- 문항별 답 전체는 --json 으로 받습니다.');
    }
    return d;
  }
  throw new CliError('survey 하위 명령: list | push | pull | open | close | delete | results');
}

// =============================================================
// 페이지(사이트) - 형식
// =============================================================
export const BLOCK_TYPES = ['text', 'heading', 'image', 'youtube', 'link', 'embed', 'divider', 'file'];
const DIRECTIVE_RE = /^@([a-z]+)\b\s*(.*)$/;
const IMAGE_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
export const SLUG_RE = /^[a-zA-Z0-9ㄱ-ㅎㅏ-ㅣ가-힣-]{4,20}$/;

export function parseYouTube(input) {
  const v = String(input || '').trim();
  if (YT_ID_RE.test(v)) return v;
  try {
    const u = new URL(v);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') { const id = u.pathname.slice(1).split('/')[0]; if (YT_ID_RE.test(id)) return id; }
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const q = u.searchParams.get('v'); if (q && YT_ID_RE.test(q)) return q;
      const m = u.pathname.match(/\/(embed|shorts|v)\/([A-Za-z0-9_-]{11})/); if (m) return m[2];
    }
  } catch { /* not a url */ }
  return null;
}

// "본문 {a=1 b="두 낱말" flag}" → { main, attrs }
export function parseDirectiveArgs(rest) {
  let main = String(rest || '').trim(); const attrs = {};
  const m = main.match(/^(.*?)\s*\{([^{}]*)\}\s*$/);
  if (m) {
    main = m[1].trim();
    const re = /([A-Za-z]+)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g; let a;
    while ((a = re.exec(m[2]))) {
      const v = a[2] ?? a[3] ?? a[4];
      attrs[a[1].toLowerCase()] = v === undefined ? true : v;
    }
  }
  return { main, attrs };
}

function fmtAttrs(obj) {
  const parts = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (v === true) { parts.push(k); continue; }
    const s = String(v);
    if (/^[^\s"'{}]+$/.test(s)) parts.push(`${k}=${s}`);
    else parts.push(s.includes('"') ? `${k}='${s.replace(/'/g, '’')}'` : `${k}="${s}"`);
  }
  return parts.length ? ` {${parts.join(' ')}}` : '';
}

// 페이지 마크다운 → { meta, blocks, errors }. 블록: { type, line, ...로컬 값 }
export function parsePage(text) {
  const lines = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const meta = {}; const blocks = []; const errors = [];
  let i = 0;
  if (lines[0] === '---') {
    let j = 1;
    for (; j < lines.length && lines[j] !== '---'; j++) {
      const m = lines[j].match(/^\s*([A-Za-z]+)\s*:\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
    i = j < lines.length ? j + 1 : 0;
  }
  let buf = []; let bufLine = 0; let fmt = 'markdown';
  const flush = (force) => {
    while (buf.length && !buf[0].trim()) { buf.shift(); bufLine++; }
    while (buf.length && !buf[buf.length - 1].trim()) buf.pop();
    if (buf.length || (force && fmt === 'plain')) blocks.push({ type: 'text', line: bufLine, text: buf.map((l) => l.replace(/\s+$/, '')).join('\n'), format: fmt });
    buf = []; fmt = 'markdown';
  };
  for (; i < lines.length; i++) {
    const line = lines[i]; const ln = i + 1;
    if (/^\\[@-]/.test(line)) { if (!buf.length) bufLine = ln; buf.push(line.slice(1)); continue; }
    if (line.trim() === '---') { flush(); blocks.push({ type: 'divider', line: ln }); continue; }
    const d = line.match(DIRECTIVE_RE);
    if (!d) { if (!buf.length) bufLine = ln; buf.push(line); continue; }
    const type = d[1];
    if (!BLOCK_TYPES.includes(type)) { errors.push({ line: ln, message: `모르는 블록 '@${type}' 입니다. 글자 그대로 쓰려면 \\@ 로 시작하세요. 쓸 수 있는 블록: ${BLOCK_TYPES.map((t) => '@' + t).join(' ')}` }); continue; }
    flush();
    const { main, attrs } = parseDirectiveArgs(d[2]);
    if (type === 'text') { fmt = attrs.format === 'plain' ? 'plain' : 'markdown'; bufLine = ln + 1; continue; }
    if (type === 'divider') { blocks.push({ type, line: ln }); continue; }
    if (type === 'heading') {
      blocks.push({ type, line: ln, text: main, level: String(attrs.level) === '3' ? 3 : 2, bg: attrs.bg === true || attrs.bg === 'true' });
      continue;
    }
    if (type === 'image') { blocks.push({ type, line: ln, src: main, alt: attrs.alt || '', caption: attrs.caption || '', width: ['full', 'wide', 'normal'].includes(attrs.width) ? attrs.width : 'normal' }); continue; }
    if (type === 'file') { blocks.push({ type, line: ln, src: main, name: typeof attrs.name === 'string' ? attrs.name : '', caption: attrs.caption || '' }); continue; }
    if (type === 'youtube') {
      const start = Number(attrs.start);
      blocks.push({ type, line: ln, url: main, videoId: parseYouTube(main) || '', title: typeof attrs.title === 'string' ? attrs.title : '', start: Number.isFinite(start) && start > 0 ? Math.floor(start) : 0 });
      continue;
    }
    if (type === 'link') {
      let label = ''; let url = '';
      const lm = main.match(/^\[([^\]]*)\]\(([^)\s]*)\)$/);
      if (lm) { label = lm[1]; url = lm[2]; }
      else { const parts = main.split(/\s+/); const u = parts.findIndex((p) => /^https?:\/\//.test(p)); if (u >= 0) { url = parts[u]; parts.splice(u, 1); } label = parts.join(' '); }
      const nt = attrs.newtab;
      blocks.push({ type, line: ln, label: label.trim() || '버튼', url, style: attrs.style === 'link' ? 'link' : 'button', align: ['center', 'right', 'left'].includes(attrs.align) ? attrs.align : 'left', newTab: !(nt === 'false' || nt === false) });
      continue;
    }
    if (type === 'embed') {
      if (main) { blocks.push({ type, line: ln, html: main }); continue; }
      // 다음 줄이 ``` 울타리
      let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && /^\s*(```|~~~)/.test(lines[j])) {
        const fence = lines[j].trim().slice(0, 3); const body = []; let k = j + 1;
        for (; k < lines.length && !lines[k].trim().startsWith(fence); k++) body.push(lines[k]);
        if (k >= lines.length) errors.push({ line: ln, message: '@embed 코드 울타리가 닫히지 않았습니다.' });
        blocks.push({ type, line: ln, html: body.join('\n') });
        i = k;
      } else errors.push({ line: ln, message: '@embed 다음 줄에 ```html … ``` 로 HTML 을 넣어 주세요.' });
      continue;
    }
  }
  flush();
  return { meta, blocks, errors };
}

// 블록 → 마크다운 (pull 용, parsePage 의 반대)
export function serializeBlocks(blocks) {
  const out = []; let prevText = false;
  for (const b of blocks) {
    if (b.type === 'text') {
      if (prevText || b.format === 'plain') out.push(b.format === 'plain' ? '@text {format=plain}' : '@text');
      const body = String(b.text || '').split('\n').map((l) => (/^@/.test(l) || l.trim() === '---' || /^\\[@-]/.test(l) ? '\\' + l : l));
      out.push(...body);
      prevText = true; continue;
    }
    prevText = false;
    if (b.type === 'divider') out.push('@divider');
    else if (b.type === 'heading') out.push(`@heading ${b.text}${fmtAttrs({ level: b.level === 3 ? 3 : undefined, bg: !!b.bg })}`);
    else if (b.type === 'image') out.push(`@image ${b.src}${fmtAttrs({ alt: b.alt, caption: b.caption, width: b.width !== 'normal' ? b.width : undefined })}`);
    else if (b.type === 'file') out.push(`@file ${b.src}${fmtAttrs({ name: b.name, caption: b.caption })}`);
    else if (b.type === 'youtube') out.push(`@youtube ${b.videoId ? 'https://youtu.be/' + b.videoId : ''}${fmtAttrs({ start: b.start || undefined, title: b.title })}`);
    else if (b.type === 'link') out.push(`@link [${b.label}](${b.url || ''})${fmtAttrs({ style: b.style === 'link' ? 'link' : undefined, align: b.align !== 'left' ? b.align : undefined, newtab: b.newTab === false ? 'false' : undefined })}`);
    else if (b.type === 'embed') out.push('@embed', '```html', ...String(b.html || '').split('\n'), '```');
  }
  return out.join('\n') + '\n';
}

// 비교용 열쇠: 로컬·서버 블록을 같은 모양으로. media = { url: sha } (서버 그림·파일이 어느 로컬 파일인지)
export function blockKey(b) {
  switch (b.type) {
    case 'text': return `text|${b.format}|${String(b.text || '').replace(/[ \t]+$/gm, '').trim()}`;
    case 'heading': return `heading|${b.level}|${b.bg ? 1 : 0}|${b.text}`;
    case 'image': return `image|${b.sha || 'url:' + b.url}|${b.alt}|${b.caption}|${b.width}`;
    case 'file': return `file|${b.sha || 'url:' + b.url}|${b.name}|${b.caption}`;
    case 'youtube': return `youtube|${b.videoId}|${b.start}|${b.title}`;
    case 'link': return `link|${b.label}|${b.url}|${b.style}|${b.align}|${b.newTab ? 1 : 0}`;
    case 'embed': return `embed|${b.html}`;
    case 'divider': return 'divider';
    default: return `${b.type}|?`;
  }
}

// 서버 섹션 → 로컬 블록 모양
export function remoteToBlock(sec, media = {}) {
  let c = sec.content; if (typeof c === 'string') { try { c = JSON.parse(c); } catch { c = {}; } }
  c = c || {};
  const b = { type: sec.type, id: sec.id };
  if (sec.type === 'text') Object.assign(b, { text: c.text || '', format: c.format === 'plain' ? 'plain' : 'markdown' });
  else if (sec.type === 'heading') Object.assign(b, { text: c.text || '', level: c.level === 3 ? 3 : 2, bg: !!c.bg });
  else if (sec.type === 'image') Object.assign(b, { url: c.url, sha: media[c.url], alt: c.alt || '', caption: c.caption || '', width: c.width || 'normal' });
  else if (sec.type === 'file') Object.assign(b, { url: c.url, sha: media[c.url], name: c.name || '', size: c.size || 0, caption: c.caption || '' });
  else if (sec.type === 'youtube') Object.assign(b, { videoId: c.videoId || '', start: c.start || 0, title: c.title || '' });
  else if (sec.type === 'link') Object.assign(b, { label: c.label || '버튼', url: c.url || '', style: c.style === 'link' ? 'link' : 'button', align: c.align || 'left', newTab: c.newTab !== false });
  else if (sec.type === 'embed') Object.assign(b, { html: c.html || '' });
  return b;
}

// 차이 계산: 같은 열쇠는 그대로(가장 긴 공통 순서), 남은 것 중 같은 종류는 고치기, 나머지는 지우기·만들기
export function diffBlocks(local, remote) {
  const lk = local.map(blockKey); const rk = remote.map(blockKey);
  const n = lk.length, m = rk.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = lk[i] === rk[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pair = new Array(n).fill(-1); const usedR = new Array(m).fill(false);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (lk[i] === rk[j]) { pair[i] = j; usedR[j] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const keep = []; const update = []; const create = [];
  for (let i = 0; i < n; i++) {
    if (pair[i] >= 0) { keep.push({ local: i, remote: pair[i] }); continue; }
    const j = remote.findIndex((r, idx) => !usedR[idx] && r.type === local[i].type);
    if (j >= 0) { usedR[j] = true; pair[i] = j; update.push({ local: i, remote: j }); }
    else create.push({ local: i });
  }
  const del = remote.map((_, j) => j).filter((j) => !usedR[j]);
  return { keep, update, create, delete: del, pair };
}

// ── site.json / 페이지 트리 ──────────────────────────────────
export function flattenPages(pages, errors, parent = null, depth = 0, out = []) {
  if (!Array.isArray(pages)) { errors.push({ where: 'site.json', message: 'pages 는 배열이어야 합니다.' }); return out; }
  const seen = new Set();
  pages.forEach((p, idx) => {
    const where = `site.json pages${parent ? ' > ' + parent.key : ''}[${idx}]`;
    const slug = String(p.slug || '').normalize('NFC');
    if (!SLUG_RE.test(slug)) errors.push({ where, message: `페이지 slug '${slug}' 는 4~20자 영숫자·한글·하이픈이어야 합니다.` });
    if (seen.has(slug)) errors.push({ where, message: `같은 위치에 slug '${slug}' 가 겹칩니다.` });
    seen.add(slug);
    if (depth > 1) errors.push({ where, message: '페이지는 2단계까지입니다(하위 페이지의 하위는 만들 수 없음).' });
    const key = parent ? `${parent.key}/${slug}` : slug;
    const item = { key, slug, title: p.title ? String(p.title) : '', icon: p.icon ?? null, file: p.file || `pages/${key}.md`, parentKey: parent ? parent.key : null, depth, index: idx };
    out.push(item);
    if (p.children) flattenPages(p.children, errors, item, depth + 1, out);
  });
  return out;
}

async function loadSite(dir, { limits } = {}) {
  const sitePath = path.join(dir, 'site.json');
  if (!(await exists(sitePath))) throw new CliError(`${sitePath} 가 없습니다. site new ${dir} 로 뼈대를 만들 수 있습니다.`, { code: 'no_site' });
  const site = await readJson(sitePath);
  const errors = []; const warnings = [];
  if (!String(site.title || '').trim()) errors.push({ where: 'site.json', message: 'title(사이트 제목)이 필요합니다.' });
  if (site.slug && !SLUG_RE.test(String(site.slug).normalize('NFC'))) errors.push({ where: 'site.json', message: `사이트 slug '${site.slug}' 는 4~20자 영숫자·한글·하이픈이어야 합니다.` });
  const pages = flattenPages(site.pages || [], errors);
  if (!pages.length) errors.push({ where: 'site.json', message: 'pages 에 페이지가 하나 이상 있어야 합니다.' });
  const L = limits || null;
  const imgMax = L ? L.image.maxBytes : 5 * 1048576;
  const fileMax = L ? L.file.maxBytes : 10 * 1048576;
  const fileExt = L ? L.file.ext : null;
  for (const p of pages) {
    const fp = path.join(dir, p.file);
    if (!(await exists(fp))) { errors.push({ where: p.file, message: '페이지 파일이 없습니다.' }); p.blocks = []; continue; }
    const parsed = parsePage(await readFile(fp, 'utf8'));
    parsed.errors.forEach((e) => errors.push({ where: `${p.file}:${e.line}`, message: e.message }));
    if (!p.title) p.title = parsed.meta.title || '';
    if (p.icon === null && parsed.meta.icon) p.icon = parsed.meta.icon;
    if (!p.title) errors.push({ where: p.file, message: '페이지 제목(title)이 없습니다. site.json 이나 머리말에 적어 주세요.' });
    let files = 0;
    for (const b of parsed.blocks) {
      const at = `${p.file}:${b.line}`;
      if (b.type === 'text' && b.text.length > 20000) errors.push({ where: at, message: '본문 블록이 20000자를 넘습니다. @text 로 나눠 주세요.' });
      if (b.type === 'heading') { if (!b.text.trim()) errors.push({ where: at, message: '@heading 제목 글이 비었습니다.' }); if (b.text.length > 300) errors.push({ where: at, message: '@heading 은 300자까지입니다.' }); }
      if (b.type === 'embed' && b.html.length > 20000) errors.push({ where: at, message: '@embed 는 20000자까지입니다.' });
      if (b.type === 'youtube' && !b.videoId) errors.push({ where: at, message: `유튜브 주소나 영상 ID 가 아닙니다: ${b.url}` });
      if (b.type === 'link') { if (b.url && !/^https?:\/\//.test(b.url)) errors.push({ where: at, message: '@link 주소는 http/https 로 시작해야 합니다.' }); if (b.label.length > 200) errors.push({ where: at, message: '@link 이름은 200자까지입니다.' }); }
      if (b.type === 'image' || b.type === 'file') {
        if (!b.src) { errors.push({ where: at, message: `@${b.type} 다음에 로컬 파일 경로를 적어 주세요.` }); continue; }
        if (/^https?:\/\//.test(b.src)) { errors.push({ where: at, message: `@${b.type} 는 로컬 파일만 됩니다(인터넷 주소 불가). 파일을 받아 assets/ 에 두세요.` }); continue; }
        const abs = path.resolve(dir, b.src);
        if (!(await exists(abs))) { errors.push({ where: at, message: `파일이 없습니다: ${b.src}` }); continue; }
        const st = await stat(abs);
        const ext = (b.src.toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1] || '';
        b.abs = abs; b.size = st.size; b.ext = ext;
        b.sha = sha(await readFile(abs));
        if (b.type === 'image') {
          if (!IMAGE_EXT[ext]) errors.push({ where: at, message: '그림은 jpg·png·webp·gif 만 됩니다.' });
          if (st.size > imgMax) errors.push({ where: at, message: `그림이 ${(imgMax / 1048576)}MB 를 넘습니다 (${(st.size / 1048576).toFixed(1)}MB).` });
        } else {
          files++;
          if (fileExt && !fileExt.includes(ext)) errors.push({ where: at, message: `올릴 수 없는 파일 형식(.${ext})입니다.` });
          if (st.size <= 0) errors.push({ where: at, message: '빈 파일은 올릴 수 없습니다.' });
          if (st.size > fileMax) errors.push({ where: at, message: `파일이 ${(fileMax / 1048576)}MB 를 넘습니다 (${(st.size / 1048576).toFixed(1)}MB).` });
          if (!b.name) b.name = path.basename(b.src);
        }
      }
    }
    if (files > 1) errors.push({ where: p.file, message: '@file 은 페이지마다 1개까지입니다.' });
    p.blocks = parsed.blocks;
  }
  const home = site.home ? pages.find((p) => p.key === site.home || p.slug === site.home) : pages[0];
  if (site.home && !home) errors.push({ where: 'site.json', message: `home '${site.home}' 페이지가 pages 에 없습니다.` });
  return { site, pages, home, errors, warnings };
}

function reportErrors(errors) {
  if (!errors.length) return;
  const msg = '고칠 곳이 있습니다:\n' + errors.map((e) => `  ${e.where}: ${e.message}`).join('\n');
  throw new CliError(msg, { code: 'invalid', details: errors });
}

// 사이트 폴더 또는 주소·id → 사이트 id
// 게시 뒤 공개 여부 맞추기. 서버에서 is_public=0 은 '게시 중단'(공개 주소 404)과 같다.
// site.json 의 public: false 는 '게시해도 공개 주소에서는 숨김'. 돌려주는 값 = 공개 주소에서 보이는지.
async function applySitePublic(siteId, wantPublic) {
  const cur = (await api('GET', `/api/v1/sites/${siteId}`)).site;
  if (!!cur.is_public !== wantPublic) await api('PATCH', `/api/v1/sites/${siteId}`, { json: { is_public: wantPublic } });
  if (!wantPublic) warn('site.json 이 "public": false 라 게시본을 만들었지만 공개 주소에서는 보이지 않습니다. 보이게 하려면 true 로 바꾸고 다시 게시하세요.');
  return wantPublic;
}

async function resolveSiteRef(ref) {
  if (ref && (await exists(path.join(ref, 'site.json')))) {
    const st = await loadState(ref);
    if (!st.siteId) throw new CliError(`${ref} 는 아직 올리지 않은 사이트입니다. site push ${ref} 로 먼저 올리세요.`);
    return st.siteId;
  }
  if (!ref) throw new CliError('사이트 주소·id 또는 사이트 폴더가 필요합니다.');
  const { sites } = await api('GET', '/api/v1/sites');
  return findByRef(sites, ref, '사이트').id;
}

// =============================================================
// 페이지(사이트) - 명령
// =============================================================
async function cmdSite(sub, pos, flags) {
  if (sub === 'list') {
    const { sites } = await api('GET', '/api/v1/sites');
    const rows = sites.map((s) => ({ id: s.id, slug: slugOf(s), url: `${SERVER}/${slugOf(s)}`, title: s.title, pages: s.page_count, public: !!s.is_public, published: s.published_rev > 0, draftChanged: s.rev > s.published_rev, clicks: s.click_count, editor: `${SERVER}/dashboard/sites/${s.id}` }));
    if (!ctx.json) rows.forEach((r) => log(`${r.published && r.public ? 'O' : '-'} ${r.url}  ${r.title}  ${r.pages}쪽${r.published ? (r.draftChanged ? '  (게시 뒤 고친 것 있음)' : '') : '  (미게시)'}`));
    return rows;
  }
  if (sub === 'new') return siteNew(pos[0], flags);
  if (sub === 'check') {
    const dir = pos[0] || '.';
    let limits = null;
    if (KEY) { try { limits = (await whoami()).limits; } catch { /* 오프라인 검사 */ } }
    const loaded = await loadSite(dir, { limits });
    reportErrors(loaded.errors);
    const blocks = loaded.pages.reduce((a, p) => a + p.blocks.length, 0);
    const media = loaded.pages.flatMap((p) => p.blocks.filter((b) => b.type === 'image' || b.type === 'file'));
    log(`O 형식이 맞습니다: 페이지 ${loaded.pages.length}개 · 블록 ${blocks}개 · 그림·파일 ${media.length}개${limits ? '' : ' (키가 없어 서버 한도는 확인하지 않음)'}`);
    return { pages: loaded.pages.map((p) => ({ key: p.key, title: p.title, blocks: p.blocks.map(({ abs, ...b }) => b) })) };
  }
  if (sub === 'push') return sitePush(pos[0] || '.', flags);
  if (sub === 'pull') return sitePull(pos[0], pos[1], flags);
  const id = await resolveSiteRef(pos[0]);
  if (sub === 'open') {
    const d = await api('GET', `/api/v1/sites/${id}`);
    const r = { editor: `${SERVER}/dashboard/sites/${id}`, url: `${SERVER}/${slugOf(d.site)}` };
    log(`편집기: ${r.editor}\n공개 주소: ${r.url}`);
    return r;
  }
  if (sub === 'publish') {
    // 폴더를 주면 site.json 의 public 을 따른다(site push --publish 와 같은 규칙). 주소·id 면 공개.
    let wantPublic = true;
    if (pos[0] && (await exists(path.join(pos[0], 'site.json')))) wantPublic = (await readJson(path.join(pos[0], 'site.json'))).public !== false;
    const d = await api('POST', `/api/v1/sites/${id}/publish`);
    const visible = await applySitePublic(id, wantPublic);
    log(`O 게시했습니다: ${SERVER}/${d.slug} (페이지 ${d.published}개)${visible ? '' : ' - 공개 주소에서는 숨김'}`);
    return { ...d, url: `${SERVER}/${d.slug}`, public: visible };
  }
  if (sub === 'unpublish') {
    await api('POST', `/api/v1/sites/${id}/unpublish`);
    log('O 게시를 내렸습니다(초안은 그대로).');
    return { id, unpublished: true };
  }
  if (sub === 'delete') {
    const d = await api('GET', `/api/v1/sites/${id}`);
    confirmOrStop(flags, `사이트 ${SERVER}/${slugOf(d.site)} (${d.site.title}, 페이지 ${d.pages.length}개)를 그림·파일까지 모두 지웁니다`, [{ id, slug: slugOf(d.site) }]);
    await api('DELETE', `/api/v1/sites/${id}`);
    log(`O 지웠습니다: ${slugOf(d.site)}`);
    return { id, deleted: true };
  }
  throw new CliError('site 하위 명령: new | check | push | pull | list | open | publish | unpublish | delete');
}

async function siteNew(dir, flags) {
  if (!dir) throw new CliError('site new <폴더> [--title 제목] [--slug 주소]');
  if (await exists(path.join(dir, 'site.json'))) throw new CliError(`${dir}/site.json 이 이미 있습니다.`);
  const title = flags.title || '새 사이트';
  await writeJson(path.join(dir, 'site.json'), {
    title, ...(flags.slug ? { slug: flags.slug } : {}), public: true, home: 'home',
    pages: [{ slug: 'home', title: '홈' }, { slug: 'notice', title: '알림', children: [{ slug: 'week-01', title: '1주차' }] }],
  });
  await mkdir(path.join(dir, 'pages', 'notice'), { recursive: true });
  await mkdir(path.join(dir, 'assets'), { recursive: true });
  await writeFile(path.join(dir, 'pages', 'home.md'), `@heading ${title}에 오신 것을 환영합니다\n이곳은 **홈** 페이지입니다.\n- 목록도 쓸 수 있습니다.\n\n@link [알림 보기](https://dgedu.link) {style=button align=center}\n`, 'utf8');
  await writeFile(path.join(dir, 'pages', 'notice.md'), `@heading 알림\n새 소식을 적습니다.\n`, 'utf8');
  await writeFile(path.join(dir, 'pages', 'notice', 'week-01.md'), `1주차 안내입니다.\n\n@divider\n@youtube https://youtu.be/dQw4w9WgXcQ\n`, 'utf8');
  log(`O 뼈대를 만들었습니다: ${dir}\n- site.json 과 pages/*.md 를 고친 뒤 site check ${dir} → site push ${dir}`);
  return { dir };
}

function pageMetaKey(p, parentKey) { return `${p.slug}|${p.title}|${p.icon || ''}|${parentKey || ''}`; }
function pageHash(meta, keys) { return short(meta + '\n' + keys.join('\n')); }

async function uploadMedia(siteId, b) {
  const bytes = await readFile(b.abs);
  if (b.type === 'image') {
    const d = await api('POST', `/api/v1/sites/${siteId}/media`, { form: () => { const f = new FormData(); f.append('file', new Blob([bytes], { type: IMAGE_EXT[b.ext] }), path.basename(b.abs)); return f; } });
    return { url: d.url };
  }
  const d = await api('POST', `/api/v1/sites/${siteId}/files`, { form: () => { const f = new FormData(); f.append('file', new Blob([bytes]), b.name || path.basename(b.abs)); return f; } });
  return { url: d.url, name: d.name, size: d.size };
}

function contentOf(b, media) {
  switch (b.type) {
    case 'text': return { text: b.text, format: b.format };
    case 'heading': return { text: b.text, level: b.level, bg: !!b.bg };
    case 'image': return { url: media.url, alt: b.alt, caption: b.caption, width: b.width };
    case 'file': return { url: media.url, name: b.name || media.name, size: media.size ?? b.size, caption: b.caption };
    case 'youtube': return { url: b.videoId, title: b.title, start: b.start };
    case 'link': return { label: b.label, url: b.url, style: b.style, newTab: b.newTab, align: b.align };
    case 'embed': return { html: b.html };
    default: return {};
  }
}

async function sitePush(dir, flags) {
  const dry = !!flags['dry-run'];
  needKey();
  const me = await whoami();
  const loaded = await loadSite(dir, { limits: me.limits });
  reportErrors(loaded.errors);
  const { site, pages } = loaded;
  const state = await loadState(dir);
  if (state.server && state.server !== SERVER) throw new CliError(`이 폴더는 ${state.server} 에 올린 사이트입니다. 지금 서버(${SERVER})와 다릅니다.`);
  state.server = SERVER; state.pages = state.pages || {}; state.media = state.media || {};
  const plan = { site: null, pages: [], uploads: 0, deletes: [], conflicts: [], skipped: [] };

  // 1) 사이트 찾기·만들기
  let siteId = state.siteId || null;
  let remoteSite = null; let remotePages = [];
  if (siteId) {
    try { const d = await api('GET', `/api/v1/sites/${siteId}`); remoteSite = d.site; remotePages = d.pages; }
    catch (e) { if (e.code !== 'not_found') throw e; throw new CliError(`상태 파일의 사이트(id ${siteId})가 서버에 없습니다. 지워졌다면 ${dir}/.edulink/state.json 을 지우고 다시 올리세요.`); }
  } else if (site.slug) {
    const { sites } = await api('GET', '/api/v1/sites');
    const same = sites.find((s) => [s.custom_slug, s.base_slug].includes(String(site.slug).normalize('NFC')));
    if (same) {
      if (!flags.force) throw new CliError(`주소 '${site.slug}' 의 사이트가 이미 내 목록에 있습니다. site pull ${site.slug} ${dir} 로 가져오거나, 로컬 내용으로 덮으려면 --force.`, { code: 'conflict', exit: EXIT.CONFLICT });
      siteId = same.id; const d = await api('GET', `/api/v1/sites/${siteId}`); remoteSite = d.site; remotePages = d.pages;
    }
  }

  // 2) 충돌 확인: 편집기에서 고친 페이지
  const remoteBlocksByPage = {};
  const loadRemoteBlocks = async (pid) => {
    if (!remoteBlocksByPage[pid]) remoteBlocksByPage[pid] = (await api('GET', `/api/v1/pages/${pid}`)).sections.map((s) => remoteToBlock(s, state.media));
    return remoteBlocksByPage[pid];
  };
  const remoteById = new Map(remotePages.map((p) => [p.id, p]));
  const remoteKeyOf = (rp) => { const par = rp.parent_id ? remoteById.get(rp.parent_id) : null; return par ? `${par.slug}/${rp.slug}` : rp.slug; };
  const findRemotePage = (p) => {
    const sid = state.pages[p.key]?.id;
    if (sid && remoteById.has(sid)) return remoteById.get(sid);
    return remotePages.find((rp) => remoteKeyOf(rp) === p.key) || null;
  };
  const skipPages = new Set();
  // rev 만 보면 '한 번 건너뛴 편집기 변경'을 다음 실행에서 놓친다 → 상태 파일이 있으면 늘 페이지별로 비교
  // (어차피 블록 반영에 같은 GET 이 필요해 요청이 늘지 않는다)
  if (remoteSite && state.siteId && !flags.force) {
    for (const p of pages) {
      const st = state.pages[p.key]; const rp = findRemotePage(p);
      if (!st || !st.hash || !rp) continue;
      const rb = await loadRemoteBlocks(rp.id);
      const parentRp = rp.parent_id ? remoteById.get(rp.parent_id) : null;
      const rHash = pageHash(pageMetaKey(rp, parentRp ? parentRp.slug : null), rb.map(blockKey));
      const lHash = pageHash(pageMetaKey(p, p.parentKey), p.blocks.map(blockKey));
      const remoteChanged = rHash !== st.hash; const localChanged = lHash !== st.hash;
      if (remoteChanged && localChanged) plan.conflicts.push(p.key);
      else if (remoteChanged) { skipPages.add(p.key); plan.skipped.push(p.key); }
    }
    if (plan.conflicts.length) {
      throw new CliError(`편집기에서 바뀐 페이지를 로컬에서도 고쳤습니다: ${plan.conflicts.join(', ')}. site pull 로 가져오거나 --force 로 로컬 내용으로 덮으세요.`, { code: 'conflict', exit: EXIT.CONFLICT, details: { conflicts: plan.conflicts } });
    }
    if (plan.skipped.length) warn(`편집기에서 바뀐 페이지는 건너뜁니다(로컬은 그대로라서): ${plan.skipped.join(', ')}. 가져오려면 site pull.`);
  }

  // 3) 그림·파일 올릴 개수 미리 세기
  const mediaKnown = new Set(Object.values(state.media));
  let needImg = 0, needFile = 0;
  for (const p of pages) if (!skipPages.has(p.key)) for (const b of p.blocks) if ((b.type === 'image' || b.type === 'file') && !mediaKnown.has(b.sha)) b.type === 'image' ? needImg++ : needFile++;
  const L = me.limits;
  if (L.image.remaining !== null && needImg > L.image.remaining) throw new CliError(`올릴 그림 ${needImg}장이 오늘 남은 한도(${L.image.remaining}장)보다 많습니다. 내일 이어서 올리거나 그림 수를 줄여 주세요.`, { code: 'quota', exit: EXIT.QUOTA });
  if (L.file.remaining !== null && needFile > L.file.remaining) throw new CliError(`올릴 파일 ${needFile}개가 오늘 남은 한도(${L.file.remaining}개)보다 많습니다.`, { code: 'quota', exit: EXIT.QUOTA });

  const onlyPage = flags.page ? String(flags.page) : null;
  if (onlyPage && !pages.find((p) => p.key === onlyPage || p.slug === onlyPage)) throw new CliError(`--page '${onlyPage}' 를 site.json 에서 찾지 못했습니다.`);
  const doPage = (p) => !skipPages.has(p.key) && (!onlyPage || p.key === onlyPage || p.slug === onlyPage);
  const actions = [];
  const act = (a) => { actions.push(a); if (!ctx.json) log(`${dry ? '  (예정) ' : '- '}${a.text}`); };
  const save = async () => { if (!dry) await saveState(dir, state); };

  // 4) 사이트 만들기
  let createdNow = false;
  if (!siteId) {
    createdNow = true;
    act({ op: 'create_site', text: `사이트 만들기: ${site.title}${site.slug ? ' (' + site.slug + ')' : ''}` });
    if (!dry) {
      const d = await api('POST', '/api/v1/sites', { json: { title: site.title, custom_slug: site.slug || null } });
      siteId = d.id; state.siteId = siteId; state.pages = {}; state.media = {};
      const g = await api('GET', `/api/v1/sites/${siteId}`); remoteSite = g.site; remotePages = g.pages;
      remoteById.clear(); remotePages.forEach((rp) => remoteById.set(rp.id, rp));
      await save();
    }
  }

  // 5) 사이트 설정(제목·주소·테마)
  if (remoteSite) {
    const patch = {};
    if (site.title !== remoteSite.title) patch.title = site.title;
    const wantSlug = site.slug ? String(site.slug).normalize('NFC') : null;
    if (wantSlug && wantSlug !== remoteSite.custom_slug && wantSlug !== remoteSite.base_slug) patch.custom_slug = wantSlug;
    const themeHash = site.theme ? short(JSON.stringify(site.theme)) : null;
    if (site.theme && themeHash !== state.themeHash) patch.theme = site.theme;
    if (Object.keys(patch).length) {
      act({ op: 'patch_site', text: `사이트 설정 바꾸기: ${Object.keys(patch).join(', ')}`, fields: Object.keys(patch) });
      if (!dry) { await api('PATCH', `/api/v1/sites/${siteId}`, { json: patch }); if (patch.theme) state.themeHash = themeHash; await save(); }
    }
  } else if (site.theme) {
    act({ op: 'patch_site', text: '사이트 테마 넣기', fields: ['theme'] });
  }

  // 6) 페이지 만들기·고치기 (부모부터). 새 사이트의 자동 'home' 페이지는 첫 페이지에 맞춘다.
  const idOf = {}; // key → page id
  const claimed = new Set();
  if (createdNow && !pages.some((p) => p.key === 'home')) {
    // 방금 만든 사이트: 서버가 자동으로 만든 'home' 페이지를 로컬 첫 페이지로 쓴다(주소·제목은 아래에서 바꿈)
    const auto = remotePages.find((x) => x.slug === 'home');
    if (auto) state.pages[pages[0].key] = { id: auto.id, hash: '' };
  }
  for (const p of pages) {
    let rp = siteId ? findRemotePage(p) : null;
    if (rp && claimed.has(rp.id)) rp = null;
    const parentId = p.parentKey ? idOf[p.parentKey] : null;
    if (rp) {
      claimed.add(rp.id); idOf[p.key] = rp.id;
      const patch = {};
      if (rp.title !== p.title) patch.title = p.title;
      if (rp.slug !== p.slug) patch.slug = p.slug;
      if ((rp.icon || null) !== (p.icon || null)) patch.icon = p.icon || null;
      if ((rp.parent_id || null) !== (parentId || null)) patch.parent_id = parentId || null;
      if (Object.keys(patch).length && (doPage(p) || patch.parent_id !== undefined)) {
        act({ op: 'patch_page', page: p.key, text: `페이지 바꾸기 ${p.key}: ${Object.keys(patch).join(', ')}` });
        if (!dry) await api('PATCH', `/api/v1/pages/${rp.id}`, { json: patch });
      }
    } else {
      act({ op: 'create_page', page: p.key, text: `페이지 만들기 ${p.key} (${p.title})` });
      if (!dry) {
        const d = await api('POST', `/api/v1/sites/${siteId}/pages`, { json: { title: p.title, slug: p.slug, parent_id: parentId || null } });
        idOf[p.key] = d.id;
        if (p.icon) await api('PATCH', `/api/v1/pages/${d.id}`, { json: { icon: p.icon } });
        state.pages[p.key] = { id: d.id, hash: '' }; await save();
      } else idOf[p.key] = `new:${p.key}`;
    }
  }

  // 7) 로컬에 없는 서버 페이지
  const orphans = remotePages.filter((rp) => !claimed.has(rp.id));
  if (orphans.length) {
    const names = orphans.map((rp) => `${remoteKeyOf(rp)} (${rp.title})`);
    if (flags.prune) {
      confirmOrStop(flags, `로컬에 없는 서버 페이지 ${orphans.length}개를 하위 페이지·그림·파일까지 지웁니다: ${names.join(', ')}`, names);
      // 하위부터 지우면 부모 삭제 때 이미 없는 페이지를 다시 지우지 않는다
      for (const rp of orphans.sort((a, b) => b.depth - a.depth)) {
        act({ op: 'delete_page', page: remoteKeyOf(rp), text: `페이지 지우기 ${remoteKeyOf(rp)}` });
        if (!dry) { try { await api('DELETE', `/api/v1/pages/${rp.id}`); } catch (e) { if (e.code !== 'not_found') throw e; } }
      }
    } else warn(`로컬 site.json 에 없는 서버 페이지가 있습니다(지우지 않음, 지우려면 --prune --yes): ${names.join(', ')}`);
  }

  // 8) 블록 반영
  let uploads = 0;
  for (const p of pages) {
    if (!doPage(p)) continue;
    const pid = idOf[p.key];
    const remote = typeof pid === 'number' ? await loadRemoteBlocks(pid) : [];
    const df = diffBlocks(p.blocks, remote);
    const changes = df.update.length + df.create.length + df.delete.length;
    const reorderNeeded = changes > 0 || df.keep.some((k, i) => i > 0 && k.remote < df.keep[i - 1].remote);
    if (!changes && !reorderNeeded) {
      if (!dry && typeof pid === 'number') { state.pages[p.key] = { id: pid, hash: pageHash(pageMetaKey(p, p.parentKey), p.blocks.map(blockKey)) }; }
      continue;
    }
    act({ op: 'blocks', page: p.key, text: `${p.key}: 블록 고치기 ${df.update.length} · 새로 ${df.create.length} · 지우기 ${df.delete.length}`, update: df.update.length, create: df.create.length, delete: df.delete.length });
    if (dry) { uploads += [...df.update, ...df.create].filter(({ local }) => { const b = p.blocks[local]; return (b.type === 'image' || b.type === 'file') && !mediaKnown.has(b.sha); }).length; continue; }
    // 지우기 먼저(파일 블록 '페이지당 1개' 자리 비우기)
    for (const j of df.delete) {
      const r = remote[j];
      await api('DELETE', `/api/v1/sections/${r.id}`);
      if (r.url) delete state.media[r.url];
    }
    const finalIds = new Array(p.blocks.length);
    df.keep.forEach(({ local, remote: j }) => { finalIds[local] = remote[j].id; });
    const mediaFor = async (b, r) => {
      if (b.type !== 'image' && b.type !== 'file') return {};
      if (r && r.sha && r.sha === b.sha) return { url: r.url, name: r.name, size: r.size };
      const m = await uploadMedia(siteId, b); uploads++;
      state.media[m.url] = b.sha;
      return m;
    };
    for (const { local, remote: j } of df.update) {
      const b = p.blocks[local]; const r = remote[j];
      const m = await mediaFor(b, r);
      await api('PATCH', `/api/v1/sections/${r.id}`, { json: { content: contentOf(b, m) } });
      if (r.url && m.url && r.url !== m.url) delete state.media[r.url];
      finalIds[local] = r.id;
    }
    for (const { local } of df.create) {
      const b = p.blocks[local];
      const m = await mediaFor(b, null);
      const d = await api('POST', `/api/v1/pages/${pid}/sections`, { json: { type: b.type, content: contentOf(b, m) } });
      finalIds[local] = d.id;
    }
    if (finalIds.length) await api('POST', '/api/v1/sections/reorder', { json: { page_id: pid, order: finalIds } });
    state.pages[p.key] = { id: pid, hash: pageHash(pageMetaKey(p, p.parentKey), p.blocks.map(blockKey)) };
    await save();
  }

  // 9) 페이지 순서·홈
  if (!dry && siteId) {
    const g = await api('GET', `/api/v1/sites/${siteId}`);
    const byParent = {};
    for (const p of pages) { const k = p.parentKey || ''; (byParent[k] = byParent[k] || []).push(idOf[p.key]); }
    for (const [pk, ids] of Object.entries(byParent)) {
      const parentId = pk ? idOf[pk] : null;
      const cur = g.pages.filter((x) => (x.parent_id || null) === (parentId || null)).sort((a, b) => a.sort - b.sort || a.id - b.id).map((x) => x.id);
      if (cur.join(',') !== ids.join(',')) { act({ op: 'reorder_pages', text: `페이지 순서 맞추기${pk ? ' (' + pk + ' 아래)' : ''}` }); await api('POST', '/api/v1/pages/reorder', { json: { order: ids } }); }
    }
    const homeId = loaded.home ? idOf[loaded.home.key] : null;
    if (homeId && g.site.home_page_id !== homeId) { act({ op: 'home', text: `홈 페이지: ${loaded.home.key}` }); await api('PATCH', `/api/v1/sites/${siteId}`, { json: { home_page_id: homeId } }); }
    if (site.theme && !state.themeHash) { await api('PATCH', `/api/v1/sites/${siteId}`, { json: { theme: site.theme } }); state.themeHash = short(JSON.stringify(site.theme)); }
  }

  // 10) 게시
  let published = null;
  const wantPublish = flags.publish || site.publish === true;
  if (wantPublish) {
    act({ op: 'publish', text: '게시하기' });
    if (!dry) {
      published = await api('POST', `/api/v1/sites/${siteId}/publish`);
      await applySitePublic(siteId, site.public !== false);
    }
  }

  if (!dry && siteId) {
    const fin = await api('GET', `/api/v1/sites/${siteId}`);
    state.rev = fin.site.rev;
    // 홈 등으로 바뀐 페이지 메타까지 해시에 반영
    const finById = new Map(fin.pages.map((x) => [x.id, x]));
    for (const p of pages) { const pid = idOf[p.key]; if (typeof pid === 'number' && finById.has(pid) && state.pages[p.key] && !skipPages.has(p.key) && doPage(p)) state.pages[p.key].id = pid; }
    for (const k of Object.keys(state.pages)) if (!pages.find((p) => p.key === k)) delete state.pages[k];
    await save();
    const url = `${SERVER}/${slugOf(fin.site)}`;
    const editor = `${SERVER}/dashboard/sites/${siteId}`;
    if (!actions.length) log('O 바뀐 것이 없습니다.');
    else log(published ? `O 올리고 게시했습니다: ${url}` : `O 초안을 올렸습니다(공개 화면은 그대로). 확인: ${editor}  게시: site publish ${dir} 또는 --publish`);
    if (uploads) log(`- 그림·파일 ${uploads}개를 올렸습니다.`);
    return { siteId, url, editor, published: !!published, actions, uploads, skipped: plan.skipped };
  }
  log(dry ? `- dry-run: 할 일 ${actions.length}가지${uploads ? `, 올릴 그림·파일 ${uploads}개` : ''} (보내지 않음)` : '');
  return { dryRun: true, actions, uploads, skipped: plan.skipped };
}

async function sitePull(ref, dir, flags) {
  if (!ref) throw new CliError('site pull <주소|id> [폴더]');
  const { sites } = await api('GET', '/api/v1/sites');
  const s = findByRef(sites, ref, '사이트');
  dir = dir || slugOf(s);
  const st0 = await loadState(dir);
  if ((await exists(path.join(dir, 'site.json'))) && st0.siteId !== s.id && !flags.force) throw new CliError(`${dir}/site.json 이 이미 있습니다(다른 사이트). 덮으려면 --force.`, { code: 'confirm', exit: EXIT.CONFIRM });
  if ((await exists(path.join(dir, 'site.json'))) && !flags.force && !flags.yes) {
    confirmOrStop(flags, `${dir} 의 로컬 파일을 서버 내용으로 덮습니다(git 으로 관리 중이면 되돌릴 수 있음)`, [dir]);
  }
  const d = await api('GET', `/api/v1/sites/${s.id}`);
  const rp = d.pages;
  const byId = new Map(rp.map((p) => [p.id, p]));
  const keyOf = (p) => { const par = p.parent_id ? byId.get(p.parent_id) : null; return par ? `${par.slug}/${p.slug}` : p.slug; };
  const sortFn = (a, b) => a.sort - b.sort || a.id - b.id;
  const node = (p) => {
    const kids = rp.filter((x) => x.parent_id === p.id).sort(sortFn);
    return { slug: p.slug, title: p.title, ...(p.icon ? { icon: p.icon } : {}), ...(kids.length ? { children: kids.map(node) } : {}) };
  };
  let theme; try { theme = d.site.theme ? JSON.parse(d.site.theme) : undefined; } catch { theme = undefined; }
  const home = d.site.home_page_id && byId.get(d.site.home_page_id);
  const siteJson = { title: d.site.title, ...(d.site.custom_slug ? { slug: d.site.custom_slug } : {}), public: !!d.site.is_public, ...(home ? { home: keyOf(home) } : {}), ...(theme ? { theme } : {}), pages: rp.filter((p) => !p.parent_id).sort(sortFn).map(node) };
  await writeJson(path.join(dir, 'site.json'), siteJson);
  const state = { server: SERVER, siteId: s.id, rev: d.site.rev, pages: {}, media: {}, themeHash: theme ? short(JSON.stringify(theme)) : undefined };
  const usedNames = new Set();
  let downloaded = 0;
  for (const p of rp) {
    const key = keyOf(p);
    const secs = (await api('GET', `/api/v1/pages/${p.id}`)).sections;
    const blocks = [];
    let n = 0;
    for (const sec of secs) {
      const b = remoteToBlock(sec, {});
      if ((b.type === 'image' || b.type === 'file') && b.url) {
        const res = await api('GET', `${SERVER}${b.url}`, { raw: true });
        const buf = Buffer.from(await res.arrayBuffer());
        let name;
        if (b.type === 'image') name = `${key.replace(/\//g, '-')}-${++n}.webp`;
        else name = (b.name || 'file').replace(/[\\/:*?"<>|]/g, '_');
        let base = name; let k = 1;
        while (usedNames.has(base.toLowerCase())) { const e = path.extname(name); base = `${path.basename(name, e)}-${++k}${e}`; }
        usedNames.add(base.toLowerCase());
        await mkdir(path.join(dir, 'assets'), { recursive: true });
        await writeFile(path.join(dir, 'assets', base), buf);
        b.src = `assets/${base}`; b.sha = sha(buf); state.media[b.url] = b.sha; downloaded++;
      }
      blocks.push(b);
    }
    const file = path.join(dir, 'pages', `${key}.md`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, serializeBlocks(blocks), 'utf8');
    const par = p.parent_id ? byId.get(p.parent_id) : null;
    state.pages[key] = { id: p.id, hash: pageHash(pageMetaKey({ slug: p.slug, title: p.title, icon: p.icon }, par ? par.slug : null), blocks.map(blockKey)) };
  }
  await saveState(dir, state);
  log(`O 가져왔습니다: ${dir} (페이지 ${rp.length}개, 그림·파일 ${downloaded}개)`);
  return { dir, siteId: s.id, pages: rp.length, media: downloaded };
}

// =============================================================
// 도움말
// =============================================================
const HELP = `edulink ${VERSION} - 에듀링크(dgedu.link) 명령 도구
키: 환경 변수 또는 .env 의 EDULINK_API_KEY (개발자 도구 > CLI용 키). 공통 옵션: --json --server URL

  whoami                                   키 확인, 오늘 남은 한도, 제한값
  install-skill                            Claude Code 스킬 설치(~/.claude/skills/edulink)

  site new <폴더> [--title 제목 --slug 주소]  사이트 뼈대 만들기
  site check [폴더]                         형식·한도 검사(보내지 않음)
  site push [폴더] [--page 키] [--publish] [--dry-run] [--force] [--prune --yes]
  site pull <주소|id> [폴더] [--force]        서버 사이트를 폴더로
  site list | open | publish | unpublish <주소|id|폴더> | delete <주소|id> --yes

  html list | publish [--file a.html --slug 주소 --title 제목 --draft]
  html update <주소> [--title --slug --public --private] | versions <주소> | restore <주소> <판> | delete <주소> --yes

  link list [--search 말] | create <URL> [--slug --title --desc --expires --password --public]
  link update <주소> [--url --title --desc --slug --active false --expires none --password none]
  link delete <주소> --yes | stats <주소> | import <csv> [--dry-run]

  survey list | push <survey.json> [--dry-run] | pull <주소> [파일]
  survey open|close <주소> | delete <주소> --yes | results <주소> [--json]   (전화·이메일·주소 문항은 가림)

  qr <주소|URL> [-o qr.png --size 600]

종료 코드: 0 성공 · 1 오류 · 2 충돌(편집기에서 바뀜) · 3 하루 한도 초과 · 4 --yes 필요
페이지 파일 형식: 마크다운 줄 = 본문 블록, @heading @image @youtube @link @embed @divider @file @text 줄 = 다른 블록`;

// =============================================================
// 실행
// =============================================================
async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  ctx.json = !!flags.json;
  const [cmd, sub, ...rest] = pos;
  const cfg = await initConfig(flags);
  if (!cmd || cmd === 'help' || flags.help) { console.log(HELP); return null; }
  switch (cmd) {
    case 'version': log(VERSION); return { version: VERSION };
    case 'whoami': return cmdWhoami();
    case 'install-skill': return cmdInstallSkill();
    case 'site': return cmdSite(sub, rest, flags);
    case 'html': return cmdHtml(sub, rest, flags, cfg);
    case 'link': return cmdLink(sub, rest, flags);
    case 'survey': return cmdSurvey(sub, rest, flags);
    case 'qr': return cmdQr([sub, ...rest].filter(Boolean), flags);
    default: throw new CliError(`모르는 명령 '${cmd}' 입니다. node edulink.mjs help`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then((data) => {
    if (ctx.json) console.log(JSON.stringify({ ok: true, data, warnings: ctx.warnings }, null, 2));
    process.exit(EXIT.OK);
  }).catch((e) => {
    const err = e instanceof CliError ? e : new CliError(e?.message || String(e));
    if (ctx.json) console.log(JSON.stringify({ ok: false, error: { code: err.code, message: err.message, details: err.details }, warnings: ctx.warnings }, null, 2));
    else console.error('X ' + err.message);
    process.exit(err.exit);
  });
}
