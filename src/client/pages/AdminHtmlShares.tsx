// src/client/pages/AdminHtmlShares.tsx
// 최고관리자: 모든 HTML 공유 목록 · 신고 내역 · 공개 중지/해제 (docs/html-share-plan.md 4단계)
import React, { useEffect, useState } from 'react';
import { Button, Card, CardContent, Chip, Input } from '@heroui/react';
import { ExternalLink, Flag, Ban, CheckCircle2, RefreshCw } from 'lucide-react';
import { fmtDate } from './PagesTab';

interface AdminShare {
  id: number; title: string; is_public: number; blocked: number; blocked_reason: string | null;
  report_count: number; updated_at: string; slug: string; base_slug: string; custom_slug: string | null;
  click_count: number; owner_name: string | null; owner_email: string | null; size: number | null;
}
interface Report { id: number; reason: string; detail: string | null; created_at: string }

const REASON_LABEL: Record<string, string> = {
  phishing: '로그인·개인정보를 속여서 받으려 함',
  harmful: '학생에게 해로운 내용',
  privacy: '다른 사람의 개인정보가 드러남',
  etc: '그 밖의 문제',
};

interface Props {
  getHeaders: () => Record<string, string>;
  setSuccessMsg: (m: string) => void;
  setError: (m: string) => void;
}

