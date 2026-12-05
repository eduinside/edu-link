// src/client/pages/SurveyTab.tsx
import React, { useEffect, useRef, useState } from 'react';
// 화면 틀은 단축주소·페이지·HTML 탭과 같다 (components/dash-ui.tsx, docs/dashboard-unify-plan.md)
import { Input } from '@heroui/react';
import {
  FileText, Plus, Copy, ExternalLink, Trash2, Edit3, Check, BarChart3, TrendingUp,
  Download, QrCode, ArrowUp, ArrowDown, ChevronDown, ChevronUp, Settings, Mail
} from 'lucide-react';
import {
  Tooltip, fmtDate, SummaryCard, SummaryGrid, SectionCard, EmptyState, DataTable, TD, SlugCell, TitleCell, ActionsCell,
  IconAction, StatusBadge, ActionButton, SideDrawer, SlugLine, InfoBox, InfoRow, InfoLink, ManageSection,
  QrDrawer, ConfirmModal,
} from '../components/dash-ui';
import { getJson, peekJson } from '../components/api-cache';

type QuestionType = 'short' | 'long' | 'single' | 'multi' | 'rating' | 'phone' | 'email' | 'address' | 'media';
type SurveyTheme = 'indigo' | 'emerald' | 'rose' | 'amber' | 'sky' | 'slate';

interface Question {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  options?: string[];
  scale?: number;
  description?: string;
  media_url?: string;
}

interface SurveyConfig {
  title: string;
  intro: string;
  outro: string;
  questions: Question[];
  theme?: SurveyTheme;
  one_response_per_browser?: boolean;
  inactive_message?: string;
  notify_email?: boolean;
}

const THEMES: Record<SurveyTheme, { label: string; color: string; bg: string; text: string }> = {
  indigo:  { label: '인디고',   color: '#4f46e5', bg: 'from-slate-100 to-indigo-100',  text: 'text-indigo-700'  },
  emerald: { label: '에메랄드', color: '#059669', bg: 'from-emerald-50 to-teal-100',   text: 'text-emerald-700' },
  rose:    { label: '로즈',     color: '#e11d48', bg: 'from-rose-50 to-pink-100',       text: 'text-rose-700'    },
  amber:   { label: '앰버',     color: '#d97706', bg: 'from-amber-50 to-yellow-100',    text: 'text-amber-700'   },
  sky:     { label: '스카이',   color: '#0284c7', bg: 'from-sky-50 to-blue-100',        text: 'text-sky-700'     },
  slate:   { label: '회색',     color: '#475569', bg: 'from-slate-50 to-slate-200',     text: 'text-slate-700'   },
};

interface SurveyItem {
  id: number;
  slug: string;
  base_slug: string;
  custom_slug: string | null;
  title: string;
  survey_config: string;
  response_limit: number | null;
  response_count: number;
  is_active: number;
  expires_at: string | null;
  password: string | null;
  created_at: string;
}

interface Props {
  getHeaders: () => Record<string, string>;
  setSuccessMsg: (m: string) => void;
  setError: (m: string) => void;
  userEmail?: string;
}

const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  short: '단답',
  long: '서술',
  single: '선택(단일)',
  multi: '다중선택',
  rating: '만족도',
  phone: '휴대전화',
  email: '이메일',
  address: '주소(한국)',
  media: '미디어',
};

const QUESTION_TYPE_TOOLTIP: Record<QuestionType, string> = {
  short: '한 줄 단답 입력 (이름, 키워드 등)',
  long: '여러 줄 서술형 입력 (의견, 후기 등)',
  single: '여러 선택지 중 하나만 선택 (라디오)',
  multi: '여러 선택지 중 여러 개 선택 가능 (체크박스)',
  rating: '1~N 점수 척도 (만족도/평점)',
  phone: '휴대전화 번호 - 자동 하이픈 입력',
  email: '이메일 주소 - 형식 검증',
  address: '카카오 우편번호 검색 - 도로명/지번 + 상세주소',
  media: 'YouTube·이미지·동영상 URL을 설문에 삽입 (응답 불필요)',
};

const DEFAULT_CONFIG: SurveyConfig = {
  title: '',
  intro: '아래 설문에 응답해 주세요.',
  outro: '응답해 주셔서 감사합니다.',
  questions: [],
};

function genQid() {
  return 'q_' + Math.random().toString(36).slice(2, 9);
}

function publicSlug(s: SurveyItem): string {
  return s.custom_slug || s.base_slug || s.slug;
}
function openUrlOf(s: SurveyItem): string {
  return `${window.location.protocol}//${window.location.host}/${publicSlug(s)}`;
}
function themeOf(s: SurveyItem): SurveyTheme {
  try { return (JSON.parse(s.survey_config || '{}').theme as SurveyTheme) || 'indigo'; }
  catch { return 'indigo'; }
}

function hasAdvancedSettings(s: SurveyItem): boolean {
  try {
    const cfg: SurveyConfig = JSON.parse(s.survey_config || '{}');
    return !!(s.custom_slug || s.password || s.expires_at || s.response_limit
      || cfg.one_response_per_browser || cfg.inactive_message);
  } catch { return !!(s.custom_slug || s.password || s.expires_at || s.response_limit); }
}

