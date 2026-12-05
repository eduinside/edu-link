// src/client/pages/DashboardHome.tsx
// 대시보드 홈: 단축주소·설문·페이지·HTML 공유·개발자 도구·공지사항을 한 화면에서 본다.
// 숫자와 최근 항목만 보여 주고, 자세한 일은 각 탭으로 보낸다. (docs/dashboard-unify-plan.md §3)
import React, { useEffect, useState } from 'react';
import {
  Link2, FileText, LayoutTemplate, FileCode2, Terminal, Megaphone, Plus, ChevronRight, Lock, Pin, KeyRound, Upload,
} from 'lucide-react';
import { fmtDate, Tooltip, StatusBadge, ActionButton } from '../components/dash-ui';
import { getJson, peekJson } from '../components/api-cache';

export type HomeTab = 'links' | 'surveys' | 'pages' | 'html' | 'apikeys' | 'notices' | 'profile';

interface HomeUser { name: string; level: number }
interface HomeLink { id: number; slug: string; base_slug: string; custom_slug: string | null; title: string; click_count: number; is_active: number; created_at: string; created_by?: string }
interface HomeKey { id: number; name: string; scopes?: string; is_active: number; last_used_at: string | null; created_at: string }
interface Notice { id: number; title: string; content: string; is_pinned: number; created_at: string }

interface Row { id: number; title: string; slug: string; metric: string; date?: string | null; badge?: { tone: 'success' | 'warning' | 'default' | 'danger'; text: string } }

interface Props {
  user: HomeUser | null;
  links: HomeLink[];
  apiKeys: HomeKey[];
  getHeaders: () => Record<string, string>;
  goTab: (tab: HomeTab) => void;
}

const LEVEL_NAME: Record<number, string> = { 1: '일반회원', 2: '인증사용자', 3: '고급사용자', 4: '최고관리자' };

