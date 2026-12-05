// src/client/pages/ProfileTab.tsx
// 대시보드 > 개인정보관리. 내 정보·등급 단계·등급 올리기 요청·개인정보 안내.
// 저장·요청 처리는 Dashboard.tsx 에 두고 여기서는 화면만 그린다. docs/devtools-profile-plan.md
import React from 'react';
import {
  User as UserIcon, ShieldCheck, ArrowUpCircle, Clock, CheckCircle2, XCircle, Info, Mail, Building2, LogOut,
} from 'lucide-react';
import { ActionButton } from '../components/dash-ui';

export interface ProfileUser { id: number; email: string; name: string; affiliation?: string; level: number; created_at?: string }
export interface ProfileRequest {
  id: number; requested_level: number; reason: string; status: 'pending' | 'approved' | 'rejected'; reviewed_at: string | null; created_at: string;
}

interface Props {
  user: ProfileUser;
  name: string; setName: (v: string) => void;
  affiliation: string; setAffiliation: (v: string) => void;
  onSave: (e: React.FormEvent) => void; saving: boolean;
  reqLevel: number; setReqLevel: (v: number) => void;
  reqReason: string; setReqReason: (v: string) => void;
  onRequest: (e: React.FormEvent) => void; requesting: boolean;
  requests: ProfileRequest[];
}

const LEVELS = [
  { lv: 1, name: '일반회원', how: '일반 이메일로 가입', can: '로그인, 활용방법·공지사항 보기' },
  { lv: 2, name: '인증사용자', how: '교육청·학교 메일로 로그인하면 자동', can: '단축주소 만들기, QR 코드, 접속 통계' },
  { lv: 3, name: '고급사용자', how: '등급 올리기 요청 후 관리자 확인', can: '설문, 페이지, HTML 공유, API 키·명령 도구' },
  { lv: 4, name: '최고관리자', how: '운영자', can: '회원 등급, 허용 도메인, 공지사항 등 서비스 관리' },
];

const REASON_EXAMPLES = [
  '학급 알림 페이지를 만들어 학부모에게 안내하려고 합니다.',
  '학년 협의회 의견 수합 설문을 만들려고 합니다.',
  '수업 시간에 만든 HTML 퀴즈를 학생들과 나누려고 합니다.',
];

function fmtDay(s?: string | null) {
  if (!s) return '-';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') || s.includes('+') ? '' : 'Z'));
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
}

const input = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100';

