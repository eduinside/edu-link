// src/client/pages/DevToolsTab.tsx
// 대시보드 > 개발자 도구. 키 발급·목록 + 쓰는 법(명령 / 단축주소 API / QR API).
// 발급·삭제 처리는 Dashboard.tsx 에 그대로 두고 여기서는 화면만 그린다. docs/devtools-profile-plan.md
// 서버 사실: POST /api/v1/shorten(단축주소용·CLI용 키), /api/v1/links 등 관리 API(CLI용 키, 분당 120회),
// /api/v1/html(분당 20회), GET /api/v1/qr(공개, 분당 30회) — src/server/index.ts, routes/v1.ts
import React, { useState } from 'react';
import {
  KeyRound, Terminal, Link2, QrCode, Trash2, Copy, Check, ShieldAlert, ChevronRight, Lock, Clock, ShieldCheck,
} from 'lucide-react';
import { CliGuideCard } from './CliGuideCard';
import { StatusBadge, IconAction, ActionButton } from '../components/dash-ui';

export interface DevKey {
  id: number; key_prefix: string; name: string; scopes?: string; is_active: number; last_used_at: string | null; created_at: string;
}

interface Props {
  level: number;
  apiKeys: DevKey[];
  newKeyName: string;
  setNewKeyName: (v: string) => void;
  newKeyScope: 'cli' | 'shorten';
  setNewKeyScope: (v: 'cli' | 'shorten') => void;
  onGenerate: (e: React.FormEvent) => void;
  isGenerating: boolean;
  onDelete: (id: number) => void;
  goProfile: () => void;
}

const isCli = (k: DevKey) => k.scopes === 'cli' || k.scopes === 'html';

function toDate(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') || s.includes('+') ? '' : 'Z'));
  return isNaN(d.getTime()) ? null : d;
}
function fmtDay(s: string | null) {
  const d = toDate(s);
  return d ? d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }) : '-';
}
function ago(s: string | null) {
  const d = toDate(s);
  if (!d) return '아직 안 씀';
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  const day = Math.floor(h / 24);
  return day < 30 ? `${day}일 전` : fmtDay(s);
}
const staleDays = (k: DevKey) => {
  const d = toDate(k.last_used_at) ?? toDate(k.created_at);
  return d ? Math.floor((Date.now() - d.getTime()) / 86_400_000) : 0;
};

export function CopyBlock({ text, tone = 'emerald' }: { text: string; tone?: 'emerald' | 'blue' | 'amber' }) {
  const [done, setDone] = useState(false);
  const color = tone === 'blue' ? 'text-blue-300' : tone === 'amber' ? 'text-amber-200' : 'text-emerald-300';
  return (
    <div className="relative">
      <pre className={`overflow-x-auto rounded-xl bg-slate-950 p-3 pr-10 font-mono text-[11px] leading-relaxed ${color}`}>{text}</pre>
      <button type="button" aria-label="복사"
        onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* noop */ } }}
        className="absolute right-2 top-2 rounded-md bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700">
        {done ? <Check className="size-3" /> : <Copy className="size-3" />}
      </button>
    </div>
  );
}

