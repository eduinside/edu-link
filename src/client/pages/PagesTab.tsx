// src/client/pages/PagesTab.tsx
// 에듀링크 페이지: 대시보드 목록(요약 카드 + 만들기 + 표 + 우측 패널). 편집은 /dashboard/sites/:id 로.
// 화면 틀은 단축주소·설문·HTML 탭과 같다 (components/dash-ui.tsx, docs/dashboard-unify-plan.md)
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input } from '@heroui/react';
import {
  LayoutTemplate, Plus, Copy, ExternalLink, Trash2, Edit3, Eye, EyeOff,
  QrCode, BarChart3, FileStack, Check, TrendingUp, CloudOff,
} from 'lucide-react';
import {
  fmtDate, SummaryCard, SummaryGrid, SectionCard, EmptyState, DataTable, TD, SlugCell, TitleCell, ActionsCell,
  IconAction, StatusBadge, ActionButton, SideDrawer, SlugLine, InfoBox, InfoRow, InfoLink, DrawerSection,
  ManageSection, Spinner, StatsBarChart, QrDrawer, ConfirmModal,
} from '../components/dash-ui';
import { getJson, peekJson } from '../components/api-cache';

// AdminHtmlShares 등 예전 import 를 위해 남겨 둔다
export { fmtDate };

interface SiteItem {
  id: number;
  title: string;
  is_public: number;
  home_page_id: number | null;
  rev: number;
  published_rev?: number;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
  click_count?: number;
  page_count?: number;
  slug: string;
  base_slug: string;
  custom_slug: string | null;
  url_id?: number;
  is_active?: number;
}

interface Props {
  getHeaders: () => Record<string, string>;
  setSuccessMsg: (m: string) => void;
  setError: (m: string) => void;
}

function publicSlug(s: SiteItem): string {
  return s.custom_slug || s.base_slug || s.slug;
}
function openUrlOf(s: SiteItem): string {
  return `${window.location.protocol}//${window.location.host}/${publicSlug(s)}`;
}