export default function DashboardHome({ user, links, apiKeys, getHeaders, goTab }: Props) {
  const level = user?.level ?? 0;
  const canAdvanced = level >= 3;

  // 탭과 같은 캐시를 쓴다: 홈에서 받아 둔 목록이 탭을 열 때 바로 보인다 (components/api-cache)
  const h = getHeaders();
  const [surveys, setSurveys] = useState<any[] | null>(() => peekJson('/api/surveys', h)?.surveys ?? null);
  const [sites, setSites] = useState<any[] | null>(() => peekJson('/api/sites', h)?.sites ?? null);
  const [shares, setShares] = useState<any[] | null>(() => peekJson('/api/html-shares', h)?.shares ?? null);
  const [notices, setNotices] = useState<Notice[] | null>(() => peekJson('/api/notices')?.notices ?? null);

  useEffect(() => {
    const get = (url: string, key: string, set: (v: any[]) => void, withAuth = true) =>
      getJson(url, withAuth ? getHeaders() : undefined, { maxAge: 15_000 })
        .then((d: any) => set(d.success ? d[key] || [] : []))
        .catch(() => set([]));
    get('/api/notices', 'notices', setNotices as any, false);
    if (canAdvanced) {
      get('/api/surveys', 'surveys', setSurveys);
      get('/api/sites', 'sites', setSites);
      get('/api/html-shares', 'shares', setShares);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAdvanced]);

  const recent = <T,>(arr: T[], dateOf: (x: T) => string | null | undefined) =>
    [...arr].sort((a, b) => String(dateOf(b) || '').localeCompare(String(dateOf(a) || ''))).slice(0, 3);

  // 단축주소
  const webLinks = links;
  const linkRows: Row[] = recent(webLinks, (l) => l.created_at).map((l) => ({
    id: l.id, title: l.title || '(제목 없음)', slug: l.custom_slug || l.base_slug || l.slug,
    metric: `${l.click_count ?? 0}회`, date: l.created_at,
    badge: l.is_active === 1 ? undefined : { tone: 'default', text: '비활성' },
  }));

  // 설문
  const surveyRows: Row[] = recent(surveys ?? [], (s: any) => s.created_at).map((s: any) => ({
    id: s.id, title: s.title, slug: s.custom_slug || s.base_slug || s.slug,
    metric: `${s.response_count ?? 0}건`, date: s.created_at,
    badge: s.is_active === 1 ? undefined : { tone: 'default', text: '비활성' },
  }));

  // 페이지
  const siteRows: Row[] = recent(sites ?? [], (s: any) => s.updated_at || s.created_at).map((s: any) => ({
    id: s.id, title: s.title, slug: s.custom_slug || s.base_slug || s.slug,
    metric: `${s.click_count ?? 0}회`, date: s.updated_at || s.created_at,
    badge: (s.published_rev ?? 0) > 0 ? undefined : { tone: 'warning', text: '미게시' },
  }));

  // HTML
  const shareRows: Row[] = recent(shares ?? [], (s: any) => s.updated_at).map((s: any) => ({
    id: s.id, title: s.title, slug: s.custom_slug || s.base_slug || s.slug,
    metric: `${s.click_count ?? 0}회`, date: s.updated_at,
    badge: s.blocked === 1 ? { tone: 'danger', text: '공개 중지됨' } : s.is_public === 1 ? undefined : { tone: 'warning', text: '미게시' },
  }));

  const sum = (arr: any[] | null, k: string) => (arr ?? []).reduce((n, x) => n + (x[k] || 0), 0);

  const activeKeys = apiKeys.filter((k) => k.is_active === 1);
  const lastUsed = apiKeys.map((k) => k.last_used_at).filter(Boolean).sort().pop() || null;
  const cliKeys = activeKeys.filter((k) => k.scopes === 'cli' || k.scopes === 'html').length;

  const sortedNotices = [...(notices ?? [])].sort((a, b) => (b.is_pinned - a.is_pinned) || b.created_at.localeCompare(a.created_at)).slice(0, 4);

  return (
    <div className="space-y-6">
      {/* 인사 + 바로 만들기 */}
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-slate-900">{user ? `${user.name} 선생님, 안녕하세요` : '안녕하세요'}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {user && <>지금 등급은 <strong className="text-slate-700">{LEVEL_NAME[level] ?? '-'}(Lv.{level})</strong>입니다. </>}
            만든 것들을 한눈에 보고, 필요한 곳으로 바로 갈 수 있습니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {level >= 2 && <ActionButton size="sm" tone="brand" icon={<Plus />} onClick={() => goTab('links')}>단축주소</ActionButton>}
          {canAdvanced && <ActionButton size="sm" tone="brand" icon={<Plus />} onClick={() => goTab('surveys')}>설문</ActionButton>}
          {canAdvanced && <ActionButton size="sm" tone="brand" icon={<Plus />} onClick={() => goTab('pages')}>페이지</ActionButton>}
          {canAdvanced && <ActionButton size="sm" tone="brand" icon={<Upload />} onClick={() => goTab('html')}>HTML 올리기</ActionButton>}
        </div>
      </section>

      {level < 2 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          단축주소는 인증사용자(Lv.2)부터, 설문·페이지·HTML 공유는 고급사용자(Lv.3)부터 쓸 수 있습니다.{' '}
          <button type="button" onClick={() => goTab('profile')} className="font-semibold underline">개인정보관리에서 등급 올리기 요청</button>
        </div>
      )}

      {/* 네 기능 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <FeatureCard
          icon={<Link2 />} title="단축주소" onOpen={() => goTab('links')} locked={level < 2} lockText="인증사용자(Lv.2)부터 쓸 수 있습니다"
          stats={[
            { label: '만든 주소', value: `${links.length}개` },
            { label: '누적 접속', value: `${sum(links, 'click_count')}회` },
            { label: '연결 중', value: `${links.filter((l) => l.is_active === 1).length}개` },
          ]}
          rows={linkRows} loading={false} emptyText="아직 만든 단축주소가 없습니다." metricLabel="클릭"
        />
        <FeatureCard
          icon={<FileText />} title="설문" onOpen={() => goTab('surveys')} locked={!canAdvanced} lockText="고급사용자(Lv.3)부터 쓸 수 있습니다"
          stats={[
            { label: '만든 설문', value: `${(surveys ?? []).length}개` },
            { label: '누적 응답', value: `${sum(surveys, 'response_count')}건` },
            { label: '응답 받는 중', value: `${(surveys ?? []).filter((s) => s.is_active === 1).length}개` },
          ]}
          rows={surveyRows} loading={canAdvanced && surveys === null} emptyText="아직 만든 설문이 없습니다." metricLabel="응답"
        />
        <FeatureCard
          icon={<LayoutTemplate />} title="페이지" onOpen={() => goTab('pages')} locked={!canAdvanced} lockText="고급사용자(Lv.3)부터 쓸 수 있습니다"
          stats={[
            { label: '만든 페이지', value: `${(sites ?? []).length}개` },
            { label: '누적 접속', value: `${sum(sites, 'click_count')}회` },
            { label: '게시 중', value: `${(sites ?? []).filter((s) => (s.published_rev ?? 0) > 0).length}개` },
          ]}
          rows={siteRows} loading={canAdvanced && sites === null} emptyText="아직 만든 페이지가 없습니다." metricLabel="클릭"
        />
        <FeatureCard
          icon={<FileCode2 />} title="HTML 공유" onOpen={() => goTab('html')} locked={!canAdvanced} lockText="고급사용자(Lv.3)부터 쓸 수 있습니다"
          stats={[
            { label: '올린 파일', value: `${(shares ?? []).length}개` },
            { label: '누적 접속', value: `${sum(shares, 'click_count')}회` },
            { label: '게시 중', value: `${(shares ?? []).filter((s) => s.is_public === 1 && s.blocked === 0).length}개` },
          ]}
          rows={shareRows} loading={canAdvanced && shares === null} emptyText="아직 올린 파일이 없습니다." metricLabel="클릭"
        />
      </div>

      {/* 개발자 도구 + 공지사항 */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <HomeCard icon={<Terminal />} title="개발자 도구" onOpen={canAdvanced ? () => goTab('apikeys') : undefined}>
          {!canAdvanced ? (
            <Locked text="API 키 발급은 고급사용자(Lv.3)부터 쓸 수 있습니다" />
          ) : (
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-3 gap-2">
                <MiniStat label="쓰는 키" value={`${activeKeys.length}개`} />
                <MiniStat label="CLI용" value={`${cliKeys}개`} tip="HTML·단축주소·설문·페이지를 명령으로 다루는 키" />
                <MiniStat label="단축주소용" value={`${activeKeys.length - cliKeys}개`} tip="외부 앱에서 단축주소만 만드는 키" />
              </div>
              <p className="text-xs text-slate-500">마지막으로 쓴 때: <strong className="text-slate-700">{lastUsed ? fmtDate(lastUsed) : '아직 없음'}</strong></p>
              <ActionButton full size="sm" tone="soft" icon={<KeyRound />} onClick={() => goTab('apikeys')}>
                {activeKeys.length ? 'API 키 관리' : 'API 키 발급하기'}
              </ActionButton>
            </div>
          )}
        </HomeCard>

        <HomeCard icon={<Megaphone />} title="공지사항" onOpen={() => goTab('notices')}>
          {notices === null ? (
            <p className="py-10 text-center text-sm text-slate-500">불러오는 중...</p>
          ) : sortedNotices.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">아직 공지사항이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sortedNotices.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => goTab('notices')}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
                    {n.is_pinned === 1 && <Pin className="size-3.5 shrink-0 text-rose-500" aria-label="고정 공지" />}
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{n.title}</span>
                    <span className="shrink-0 text-xs text-slate-400">{fmtDate(n.created_at).slice(0, 7)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </HomeCard>
      </div>
    </div>
  );
}

function HomeCard({ icon, title, onOpen, children }: { icon: React.ReactNode; title: string; onOpen?: () => void; children: React.ReactNode }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex h-12 items-center gap-2 border-b border-slate-100 px-4">
        <span className="text-brand-600 [&_svg]:size-4">{icon}</span>
        <h3 className="text-sm font-bold text-slate-800">{title}</h3>
        {onOpen && (
          <button type="button" onClick={onOpen}
            className="ml-auto flex items-center gap-0.5 rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-brand-600">
            관리로 가기<ChevronRight className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function MiniStat({ label, value, tip }: { label: string; value: string; tip?: string }) {
  const el = (
    <div className="w-full rounded-lg bg-slate-50 px-3 py-2 text-center">
      <div className="text-lg font-extrabold text-slate-800">{value}</div>
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
    </div>
  );
  return tip ? <Tooltip content={tip} className="w-full">{el}</Tooltip> : el;
}

function Locked({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <Lock className="size-6 text-slate-300" />
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  );
}

function FeatureCard({
  icon, title, onOpen, locked, lockText, stats, rows, loading, emptyText, metricLabel,
}: {
  icon: React.ReactNode; title: string; onOpen: () => void; locked: boolean; lockText: string;
  stats: { label: string; value: string }[]; rows: Row[]; loading: boolean; emptyText: string; metricLabel: string;
}) {
  return (
    <HomeCard icon={icon} title={title} onOpen={locked ? undefined : onOpen}>
      {locked ? <Locked text={lockText} /> : (
        <div className="space-y-3 p-4">
          <div className="grid grid-cols-3 gap-2">
            {stats.map((s) => <MiniStat key={s.label} label={s.label} value={loading ? '-' : s.value} />)}
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between px-1 text-[11px] font-bold text-slate-500">
              <span>최근 항목</span><span>{metricLabel}</span>
            </div>
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-500">불러오는 중...</p>
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-5 text-center">
                <p className="text-sm text-slate-500">{emptyText}</p>
                <ActionButton size="sm" tone="brand" icon={<Plus />} onClick={onOpen}>새로 만들기</ActionButton>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {rows.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-slate-700">{r.title}</span>
                          {r.badge && <StatusBadge tone={r.badge.tone}>{r.badge.text}</StatusBadge>}
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-400">/{r.slug} · {fmtDate(r.date)}</div>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-slate-700">{r.metric}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </HomeCard>
  );
}
