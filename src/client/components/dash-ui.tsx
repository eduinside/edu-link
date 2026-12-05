// src/client/components/dash-ui.tsx
// 대시보드 네 기능(단축주소·설문·페이지·HTML)과 홈이 같이 쓰는 화면 부품.
// HeroUI v3 는 v2 속성(Tooltip content, Button color/startContent/isLoading, Chip color)을 무시하므로
// 색·아이콘·툴팁이 꼭 보여야 하는 곳은 여기 부품을 쓴다. (docs/dashboard-unify-plan.md)
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Check, Copy, Download, QrCode, X, Loader2 } from 'lucide-react';

/* ───────────── 날짜 ───────────── */

/** DB(UTC) 시각 → 한국 시각 '12. 06. 14:05' */
export function fmtDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const utc = dateStr.replace(' ', 'T') + (dateStr.includes('Z') || dateStr.includes('+') ? '' : 'Z');
  const d = new Date(utc);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

/* ───────────── 툴팁 ───────────── */

type Placement = 'top' | 'bottom' | 'left' | 'right';

/**
 * v2 와 같은 모양(content·delay·placement)으로 쓰는 가벼운 툴팁.
 * 마우스를 올리거나 키보드로 초점이 가면 뜬다. 비활성 버튼 위에서도 뜬다(감싼 span 이 받는다).
 */