export default function SurveyTab({ getHeaders, setSuccessMsg, setError, userEmail }: Props) {
  // 홈·이전 방문에서 받아 둔 목록을 먼저 보여 주고 뒤에서 새로 받는다 (components/api-cache)
  const [surveys, setSurveys] = useState<SurveyItem[]>(() => peekJson('/api/surveys', getHeaders())?.surveys ?? []);
  const [loading, setLoading] = useState(() => !peekJson('/api/surveys', getHeaders()));
  const [qrTarget, setQrTarget] = useState<SurveyItem | null>(null);
  const [confirmDel, setConfirmDel] = useState<SurveyItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<SurveyItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Form state — basic
  const [formTitle, setFormTitle] = useState('');
  const [formIntro, setFormIntro] = useState(DEFAULT_CONFIG.intro);
  const [formOutro, setFormOutro] = useState(DEFAULT_CONFIG.outro);
  const [formQuestions, setFormQuestions] = useState<Question[]>([]);
  const [formTheme, setFormTheme] = useState<SurveyTheme>('indigo');
  const [formActive, setFormActive] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Form state — advanced (접기/펼치기)
  const [formShowAdvanced, setFormShowAdvanced] = useState(false);
  const [formCustomSlug, setFormCustomSlug] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formExpiresAt, setFormExpiresAt] = useState('');
  const [formResponseLimit, setFormResponseLimit] = useState('');
  const [formOneResponsePerBrowser, setFormOneResponsePerBrowser] = useState(false);
  const [formInactiveMessage, setFormInactiveMessage] = useState('');
  const [formNotifyEmail, setFormNotifyEmail] = useState(false);

  // Results inline panel
  const [resultsView, setResultsView] = useState<{ survey: any; responses: any[] } | null>(null);
  const [resultsTab, setResultsTab] = useState<'summary' | 'byQuestion' | 'individual'>('summary');
  const [individualIdx, setIndividualIdx] = useState(0);

  // 빠른 생성 입력바
  const [quickTitle, setQuickTitle] = useState('');

  // 새 문항 기본 필수 여부
  const [nextRequired, setNextRequired] = useState(false);

  // 폴링 타이머
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchSurveys = async (maxAge = 0) => {
    try {
      const data = await getJson('/api/surveys', getHeaders(), { maxAge });
      if (data.success) setSurveys(data.surveys || []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  };

  // 응답 수를 30초마다 새로 받는다. 브라우저 탭이 가려져 있으면 쉬고, 다시 보이면 바로 받는다.
  useEffect(() => {
    fetchSurveys(3000);
    pollRef.current = setInterval(() => { if (!document.hidden) fetchSurveys(); }, 30_000);
    const onVisible = () => { if (!document.hidden) fetchSurveys(10_000); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const resetForm = () => {
    setFormTitle('');
    setFormIntro(DEFAULT_CONFIG.intro);
    setFormOutro(DEFAULT_CONFIG.outro);
    setFormQuestions([]);
    setFormTheme('indigo');
    setFormActive(true);
    setFormShowAdvanced(false);
    setFormCustomSlug('');
    setFormPassword('');
    setFormExpiresAt('');
    setFormResponseLimit('');
    setFormOneResponsePerBrowser(false);
    setFormInactiveMessage('');
    setFormNotifyEmail(false);
  };

  const startCreate = (prefillTitle = '') => {
    resetForm();
    if (prefillTitle) setFormTitle(prefillTitle);
    setEditing(null);
    setIsCreating(true);
  };

  const startEdit = (s: SurveyItem) => {
    setIsCreating(false);
    setEditing(s);
    try {
      const cfg: SurveyConfig = JSON.parse(s.survey_config || '{}');
      setFormTitle(s.title || cfg.title || '');
      setFormIntro(cfg.intro || DEFAULT_CONFIG.intro);
      setFormOutro(cfg.outro || DEFAULT_CONFIG.outro);
      setFormQuestions(cfg.questions || []);
      setFormTheme((cfg.theme as SurveyTheme) || 'indigo');
      setFormOneResponsePerBrowser(!!cfg.one_response_per_browser);
      setFormInactiveMessage(cfg.inactive_message || '');
      setFormNotifyEmail(!!cfg.notify_email);
    } catch {
      setFormTitle(s.title);
      setFormQuestions([]);
      setFormTheme('indigo');
      setFormOneResponsePerBrowser(false);
      setFormInactiveMessage('');
      setFormNotifyEmail(false);
    }
    setFormCustomSlug(s.custom_slug || '');
    setFormPassword(s.password || '');
    setFormExpiresAt(s.expires_at ? s.expires_at.replace(' ', 'T').slice(0, 16) : '');
    setFormResponseLimit(s.response_limit ? String(s.response_limit) : '');
    setFormActive(s.is_active === 1);
    setFormShowAdvanced(hasAdvancedSettings(s));
  };

  const closeDrawer = () => {
    setIsCreating(false);
    setEditing(null);
  };

  const addQuestion = (type: QuestionType) => {
    const q: Question = { id: genQid(), type, label: '', required: type !== 'media' ? nextRequired : false };
    if (type === 'single' || type === 'multi') q.options = ['선택 1', '선택 2'];
    if (type === 'rating') q.scale = 5;
    setFormQuestions([...formQuestions, q]);
  };

  const updateQuestion = (idx: number, patch: Partial<Question>) => {
    setFormQuestions(formQuestions.map((q, i) => i === idx ? { ...q, ...patch } : q));
  };

  const removeQuestion = (idx: number) => {
    setFormQuestions(formQuestions.filter((_, i) => i !== idx));
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const next = [...formQuestions];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setFormQuestions(next);
  };

  const handleSave = async () => {
    if (!formTitle.trim()) { setError('설문 제목을 입력해 주세요.'); return; }
    if (formQuestions.length === 0) { setError('최소 1개 이상의 질문을 추가해 주세요.'); return; }
    for (const q of formQuestions) {
      if (q.type !== 'media' && !q.label.trim()) { setError('모든 질문에 라벨을 입력해 주세요.'); return; }
      if (q.type === 'media' && !q.media_url?.trim()) { setError('미디어 항목에 URL을 입력해 주세요.'); return; }
      if ((q.type === 'single' || q.type === 'multi') && (!q.options || q.options.filter(o => o.trim()).length < 2)) {
        setError('선택지가 2개 이상 필요한 질문이 있습니다.'); return;
      }
    }
    if (formPassword && !/^\d{6}$/.test(formPassword)) {
      setError('비밀번호는 숫자 6자리여야 합니다.'); return;
    }

    const config: SurveyConfig = {
      title: formTitle.trim(),
      intro: formIntro,
      outro: formOutro,
      questions: formQuestions,
      theme: formTheme,
      one_response_per_browser: formOneResponsePerBrowser || undefined,
      inactive_message: formInactiveMessage.trim() || undefined,
      notify_email: formNotifyEmail || undefined,
    };
    const expirationUtc = formExpiresAt
      ? new Date(formExpiresAt).toISOString().replace('T', ' ').split('.')[0]
      : null;
    const payload: any = {
      title: formTitle.trim(),
      survey_config: config,
      response_limit: formResponseLimit ? Number(formResponseLimit) : null,
      expires_at: expirationUtc,
      password: formPassword || null,
      custom_slug: formCustomSlug.trim() || null,
    };

    setIsSaving(true);
    setError(''); setSuccessMsg('');
    try {
      const url = editing ? `/api/surveys/${editing.id}` : '/api/surveys';
      const method = editing ? 'PATCH' : 'POST';
      if (editing) payload.is_active = formActive;
      const res = await fetch(url, { method, headers: getHeaders(), body: JSON.stringify(payload) });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(editing ? '설문이 수정되었습니다.' : '설문이 생성되었습니다.');
        closeDrawer();
        fetchSurveys();
      } else {
        setError(data.error || '저장 실패');
      }
    } catch {
      setError('서버 연결 실패');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (s: SurveyItem) => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/surveys/${s.id}`, { method: 'DELETE', headers: getHeaders() });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg('설문을 삭제했습니다.');
        setResultsView((prev) => (prev && prev.survey.id === s.id ? null : prev));
        fetchSurveys();
      }
      else setError(data.error || '삭제하지 못했습니다.');
    } catch { setError('서버 연결 실패'); }
    finally { setDeleting(false); setConfirmDel(null); }
  };

  // CSV 는 로그인 쿠키로 받는다 (개발 모의 권한이면 헤더가 필요해 fetch 로 받는다)
  const downloadCsv = async (id: number) => {
    const headers = getHeaders();
    if (!headers['x-mock-role']) { window.open(`/api/surveys/${id}/responses.csv`, '_blank'); return; }
    try {
      const res = await fetch(`/api/surveys/${id}/responses.csv`, { headers });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `survey-${id}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('내려받지 못했습니다.'); }
  };

  const openResults = async (id: number) => {
    try {
      const res = await fetch(`/api/surveys/${id}/responses`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success) {
        setResultsView({ survey: data.survey, responses: data.responses });
        setResultsTab('summary');
        setIndividualIdx(0);
      } else setError(data.error || '결과 조회 실패');
    } catch { setError('서버 연결 실패'); }
  };

  const copyToClipboard = async (id: number, slug: string) => {
    const url = `${window.location.protocol}//${window.location.host}/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setSuccessMsg('주소를 복사했습니다: ' + url);
      setTimeout(() => setCopiedId(null), 1500);
    } catch { setError('복사 실패'); }
  };

  const isDrawerOpen = isCreating || editing !== null;
  const totalResponses = surveys.reduce((s, x) => s + (x.response_count || 0), 0);
  const resultsSurvey = resultsView ? surveys.find((x) => x.id === resultsView.survey.id) : undefined;

  return (
    <div className="space-y-6">
      <SummaryGrid>
        <SummaryCard icon={<FileText />} tone="blue" value={`${surveys.length}개`} label="만든 설문" />
        <SummaryCard icon={<BarChart3 />} tone="emerald" value={`${totalResponses}건`} label="누적 응답 수" />
        <SummaryCard icon={<FileText />} tone="purple" value={`${surveys.filter((s) => s.is_active === 1).length}개`} label="응답 받는 중" />
      </SummaryGrid>

      <SectionCard icon={<Plus />} title="새 설문 만들기" hint="제목을 넣고 만들기를 누르면 오른쪽에 문항 편집 패널이 열립니다.">
        <form
          onSubmit={(e) => { e.preventDefault(); if (!quickTitle.trim()) return; startCreate(quickTitle.trim()); setQuickTitle(''); }}
          className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]"
        >
          <Input required placeholder="설문 제목 (예: 2026 학부모 만족도 조사)" value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} />
          <ActionButton type="submit" tone="primary" icon={<Plus />}>만들기</ActionButton>
        </form>
      </SectionCard>

      <SectionCard icon={<FileText />} title="설문 목록" count={surveys.length} bodyClassName="">
        {loading || surveys.length === 0 ? (
          <EmptyState loading={loading} icon={<FileText />} text="아직 만든 설문이 없습니다. 위에서 새로 만들어 보세요." />
        ) : (
          <DataTable head={['슬러그', '제목 / 공개 주소', '응답', '만든 날', '상태', '작업']}>
            {surveys.map((s) => {
              const isCopied = copiedId === s.id;
              const theme = themeOf(s);
              const openUrl = openUrlOf(s);
              const expired = !!s.expires_at && new Date(s.expires_at.replace(' ', 'T') + 'Z').getTime() < Date.now();
              const full = !!s.response_limit && s.response_count >= s.response_limit;
              return (
                <tr key={s.id} className="transition-colors hover:bg-slate-50/60">
                  <td className={TD}><SlugCell base={s.base_slug || s.slug} custom={s.custom_slug} /></td>
                  <td className={TD}>
                    <div className="flex items-center gap-2">
                      <Tooltip content={`테마: ${THEMES[theme]?.label || theme}`}>
                        <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: THEMES[theme]?.color || '#4f46e5' }} />
                      </Tooltip>
                      <TitleCell title={s.title} url={openUrl} />
                    </div>
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <span className="font-extrabold text-slate-800">{s.response_count ?? 0}</span>
                    <span className="text-slate-400"> / {s.response_limit ?? '제한 없음'}</span>
                  </td>
                  <td className={`${TD} whitespace-nowrap text-slate-500`}>
                    {fmtDate(s.created_at)}
                    {s.expires_at && <div className="mt-0.5 text-[11px] text-slate-400">{fmtDate(s.expires_at)} 종료</div>}
                  </td>
                  <td className={TD}>
                    <div className="flex flex-col gap-1">
                      {s.is_active !== 1
                        ? <StatusBadge tone="default" tip="편집에서 '활성화'를 켜면 다시 응답을 받습니다">비활성</StatusBadge>
                        : expired
                          ? <StatusBadge tone="warning" tip="종료일이 지났습니다">종료됨</StatusBadge>
                          : full
                            ? <StatusBadge tone="warning" tip="최대 응답 수에 도달했습니다">응답 마감</StatusBadge>
                            : <StatusBadge tone="success">응답 받는 중</StatusBadge>}
                      {s.password && <StatusBadge tone="violet" tip="숫자 6자리 비밀번호를 넣어야 열립니다">비밀번호</StatusBadge>}
                    </div>
                  </td>
                  <td className={TD}>
                    <ActionsCell>
                      <IconAction tip={isCopied ? '복사했습니다' : '주소 복사'} tone={isCopied ? 'success' : 'default'} onClick={() => copyToClipboard(s.id, publicSlug(s))}>
                        {isCopied ? <Check /> : <Copy />}
                      </IconAction>
                      <IconAction tip="새 탭에서 열기" onClick={() => window.open(openUrl, '_blank')}><ExternalLink /></IconAction>
                      <IconAction tip="QR 코드 보기·PNG 저장" tone="violet" onClick={() => setQrTarget(s)}><QrCode /></IconAction>
                      <IconAction tip="응답 결과·관리" tone="brand" onClick={() => openResults(s.id)}><TrendingUp /></IconAction>
                      <IconAction tip="응답 CSV 내려받기" onClick={() => downloadCsv(s.id)}><Download /></IconAction>
                      <IconAction tip="설문 편집 (문항·디자인·고급 설정)" onClick={() => startEdit(s)}><Edit3 /></IconAction>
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
        target={qrTarget && { ...qrTarget, countLabel: '누적 응답', count: qrTarget.response_count ?? 0, countUnit: '건' }}
        onClose={() => setQrTarget(null)}
      />

      {/* 편집 패널 */}
      <SideDrawer
        open={isDrawerOpen}
        onClose={closeDrawer}
        width="lg"
        icon={editing ? <Edit3 /> : <Plus />}
        title={editing ? '설문 편집' : '새 설문 만들기'}
        subtitle={editing ? <SlugLine base={editing.base_slug || editing.slug} custom={editing.custom_slug} /> : '문항을 넣고 만들기를 누르면 주소가 생깁니다'}
        footer={<>
          <ActionButton full tone="soft" onClick={closeDrawer}>취소</ActionButton>
          <ActionButton full tone="primary" onClick={handleSave} loading={isSaving}>{editing ? '저장' : '만들기'}</ActionButton>
        </>}
      >
        <div className="space-y-4 text-xs">
              {/* 제목 — 전체 폭 */}
              <div>
                <label className="block font-bold text-slate-600 mb-1.5">제목 *</label>
                <Input size="sm" value={formTitle} onChange={e => setFormTitle(e.target.value)} placeholder="설문 제목" className="w-full" />
              </div>

              {/* 테마 선택 */}
              <div>
                <label className="block font-bold text-slate-600 mb-2">설문 테마</label>
                <div className="flex gap-2 flex-wrap">
                  {(Object.entries(THEMES) as [SurveyTheme, typeof THEMES[SurveyTheme]][]).map(([key, t]) => (
                    <Tooltip key={key} content={t.label}>
                      <button
                        type="button"
                        onClick={() => setFormTheme(key)}
                        className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border-2 transition-all ${
                          formTheme === key
                            ? 'border-slate-700 shadow-md scale-105'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-full shadow-sm flex items-center justify-center"
                          style={{ background: t.color }}
                        >
                          {formTheme === key && (
                            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">{t.label}</span>
                      </button>
                    </Tooltip>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1.5">
                  설문 안내
                  <span className="text-slate-400 font-normal ml-1">(URL 입력 시 자동 링크)</span>
                </label>
                <textarea className="w-full border border-slate-200 rounded-lg p-2 text-xs resize-y" rows={3}
                  value={formIntro} onChange={e => setFormIntro(e.target.value)} />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1.5">
                  종료 안내
                  <span className="text-slate-400 font-normal ml-1">(URL 입력 시 자동 링크)</span>
                </label>
                <textarea className="w-full border border-slate-200 rounded-lg p-2 text-xs resize-y" rows={2}
                  value={formOutro} onChange={e => setFormOutro(e.target.value)} />
              </div>

              {editing && (
                <div className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-lg">
                  <input type="checkbox" id="formActive" checked={formActive} onChange={e => setFormActive(e.target.checked)} />
                  <label htmlFor="formActive" className="font-bold text-slate-600">활성화</label>
                </div>
              )}

              <div className="flex items-start gap-2 p-2.5 bg-brand-50 rounded-lg">
                <input
                  type="checkbox"
                  id="formNotifyEmail"
                  checked={formNotifyEmail}
                  onChange={e => setFormNotifyEmail(e.target.checked)}
                  className="mt-0.5 rounded text-brand-600 focus:ring-brand-500 w-3.5 h-3.5 flex-shrink-0"
                />
                <label htmlFor="formNotifyEmail" className="font-bold text-slate-600 leading-relaxed">
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-brand-500" />
                    응답 수신 이메일 알림
                  </span>
                  <span className="block text-[10px] text-slate-400 font-normal mt-0.5">
                    새 응답이 제출될 때마다{userEmail ? ` ${userEmail}` : ' 계정 이메일'}로 알림을 발송합니다.
                  </span>
                </label>
              </div>

              {/* 고급 설정 아코디언 */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setFormShowAdvanced(!formShowAdvanced)}
                  className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
                >
                  <span className="flex items-center gap-2 font-bold text-slate-600">
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    고급 설정
                    {(formCustomSlug || formPassword || formExpiresAt || formResponseLimit || formOneResponsePerBrowser || formInactiveMessage) && (
                      <span className="text-[9px] bg-brand-100 text-brand-600 px-1.5 py-0.5 rounded-full font-bold">설정됨</span>
                    )}
                  </span>
                  {formShowAdvanced
                    ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                </button>

                {formShowAdvanced && (
                  <div className="p-4 space-y-3 border-t border-slate-200">
                    {/* 초기화 버튼 */}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setFormCustomSlug('');
                          setFormPassword('');
                          setFormExpiresAt('');
                          setFormResponseLimit('');
                          setFormOneResponsePerBrowser(false);
                          setFormInactiveMessage('');
                        }}
                        className="text-[11px] text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        고급 설정 초기화
                      </button>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-600 mb-1">
                        응답 비활성화 시 안내 문구
                        <span className="text-slate-400 font-normal ml-1">(설문 종료·비활성 시 표시)</span>
                      </label>
                      <textarea className="w-full border border-slate-200 rounded-lg p-2 text-xs resize-y" rows={2}
                        placeholder="예: 이 설문은 종료되었습니다. 문의: 000-0000-0000"
                        value={formInactiveMessage} onChange={e => setFormInactiveMessage(e.target.value)} />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">커스텀 슬러그 (선택)</label>
                        <Input size="sm" value={formCustomSlug} onChange={e => setFormCustomSlug(e.target.value)} placeholder="4~20자" />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">비밀번호 (6자리, 선택)</label>
                        <Input size="sm" value={formPassword} onChange={e => setFormPassword(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">종료일 (선택)</label>
                        <input type="datetime-local" className="w-full border border-slate-200 rounded-lg p-2 text-xs"
                          value={formExpiresAt} onChange={e => setFormExpiresAt(e.target.value)} />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">최대 응답 수</label>
                        <Input size="sm" type="number" value={formResponseLimit} onChange={e => setFormResponseLimit(e.target.value)} placeholder="빈 값=무제한" />
                      </div>
                    </div>

                    <div className="flex items-start gap-2 p-2.5 bg-blue-50 rounded-lg">
                      <input type="checkbox" id="formOnePerBrowser" checked={formOneResponsePerBrowser}
                        onChange={e => setFormOneResponsePerBrowser(e.target.checked)}
                        className="mt-0.5 rounded text-brand-600 focus:ring-brand-500 w-3.5 h-3.5 flex-shrink-0" />
                      <label htmlFor="formOnePerBrowser" className="font-bold text-slate-600 leading-relaxed">
                        브라우저 기준 중복 응답 제한
                        <span className="block text-[10px] text-slate-400 font-normal mt-0.5">
                          같은 브라우저에서 재접속 시 이미 응답했다는 안내를 표시합니다. (브라우저 저장 기준 - 시크릿 창·다른 기기는 막지 못합니다)
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* 질문 빌더 */}
              <div className="pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-bold text-slate-700">질문 ({formQuestions.length}개)</h4>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer select-none">
                    <input type="checkbox" checked={nextRequired} onChange={e => setNextRequired(e.target.checked)}
                      className="rounded text-brand-600 focus:ring-brand-500 w-3.5 h-3.5" />
                    추가할 문항을 <span className={nextRequired ? 'text-brand-600' : 'text-slate-400'}>필수</span>로
                  </label>
                </div>

                <div className="flex flex-wrap gap-1 mb-3">
                  {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map(t => (
                    <Tooltip key={t} content={QUESTION_TYPE_TOOLTIP[t]}>
                      <ActionButton size="sm" tone="soft" onClick={() => addQuestion(t)}>
                        + {QUESTION_TYPE_LABEL[t]}{nextRequired && <span className="ml-0.5 text-rose-500">*</span>}
                      </ActionButton>
                    </Tooltip>
                  ))}
                </div>

                <div className="space-y-2">
                  {formQuestions.map((q, idx) => (
                    <QuestionEditor
                      key={q.id}
                      q={q}
                      idx={idx}
                      total={formQuestions.length}
                      onChange={patch => updateQuestion(idx, patch)}
                      onRemove={() => removeQuestion(idx)}
                      onMove={dir => moveQuestion(idx, dir)}
                    />
                  ))}
                </div>
              </div>
        </div>
      </SideDrawer>

      {/* 응답 결과·관리 패널 */}
      <SideDrawer
        open={!!resultsView}
        onClose={() => setResultsView(null)}
        width="xl"
        icon={<TrendingUp />}
        title="응답 결과 및 관리"
        subtitle={resultsView && <SlugLine base={resultsView.survey.base_slug || resultsView.survey.slug || resultsSurvey?.base_slug || ''} custom={resultsView.survey.custom_slug ?? resultsSurvey?.custom_slug} />}
      >
        {resultsView && (
          <>
            <InfoBox>
              <InfoRow label="제목">{resultsView.survey.title}</InfoRow>
              {resultsSurvey && <InfoRow label="공개 주소"><InfoLink href={openUrlOf(resultsSurvey)} /></InfoRow>}
              {resultsSurvey && <InfoRow label="만든 날">{fmtDate(resultsSurvey.created_at)}</InfoRow>}
              {resultsSurvey?.expires_at && <InfoRow label="종료일">{fmtDate(resultsSurvey.expires_at)}</InfoRow>}
              <InfoRow label={<><BarChart3 className="size-3.5 text-brand-500" />누적 응답</>} big divider>
                {resultsView.responses.length}
                <span className="ml-1 text-xs font-normal text-slate-400">건{resultsSurvey?.response_limit ? ` / ${resultsSurvey.response_limit}` : ''}</span>
              </InfoRow>
            </InfoBox>

            <ResultsPanel
              data={resultsView}
              tab={resultsTab}
              setTab={setResultsTab}
              idx={individualIdx}
              setIdx={setIndividualIdx}
            />

            <ManageSection>
              {resultsSurvey && <ActionButton full tone="brand" icon={<Edit3 />} onClick={() => { const s = resultsSurvey; setResultsView(null); startEdit(s); }}>설문 편집</ActionButton>}
              <ActionButton full tone="soft" icon={<Download />} onClick={() => downloadCsv(resultsView.survey.id)}>응답 CSV 내려받기</ActionButton>
              {resultsSurvey && <ActionButton full tone="danger" icon={<Trash2 />} onClick={() => setConfirmDel(resultsSurvey)}>삭제</ActionButton>}
            </ManageSection>
          </>
        )}
      </SideDrawer>

      {confirmDel && (
        <ConfirmModal
          title={`'${confirmDel.title}' 삭제`}
          body={`응답 ${confirmDel.response_count ?? 0}건이 함께 지워지고 주소(/${publicSlug(confirmDel)})는 회수됩니다. 되돌릴 수 없습니다.`}
          okLabel="삭제" okTone="danger" icon={<Trash2 />}
          busy={deleting} onCancel={() => setConfirmDel(null)} onOk={() => handleDelete(confirmDel)}
        />
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// 문항 편집 컴포넌트
// ───────────────────────────────────────────────────────────
interface QuestionEditorProps {
  q: Question;
  idx: number;
  total: number;
  onChange: (patch: Partial<Question>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}

function QuestionEditor({ q, idx, total, onChange, onRemove, onMove }: QuestionEditorProps) {
  const [showDesc, setShowDesc] = useState(!!q.description);

  return (
    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/40">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px] font-bold text-brand-600">Q{idx + 1}</span>
        <StatusBadge>{QUESTION_TYPE_LABEL[q.type]}</StatusBadge>
        <div className="flex-1" />
        <Tooltip content="문항 안내문 입력">
          <button type="button"
            onClick={() => setShowDesc(!showDesc)}
            className={`text-[9px] font-bold px-2 py-1 rounded-lg transition-colors ${showDesc ? 'bg-brand-100 text-brand-600' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
            {showDesc ? '안내 숨기기' : '+ 안내문'}
          </button>
        </Tooltip>
        <IconAction tip="위로 옮기기" onClick={() => onMove(-1)} disabled={idx === 0}><ArrowUp /></IconAction>
        <IconAction tip="아래로 옮기기" onClick={() => onMove(1)} disabled={idx === total - 1}><ArrowDown /></IconAction>
        <IconAction tip="문항 삭제" tone="danger" onClick={onRemove}><Trash2 /></IconAction>
      </div>

      {q.type === 'media' ? (
        /* 미디어 전용 UI */
        <div className="space-y-1.5">
          <input
            type="url"
            className="w-full border-2 border-brand-200 rounded-lg p-2.5 text-[11px] bg-white focus:border-brand-400 outline-none"
            placeholder="🎬 YouTube·이미지·동영상 URL을 입력하세요 *"
            value={q.media_url || ''}
            onChange={e => onChange({ media_url: e.target.value })}
            required
          />
          <p className="text-[10px] text-slate-400">설문 화면에서 미디어만 표시됩니다. 응답 입력칸은 없습니다.</p>
        </div>
      ) : (
        <>
          <Input size="sm" placeholder="질문 라벨 *" value={q.label} onChange={e => onChange({ label: e.target.value })} className="mb-2 w-full" />

          {/* 미디어 URL — 항상 표시 */}
          <div className="mb-2">
            <input
              type="url"
              className="w-full border border-slate-200 rounded-lg p-2 text-[11px] bg-white"
              placeholder="🎬 YouTube·이미지·동영상 URL (선택)"
              value={q.media_url || ''}
              onChange={e => onChange({ media_url: e.target.value })}
            />
          </div>

          {showDesc && (
            <div className="mb-2 p-2 bg-white rounded-lg border border-slate-100">
              <label className="text-[10px] font-bold text-slate-500 mb-0.5 block">문항 안내문 <span className="font-normal text-slate-400">(URL 자동 링크)</span></label>
              <textarea
                className="w-full border border-slate-200 rounded-lg p-2 text-[11px] resize-y"
                rows={2}
                placeholder="이 문항에 대한 추가 안내를 입력하세요."
                value={q.description || ''}
                onChange={e => onChange({ description: e.target.value })}
              />
            </div>
          )}

          {(q.type === 'single' || q.type === 'multi') && (
            <textarea
              className="mt-1 w-full border border-slate-200 rounded-lg p-2 text-[11px] font-mono"
              rows={3}
              placeholder="선택지 한 줄에 하나씩"
              value={(q.options || []).join('\n')}
              onChange={e => onChange({ options: e.target.value.split('\n').map(s => s.trim()).filter(Boolean) })}
            />
          )}
          {q.type === 'rating' && (
            <div className="mt-1 flex items-center gap-2">
              <label className="text-[11px] font-bold text-slate-600">척도 최댓값</label>
              <Input size="sm" type="number" className="w-20" value={String(q.scale || 5)}
                onChange={e => onChange({ scale: Math.max(2, Math.min(10, Number(e.target.value) || 5)) })} />
            </div>
          )}
          <label className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <input type="checkbox" checked={q.required} onChange={e => onChange({ required: e.target.checked })} />
            필수 응답
          </label>
        </>
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// Results panel
// ───────────────────────────────────────────────────────────
interface ResultsPanelProps {
  data: { survey: any; responses: any[] };
  tab: 'summary' | 'byQuestion' | 'individual';
  setTab: (t: 'summary' | 'byQuestion' | 'individual') => void;
  idx: number;
  setIdx: (n: number) => void;
}

function answerToString(q: Question, v: any): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return `[${v.zonecode || ''}] ${v.address || ''} ${v.detail || ''}`.trim();
  return String(v);
}

function ResultsPanel({ data, tab, setTab, idx, setIdx }: ResultsPanelProps) {
  const { survey, responses } = data;
  const questions: Question[] = survey.survey_config.questions || [];
  const answerableQuestions = questions.filter((q: Question) => q.type !== 'media');
  const total = responses.length;

  const aggregate = (q: Question) => {
    if (q.type === 'single' || q.type === 'multi') {
      const counts: Record<string, number> = {};
      (q.options || []).forEach(o => counts[o] = 0);
      let answered = 0;
      responses.forEach(r => {
        const v = r.answers[q.id];
        if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return;
        answered++;
        const vals = Array.isArray(v) ? v : [v];
        vals.forEach((x: string) => { counts[x] = (counts[x] || 0) + 1; });
      });
      return { kind: 'choice' as const, counts, answered };
    }
    if (q.type === 'rating') {
      const scale = q.scale || 5;
      const counts: Record<number, number> = {};
      for (let i = 1; i <= scale; i++) counts[i] = 0;
      let sum = 0, answered = 0;
      responses.forEach(r => {
        const v = Number(r.answers[q.id]);
        if (!v) return;
        counts[v] = (counts[v] || 0) + 1;
        sum += v; answered++;
      });
      return { kind: 'rating' as const, counts, answered, avg: answered ? sum / answered : 0, scale };
    }
    const answered = responses.filter(r => {
      const v = r.answers[q.id];
      return v !== undefined && v !== null && v !== '' && !(typeof v === 'object' && !v.address && !v.zonecode);
    }).length;
    return { kind: 'text' as const, answered };
  };

  const current = responses[idx];

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="border-b border-slate-100 bg-slate-50 px-3 pt-2">
        <div className="flex gap-1">
          {[
            { k: 'summary', label: '통계', tip: '응답 분포 그래프' },
            { k: 'byQuestion', label: '문항별 응답', tip: '질문별 전체 답변 목록' },
            { k: 'individual', label: '개별 응답', tip: '응답자 1명씩 순서 보기' },
          ].map(t => (
            <Tooltip key={t.k} content={t.tip}>
              <button
                onClick={() => setTab(t.k as any)}
                className={`px-4 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors ${
                  tab === t.k
                    ? 'text-brand-600 border-brand-600 bg-brand-50/50'
                    : 'text-slate-500 border-transparent hover:text-slate-700'
                }`}
              >
                {t.label}
              </button>
            </Tooltip>
          ))}
        </div>
      </div>

      {total === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">아직 응답이 없습니다.</div>
      ) : (
        <div className="p-4">
          {tab === 'summary' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="bg-blue-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-extrabold text-blue-700">{total}</div>
                  <div className="text-[11px] text-blue-600 font-bold mt-1">총 응답</div>
                </div>
                <div className="bg-emerald-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-extrabold text-emerald-700">{answerableQuestions.length}</div>
                  <div className="text-[11px] text-emerald-600 font-bold mt-1">질문 수</div>
                </div>
                <div className="bg-purple-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-extrabold text-purple-700">
                    {total > 0 ? fmtDate(responses[0].submitted_at) : '-'}
                  </div>
                  <div className="text-[11px] text-purple-600 font-bold mt-1">최근 응답</div>
                </div>
              </div>
              {answerableQuestions.map((q, qi) => {
                const agg = aggregate(q);
                return (
                  <div key={q.id} className="border border-slate-100 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="font-bold text-slate-800 text-sm">{qi + 1}. {q.label}</div>
                      <span className="text-[10px] text-slate-400 font-bold">응답 {agg.answered}건</span>
                    </div>
                    {agg.kind === 'choice' && <ChoiceBars counts={agg.counts} total={agg.answered} />}
                    {agg.kind === 'rating' && (
                      <div>
                        <div className="text-[11px] text-slate-500 mb-2">
                          평균 <span className="font-extrabold text-brand-600 text-sm">{agg.avg.toFixed(2)}</span> / {agg.scale}
                        </div>
                        <ChoiceBars
                          counts={Object.fromEntries(Object.entries(agg.counts).map(([k,v])=>[`${k}점`,v]))}
                          total={agg.answered}
                        />
                      </div>
                    )}
                    {agg.kind === 'text' && (
                      <p className="text-[11px] text-slate-400">텍스트 응답은 "문항별 응답" 탭에서 확인하세요.</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'byQuestion' && (
            <div className="space-y-4">
              {answerableQuestions.map((q, qi) => (
                <div key={q.id} className="border border-slate-100 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                    <div className="font-bold text-slate-800 text-sm">{qi + 1}. {q.label}</div>
                    <StatusBadge>{QUESTION_TYPE_LABEL[q.type]}</StatusBadge>
                  </div>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {responses.map(r => {
                      const s = answerToString(q, r.answers[q.id]);
                      return (
                        <div key={r.id} className="flex items-start gap-3 text-xs py-1.5 px-2 rounded-lg hover:bg-slate-50">
                          <span className="text-[10px] text-slate-400 font-mono whitespace-nowrap pt-0.5">{fmtDate(r.submitted_at)}</span>
                          <span className={`flex-1 ${s ? 'text-slate-700' : 'text-slate-300 italic'}`}>{s || '(무응답)'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'individual' && current && (
            <div>
              <div className="flex items-center justify-between mb-4 bg-slate-50 rounded-xl p-3">
                <ActionButton size="sm" tone="soft" disabled={idx <= 0} onClick={() => setIdx(Math.max(0, idx - 1))}>← 이전</ActionButton>
                <div className="text-center">
                  <div className="text-sm font-bold text-slate-800">응답 #{idx + 1} / {total}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">제출: {fmtDate(current.submitted_at)}</div>
                </div>
                <ActionButton size="sm" tone="soft" disabled={idx >= total - 1} onClick={() => setIdx(Math.min(total - 1, idx + 1))}>다음 →</ActionButton>
              </div>
              <div className="space-y-3">
                {answerableQuestions.map((q, qi) => {
                  const v = current.answers[q.id];
                  const s = answerToString(q, v);
                  return (
                    <div key={q.id} className="border border-slate-100 rounded-xl p-4">
                      <div className="text-[11px] text-slate-400 font-bold mb-1">{qi + 1}. {QUESTION_TYPE_LABEL[q.type]}</div>
                      <div className="font-semibold text-slate-700 text-sm mb-2">{q.label}</div>
                      <div className={`text-sm ${s ? 'text-brand-700 font-medium' : 'text-slate-300 italic'}`}>
                        {s || '(무응답)'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ChoiceBars({ counts, total }: { counts: Record<string, number>; total: number }) {
  const entries = Object.entries(counts);
  const max = Math.max(...entries.map(([, n]) => n), 1);
  return (
    <div className="space-y-1.5">
      {entries.map(([label, n]) => {
        const pct = total > 0 ? Math.round((n / total) * 100) : 0;
        const w = max > 0 ? (n / max) * 100 : 0;
        return (
          <div key={label} className="flex items-center gap-3 text-xs">
            <div className="w-24 truncate text-slate-600 font-medium" title={label}>{label}</div>
            <div className="flex-1 bg-slate-100 rounded-full h-5 overflow-hidden">
              <div className="bg-brand-500 h-full rounded-full transition-all" style={{ width: `${w}%` }} />
            </div>
            <div className="w-20 text-right text-slate-700 font-bold">
              {n}<span className="text-slate-400 font-normal"> ({pct}%)</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