export default function AdminHtmlShares({ getHeaders, setSuccessMsg, setError }: Props) {
  const [items, setItems] = useState<AdminShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/html-shares', { headers: getHeaders() });
      const data = await res.json();
      if (data.success) setItems(data.shares); else setError(data.error || '목록을 불러오지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const toggleOpen = async (s: AdminShare) => {
    if (openId === s.id) { setOpenId(null); return; }
    setOpenId(s.id); setReports([]); setReason(s.blocked_reason || '');
    try {
      const res = await fetch(`/api/admin/html-shares/${s.id}/reports`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success) setReports(data.reports);
    } catch { /* ignore */ }
  };

  const patch = async (s: AdminShare, body: Record<string, unknown>, okMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/html-shares/${s.id}`, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) { setSuccessMsg(okMsg); await load(); if (body.reset_reports) setReports([]); }
      else setError(data.error || '바꾸지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setBusy(false); }
  };

  const reported = items.filter((s) => s.report_count > 0 && s.blocked === 0).length;
  const blocked = items.filter((s) => s.blocked === 1).length;

  return (
    <Card className="bg-white border border-slate-100 rounded-xl shadow-sm">
      <CardContent className="p-0">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
          <h3 className="font-bold text-slate-800 text-sm">HTML 공유 관리</h3>
          <span className="text-[11px] text-slate-400">전체 {items.length}개 · 신고 들어옴 {reported}개 · 공개 중지 {blocked}개</span>
          <Button size="sm" variant="light" isIconOnly aria-label="새로 고침" className="ml-auto w-7 h-7 min-w-0" onClick={load}>
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-10">불러오는 중...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">올라온 HTML 파일이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-bold">
                  <th className="text-left p-3 pl-5">제목 / 주소</th>
                  <th className="text-left p-3">올린 사람</th>
                  <th className="text-left p-3">신고</th>
                  <th className="text-left p-3">클릭</th>
                  <th className="text-left p-3">수정일</th>
                  <th className="text-left p-3">상태</th>
                  <th className="text-right p-3 pr-4">작업</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {items.map((s) => {
                  const slug = s.custom_slug || s.base_slug || s.slug;
                  const url = `${window.location.protocol}//${window.location.host}/${slug}`;
                  return (
                    <React.Fragment key={s.id}>
                      <tr className={`hover:bg-slate-50/60 ${s.report_count > 0 && !s.blocked ? 'bg-amber-50/40' : ''}`}>
                        <td className="p-3 pl-5 max-w-xs">
                          <div className="font-semibold text-slate-700 truncate max-w-[240px]" title={s.title}>{s.title}</div>
                          <div className="font-mono text-[10px] text-slate-400">/{slug}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="text-slate-700 font-semibold">{s.owner_name || '-'}</div>
                          <div className="text-[10px] text-slate-400">{s.owner_email || ''}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          {s.report_count > 0
                            ? <span className="font-extrabold text-amber-600">{s.report_count}건</span>
                            : <span className="text-slate-300">0</span>}
                        </td>
                        <td className="p-3 whitespace-nowrap text-slate-600">{s.click_count ?? 0}</td>
                        <td className="p-3 whitespace-nowrap text-slate-400">{fmtDate(s.updated_at)}</td>
                        <td className="p-3 whitespace-nowrap">
                          {s.blocked === 1
                            ? <Chip size="sm" color="danger" variant="flat" className="h-4 px-1.5 text-[9px] font-bold">공개 중지</Chip>
                            : <Chip size="sm" color={s.is_public ? 'secondary' : 'default'} variant="flat" className="h-4 px-1.5 text-[9px] font-bold">{s.is_public ? '게시 중' : '미게시'}</Chip>}
                        </td>
                        <td className="p-3 pr-4">
                          <div className="flex items-center justify-end gap-1">
                            <Button size="sm" variant="flat" isIconOnly aria-label="새 탭에서 열기" className="w-7 h-7 min-w-0" onClick={() => window.open(url, '_blank')}>
                              <ExternalLink className="w-3 h-3" />
                            </Button>
                            <Button size="sm" variant="flat" color={openId === s.id ? 'primary' : 'default'} className="h-7 text-[11px]" startContent={<Flag className="w-3 h-3" />} onClick={() => toggleOpen(s)}>
                              신고·결정
                            </Button>
                          </div>
                        </td>
                      </tr>
                      {openId === s.id && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={7} className="p-4 pl-5">
                            <div className="grid gap-4 md:grid-cols-2">
                              <div>
                                <h4 className="font-bold text-slate-700 mb-2">신고 내역</h4>
                                {reports.length === 0 ? (
                                  <p className="text-slate-400">신고가 없습니다.</p>
                                ) : (
                                  <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                                    {reports.map((r) => (
                                      <li key={r.id} className="rounded-lg bg-white border border-slate-100 px-3 py-2">
                                        <div className="flex justify-between gap-2">
                                          <span className="font-semibold text-slate-700">{REASON_LABEL[r.reason] || r.reason}</span>
                                          <span className="text-slate-400 whitespace-nowrap">{fmtDate(r.created_at)}</span>
                                        </div>
                                        {r.detail && <p className="text-slate-500 mt-0.5 break-words">{r.detail}</p>}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                              <div className="space-y-2">
                                <h4 className="font-bold text-slate-700">결정</h4>
                                {s.blocked === 1 ? (
                                  <>
                                    <p className="text-slate-500">공개를 중지한 파일입니다. 사유: {s.blocked_reason || '(적지 않음)'}</p>
                                    <Button size="sm" color="success" variant="flat" isLoading={busy} startContent={<CheckCircle2 className="w-3.5 h-3.5" />}
                                      onClick={() => patch(s, { blocked: false, reset_reports: true }, '공개 중지를 풀었습니다.')}>공개 중지 풀기</Button>
                                  </>
                                ) : (
                                  <>
                                    <Input size="sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="공개 중지 사유 (올린 사람에게 보입니다)" />
                                    <div className="flex gap-2">
                                      <Button size="sm" color="danger" isLoading={busy} startContent={<Ban className="w-3.5 h-3.5" />}
                                        onClick={() => patch(s, { blocked: true, reason }, '공개를 중지했습니다. 주소로 들어오면 공개 중지 안내가 나옵니다.')}>공개 중지</Button>
                                      {s.report_count > 0 && (
                                        <Button size="sm" variant="flat" isDisabled={busy}
                                          onClick={() => patch(s, { reset_reports: true }, '문제없음으로 처리하고 신고를 비웠습니다.')}>문제없음 (신고 비우기)</Button>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