export default function DevToolsTab(p: Props) {
  const [guide, setGuide] = useState<'cli' | 'shorten' | 'qr'>('cli');

  if (p.level < 3) {
    return (
      <div className="animate-fade-in mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-xl bg-amber-50 text-amber-500"><Lock className="size-7" /></span>
        <h3 className="mt-4 text-base font-bold text-slate-800">개발자 도구는 고급사용자(Lv.3)부터 쓸 수 있습니다</h3>
        <p className="mt-1 text-sm text-slate-500">지금 등급은 {p.level === 2 ? '인증사용자(Lv.2)' : '일반회원(Lv.1)'}입니다.</p>
        <ul className="mx-auto mt-5 max-w-md space-y-2 text-left text-sm text-slate-600">
          <li className="flex gap-2"><Terminal className="mt-0.5 size-4 shrink-0 text-emerald-500" />Claude Code 같은 AI 도구에 말로 부탁해 HTML·단축주소·설문·페이지를 만들고 고칩니다.</li>
          <li className="flex gap-2"><Link2 className="mt-0.5 size-4 shrink-0 text-blue-500" />학교 홈페이지나 다른 프로그램에서 단축주소를 자동으로 만듭니다.</li>
          <li className="flex gap-2"><QrCode className="mt-0.5 size-4 shrink-0 text-violet-500" />QR 코드 그림을 주소 하나로 바로 받습니다(키 없이도 됩니다).</li>
        </ul>
        <div className="mt-6 flex justify-center">
          <ActionButton tone="brand" icon={<ChevronRight />} onClick={p.goProfile}>등급 올리기 요청</ActionButton>
        </div>
      </div>
    );
  }

  const active = p.apiKeys.filter((k) => k.is_active === 1);
  const lastUsed = active.map((k) => k.last_used_at).filter(Boolean).sort().pop() ?? null;

  return (
    <div className="animate-fade-in space-y-6">
      {/* 요약 */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={<KeyRound />} label="쓰는 키" value={`${active.length}개`} sub={`CLI용 ${active.filter(isCli).length} · 단축주소용 ${active.filter((k) => !isCli(k)).length}`} />
        <Stat icon={<Clock />} label="마지막으로 쓴 때" value={ago(lastUsed)} sub={lastUsed ? fmtDay(lastUsed) : '키로 요청한 기록이 없습니다'} />
        <Stat icon={<ShieldCheck />} label="키 보관" value="한 번만 보여 줌" sub="잃어버리면 지우고 새로 발급" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[22rem_1fr]">
        {/* 발급 */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm xl:sticky xl:top-0">
          <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <KeyRound className="size-4 text-brand-600" />
            <h4 className="text-sm font-bold text-slate-800">새 API 키 발급</h4>
          </header>
          <form onSubmit={p.onGenerate} className="space-y-4 p-5 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="dev-key-name" className="font-bold text-slate-600">키 이름</label>
              <input id="dev-key-name" required value={p.newKeyName} onChange={(e) => p.setNewKeyName(e.target.value)}
                placeholder="예: 내 노트북 Claude Code, 학교 홈페이지"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
              <p className="text-[11px] text-slate-400">어디에 쓰는 키인지 알아보기 쉽게 적어 두면 나중에 정리하기 좋습니다.</p>
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1.5 font-bold text-slate-600">쓸 곳</legend>
              <ScopeOption checked={p.newKeyScope === 'cli'} onChange={() => p.setNewKeyScope('cli')} title="CLI용" badge="추천"
                desc="Claude Code 같은 AI 도구나 내 컴퓨터 명령으로 HTML 공유·단축주소·설문·페이지를 만들고 고칩니다." />
              <ScopeOption checked={p.newKeyScope === 'shorten'} onChange={() => p.setNewKeyScope('shorten')} title="단축주소용"
                desc="다른 사이트·프로그램에서 단축주소 만들기 한 가지를 합니다. 키가 새어도 할 수 있는 일이 적어 안전합니다." />
            </fieldset>

            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
              발급한 키는 <strong>한 번만</strong> 보여 드립니다. 바로 안전한 곳에 복사해 두세요.
            </p>
            <ActionButton tone="primary" type="submit" loading={p.isGenerating} full>키 발급하기</ActionButton>
          </form>
        </section>

        <div className="min-w-0 space-y-6">
          {/* 키 목록 */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
              <h4 className="text-sm font-bold text-slate-800">내 API 키</h4>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{p.apiKeys.length}</span>
            </header>
            {p.apiKeys.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <KeyRound className="size-9 text-slate-200" />
                <p className="text-sm text-slate-500">아직 발급한 키가 없습니다.</p>
                <p className="text-xs text-slate-400">새 API 키 발급에서 이름과 쓸 곳을 정하고 발급하세요.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {p.apiKeys.map((k) => {
                  const stale = staleDays(k) >= 90;
                  return (
                    <li key={k.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${isCli(k) ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
                        {isCli(k) ? <Terminal className="size-4" /> : <Link2 className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-slate-800">{k.name}</span>
                          <StatusBadge tone={isCli(k) ? 'brand' : 'default'}>{isCli(k) ? 'CLI용' : '단축주소용'}</StatusBadge>
                          {k.is_active !== 1 && <StatusBadge tone="default">꺼짐</StatusBadge>}
                          {stale && <StatusBadge tone="warning" tip="90일 넘게 쓰지 않았습니다. 필요 없으면 지워 두세요.">오래 안 씀</StatusBadge>}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-slate-400">
                          <span>앞자리 <code className="rounded bg-slate-50 px-1 font-mono font-bold text-brand-600">{k.key_prefix}</code></span>
                          <span>발급 {fmtDay(k.created_at)}</span>
                          <span>마지막 사용 {ago(k.last_used_at)}</span>
                        </div>
                      </div>
                      <IconAction tip="키 지우기 (이 키로 하던 요청이 바로 막힙니다)" tone="danger" onClick={() => p.onDelete(k.id)}>
                        <Trash2 className="size-3.5" />
                      </IconAction>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 쓰는 법 */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-slate-800">쓰는 법</h4>
              <div role="tablist" aria-label="쓰는 법 고르기" className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                {([
                  ['cli', '명령(CLI)', <Terminal key="i" className="size-3.5" />],
                  ['shorten', '단축주소 API', <Link2 key="i" className="size-3.5" />],
                  ['qr', 'QR API', <QrCode key="i" className="size-3.5" />],
                ] as const).map(([k, label, icon]) => (
                  <button key={k} type="button" role="tab" aria-selected={guide === k} onClick={() => setGuide(k)}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${guide === k ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                    {icon}{label}
                  </button>
                ))}
              </div>
            </div>
            {guide === 'cli' && <CliGuideCard />}
            {guide === 'shorten' && <ShortenGuide />}
            {guide === 'qr' && <QrGuide />}
          </section>

          {/* 주의 */}
          <section className="flex gap-3 rounded-xl border border-rose-100 bg-rose-50/60 p-4 text-xs leading-relaxed text-rose-900">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-rose-500" />
            <div className="space-y-1">
              <p className="font-bold">키는 비밀번호와 같습니다</p>
              <p>· 키를 웹 페이지 HTML·자바스크립트에 넣지 마세요. 누구나 소스 보기로 볼 수 있습니다. 서버나 내 컴퓨터에서 씁니다.</p>
              <p>· .env 파일은 git, 메신저, 공유 폴더에 올리지 말고 .gitignore 에 넣어 두세요.</p>
              <p>· 키가 새어 나갔거나 더 쓰지 않으면 위 목록에서 바로 지우세요. 지운 키는 되살릴 수 없으니 새로 발급합니다.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 [&_svg]:size-4">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-slate-500">{label}</p>
        <p className="truncate text-base font-extrabold text-slate-800">{value}</p>
        <p className="truncate text-[11px] text-slate-400">{sub}</p>
      </div>
    </div>
  );
}

function ScopeOption({ checked, onChange, title, desc, badge }: { checked: boolean; onChange: () => void; title: string; desc: string; badge?: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 transition-colors ${checked ? 'border-brand-300 bg-brand-50/40' : 'border-slate-200 hover:bg-slate-50'}`}>
      <input type="radio" name="keyScope" checked={checked} onChange={onChange} className="mt-0.5" />
      <span>
        <strong className="text-slate-800">{title}</strong>
        {badge && <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">{badge}</span>}
        <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{desc}</span>
      </span>
    </label>
  );
}

/* ───────────── 단축주소 API ───────────── */

const CURL = `curl -X POST https://dgedu.link/api/v1/shorten \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: edulink_발급받은_키" \\
  -d '{"original_url":"https://school.go.kr/notice/123","slug":"notice-123"}'`;

const NODE = `// 서버나 내 컴퓨터에서 실행 (키를 웹 페이지에 넣지 마세요)
const res = await fetch('https://dgedu.link/api/v1/shorten', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.EDULINK_API_KEY },
  body: JSON.stringify({ original_url: 'https://school.go.kr/notice/123', title: '11월 공지' }),
});
const data = await res.json();
console.log(data.short_url); // https://dgedu.link/xxxxxx`;

const RESPONSE = `{
  "success": true,
  "slug": "notice-123",
  "short_url": "https://dgedu.link/notice-123",
  "original_url": "https://school.go.kr/notice/123"
}`;

const FIELDS: [string, string, string][] = [
  ['original_url', '필수', '연결할 원래 주소 (http/https)'],
  ['slug', '선택', '원하는 주소. 4~20자 한글·영문·숫자·하이픈. 비우면 6자리 무작위'],
  ['title', '선택', '목록에 보일 제목. 비우면 키 이름'],
  ['description', '선택', '메모'],
  ['is_public', '선택', 'true 면 첫 화면 목록에 공개 (기본 false)'],
  ['password', '선택', '숫자 6자리 비밀번호'],
  ['expires_at', '선택', '종료 시각 (UTC, 예: 2026-12-31 15:00:00 = 한국 시간 1월 1일 0시)'],
];

const ERRORS: [string, string][] = [
  ['400', 'original_url 이 없거나 형식이 틀림, 주소 규칙에 맞지 않음, 비밀번호가 6자리 숫자가 아님'],
  ['401', '키가 없거나 지워진 키'],
  ['403', '이 키로는 단축주소를 만들 수 없거나, 키 주인의 등급이 고급사용자보다 낮음'],
  ['409', '이미 쓰이고 있는 주소(slug)'],
];

function GuideShell({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 text-slate-300 shadow-lg">
      <div className="space-y-5 p-6">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3 [&_svg]:size-4 [&_svg]:text-emerald-400">
          {icon}<h4 className="text-sm font-bold text-slate-100">{title}</h4>
        </div>
        {children}
      </div>
    </div>
  );
}

function ShortenGuide() {
  return (
    <GuideShell icon={<Link2 />} title="단축주소 API - 다른 프로그램에서 단축주소 만들기">
      <p className="text-[11px] leading-relaxed text-slate-400">
        단축주소용 키 또는 CLI용 키를 <span className="font-mono text-slate-200">x-api-key</span> 헤더(또는 <span className="font-mono text-slate-200">Authorization: Bearer 키</span>)에 넣어 보냅니다.
        이렇게 만든 주소는 단축주소 목록에 'API'로 표시되고, 화면에서 만든 주소처럼 QR·통계·편집을 그대로 씁니다.
      </p>
      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
        <StatusBadge tone="success">POST</StatusBadge><span className="font-mono">https://dgedu.link/api/v1/shorten</span>
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-bold text-slate-200">보낼 값 (JSON)</p>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[30rem] text-[11px]">
            <tbody className="divide-y divide-slate-800">
              {FIELDS.map(([f, req, d]) => (
                <tr key={f}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-emerald-300">{f}</td>
                  <td className={`whitespace-nowrap px-2 py-2 font-semibold ${req === '필수' ? 'text-amber-300' : 'text-slate-500'}`}>{req}</td>
                  <td className="px-3 py-2 text-slate-300">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2"><p className="text-[11px] font-bold text-slate-200">curl 로 보내 보기</p><CopyBlock text={CURL} /></div>
        <div className="space-y-2"><p className="text-[11px] font-bold text-slate-200">돌아오는 값</p><CopyBlock text={RESPONSE} tone="blue" /></div>
      </div>
      <div className="space-y-2"><p className="text-[11px] font-bold text-slate-200">Node.js 18 이상</p><CopyBlock text={NODE} tone="blue" /></div>

      <div className="space-y-2">
        <p className="text-[11px] font-bold text-slate-200">실패했을 때 (success: false, error 에 이유)</p>
        <ul className="space-y-1 text-[11px]">
          {ERRORS.map(([code, why]) => (
            <li key={code} className="flex gap-2"><span className="w-8 shrink-0 font-mono font-bold text-rose-300">{code}</span><span className="text-slate-300">{why}</span></li>
          ))}
        </ul>
      </div>
    </GuideShell>
  );
}

/* ───────────── QR API ───────────── */

const QR_IMG = `<img src="https://dgedu.link/api/v1/qr?data=https://dgedu.link/notice-123&size=300"
     alt="공지 QR 코드" width="150" height="150">`;

function QrGuide() {
  return (
    <GuideShell icon={<QrCode />} title="QR API - 주소 하나로 QR 그림 받기">
      <p className="text-[11px] leading-relaxed text-slate-400">
        키가 필요 없습니다. 아래 주소를 그림 주소로 쓰면 QR 코드 PNG 가 나옵니다. 웹 페이지, 엑셀 IMAGE 함수, 문서 만들기 프로그램에서 바로 씁니다.
      </p>
      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
        <StatusBadge tone="brand">GET</StatusBadge><span className="font-mono">https://dgedu.link/api/v1/qr?data=담을주소&amp;size=크기</span>
      </div>
      <ul className="space-y-1 text-[11px] text-slate-300">
        <li><span className="font-mono text-emerald-300">data</span> (필수) QR 에 담을 글이나 주소, 800자까지. 주소에 &amp;·? 가 있으면 URL 인코딩해서 넣습니다.</li>
        <li><span className="font-mono text-emerald-300">size</span> (선택) 그림 한 변 픽셀, 100~1000 (기본 600)</li>
        <li>같은 곳에서 분당 30번까지 부를 수 있습니다. 같은 QR 은 하루 동안 브라우저에 저장되어 다시 받지 않습니다.</li>
      </ul>
      <div className="space-y-2"><p className="text-[11px] font-bold text-slate-200">웹 페이지에 넣기</p><CopyBlock text={QR_IMG} tone="amber" /></div>
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-slate-200">엑셀(365)에서 셀마다 QR 넣기 (A2 에 주소가 있을 때)</p>
        <CopyBlock text={`=IMAGE("https://dgedu.link/api/v1/qr?size=300&data="&ENCODEURL(A2))`} tone="amber" />
      </div>
    </GuideShell>
  );
}
