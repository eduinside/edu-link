// src/client/pages/NoticesTab.tsx
// 대시보드 > 공지사항. 찾기·중요 거르기·새 글 표시·본문 링크. docs/guide-notices-plan.md
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone, Search, X, ChevronDown, Pin, ChevronsUpDown } from 'lucide-react';

export interface NoticeItem { id: number; title: string; content: string; is_pinned: number; created_at: string }

const NEW_DAYS = 7;

/** DB(UTC) 시각 → Date */
function toDate(s: string): Date | null {
  if (!s) return null;
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') || s.includes('+') ? '' : 'Z'));
  return isNaN(d.getTime()) ? null : d;
}

/** '2026. 12. 06.(토)' */
function fmtDay(s: string): string {
  const d = toDate(s);
  if (!d) return '-';
  return d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
}

const isNew = (s: string) => {
  const d = toDate(s);
  return !!d && Date.now() - d.getTime() < NEW_DAYS * 86_400_000;
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** 본문 속 http(s) 주소를 링크로 바꾼다. */
function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"')\]]+)/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1
        ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
            className="break-all font-medium text-brand-600 underline underline-offset-2 hover:text-brand-700">{p}</a>
        : <React.Fragment key={i}>{p}</React.Fragment>))}
    </>
  );
}

export default function NoticesTab({ notices, loading }: { notices: NoticeItem[]; loading?: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  // 처음에는 가장 위 글(고정 글이 있으면 그 글)을 펼쳐 둔다
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const opened = useRef(false);

  const sorted = useMemo(
    () => [...notices].sort((a, b) => (b.is_pinned - a.is_pinned) || String(b.created_at).localeCompare(String(a.created_at))),
    [notices],
  );
  useEffect(() => {
    if (opened.current || sorted.length === 0) return;
    opened.current = true;
    setOpen(new Set([sorted[0].id]));
  }, [sorted]);
  const q = norm(query);
  const list = sorted.filter((n) => (filter === 'all' || n.is_pinned === 1) && (!q || norm(n.title + n.content).includes(q)));
  const pinnedCount = notices.filter((n) => n.is_pinned === 1).length;
  const allOpen = list.length > 0 && list.every((n) => open.has(n.id));

  const toggle = (id: number) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setOpen(allOpen ? new Set() : new Set(list.map((n) => n.id)));

  return (
    <div className="animate-fade-in max-w-4xl space-y-4">
      {/* 도구 막대 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="공지 제목이나 내용으로 찾기" aria-label="공지사항 찾기"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="찾기 지우기"
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold" role="group" aria-label="공지 거르기">
          {([['all', `전체 ${notices.length}`], ['pinned', `중요 ${pinnedCount}`]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={`rounded-md px-3 py-1.5 transition-colors ${filter === k ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              {label}
            </button>
          ))}
        </div>
        {list.length > 1 && (
          <button type="button" onClick={toggleAll}
            className="flex h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            <ChevronsUpDown className="size-3.5" />{allOpen ? '모두 접기' : '모두 펼치기'}
          </button>
        )}
      </div>

      {q && <p className="text-xs text-slate-500">'{query.trim()}' 찾기 결과 {list.length}개</p>}

      {loading && notices.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500 shadow-sm">불러오는 중...</p>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-center shadow-sm">
          <Megaphone className="size-10 text-slate-200" />
          <p className="text-sm text-slate-500">
            {notices.length === 0 ? '아직 공지사항이 없습니다.' : q ? '찾는 공지가 없습니다. 다른 낱말로 찾아보세요.' : '중요 공지가 없습니다.'}
          </p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
          {list.map((n) => {
            const isOpen = open.has(n.id);
            return (
              <li key={n.id} className={n.is_pinned === 1 ? 'bg-amber-50/40' : ''}>
                <button type="button" onClick={() => toggle(n.id)} aria-expanded={isOpen}
                  className="flex w-full items-start gap-3 px-5 py-4 text-left hover:bg-slate-50/80">
                  <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${n.is_pinned === 1 ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-500'}`}>
                    {n.is_pinned === 1 ? <Pin className="size-4" /> : <Megaphone className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {n.is_pinned === 1 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">중요</span>}
                      {isNew(n.created_at) && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-600">새 글</span>}
                      <span className="text-sm font-bold text-slate-800">{n.title}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">{fmtDay(n.created_at)}</span>
                    {!isOpen && n.content && (
                      <span className="mt-1 block truncate text-xs text-slate-500">{n.content.replace(/\s+/g, ' ')}</span>
                    )}
                  </span>
                  <ChevronDown className={`mt-1 size-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="animate-fade-in whitespace-pre-line break-words px-5 pb-5 pl-16 text-sm leading-relaxed text-slate-600">
                    <Linkify text={n.content} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
