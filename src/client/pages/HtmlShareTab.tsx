// src/client/pages/HtmlShareTab.tsx
// HTML 공유: 대시보드 목록(요약 카드 + 올리기 + 표 + 드로어). 구성은 PagesTab 과 같다.
// 서버: /api/html-shares (docs/html-share-plan.md)
import React, { useEffect, useRef, useState } from 'react';
import { Button, Card, CardContent, Input, Tooltip, Chip } from '@heroui/react';
import {
  FileCode2, Upload, Copy, ExternalLink, Trash2, Eye, Cloud, CloudOff,
  QrCode, BarChart3, Check, TrendingUp, History, RotateCcw, FileUp,
  Terminal, KeyRound, Download, ChevronDown,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { fmtDate, SummaryCard, StatsBarChart, QrDrawer } from './PagesTab';

interface ShareItem {
  id: number;
  title: string;
  token: string;
  current_version: number;
  is_public: number;
  blocked: number;
  blocked_reason: string | null;
  created_at: string;
  updated_at: string;
  url_id: number;
  slug: string;
  base_slug: string;
  custom_slug: string | null;
  click_count: number;
  size: number | null;
  file_name: string | null;
  version_count: number;
}

interface VersionItem { version: number; size: number; file_name: string | null; created_at: string }

interface Props {
  getHeaders: () => Record<string, string>;
  setSuccessMsg: (m: string) => void;
  setError: (m: string) => void;
}

function publicSlug(s: ShareItem): string {
  return s.custom_slug || s.base_slug || s.slug;
}
function openUrlOf(s: ShareItem): string {
  return `${window.location.protocol}//${window.location.host}/${publicSlug(s)}`;
}
function fmtSize(n?: number | null): string {
  if (!n) return '-';
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}
async function readTitle(file: File): Promise<string> {
  try {
    const head = await file.slice(0, 8192).text();
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
    return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  } catch { return ''; }
}

export default function HtmlShareTab({ getHeaders, setSuccessMsg, setError }: Props) {
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [loading, setLoading] = useState(true);

  // 올리기
  const [file, setFile] = useState<File | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 새 판 올리기 (표의 버튼 → 숨은 input)
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replaceTarget, setReplaceTarget] = useState<ShareItem | null>(null);
  const [replacingId, setReplacingId] = useState<number | null>(null);

  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [qrTarget, setQrTarget] = useState<ShareItem | null>(null);
  const [drawer, setDrawer] = useState<ShareItem | null>(null);
  const [confirmDel, setConfirmDel] = useState<ShareItem | null>(null);
  const [confirmUnpub, setConfirmUnpub] = useState<ShareItem | null>(null);
  const [busy, setBusy] = useState(false);

  // multipart 는 브라우저가 Content-Type(boundary) 을 정하게 둔다
  const formHeaders = () => {
    const h = { ...getHeaders() };
    delete h['Content-Type'];
    return h;
  };

  const fetchShares = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/html-shares', { headers: getHeaders() });
      const data = await res.json();
      if (data.success) {
        setShares(data.shares);
        setDrawer((prev) => (prev ? data.shares.find((s: ShareItem) => s.id === prev.id) ?? null : prev));
      } else setError(data.error || '목록을 불러오지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchShares(); }, []);

  const checkFile = (f: File): string | null => {
    if (!/\.html?$/i.test(f.name)) return '.html 파일을 올려 주세요.';
    if (f.size === 0) return '빈 파일입니다.';
    // 크기 한도는 등급마다 달라 서버가 확인한다(Lv.3 2MB, Lv.4 5MB)
    return null;
  };

  const pickFile = async (f: File | undefined | null) => {
    if (!f) return;
    const err = checkFile(f);
    if (err) { setError(err); return; }
    setFile(f);
    if (!newTitle.trim()) setNewTitle(await readTitle(f));
  };

  const upload = async () => {
    if (!file) { setError('올릴 HTML 파일을 골라 주세요.'); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (newTitle.trim()) fd.append('title', newTitle.trim());
      if (newSlug.trim()) fd.append('custom_slug', newSlug.trim());
      fd.append('publish', publishNow ? '1' : '0');
      const res = await fetch('/api/html-shares', { method: 'POST', headers: formHeaders(), body: fd });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(publishNow
          ? `올렸습니다. dgedu.link/${data.slug} 로 공개됩니다.`
          : '올렸습니다. 미리 보고 게시하면 공개됩니다.');
        setFile(null); setNewTitle(''); setNewSlug('');
        if (fileInputRef.current) fileInputRef.current.value = '';
        fetchShares();
      } else setError(data.error || '올리지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setUploading(false); }
  };

  const startReplace = (s: ShareItem) => {
    setReplaceTarget(s);
    replaceInputRef.current?.click();
  };

  const replaceFile = async (f: File | undefined) => {
    const target = replaceTarget;
    if (replaceInputRef.current) replaceInputRef.current.value = '';
    if (!f || !target) return;
    const err = checkFile(f);
    if (err) { setError(err); return; }
    setReplacingId(target.id);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const res = await fetch(`/api/html-shares/${target.id}/file`, { method: 'PUT', headers: formHeaders(), body: fd });
      const data = await res.json();
      if (data.success) { setSuccessMsg(`'${target.title}' 를 새 파일(${data.version}번째 판)로 바꿨습니다. 주소는 그대로입니다.`); fetchShares(); }
      else setError(data.error || '바꾸지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setReplacingId(null); setReplaceTarget(null); }
  };

  const patch = async (s: ShareItem, body: Record<string, unknown>, okMsg: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/html-shares/${s.id}`, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) { setSuccessMsg(okMsg); fetchShares(); return true; }
      setError(data.error || '바꾸지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    return false;
  };

  const publish = (s: ShareItem) => patch(s, { is_public: true }, `게시했습니다. dgedu.link/${publicSlug(s)} 로 공개됩니다.`);
  const unpublish = async (s: ShareItem) => {
    setBusy(true);
    await patch(s, { is_public: false }, '게시를 해제했습니다. 파일과 주소는 그대로 있습니다.');
    setBusy(false); setConfirmUnpub(null);
  };

  const remove = async (s: ShareItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/html-shares/${s.id}`, { method: 'DELETE', headers: getHeaders() });
      const data = await res.json();
      if (data.success) { setSuccessMsg('삭제했습니다.'); setDrawer(null); fetchShares(); }
      else setError(data.error || '삭제하지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
    finally { setBusy(false); setConfirmDel(null); }
  };

  const openPreview = async (s: ShareItem, version?: number) => {
    // 팝업 차단을 피하려고 클릭 시점에 창부터 연다
    const w = window.open('about:blank', '_blank');
    try {
      const res = await fetch(`/api/html-shares/${s.id}/preview${version ? `?v=${version}` : ''}`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success && w) w.location.href = data.url;
      else { w?.close(); setError(data.error || '미리보기를 열지 못했습니다.'); }
    } catch (e: any) { w?.close(); setError('네트워크 오류: ' + e.message); }
  };

  const copyLink = (s: ShareItem) => {
    const url = openUrlOf(s);
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(s.id);
      setSuccessMsg('주소를 복사했습니다: ' + url);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const totalClicks = shares.reduce((sum, s) => sum + (s.click_count || 0), 0);
  const publishedCount = shares.filter((s) => s.is_public === 1 && s.blocked === 0).length;

  return (
    <div className="space-y-4">
      {/* 요약 카드 */}
      <div className="grid grid-cols-3 gap-4">
        <SummaryCard icon={<FileCode2 className="w-5 h-5" />} tone="blue" value={`${shares.length}개`} label="올린 파일" />
        <SummaryCard icon={<BarChart3 className="w-5 h-5" />} tone="emerald" value={`${totalClicks}회`} label="누적 접속 수" />
        <SummaryCard icon={<Cloud className="w-5 h-5" />} tone="purple" value={`${publishedCount}개`} label="게시 중" />
      </div>

      {/* 올리기 */}
      <Card className="bg-white border border-slate-100 rounded-xl shadow-sm">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileUp className="w-4 h-4 text-blue-500" />
            <span className="font-bold text-slate-800 text-sm">HTML 파일 올리기</span>
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
            className={`mb-3 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${dragOver ? 'border-blue-400 bg-blue-50/60' : file ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'}`}
          >
            <Upload className={`w-6 h-6 ${file ? 'text-emerald-500' : 'text-slate-300'}`} />
            {file ? (
              <p className="text-sm font-semibold text-slate-700">{file.name} <span className="font-normal text-slate-400">({fmtSize(file.size)})</span></p>
            ) : (
              <p className="text-sm text-slate-500">여기에 .html 파일을 끌어 놓거나 눌러서 고르세요</p>
            )}
            <p className="text-[11px] text-slate-400">파일 하나에 2MB까지. 다른 파일(이미지·스크립트)은 파일 안에 넣거나 CDN 주소로 연결해 주세요.</p>
          </div>
          <input ref={fileInputRef} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
            <Input size="sm" placeholder="제목 (비우면 파일의 <title>)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            <Input size="sm" placeholder="원하는 주소 (선택, 비우면 자동)" value={newSlug} onChange={(e) => setNewSlug(e.target.value)}
              startContent={<span className="text-xs text-slate-400">/</span>} />
            <Button size="sm" color="primary" onClick={upload} isLoading={uploading} isDisabled={!file}
              startContent={!uploading ? <Upload className="w-4 h-4" /> : undefined}>올리기</Button>
          </div>
          <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 select-none">
            <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} className="w-3.5 h-3.5 rounded" />
            올리면 바로 게시 (끄면 미리 보고 나중에 게시)
          </label>
          <p className="text-[11px] text-slate-400 mt-1">
            게시하면 <strong>dgedu.link/주소</strong>로 공개됩니다. 파일은 에듀링크와 분리된 곳(u.dgedu.link)에서 실행되어 로그인 정보에 접근할 수 없습니다.
          </p>
        </CardContent>
      </Card>

      {/* 올리는 방법 안내: 화면 / 명령(API 키) */}
      <CliGuide />

      {/* 목록 */}
      <Card className="bg-white border border-slate-100 rounded-xl shadow-sm">
        <CardContent className="p-0">
          <div className="px-4 py-3 border-b border-slate-100">
            <h3 className="font-bold text-slate-800 text-sm">올린 파일 목록</h3>
          </div>
          {loading ? (
            <p className="text-sm text-slate-400 text-center py-10">불러오는 중...</p>
          ) : shares.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-10">아직 올린 파일이 없습니다. 위에서 HTML 파일을 올려 보세요.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-bold">
                    <th className="text-left p-3 pl-5 whitespace-nowrap">슬러그</th>
                    <th className="text-left p-3 whitespace-nowrap">제목 / 공개 주소</th>
                    <th className="text-left p-3 whitespace-nowrap">판 · 크기</th>
                    <th className="text-left p-3 whitespace-nowrap">클릭</th>
                    <th className="text-left p-3 whitespace-nowrap">수정일</th>
                    <th className="text-left p-3 whitespace-nowrap">상태</th>
                    <th className="text-right p-3 pr-4 whitespace-nowrap">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {shares.map((s) => {
                    const openUrl = openUrlOf(s);
                    const isCopied = copiedId === s.id;
                    const live = s.is_public === 1 && s.blocked === 0;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3 pl-5 align-middle">
                          <div className="font-mono font-bold text-slate-800 text-[11px]">/{s.base_slug || s.slug}</div>
                          {s.custom_slug && <div className="font-mono text-[10px] text-blue-500 mt-0.5">/{s.custom_slug}</div>}
                        </td>
                        <td className="p-3 align-middle max-w-xs">
                          <div className="font-semibold text-slate-700 truncate max-w-[240px]" title={s.title}>{s.title}</div>
                          <a href={openUrl} target="_blank" rel="noopener noreferrer"
                            className="font-mono text-[10px] text-slate-400 truncate max-w-[240px] mt-0.5 block hover:text-blue-500 hover:underline" title={openUrl}>
                            {openUrl}
                          </a>
                        </td>
                        <td className="p-3 align-middle whitespace-nowrap">
                          <span className="font-bold text-slate-700">{s.current_version}번째</span>
                          <span className="text-slate-400 ml-1">· {fmtSize(s.size)}</span>
                        </td>
                        <td className="p-3 align-middle whitespace-nowrap">
                          <span className="font-extrabold text-slate-800">{s.click_count ?? 0}</span>
                          <span className="text-slate-400 ml-0.5">회</span>
                        </td>
                        <td className="p-3 align-middle whitespace-nowrap text-slate-400">{fmtDate(s.updated_at)}</td>
                        <td className="p-3 align-middle whitespace-nowrap">
                          <StatusChip s={s} />
                        </td>
                        <td className="p-3 pr-4 align-middle">
                          <div className="flex items-center justify-end gap-1">
                            <IconBtn tip={isCopied ? '복사됨' : '주소 복사'} color={isCopied ? 'success' : 'default'} onClick={() => copyLink(s)}>
                              {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            </IconBtn>
                            <IconBtn tip={live ? '새 탭에서 열기' : '미리보기 (다른 사람은 볼 수 없음)'} onClick={() => (live ? window.open(openUrl, '_blank') : openPreview(s))}>
                              {live ? <ExternalLink className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </IconBtn>
                            <IconBtn tip="QR 코드 보기 및 PNG 저장" color="secondary" onClick={() => setQrTarget(s)}>
                              <QrCode className="w-3 h-3" />
                            </IconBtn>
                            <IconBtn tip="접속 통계 및 관리 (주소 바꾸기·판 기록)" color="primary" onClick={() => setDrawer(s)}>
                              <TrendingUp className="w-3 h-3" />
                            </IconBtn>
                            <IconBtn tip="새 파일로 바꾸기 (주소는 그대로)" onClick={() => startReplace(s)} loading={replacingId === s.id}>
                              <FileUp className="w-3 h-3" />
                            </IconBtn>
                            {s.is_public === 1 ? (
                              <IconBtn tip="게시 해제 (주소로 들어오면 '게시되지 않음' 안내)" color="warning" onClick={() => setConfirmUnpub(s)}>
                                <CloudOff className="w-3 h-3" />
                              </IconBtn>
                            ) : (
                              <IconBtn tip="게시 (dgedu.link 주소로 공개)" color="success" onClick={() => publish(s)} disabled={s.blocked === 1}>
                                <Cloud className="w-3 h-3" />
                              </IconBtn>
                            )}
                            <IconBtn tip="영구 삭제" color="danger" onClick={() => setConfirmDel(s)}>
                              <Trash2 className="w-3 h-3" />
                            </IconBtn>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <input ref={replaceInputRef} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => replaceFile(e.target.files?.[0])} />

      <QrDrawer site={qrTarget} onClose={() => setQrTarget(null)} />

      <ShareDrawer
        share={drawer}
        onClose={() => setDrawer(null)}
        getHeaders={getHeaders}
        setError={setError}
        setSuccessMsg={setSuccessMsg}
        onChanged={fetchShares}
        onPatch={patch}
        onPreview={openPreview}
        onPublish={publish}
        onUnpublish={(s) => setConfirmUnpub(s)}
        onReplace={startReplace}
        onDelete={(s) => setConfirmDel(s)}
      />

      {confirmUnpub && (
        <ConfirmModal
          title={`'${confirmUnpub.title}' 게시 해제`}
          body={`주소(/${publicSlug(confirmUnpub)})로 들어오면 '게시되지 않은 파일입니다' 안내가 나옵니다. 파일과 주소는 그대로 두므로 다시 게시하면 바로 공개됩니다.`}
          okLabel="게시 해제" okColor="warning" icon={<CloudOff className="w-4 h-4" />}
          busy={busy} onCancel={() => setConfirmUnpub(null)} onOk={() => unpublish(confirmUnpub)}
        />
      )}
      {confirmDel && (
        <ConfirmModal
          title={`'${confirmDel.title}' 삭제`}
          body={`올린 파일과 지난 판이 모두 지워지고 주소(/${publicSlug(confirmDel)})는 회수됩니다. 되돌릴 수 없습니다.`}
          okLabel="삭제" okColor="danger" icon={<Trash2 className="w-4 h-4" />}
          busy={busy} onCancel={() => setConfirmDel(null)} onOk={() => remove(confirmDel)}
        />
      )}
    </div>
  );
}

function StatusChip({ s }: { s: ShareItem }) {
  if (s.blocked === 1) return <Chip size="sm" color="danger" variant="flat" className="px-1.5 h-4 text-[9px] font-bold">공개 중지됨</Chip>;
  return (
    <Chip size="sm" color={s.is_public === 1 ? 'secondary' : 'warning'} variant="flat" className="px-1.5 h-4 text-[9px] font-bold">
      {s.is_public === 1 ? '게시 중' : '미게시'}
    </Chip>
  );
}

function IconBtn({ tip, color = 'default', onClick, children, loading, disabled }: {
  tip: string; color?: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger';
  onClick: () => void; children: React.ReactNode; loading?: boolean; disabled?: boolean;
}) {
  return (
    <Tooltip content={tip} delay={200}>
      <Button size="sm" variant="flat" color={color} isIconOnly onClick={onClick} isLoading={loading} isDisabled={disabled}
        aria-label={tip} className="rounded-lg w-7 h-7 min-w-0 p-0">
        {children}
      </Button>
    </Tooltip>
  );
}

function ConfirmModal({ title, body, okLabel, okColor, icon, busy, onCancel, onOk }: {
  title: string; body: string; okLabel: string; okColor: 'warning' | 'danger'; icon: React.ReactNode;
  busy: boolean; onCancel: () => void; onOk: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/30 flex items-center justify-center p-4" onClick={() => !busy && onCancel()}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-slate-800 mb-2">{title}</h3>
        <p className="text-sm text-slate-500 mb-4">{body}</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="light" onClick={onCancel} isDisabled={busy}>닫기</Button>
          <Button size="sm" color={okColor} isLoading={busy} onClick={onOk} startContent={!busy ? icon : undefined}>{okLabel}</Button>
        </div>
      </div>
    </div>
  );
}

// 접속 통계 + 관리 드로어 (주소 바꾸기·제목·판 기록·게시)
function ShareDrawer({
  share, onClose, getHeaders, setError, setSuccessMsg, onChanged, onPatch, onPreview, onPublish, onUnpublish, onReplace, onDelete,
}: {
  share: ShareItem | null;
  onClose: () => void;
  getHeaders: () => Record<string, string>;
  setError: (m: string) => void;
  setSuccessMsg: (m: string) => void;
  onChanged: () => void;
  onPatch: (s: ShareItem, body: Record<string, unknown>, okMsg: string) => Promise<boolean>;
  onPreview: (s: ShareItem, version?: number) => void;
  onPublish: (s: ShareItem) => void;
  onUnpublish: (s: ShareItem) => void;
  onReplace: (s: ShareItem) => void;
  onDelete: (s: ShareItem) => void;
}) {
  const [stats, setStats] = useState<{ date: string; clicks: number }[] | null>(null);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugState, setSlugState] = useState<'idle' | 'checking' | 'ok' | 'bad'>('idle');
  const [slugMsg, setSlugMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const id = share?.id;
  const ver = share?.current_version;
  useEffect(() => {
    if (!share) return;
    setTitle(share.title);
    setSlug(share.custom_slug || '');
    setSlugState('idle'); setSlugMsg('');
    setStats(null);
    (async () => {
      try {
        const [st, dt] = await Promise.all([
          fetch(`/api/links/${share.url_id}/stats`, { headers: getHeaders() }).then((r) => r.json()),
          fetch(`/api/html-shares/${share.id}`, { headers: getHeaders() }).then((r) => r.json()),
        ]);
        setStats(st.success ? st.daily_clicks : []);
        setVersions(dt.success ? dt.versions : []);
      } catch { setStats([]); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ver]);

  const checkSlug = async () => {
    if (!share || !slug.trim()) return;
    setSlugState('checking'); setSlugMsg('');
    try {
      const res = await fetch(`/api/links/check-slug?slug=${encodeURIComponent(slug.trim())}&exclude_id=${share.url_id}`, { headers: getHeaders() });
      const data = await res.json();
      setSlugState(data.available ? 'ok' : 'bad');
      setSlugMsg(data.available ? '쓸 수 있는 주소입니다.' : (data.message || '쓸 수 없는 주소입니다.'));
    } catch { setSlugState('bad'); setSlugMsg('확인하지 못했습니다.'); }
  };

  const save = async () => {
    if (!share) return;
    const body: Record<string, unknown> = {};
    if (title.trim() !== share.title) body.title = title.trim();
    if ((slug.trim() || null) !== (share.custom_slug || null)) body.custom_slug = slug.trim() || null;
    if (!Object.keys(body).length) return;
    setSaving(true);
    await onPatch(share, body, body.custom_slug !== undefined ? '주소를 바꿨습니다. QR 은 기본 주소로 만들어져 그대로 쓸 수 있습니다.' : '제목을 바꿨습니다.');
    setSaving(false);
  };

  const restore = async (v: number) => {
    if (!share) return;
    try {
      const res = await fetch(`/api/html-shares/${share.id}/restore/${v}`, { method: 'POST', headers: getHeaders() });
      const data = await res.json();
      if (data.success) { setSuccessMsg(`${v}번째 판으로 되돌렸습니다.`); onChanged(); }
      else setError(data.error || '되돌리지 못했습니다.');
    } catch (e: any) { setError('네트워크 오류: ' + e.message); }
  };

  const open = !!share;
  const dirty = !!share && (title.trim() !== share.title || (slug.trim() || null) !== (share.custom_slug || null));
  const openUrl = share ? openUrlOf(share) : '';

  return (
    <div className={`fixed inset-0 z-50 overflow-hidden transition-all duration-300 ${open ? 'visible pointer-events-auto' : 'invisible pointer-events-none'}`}>
      <div className={`absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className={`w-screen max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col transition-transform duration-300 transform ${open ? 'translate-x-0' : 'translate-x-full'}`}>
          {share && (
            <div className="h-full flex flex-col">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
                <div className="space-y-0.5 min-w-0">
                  <h3 className="font-bold text-base text-slate-800 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    접속 통계 및 관리
                  </h3>
                  <p className="text-[10px] text-blue-600 font-bold font-mono truncate">
                    dgedu.link/{share.base_slug || share.slug}
                    {share.custom_slug && <span className="text-slate-400 font-normal"> · /{share.custom_slug}</span>}
                  </p>
                </div>
                <Button size="sm" variant="light" isIconOnly onClick={onClose} aria-label="패널 닫기"
                  className="rounded-lg w-7 h-7 min-w-0 p-0 text-slate-400 flex-shrink-0 ml-2">✕</Button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {share.blocked === 1 && (
                  <div className="rounded-xl bg-rose-50 border border-rose-100 p-3 text-xs text-rose-700">
                    관리자가 이 파일의 공개를 중지했습니다.{share.blocked_reason ? ` (사유: ${share.blocked_reason})` : ''}
                  </div>
                )}

                {/* 기본 정보 + 제목·주소 바꾸기 */}
                <div className="bg-slate-50 rounded-xl p-4 space-y-3 text-xs">
                  <div className="space-y-1">
                    <span className="text-slate-400 font-bold">제목</span>
                    <Input size="sm" value={title} onChange={(e) => setTitle(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-400 font-bold">원하는 주소</span>
                    <div className="flex gap-2">
                      <Input size="sm" value={slug} placeholder={`비우면 /${share.base_slug}`} className="flex-1 font-mono"
                        onChange={(e) => { setSlug(e.target.value); setSlugState('idle'); setSlugMsg(''); }}
                        startContent={<span className="text-slate-400 text-xs">/</span>}
                        color={slugState === 'ok' ? 'success' : slugState === 'bad' ? 'danger' : 'default'} />
                      <Button size="sm" variant="flat" onClick={checkSlug} isDisabled={!slug.trim() || slug.trim() === share.custom_slug} isLoading={slugState === 'checking'}>중복 확인</Button>
                    </div>
                    {slugMsg && <p className={`text-[10px] font-semibold ${slugState === 'ok' ? 'text-emerald-600' : 'text-red-500'}`}>{slugMsg}</p>}
                    <p className="text-[10px] text-slate-400">기본 주소(/{share.base_slug})는 그대로 남아 두 주소 모두로 들어올 수 있습니다.</p>
                  </div>
                  <Button size="sm" color="primary" className="w-full" isDisabled={!dirty || slugState === 'bad'} isLoading={saving} onClick={save}>저장</Button>
                  <div className="flex items-start justify-between gap-3 pt-2 border-t border-slate-100">
                    <span className="text-slate-400 font-bold flex-shrink-0">공개 주소</span>
                    <a href={openUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 font-mono text-[10px] text-right break-all hover:underline max-w-[240px]">{openUrl}</a>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400 font-bold">처음 올린 날</span>
                    <span className="text-slate-600 font-semibold">{fmtDate(share.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                    <span className="text-slate-500 font-bold flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5 text-blue-500" />누적 클릭</span>
                    <span className="text-slate-800 font-extrabold text-lg">{share.click_count ?? 0}<span className="text-xs font-normal text-slate-400 ml-1">회</span></span>
                  </div>
                </div>

                {/* 접속 그래프 */}
                <div className="space-y-3">
                  <h4 className="font-bold text-sm text-slate-800">최근 30일 일별 접속 현황</h4>
                  {stats === null ? (
                    <div className="flex items-center justify-center py-14">
                      <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : <StatsBarChart dailyClicks={stats} />}
                </div>

                {/* 판 기록 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-slate-800 flex items-center gap-1.5"><History className="w-4 h-4 text-slate-400" />판 기록</h4>
                    <Button size="sm" variant="flat" startContent={<FileUp className="w-3.5 h-3.5" />} onClick={() => onReplace(share)}>새 파일로 바꾸기</Button>
                  </div>
                  <p className="text-[10px] text-slate-400">최근 5개 판을 보관합니다. 되돌리면 그 판이 바로 공개 주소에 나옵니다.</p>
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                    {versions.map((v) => {
                      const current = v.version === share.current_version;
                      return (
                        <li key={v.version} className="flex items-center gap-2 px-3 py-2 text-xs">
                          <span className={`font-bold ${current ? 'text-blue-600' : 'text-slate-600'}`}>{v.version}번째</span>
                          {current && <Chip size="sm" color="primary" variant="flat" className="h-4 px-1 text-[9px] font-bold">지금 공개</Chip>}
                          <span className="text-slate-400 truncate min-w-0 flex-1" title={v.file_name || ''}>{fmtDate(v.created_at)} · {fmtSize(v.size)}</span>
                          <Tooltip content="미리보기 (다른 사람은 볼 수 없음)" delay={200}>
                            <Button size="sm" variant="light" isIconOnly aria-label="미리보기" className="w-6 h-6 min-w-0" onClick={() => onPreview(share, v.version)}><Eye className="w-3 h-3" /></Button>
                          </Tooltip>
                          {!current && (
                            <Tooltip content="이 판으로 되돌리기" delay={200}>
                              <Button size="sm" variant="light" isIconOnly aria-label="이 판으로 되돌리기" className="w-6 h-6 min-w-0" onClick={() => restore(v.version)}><RotateCcw className="w-3 h-3" /></Button>
                            </Tooltip>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 게시·삭제 */}
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h4 className="font-bold text-xs text-slate-400 mb-2 uppercase tracking-wider">게시</h4>
                  {share.is_public === 1 ? (
                    <Button className="w-full" variant="flat" color="warning" startContent={<CloudOff className="w-4 h-4" />} onClick={() => onUnpublish(share)}>게시 해제</Button>
                  ) : (
                    <Button className="w-full" variant="flat" color="success" startContent={<Cloud className="w-4 h-4" />} onClick={() => onPublish(share)} isDisabled={share.blocked === 1}>게시</Button>
                  )}
                  <Button className="w-full" variant="flat" startContent={<Eye className="w-4 h-4" />} onClick={() => onPreview(share)}>미리보기 (다른 사람은 볼 수 없음)</Button>
                  <Button className="w-full" variant="light" color="danger" startContent={<Trash2 className="w-4 h-4" />} onClick={() => onDelete(share)}>삭제</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 내 컴퓨터에서 명령으로 올리기 안내 (docs/html-publish-cli-plan.md)
const CLI_SAMPLE = `# 1) .env  (키를 적는 파일, git 에 올리지 마세요)
EDULINK_API_KEY=edulink_발급받은_키

# 2) edulink.json  (올릴 파일과 주소)
{ "file": "dist/app.html", "slug": "my-app" }

# 3) 올리기
node edulink-publish.mjs`;

function CliGuide() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const step = 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white';
  return (
    <Card className="bg-white border border-slate-100 rounded-xl shadow-sm">
      <CardContent className="p-0">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="flex w-full items-center gap-2 px-4 py-3 text-left">
          <Terminal className="w-4 h-4 text-emerald-500" />
          <span className="font-bold text-slate-800 text-sm">파일을 올리는 두 가지 방법</span>
          <span className="text-[11px] text-slate-400">화면에서 올리기 · 내 컴퓨터에서 명령으로 올리기(API 키 필요)</span>
          <ChevronDown className={`ml-auto w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className="border-t border-slate-100 px-4 py-4 space-y-4 text-xs leading-relaxed text-slate-600">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="font-bold text-slate-700 mb-1">1. 화면에서 올리기</p>
                <p>위 'HTML 파일 올리기'에 파일을 끌어 놓습니다. 이미 올린 파일을 고칠 때는 목록의 '새 파일로 바꾸기'를 누르면 같은 주소에 새 판으로 바뀝니다.</p>
              </div>
              <div className="rounded-xl bg-emerald-50/60 p-3">
                <p className="font-bold text-slate-700 mb-1">2. 내 컴퓨터에서 명령으로 올리기</p>
                <p>앱을 직접 만들고 자주 고치는 분께 맞습니다. 프로젝트 폴더에서 명령 한 줄로 새 판을 올리므로 화면에 들어올 필요가 없습니다. 주소와 QR은 그대로입니다.</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="font-bold text-slate-700">명령으로 올리는 순서</p>
              <div className="flex gap-2">
                <span className={step}>1</span>
                <div className="flex-1">
                  <p><strong>개발자 도구</strong>에서 쓸 곳을 <strong>'CLI용'</strong>으로 골라 키를 발급합니다. 키는 발급할 때 한 번 보이니 바로 복사해 두세요. Claude Code에서 쓰는 방법도 개발자 도구에 있습니다.</p>
                  <Button size="sm" variant="flat" className="mt-1.5 h-7 text-[11px] bg-slate-100 text-slate-700 font-semibold" startContent={<KeyRound className="w-3 h-3" />}
                    onClick={() => navigate('/dashboard/apikeys')}>개발자 도구 열기</Button>
                </div>
              </div>
              <div className="flex gap-2">
                <span className={step}>2</span>
                <div className="flex-1">
                  <p>올리기 스크립트를 받아 프로젝트 폴더에 넣습니다. 컴퓨터에 <strong>Node.js 18 이상</strong>이 있어야 합니다.</p>
                  <Button as="a" href="/tools/edulink-publish.mjs" download size="sm" variant="flat" className="mt-1.5 h-7 text-[11px] bg-slate-100 text-slate-700 font-semibold"
                    startContent={<Download className="w-3 h-3" />}>edulink-publish.mjs 받기</Button>
                </div>
              </div>
              <div className="flex gap-2">
                <span className={step}>3</span>
                <p className="flex-1">프로젝트 폴더에 <span className="font-mono">.env</span>(키)와 <span className="font-mono">edulink.json</span>(올릴 파일·주소)을 만들고 명령을 실행합니다. 주소가 이미 있으면 새 판으로 바꾸고, 없으면 새로 만듭니다. 주소를 비워 두면 받은 주소를 <span className="font-mono">edulink.json</span>에 적어 둡니다.</p>
              </div>
              <pre className="bg-slate-900 p-3 rounded-xl font-mono text-[11px] text-emerald-300 overflow-x-auto">{CLI_SAMPLE}</pre>
              <p className="text-[11px] text-slate-500">
                더 쓸 수 있는 옵션: <span className="font-mono">--file</span> 파일 · <span className="font-mono">--slug</span> 주소 · <span className="font-mono">--title</span> 제목 ·
                <span className="font-mono"> --draft</span> 게시하지 않고 새로 만들기 · <span className="font-mono">--dry-run</span> 올리지 않고 확인하기
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-1 text-[11px] text-amber-900">
              <p className="font-bold">키를 다룰 때 주의할 점</p>
              <p>· 키는 비밀번호와 같습니다. <span className="font-mono">.env</span> 파일은 git·메신저·공유 폴더에 올리지 마세요(<span className="font-mono">.gitignore</span>에 <span className="font-mono">.env</span> 추가).</p>
              <p>· 'CLI용' 키로는 HTML 공유뿐 아니라 단축주소·설문·페이지도 다룰 수 있습니다. 키가 새어 나갔다면 개발자 도구에서 바로 지우고 새로 발급하세요.</p>
              <p>· 명령으로 올려도 화면에서 올릴 때와 같은 한도(고급사용자는 파일 하나 2MB, 하루 20번)가 함께 계산됩니다.</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