export default function ProfileTab(p: Props) {
  const { user } = p;
  const dirty = p.name.trim() !== (user.name || '') || p.affiliation.trim() !== (user.affiliation || '');
  const pending = p.requests.find((r) => r.status === 'pending');
  const canRequest = user.level <= 2;
  const levelName = LEVELS.find((l) => l.lv === user.level)?.name ?? '-';

  return (
    <div className="animate-fade-in space-y-6">
      {/* 내 계정 */}
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-bold text-brand-700">
          {(user.name || '?').slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-800">
            {user.name}
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{levelName}(Lv.{user.level})</span>
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><Mail className="size-3.5" />{user.email}</span>
            <span className="inline-flex items-center gap-1"><Building2 className="size-3.5" />{user.affiliation || '소속 미입력'}</span>
            {user.created_at && <span>가입 {fmtDay(user.created_at)}</span>}
          </p>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.4fr]">
        {/* 내 정보 고치기 */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <Header icon={<UserIcon />} title="내 정보 고치기" />
          <form onSubmit={p.onSave} className="space-y-4 p-5 text-xs">
            <Field label="이메일" hint="로그인에 쓰는 주소라 바꿀 수 없습니다.">
              <input value={user.email} disabled className={`${input} cursor-not-allowed bg-slate-50 text-slate-500`} />
            </Field>
            <Field label="이름" htmlFor="pf-name">
              <input id="pf-name" required value={p.name} onChange={(e) => p.setName(e.target.value)} placeholder="이름" className={input} />
            </Field>
            <Field label="소속" htmlFor="pf-aff" hint="학교나 기관 이름. 등급 올리기 요청을 보낼 때 이름과 함께 관리자에게 전달됩니다.">
              <input id="pf-aff" value={p.affiliation} onChange={(e) => p.setAffiliation(e.target.value)} placeholder="예: 대구○○초등학교" className={input} />
            </Field>
            <ActionButton tone="primary" type="submit" loading={p.saving} disabled={!dirty || !p.name.trim()} full>
              {dirty ? '바뀐 내용 저장' : '바뀐 내용 없음'}
            </ActionButton>
          </form>
        </section>

        {/* 등급 단계 */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <Header icon={<ShieldCheck />} title="회원 등급" />
          <ol className="p-5">
            {LEVELS.map((l, i) => {
              const mine = l.lv === user.level;
              const done = l.lv < user.level;
              return (
                <li key={l.lv} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < LEVELS.length - 1 && <span className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${done ? 'bg-brand-300' : 'bg-slate-100'}`} aria-hidden="true" />}
                  <span className={`relative grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${mine ? 'bg-brand-600 text-white ring-4 ring-brand-100' : done ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-400'}`}>
                    {done ? <CheckCircle2 className="size-4" /> : l.lv}
                  </span>
                  <div className={`min-w-0 flex-1 rounded-lg px-3 py-2 ${mine ? 'bg-brand-50/60' : ''}`}>
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-800">
                      {l.name}<span className="text-xs font-normal text-slate-400">Lv.{l.lv}</span>
                      {mine && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">내 등급</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{l.can}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{l.how}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>

      {/* 등급 올리기 */}
      {canRequest ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <Header icon={<ArrowUpCircle />} title="등급 올리기 요청" tone="text-amber-500" />
            {pending ? (
              <div className="flex gap-3 p-5 text-sm">
                <Clock className="mt-0.5 size-5 shrink-0 text-amber-500" />
                <div>
                  <p className="font-bold text-slate-800">{LEVELS.find((l) => l.lv === pending.requested_level)?.name ?? `${pending.requested_level}단계`} 요청을 확인하고 있습니다.</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {fmtDay(pending.created_at)}에 보낸 요청입니다. 관리자에게 바로 알림이 가며, 확인이 끝나면 화면을 새로 고쳤을 때 메뉴가 늘어납니다.
                    처리 전에는 새 요청을 보낼 수 없습니다.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={p.onRequest} className="space-y-4 p-5 text-xs">
                {user.level < 2 && (
                  <p className="flex gap-2 rounded-lg bg-blue-50 px-3 py-2 leading-relaxed text-blue-800">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    <span>교육청·학교 메일(dge.go.kr 등)이 있다면 그 메일로 로그인하는 것이 가장 빠릅니다. 요청 없이 바로 인증사용자가 됩니다.</span>
                  </p>
                )}
                <fieldset className="space-y-2">
                  <legend className="mb-1.5 font-bold text-slate-600">올리고 싶은 등급</legend>
                  {LEVELS.filter((l) => l.lv > user.level && l.lv <= 3).map((l) => (
                    <label key={l.lv} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 transition-colors ${p.reqLevel === l.lv ? 'border-brand-300 bg-brand-50/40' : 'border-slate-200 hover:bg-slate-50'}`}>
                      <input type="radio" name="reqLevel" checked={p.reqLevel === l.lv} onChange={() => p.setReqLevel(l.lv)} className="mt-0.5" />
                      <span>
                        <strong className="text-slate-800">{l.name}(Lv.{l.lv})</strong>
                        <span className="mt-0.5 block text-[11px] text-slate-500">쓸 수 있게 되는 기능: {l.can}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <div className="space-y-1.5">
                  <label htmlFor="pf-reason" className="font-bold text-slate-600">쓰려는 곳</label>
                  <textarea id="pf-reason" required rows={4} maxLength={500} value={p.reqReason} onChange={(e) => p.setReqReason(e.target.value)}
                    placeholder="어떤 일에 쓰려는지 한두 문장으로 적어 주세요."
                    className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-800 outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">예시 넣기</span>
                    {REASON_EXAMPLES.map((ex, i) => (
                      <button key={i} type="button" onClick={() => p.setReqReason(ex)}
                        className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:border-brand-200 hover:text-brand-600">
                        {['학급 페이지', '설문', 'HTML 퀴즈'][i]}
                      </button>
                    ))}
                    <span className="ml-auto text-[11px] text-slate-400">{p.reqReason.length}/500</span>
                  </div>
                </div>
                {!user.affiliation && <p className="text-[11px] text-amber-700">소속을 먼저 적어 두면 관리자가 확인하기 쉽습니다.</p>}
                <ActionButton tone="warning" type="submit" loading={p.requesting} disabled={!p.reqLevel || !p.reqReason.trim()} full>
                  요청 보내기
                </ActionButton>
              </form>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <Header icon={<Clock />} title="보낸 요청" tone="text-slate-400" />
            {p.requests.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">아직 보낸 요청이 없습니다.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {p.requests.map((r) => {
                  const st = r.status === 'approved'
                    ? { icon: <CheckCircle2 className="size-4 text-emerald-500" />, text: '올려 줌', cls: 'text-emerald-700' }
                    : r.status === 'rejected'
                      ? { icon: <XCircle className="size-4 text-rose-500" />, text: '보류', cls: 'text-rose-600' }
                      : { icon: <Clock className="size-4 text-amber-500" />, text: '확인 중', cls: 'text-amber-700' };
                  return (
                    <li key={r.id} className="space-y-1 px-5 py-3.5 text-xs">
                      <div className="flex items-center gap-2">
                        {st.icon}
                        <span className="font-bold text-slate-700">{LEVELS.find((l) => l.lv === r.requested_level)?.name ?? `${r.requested_level}단계`} 요청</span>
                        <span className={`ml-auto font-semibold ${st.cls}`}>{st.text}</span>
                      </div>
                      <p className="line-clamp-2 leading-relaxed text-slate-500">{r.reason}</p>
                      <p className="text-[11px] text-slate-400">보냄 {fmtDay(r.created_at)}{r.reviewed_at ? ` · 처리 ${fmtDay(r.reviewed_at)}` : ''}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <section className="flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />
          <p>{user.level >= 4 ? '최고관리자 계정입니다. 회원 등급 요청은 최고관리자 모드에서 처리합니다.' : '고급사용자는 에듀링크의 만들기 기능을 모두 쓸 수 있습니다.'}</p>
        </section>
      )}

      {/* 개인정보 안내 */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Header icon={<Info />} title="내 정보는 이렇게 씁니다" tone="text-slate-400" />
        <div className="grid gap-4 p-5 text-xs leading-relaxed text-slate-600 md:grid-cols-3">
          <div>
            <p className="mb-1 font-bold text-slate-700">가지고 있는 정보</p>
            <p>이메일, 이름, 소속, 등급, 내가 만든 단축주소·설문·페이지·HTML과 그 접속 수입니다. 설문 응답은 설문을 만든 사람이 관리합니다.</p>
          </div>
          <div>
            <p className="mb-1 font-bold text-slate-700">쓰는 곳</p>
            <p>로그인과 등급 확인, 등급 올리기 요청 확인에 씁니다. 이름과 소속은 최고관리자 말고 다른 사용자에게는 보이지 않습니다.</p>
          </div>
          <div>
            <p className="mb-1 font-bold text-slate-700 inline-flex items-center gap-1"><LogOut className="size-3.5" />로그인 유지</p>
            <p>한 번 로그인하면 이 브라우저에서 7일 동안 유지됩니다. 학교 공용 컴퓨터에서는 다 쓰고 오른쪽 위 로그아웃을 눌러 주세요.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function Header({ icon, title, tone = 'text-brand-600' }: { icon: React.ReactNode; title: string; tone?: string }) {
  return (
    <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
      <span className={`${tone} [&_svg]:size-4`}>{icon}</span>
      <h4 className="text-sm font-bold text-slate-800">{title}</h4>
    </header>
  );
}

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="font-bold text-slate-600">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}