export function Tooltip({
  content, delay = 250, placement = 'top', children, className = '',
}: {
  content: React.ReactNode;
  delay?: number;
  placement?: Placement;
  children: React.ReactNode;
  className?: string;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const show = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), delay);
  }, [delay]);
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useLayoutEffect(() => {
    if (!open || !wrapRef.current || !tipRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    const t = tipRef.current.getBoundingClientRect();
    const gap = 6;
    let top = 0, left = 0;
    if (placement === 'top') { top = r.top - t.height - gap; left = r.left + r.width / 2 - t.width / 2; }
    if (placement === 'bottom') { top = r.bottom + gap; left = r.left + r.width / 2 - t.width / 2; }
    if (placement === 'left') { top = r.top + r.height / 2 - t.height / 2; left = r.left - t.width - gap; }
    if (placement === 'right') { top = r.top + r.height / 2 - t.height / 2; left = r.right + gap; }
    // 위쪽이 모자라면 아래로
    if (placement === 'top' && top < 4) top = r.bottom + gap;
    left = Math.max(6, Math.min(left, window.innerWidth - t.width - 6));
    setPos({ top, left });
  }, [open, placement, content]);

  if (content === null || content === undefined || content === '') return <>{children}</>;

  return (
    <span
      ref={wrapRef}
      className={`inline-flex ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onMouseDown={hide}
    >
      {children}
      {open && createPortal(
        <div
          ref={tipRef}
          role="tooltip"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          className="pointer-events-none fixed z-[100] max-w-xs rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium leading-snug text-white shadow-lg"
        >
          {content}
        </div>,
        document.body,
      )}
    </span>
  );
}

/* ───────────── 버튼 ───────────── */

export type Tone = 'default' | 'brand' | 'violet' | 'success' | 'warning' | 'danger';

const ICON_TONE: Record<Tone, string> = {
  default: 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800',
  brand: 'bg-brand-50 text-brand-600 hover:bg-brand-100',
  violet: 'bg-violet-50 text-violet-600 hover:bg-violet-100',
  success: 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100',
  warning: 'bg-amber-50 text-amber-600 hover:bg-amber-100',
  danger: 'bg-rose-50 text-rose-600 hover:bg-rose-100',
};

/** 작업 표의 아이콘 버튼. tip 은 툴팁이자 화면 읽기 프로그램용 이름. */
export function IconAction({
  tip, tone = 'default', onClick, disabled, loading, children,
}: {
  tip: string;
  tone?: Tone;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  loading?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={tip}>
      <button
        type="button"
        aria-label={tip}
        onClick={onClick}
        disabled={disabled || loading}
        className={`grid size-7 place-items-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-3.5 ${ICON_TONE[tone]}`}
      >
        {loading ? <Loader2 className="animate-spin" /> : children}
      </button>
    </Tooltip>
  );
}

const BTN_TONE = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  soft: 'bg-slate-100 text-slate-700 hover:bg-slate-200',
  brand: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
  success: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
  warning: 'bg-amber-50 text-amber-700 hover:bg-amber-100',
  danger: 'bg-rose-50 text-rose-600 hover:bg-rose-100',
  'danger-solid': 'bg-rose-600 text-white hover:bg-rose-700',
  ghost: 'text-slate-600 hover:bg-slate-100',
} as const;
export type ButtonTone = keyof typeof BTN_TONE;

/** 패널·카드 안의 글자 버튼 (아이콘 + 글자, 불러오는 중 표시) */
export function ActionButton({
  tone = 'soft', icon, loading, disabled, onClick, type = 'button', form, full, size = 'md', children, className = '',
}: {
  tone?: ButtonTone;
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: 'button' | 'submit';
  form?: string;
  full?: boolean;
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}) {
  const sz = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm';
  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 ${sz} ${BTN_TONE[tone]} ${full ? 'w-full' : ''} ${className}`}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

/* ───────────── 상태 표시 ───────────── */

const BADGE_TONE: Record<Tone, string> = {
  default: 'bg-slate-100 text-slate-500',
  brand: 'bg-brand-50 text-brand-700',
  violet: 'bg-violet-50 text-violet-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-rose-50 text-rose-600',
};

export function StatusBadge({ tone = 'default', children, tip }: { tone?: Tone; children: React.ReactNode; tip?: string }) {
  const el = (
    <span className={`inline-flex w-fit items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${BADGE_TONE[tone]}`}>
      {children}
    </span>
  );
  return tip ? <Tooltip content={tip}>{el}</Tooltip> : el;
}

/* ───────────── 카드 ───────────── */

const SUMMARY_TONE: Record<string, string> = {
  blue: 'bg-brand-50 text-brand-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  purple: 'bg-violet-50 text-violet-600',
  amber: 'bg-amber-50 text-amber-600',
};

export function SummaryCard({ icon, tone, value, label, tip }: {
  icon: React.ReactNode; tone: 'blue' | 'emerald' | 'purple' | 'amber'; value: string; label: string; tip?: string;
}) {
  const card = (
    <div className="flex w-full flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-center shadow-sm">
      <div className={`rounded-xl p-2.5 [&_svg]:size-5 ${SUMMARY_TONE[tone]}`}>{icon}</div>
      <div className="text-2xl font-extrabold text-slate-800">{value}</div>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
    </div>
  );
  return tip ? <Tooltip content={tip} className="w-full">{card}</Tooltip> : card;
}

export function SummaryGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-3 gap-4">{children}</div>;
}

/** 만들기·목록에 쓰는 카드. 머리글(아이콘·제목·개수·오른쪽 자리) + 본문 */
export function SectionCard({
  icon, title, count, right, children, bodyClassName = 'p-4', hint,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  count?: number;
  right?: React.ReactNode;
  children: React.ReactNode;
  bodyClassName?: string;
  hint?: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2">
        {icon && <span className="text-brand-600 [&_svg]:size-4">{icon}</span>}
        <h3 className="text-sm font-bold text-slate-800">{title}</h3>
        {count !== undefined && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">{count}</span>
        )}
        {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
      </div>
      <div className={bodyClassName}>
        {children}
        {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
      </div>
    </section>
  );
}

export function EmptyState({ icon, text, loading }: { icon?: React.ReactNode; text: React.ReactNode; loading?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 py-14 text-center">
      {loading ? (
        <Loader2 className="size-6 animate-spin text-slate-300" />
      ) : (
        icon && <span className="text-slate-200 [&_svg]:size-10">{icon}</span>
      )}
      <p className="text-sm text-slate-500">{loading ? '불러오는 중...' : text}</p>
    </div>
  );
}

/* ───────────── 표 ───────────── */

export const TH = 'whitespace-nowrap px-3 py-2.5 text-left first:pl-5 last:pr-4 last:text-right';
export const TD = 'px-3 py-3 align-middle first:pl-5 last:pr-4';

export function DataTable({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50 font-bold text-slate-500">
            {head.map((h) => <th key={h} className={TH}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

/** 슬러그 칸: 기본 슬러그 + 사용자 슬러그 */
export function SlugCell({ base, custom }: { base: string; custom?: string | null }) {
  return (
    <>
      <div className="font-mono text-[11px] font-bold text-slate-800">/{base}</div>
      {custom && <div className="mt-0.5 font-mono text-[11px] text-brand-600">/{custom}</div>}
    </>
  );
}

/** 제목 칸: 제목 + 아래 줄 주소(누르면 새 탭) */
export function TitleCell({ title, url, urlLabel }: { title?: string | null; url: string; urlLabel?: string }) {
  return (
    <div className="max-w-[260px]">
      {title ? (
        <div className="truncate font-semibold text-slate-700" title={title}>{title}</div>
      ) : (
        <div className="text-[11px] italic text-slate-400">제목 없음</div>
      )}
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}
        className="mt-0.5 block truncate font-mono text-[11px] text-slate-400 hover:text-brand-600 hover:underline">
        {urlLabel ?? url}
      </a>
    </div>
  );
}

export function ActionsCell({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center justify-end gap-1">{children}</div>;
}

/* ───────────── 우측 패널 ───────────── */

const DRAWER_W = { md: 'max-w-md', lg: 'max-w-xl', xl: 'max-w-2xl' } as const;

/**
 * 오른쪽에서 밀려 나오는 패널 틀. 머리글(아이콘·제목·주소 줄·닫기) / 본문(스크롤) / 아래 버튼.
 * Esc 로 닫힌다.
 */
export function SideDrawer({
  open, onClose, icon, title, subtitle, width = 'md', footer, children,
}: {
  open: boolean;
  onClose: () => void;
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  width?: keyof typeof DRAWER_W;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div className={`fixed inset-0 z-50 overflow-hidden ${open ? 'visible pointer-events-auto' : 'invisible pointer-events-none'}`}>
      <div className={`absolute inset-0 bg-slate-900/40 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
      <div className="absolute inset-y-0 right-0 flex max-w-full pl-10">
        <div
          role="dialog"
          aria-modal="true"
          className={`flex w-screen ${DRAWER_W[width]} flex-col border-l border-slate-200 bg-white shadow-xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
        >
          {open && (
            <>
              <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-6 py-4">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                    {icon && <span className="shrink-0 text-brand-600 [&_svg]:size-4">{icon}</span>}
                    <span className="truncate">{title}</span>
                  </h3>
                  {subtitle && <p className="truncate font-mono text-[11px] font-bold text-brand-600">{subtitle}</p>}
                </div>
                <Tooltip content="패널 닫기 (Esc)" placement="left">
                  <button type="button" onClick={onClose} aria-label="패널 닫기"
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                    <X className="size-4" />
                  </button>
                </Tooltip>
              </div>
              <div className="flex-1 space-y-6 overflow-y-auto p-6">{children}</div>
              {footer && <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">{footer}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 패널 위쪽 주소 줄: dgedu.link/기본 · /사용자 */
export function SlugLine({ base, custom }: { base: string; custom?: string | null }) {
  return (
    <>
      dgedu.link/{base}
      {custom && <span className="font-normal text-slate-400"> · /{custom}</span>}
    </>
  );
}

export function InfoBox({ children }: { children: React.ReactNode }) {
  return <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-xs">{children}</div>;
}

export function InfoRow({ label, children, big, divider }: { label: React.ReactNode; children: React.ReactNode; big?: boolean; divider?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-3 ${divider ? 'border-t border-slate-200 pt-3' : ''}`}>
      <span className="flex shrink-0 items-center gap-1.5 font-bold text-slate-500">{label}</span>
      <span className={`max-w-[260px] break-words text-right ${big ? 'text-lg font-extrabold text-slate-800' : 'font-semibold text-slate-700'}`}>
        {children}
      </span>
    </div>
  );
}

export function InfoLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-[11px] text-brand-600 hover:underline">
      {href}
    </a>
  );
}

export function DrawerSection({ title, right, children }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">{title}</h4>
        {right}
      </div>
      {children}
    </div>
  );
}

/** 통계 패널 맨 아래 '관리' 버튼 묶음 */
export function ManageSection({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-slate-100 pt-5">
      <h4 className="mb-1 text-xs font-bold text-slate-500">관리</h4>
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center py-14">
      <Loader2 className="size-6 animate-spin text-brand-500" />
    </div>
  );
}

/* ───────────── 확인 창 ───────────── */

export function ConfirmModal({ title, body, okLabel, okTone, icon, busy, onCancel, onOk }: {
  title: string; body: React.ReactNode; okLabel: string; okTone: 'warning' | 'danger'; icon?: React.ReactNode;
  busy?: boolean; onCancel: () => void; onOk: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => !busy && onCancel()}>
      <div role="alertdialog" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-2 font-bold text-slate-800">{title}</h3>
        <div className="mb-4 text-sm leading-relaxed text-slate-600">{body}</div>
        <div className="flex justify-end gap-2">
          <ActionButton size="sm" tone="ghost" onClick={onCancel} disabled={busy}>닫기</ActionButton>
          <ActionButton size="sm" tone={okTone === 'danger' ? 'danger-solid' : 'warning'} icon={icon} loading={busy} onClick={onOk}>{okLabel}</ActionButton>
        </div>
      </div>
    </div>
  );
}

/* ───────────── 그래프 ───────────── */

/** 최근 30일 일별 접속 막대 그래프 (SVG, 외부 라이브러리 없음) */
export function StatsBarChart({ dailyClicks }: { dailyClicks: { date: string; clicks: number }[] }) {
  const DAYS = 30;
  const today = new Date();
  const dates = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (DAYS - 1 - i));
    return d.toISOString().split('T')[0];
  });
  const clickMap: Record<string, number> = {};
  dailyClicks.forEach(({ date, clicks }) => { clickMap[date] = clicks; });
  const data = dates.map((date) => ({ date, clicks: clickMap[date] || 0 }));
  const maxClicks = Math.max(...data.map((d) => d.clicks), 1);
  const totalClicks = data.reduce((s, d) => s + d.clicks, 0);

  if (totalClicks === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 py-12 text-slate-300">
        <BarChart3 className="size-8" />
        <p className="text-xs text-slate-500">최근 30일 동안 접속 기록이 없습니다.</p>
      </div>
    );
  }

  const W = 340, BAR_AREA_H = 90, LABEL_OFFSET = 14;
  const H = BAR_AREA_H + LABEL_OFFSET + 6;
  const barW = Math.floor((W - 8) / DAYS) - 1;
  const step = (W - 8) / DAYS;

  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ overflow: 'visible' }}>
        <line x1={0} y1={4} x2={W} y2={4} stroke="#e2e8f0" strokeWidth={0.5} strokeDasharray="2 2" />
        <text x={2} y={3} fontSize={6.5} fill="#94a3b8">{maxClicks}회</text>
        {data.map((d, i) => {
          const barH = Math.max((d.clicks / maxClicks) * BAR_AREA_H, d.clicks > 0 ? 3 : 0.5);
          const x = 4 + i * step;
          const y = BAR_AREA_H - barH + 4;
          const showLabel = i === 0 || i === DAYS - 1 || (i + 1) % 6 === 0;
          const dateObj = new Date(d.date + 'T00:00:00');
          return (
            <g key={d.date}>
              <rect x={x} y={y} width={Math.max(barW, 2)} height={barH} rx={1.5}
                fill={d.clicks > 0 ? '#3692ff' : '#e2e8f0'} opacity={d.clicks > 0 ? 0.85 : 0.6} />
              {showLabel && (
                <text x={x + barW / 2} y={BAR_AREA_H + LABEL_OFFSET + 2} textAnchor="middle" fontSize={6.5} fill="#94a3b8">
                  {dateObj.getMonth() + 1}/{dateObj.getDate()}
                </text>
              )}
              {d.clicks > 0 && <title>{d.date}: {d.clicks}회</title>}
            </g>
          );
        })}
      </svg>
      <p className="text-center text-[11px] text-slate-500">
        기간 안 총 <strong className="font-extrabold text-slate-700">{totalClicks}회</strong> 접속
      </p>
    </div>
  );
}

/* ───────────── QR 패널 ───────────── */

export interface QrTarget {
  slug: string;
  base_slug: string;
  custom_slug?: string | null;
  title?: string | null;
  /** 정보 상자 아래 줄 (예: 누적 클릭 3회) */
  countLabel?: string;
  count?: number;
  countUnit?: string;
}

/** QR 코드 패널 - QR 은 바뀌지 않는 기본 슬러그로 만든다 */
export function QrDrawer({ target, onClose }: { target: QrTarget | null; onClose: () => void }) {
  const qrSlug = target ? (target.base_slug || target.slug) : '';
  const shortUrl = target ? `${window.location.protocol}//${window.location.host}/${qrSlug}` : '';
  const imgRef = useRef<HTMLImageElement>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* 무시 */ }
  };

  // 화면의 <img> 를 canvas 에 그려 PNG 로 받기
  const handleDownload = async () => {
    if (downloading || !target) return;
    setDownloading(true);
    try {
      const img = imgRef.current;
      if (!img || !img.complete || img.naturalWidth === 0) await new Promise((r) => setTimeout(r, 300));
      const el = imgRef.current!;
      const canvas = document.createElement('canvas');
      canvas.width = el.naturalWidth || 600;
      canvas.height = el.naturalHeight || 600;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(el, 0, 0);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${qrSlug}-qr.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'image/png');
      }
    } finally {
      setTimeout(() => setDownloading(false), 600);
    }
  };

  return (
    <SideDrawer
      open={!!target}
      onClose={onClose}
      icon={<QrCode />}
      title="QR 코드"
      subtitle={target && <SlugLine base={qrSlug} custom={target.custom_slug} />}
    >
      {target && (
        <>
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-xl border-2 border-slate-100 bg-white p-4 shadow-sm">
              <img ref={imgRef} src={`/qr/${encodeURIComponent(qrSlug)}`} alt={`/${qrSlug} QR 코드`} className="block size-56" crossOrigin="anonymous" />
            </div>
            <div className="w-full space-y-1 text-center">
              <p className="text-[11px] font-bold text-slate-500">QR 이 가리키는 주소 (기본 슬러그라 주소를 바꿔도 그대로 씁니다)</p>
              <code className="break-all font-mono text-sm font-bold text-brand-600">{shortUrl}</code>
            </div>
            <div className="flex w-full gap-2">
              <ActionButton full tone={copied ? 'success' : 'soft'} icon={copied ? <Check /> : <Copy />} onClick={handleCopy}>
                {copied ? '복사했습니다' : '주소 복사'}
              </ActionButton>
              <ActionButton full tone="primary" icon={<Download />} loading={downloading} onClick={handleDownload}>PNG 저장</ActionButton>
            </div>
          </div>
          {(target.title || target.countLabel) && (
            <InfoBox>
              {target.title && <InfoRow label="제목">{target.title}</InfoRow>}
              {target.countLabel && (
                <InfoRow label={target.countLabel} big divider>
                  {target.count ?? 0}<span className="ml-1 text-xs font-normal text-slate-400">{target.countUnit ?? '회'}</span>
                </InfoRow>
              )}
            </InfoBox>
          )}
        </>
      )}
    </SideDrawer>
  );
}