export default function PagesTab({ getHeaders, setSuccessMsg, setError }: Props) {
  const navigate = useNavigate();
  // 홈·이전 방문에서 받아 둔 목록을 먼저 보여 주고 뒤에서 새로 받는다 (components/api-cache)
  const [sites, setSites] = useState<SiteItem[]>(() => peekJson('/api/sites', getHeaders())?.sites ?? []);
  const [loading, setLoading] = useState(() => !peekJson('/api/sites', getHeaders()));
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmDel, setConfirmDel] = useState<SiteItem | null>(null);
  const [confirmUnpub, setConfirmUnpub] = useState<SiteItem | null>(null);
  const [busy, setBusy] = useState(false);

  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [qrTarget, setQrTarget] = useState<SiteItem | null>(null);
  const [drawer, setDrawer] = useState<SiteItem | null>(null);
  const [statsData, setStatsData] = useState<{ date: string; clicks: number }[] | null>(null);

  const fetchSites = async (maxAge = 0) => {
    try {
      const data = await getJson('/api/sites', getHeaders(), { maxAge });
      if (data.success) {
        setSites(data.sites);
        setDrawer((prev) => (prev ? data.sites.find((s: SiteItem) => s.id === prev.id) ?? null : prev));
      } else setError(data.error || '페이지 목록을 불러오지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchSites(3000); }, []);

  const createSite = async () => {
    if (!newTitle.trim()) { setError('페이지 제목을 입력해 주세요.'); return; }
    setCreating(true);
    try {
      const body: any = { title: newTitle.trim() };
      if (newSlug.trim()) body.custom_slug = newSlug.trim();
      const res = await fetch('/api/sites', { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) { setSuccessMsg('페이지를 만들었습니다. 편집기로 이동합니다.'); navigate(`/dashboard/sites/${data.id}`); }
      else setError(data.error || '만들지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setCreating(false); }
  };

  const deleteSite = async (s: SiteItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sites/${s.id}`, { method: 'DELETE', headers: getHeaders() });
      const data = await res.json();
      if (data.success) { setSuccessMsg('삭제했습니다.'); setDrawer(null); fetchSites(); }
      else setError(data.error || '삭제하지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setBusy(false); setConfirmDel(null); }
  };

  const unpublishSite = async (s: SiteItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sites/${s.id}/unpublish`, { method: 'POST', headers: getHeaders() });
      const data = await res.json();
      if (data.success) { setSuccessMsg('게시를 취소했습니다. 편집한 내용은 그대로 있습니다.'); fetchSites(); }
      else setError(data.error || '게시를 취소하지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setBusy(false); setConfirmUnpub(null); }
  };

  const togglePublic = async (s: SiteItem) => {
    try {
      const res = await fetch(`/api/sites/${s.id}`, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify({ is_public: s.is_public ? 0 : 1 }) });
      const data = await res.json();
      if (data.success) { setSuccessMsg(s.is_public ? '비공개로 바꿨습니다.' : '공개로 바꿨습니다.'); fetchSites(); }
      else setError(data.error || '바꾸지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
  };

  const openDrawer = async (site: SiteItem) => {
    setDrawer(site);
    setStatsData(null);
    if (!site.url_id) { setStatsData([]); return; }
    try {
      const data = await getJson(`/api/links/${site.url_id}/stats`, getHeaders(), { maxAge: 60_000 });
      setStatsData(data.success ? data.daily_clicks : []);
    } catch { setStatsData([]); }
  };

  const copyLink = (s: SiteItem) => {
    const url = openUrlOf(s);
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(s.id);
      setSuccessMsg('주소를 복사했습니다: ' + url);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const totalClicks = sites.reduce((sum, s) => sum + (s.click_count || 0), 0);
  const publishedCount = sites.filter((s) => (s.published_rev ?? 0) > 0).length;

  return (
    <div className="space-y-6">
      <SummaryGrid>
        <SummaryCard icon={<FileStack />} tone="blue" value={`${sites.length}개`} label="만든 페이지" />
        <SummaryCard icon={<BarChart3 />} tone="emerald" value={`${totalClicks}회`} label="누적 접속 수" />
        <SummaryCard icon={<LayoutTemplate />} tone="purple" value={`${publishedCount}개`} label="게시 중" />
      </SummaryGrid>

      <SectionCard icon={<Plus />} title="새 페이지 만들기"
        hint={<>편집기에서 꾸민 뒤 '게시'하면 <strong>dgedu.link/주소</strong>로 공개됩니다.</>}>
        <form onSubmit={(e) => { e.preventDefault(); createSite(); }} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input placeholder="페이지 제목 (예: 3학년 2반)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          <Input placeholder="원하는 주소 (선택, 비우면 자동)" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} className="font-mono" />
          <ActionButton type="submit" tone="primary" icon={<Plus />} loading={creating}>만들기</ActionButton>
        </form>
      </SectionCard>

      <SectionCard icon={<LayoutTemplate />} title="페이지 목록" count={sites.length} bodyClassName="">
        {loading || sites.length === 0 ? (
          <EmptyState loading={loading} icon={<LayoutTemplate />} text="아직 만든 페이지가 없습니다. 위에서 새로 만들어 보세요." />
        ) : (
          <DataTable head={['슬러그', '제목 / 공개 주소', '클릭', '만든 날', '상태', '작업']}>
            {sites.map((s) => {
              const openUrl = openUrlOf(s);
              const isCopied = copiedId === s.id;
              const published = (s.published_rev ?? 0) > 0;
              return (
                <tr key={s.id} className="transition-colors hover:bg-slate-50/60">
                  <td className={TD}><SlugCell base={s.base_slug || s.slug} custom={s.custom_slug} /></td>
                  <td className={TD}><TitleCell title={s.title} url={openUrl} /></td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <span className="font-extrabold text-slate-800">{s.click_count ?? 0}</span><span className="ml-0.5 text-slate-400">회</span>
                  </td>
                  <td className={`${TD} whitespace-nowrap text-slate-500`}>
                    {fmtDate(s.created_at)}
                    <div className="mt-0.5 text-[11px] text-slate-400">하위 페이지 {s.page_count ?? 0}개</div>
                  </td>
                  <td className={TD}>
                    <div className="flex flex-col gap-1">
                      {!published
                        ? <StatusBadge tone="warning" tip="편집기에서 게시하면 공개됩니다">미게시</StatusBadge>
                        : s.is_public === 1
                          ? <StatusBadge tone="success">게시 중</StatusBadge>
                          : <StatusBadge tone="default" tip="주소를 아는 사람만 들어올 수 있습니다">비공개</StatusBadge>}
                      {s.is_active === 0 && <StatusBadge tone="danger" tip="주소로 들어와도 열리지 않습니다">비활성</StatusBadge>}
                    </div>
                  </td>
                  <td className={TD}>
                    <ActionsCell>
                      <IconAction tip={isCopied ? '복사했습니다' : '주소 복사'} tone={isCopied ? 'success' : 'default'} onClick={() => copyLink(s)}>
                        {isCopied ? <Check /> : <Copy />}
                      </IconAction>
                      <IconAction tip="새 탭에서 열기" onClick={() => window.open(openUrl, '_blank')}><ExternalLink /></IconAction>
                      <IconAction tip="QR 코드 보기·PNG 저장" tone="violet" onClick={() => setQrTarget(s)}><QrCode /></IconAction>
                      <IconAction tip="접속 통계·관리" tone="brand" onClick={() => openDrawer(s)}><TrendingUp /></IconAction>
                      <IconAction tip="편집기 열기" onClick={() => navigate(`/dashboard/sites/${s.id}`)}><Edit3 /></IconAction>
                      {published && (
                        <IconAction tip="게시 취소 (주소로 들어오면 '게시되지 않음' 안내)" tone="warning" onClick={() => setConfirmUnpub(s)}><CloudOff /></IconAction>
                      )}
                      <IconAction tip="삭제 (되돌릴 수 없음)" tone="danger" onClick={() => setConfirmDel(s)}><Trash2 /></IconAction>
                    </ActionsCell>
                  </td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </SectionCard>

      <QrDrawer
        target={qrTarget && { ...qrTarget, countLabel: '누적 클릭', count: qrTarget.click_count ?? 0 }}
        onClose={() => setQrTarget(null)}
      />

      {/* 접속 통계·관리 패널 */}
      <SideDrawer
        open={!!drawer}
        onClose={() => setDrawer(null)}
        icon={<TrendingUp />}
        title="접속 통계 및 관리"
        subtitle={drawer && <SlugLine base={drawer.base_slug || drawer.slug} custom={drawer.custom_slug} />}
      >
        {drawer && (() => {
          const published = (drawer.published_rev ?? 0) > 0;
          return (
            <>
              <InfoBox>
                <InfoRow label="제목">{drawer.title || <span className="font-normal italic text-slate-400">없음</span>}</InfoRow>
                <InfoRow label="공개 주소"><InfoLink href={openUrlOf(drawer)} /></InfoRow>
                <InfoRow label="만든 날">{fmtDate(drawer.created_at)}</InfoRow>
                <InfoRow label="하위 페이지">{drawer.page_count ?? 0}개</InfoRow>
                <InfoRow label="상태">{!published ? '미게시' : drawer.is_public === 1 ? '게시 중' : '비공개'}</InfoRow>
                <InfoRow label={<><BarChart3 className="size-3.5 text-brand-500" />누적 클릭</>} big divider>
                  {drawer.click_count ?? 0}<span className="ml-1 text-xs font-normal text-slate-400">회</span>
                </InfoRow>
              </InfoBox>

              <DrawerSection title="최근 30일 일별 접속">
                {statsData === null ? <Spinner /> : <StatsBarChart dailyClicks={statsData} />}
              </DrawerSection>

              <ManageSection>
                <ActionButton full tone="brand" icon={<Edit3 />} onClick={() => navigate(`/dashboard/sites/${drawer.id}`)}>편집기 열기</ActionButton>
                <ActionButton full tone="soft" icon={drawer.is_public ? <EyeOff /> : <Eye />} disabled={!published} onClick={() => togglePublic(drawer)}>
                  {!published ? '게시하지 않아 공개 여부를 바꿀 수 없습니다' : drawer.is_public ? '비공개로 바꾸기' : '공개로 바꾸기'}
                </ActionButton>
                {published && <ActionButton full tone="warning" icon={<CloudOff />} onClick={() => setConfirmUnpub(drawer)}>게시 취소</ActionButton>}
                <ActionButton full tone="danger" icon={<Trash2 />} onClick={() => setConfirmDel(drawer)}>삭제</ActionButton>
              </ManageSection>
            </>
          );
        })()}
      </SideDrawer>

      {confirmUnpub && (
        <ConfirmModal
          title={`'${confirmUnpub.title}' 게시 취소`}
          body={`주소(/${publicSlug(confirmUnpub)})로 들어오면 '아직 게시되지 않았습니다' 안내가 나옵니다. 편집한 내용과 주소는 그대로 두므로 편집기에서 다시 게시하면 바로 공개됩니다.`}
          okLabel="게시 취소" okTone="warning" icon={<CloudOff />}
          busy={busy} onCancel={() => setConfirmUnpub(null)} onOk={() => unpublishSite(confirmUnpub)}
        />
      )}
      {confirmDel && (
        <ConfirmModal
          title={`'${confirmDel.title}' 삭제`}
          body={`모든 페이지·콘텐츠가 함께 지워지고 주소(/${publicSlug(confirmDel)})는 회수됩니다. 되돌릴 수 없습니다.`}
          okLabel="삭제" okTone="danger" icon={<Trash2 />}
          busy={busy} onCancel={() => setConfirmDel(null)} onOk={() => deleteSite(confirmDel)}
        />
      )}
    </div>
  );
}
