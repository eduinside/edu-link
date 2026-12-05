// src/shared/siteTemplate.ts
// 에듀링크 페이지: 구조화 데이터 → 고정 템플릿 HTML (순수 함수, D1·Hono 의존 없음).
// 서버(공개 스냅샷·초안 미리보기)와 편집기(브라우저 미리보기)가 같은 함수를 쓴다 - docs/editor-perf-research.md §3 A.
// 임의 HTML 주입 경로 없음(§5 보안).

export function escapeHtml(s: string): string {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeHref(url: string): string | null {
    const u = String(url).trim();
    if (/^https?:\/\//i.test(u)) return u;
    return null;
}

// 임베드 HTML 정화: <script>/이벤트핸들러/javascript:는 제거하되 iframe 등 임베드 태그는 허용.
// (소유자 본인이 붙여넣는 임베드 코드용 — 구글폼/패들릿/유튜브 iframe 등)
function sanitizeEmbed(html: string): string {
    return String(html)
        .replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, '')
        .replace(/<\s*script\b[^>]*>/gi, '')
        .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
        .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
        .replace(/\son\w+\s*=\s*[^\s>]+/gi, '')
        .replace(/javascript:/gi, '');
}

// 제한 마크다운 → 안전한 HTML. 입력은 먼저 전부 escape 후 화이트리스트 변환만 적용.
// 지원: # ## ### 제목, **굵게**, *기울임*/_기울임_, [이름](주소), - 목록, 1. 번호 목록, > 인용.
// 링크 주소·그냥 적은 주소는 강조 변환 전에 자리표시로 빼 두어 주소 속 _ * 가 깨지지 않게 한다.
const MD_TOKEN = (i: number) => `\u0000${i}\u0000`;
const MD_TOKEN_RE = /\u0000(\d+)\u0000/g;
const MD_RAW_URL_RE = /https?:\/\/[^\s<)"]+/gi;

function mdEmphasis(t: string): string {
    // 굵게 **x**
    t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    // 기울임 *x*
    t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    // 기울임 _x_ — 낱말 안의 밑줄(snake_case)은 그대로 둔다
    t = t.replace(/(^|[^\p{L}\p{N}_])_([^_\n]+)_(?=$|[^\p{L}\p{N}_])/gu, '$1<em>$2</em>');
    return t;
}

function mdInline(raw: string): string {
    const saved: string[] = [];
    const keep = (html: string) => { saved.push(html); return MD_TOKEN(saved.length - 1); };
    let t = escapeHtml(raw);
    // 링크 [label](http..) — 이름 안의 굵게·기울임은 허용, 주소는 그대로
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
        const href = safeHref(unescapeHtml(url));
        if (!href) return label;
        return keep(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${mdEmphasis(label)}</a>`);
    });
    // 그냥 적은 주소 — 글자 그대로 두었다가 linkifyRawUrls 가 링크로 바꾼다
    t = t.replace(MD_RAW_URL_RE, (u) => keep(u));
    t = mdEmphasis(t);
    return t.replace(MD_TOKEN_RE, (_m, i) => saved[Number(i)] ?? '');
}

export function renderMarkdown(src: string): string {
    const lines = String(src).replace(/\r\n/g, '\n').split('\n');
    const out: string[] = [];
    let list: 'ul' | 'ol' | null = null;
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

    for (const line of lines) {
        const trimmed = line.trimEnd();
        let m: RegExpMatchArray | null;
        if ((m = trimmed.match(/^\s*(#{1,3})\s+(.+)$/))) {
            // # → h2 (페이지 제목이 h1), ## → h3, ### → h4
            closeList();
            const n = m[1].length;
            out.push(`<h${n + 1} class="md-h${n}">${mdInline(m[2].replace(/\s+#+\s*$/, ''))}</h${n + 1}>`);
        } else if ((m = trimmed.match(/^\s*[-*+]\s+(.*)$/))) {
            if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
            out.push(`<li>${mdInline(m[1])}</li>`);
        } else if ((m = trimmed.match(/^\s*(\d{1,4})[.)]\s+(.*)$/))) {
            if (list !== 'ol') {
                closeList();
                const start = Number(m[1]);
                out.push(start !== 1 ? `<ol start="${start}">` : '<ol>');
                list = 'ol';
            }
            out.push(`<li>${mdInline(m[2])}</li>`);
        } else if (/^\s*>\s?/.test(trimmed)) {
            closeList();
            out.push(`<blockquote>${mdInline(trimmed.replace(/^\s*>\s?/, ''))}</blockquote>`);
        } else if (trimmed.trim() === '') {
            closeList();
        } else {
            closeList();
            out.push(`<p>${mdInline(trimmed)}</p>`);
        }
    }
    closeList();
    return out.join('\n');
}

function unescapeHtml(s: string): string {
    return String(s)
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
}

export function linkifyRawUrls(html: string): string {
    const parts = html.split(/(<\/?[a-zA-Z0-9]+[^>]*>)/g);
    for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) {
            parts[i] = parts[i].replace(/(https?:\/\/[^\s<)"]+)/gi, (url) => {
                const rawUrl = unescapeHtml(url);
                const href = safeHref(rawUrl);
                if (!href) return url;
                
                let cleanRawUrl = rawUrl;
                let suffix = '';
                const match = rawUrl.match(/[.,;:?!]+$/);
                if (match) {
                    suffix = match[0];
                    cleanRawUrl = rawUrl.substring(0, rawUrl.length - suffix.length);
                }
                const cleanHref = safeHref(cleanRawUrl);
                if (!cleanHref) return url;
                return `<a href="${escapeHtml(cleanHref)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(cleanRawUrl)}</a>` + escapeHtml(suffix);
            });
        }
    }
    return parts.join('');
}

function formatBytes(n: number): string {
    if (!(n > 0)) return '';
    if (n < 1024) return `${n}B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
    return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}MB`;
}

function renderSection(type: string, content: any): string {
    if (type === 'text') {
        let body = content?.format === 'plain'
            ? `<p>${escapeHtml(content?.text ?? '').replace(/\n/g, '<br>')}</p>`
            : renderMarkdown(content?.text ?? '');
        body = linkifyRawUrls(body);
        return `<section class="sec sec-text">${body}</section>`;
    }
    if (type === 'youtube') {
        const id = String(content?.videoId ?? '');
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return '';
        const start = Number(content?.start) > 0 ? `?start=${Math.floor(Number(content.start))}` : '';
        const title = escapeHtml(content?.title ?? '');
        return `<section class="sec sec-youtube"><div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${id}${start}" title="${title}" loading="lazy" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div></section>`;
    }
    if (type === 'heading') {
        const lvl = content?.level === 3 ? 3 : 2;
        const bg = content?.bg === true ? ' sec-heading-bg' : '';
        return `<section class="sec sec-heading${bg}"><h${lvl}>${escapeHtml(content?.text ?? '')}</h${lvl}></section>`;
    }
    if (type === 'divider') {
        return `<section class="sec sec-divider"><hr></section>`;
    }
    if (type === 'embed') {
        const html = sanitizeEmbed(String(content?.html ?? ''));
        if (!html.trim()) return '';
        return `<section class="sec sec-embed">${html}</section>`;
    }
    if (type === 'link') {
        const href = safeHref(content?.url ?? '');
        if (!href) return '';
        const label = escapeHtml(content?.label ?? '');
        const cls = content?.style === 'link' ? 'btn-link' : 'btn';
        const tab = content?.newTab !== false ? ' target="_blank" rel="noopener noreferrer nofollow"' : '';
        const align = ['center', 'right', 'left'].includes(content?.align) ? content.align : 'left';
        return `<section class="sec sec-link align-${align}"><a class="${cls}" href="${escapeHtml(href)}"${tab}>${label}</a></section>`;
    }
    if (type === 'image') {
        const url = String(content?.url ?? '');
        if (!/^\/media\/[A-Za-z0-9/_.-]+$/.test(url)) return '';
        const alt = escapeHtml(content?.alt ?? '');
        const cap = content?.caption ? `<figcaption>${escapeHtml(content.caption)}</figcaption>` : '';
        const w = ['full', 'wide', 'normal'].includes(content?.width) ? content.width : 'normal';
        return `<section class="sec sec-image img-${w}"><figure><img src="${escapeHtml(url)}" alt="${alt}" loading="lazy">${cap}</figure></section>`;
    }
    if (type === 'file') {
        const url = String(content?.url ?? '');
        if (!/^\/media\/sites\/\d+\/files\/[A-Za-z0-9-]+$/.test(url)) return '';
        const name = String(content?.name ?? '') || '파일';
        const m = name.toLowerCase().match(/\.([a-z0-9]{1,5})$/);
        const ext = m ? m[1].toUpperCase() : 'FILE';
        const size = formatBytes(Number(content?.size) || 0);
        const cap = content?.caption ? `<p class="file-cap">${escapeHtml(content.caption)}</p>` : '';
        return `<section class="sec sec-file"><div class="file-card"><span class="file-ext" aria-hidden="true">${escapeHtml(ext)}</span>`
            + `<div class="file-info"><span class="file-name">${escapeHtml(name)}</span>${size ? `<span class="file-size">${size}</span>` : ''}${cap}</div>`
            + `<a class="btn file-dl" href="${escapeHtml(url)}" download="${escapeHtml(name)}">내려받기</a></div></section>`;
    }
    return '';
}

// 페이지 트리 → 내비 (드롭다운/아코디언 + 모바일 햄버거). 정적 HTML이라 CSS-only 상호작용.
function renderNav(pages: Array<any>, siteSlug: string, currentPage: any): string {
    const roots = pages.filter(p => p.parent_id == null).sort((a, b) => a.sort - b.sort);
    const kids = (id: number) => pages.filter(p => p.parent_id != null && Number(p.parent_id) === Number(id)).sort((a, b) => a.sort - b.sort);
    const hasChildren = pages.length > roots.length;
    if (roots.length <= 1 && !hasChildren) return '';
    const currentRootId = currentPage.parent_id == null ? currentPage.id : currentPage.parent_id;
    const base = `/${encodeURIComponent(siteSlug)}`;
    const rootLink = (p: any) => `${base}/${encodeURIComponent(p.slug)}`;
    // 하위 페이지 경로는 반드시 상위 슬러그를 포함해야 함 (/{slug}/{root}/{child})
    const childLink = (root: any, c: any) => `${base}/${encodeURIComponent(root.slug)}/${encodeURIComponent(c.slug)}`;
    const aClass = (p: any) => p.id === currentPage.id ? ' class="active"' : '';

    const pageLabel = (p: any) => `${p.icon ? p.icon + ' ' : ''}${p.title}`;

    const items = roots.map(root => {
        const ch = kids(root.id);
        const rootActive = root.id === currentRootId;
        const sub = ch.length
            ? `<ul class="nav-sub">${ch.map(c => `<li><a href="${childLink(root, c)}"${aClass(c)}>${escapeHtml(pageLabel(c))}</a></li>`).join('')}</ul>`
            : '';
        const caret = ch.length ? '<span class="nav-caret">▾</span>' : '';
        return `<li class="nav-li${rootActive ? ' active' : ''}${ch.length ? ' has-sub' : ''}"><a href="${rootLink(root)}"${aClass(root)}>${escapeHtml(pageLabel(root))}${caret}</a>${sub}</li>`;
    }).join('');

    return `<input type="checkbox" id="nav-toggle" class="nav-toggle-cb"><label for="nav-toggle" class="nav-toggle" aria-label="메뉴 열기">☰</label><nav class="site-nav"><ul class="nav-list">${items}</ul></nav>`;
}

// 하위(depth1) 페이지의 경로 안내
function renderBreadcrumb(page: any, pages: Array<any>, siteSlug: string): string {
    if (page.parent_id == null) return '';
    const parent = pages.find(p => p.id === page.parent_id);
    if (!parent) return '';
    const base = `/${encodeURIComponent(siteSlug)}`;
    const pageLabel = (p: any) => `${p.icon ? p.icon + ' ' : ''}${p.title}`;
    // depth 최대 2단계이므로 브레드크럼도 상위 › 현재 2단만 노출(사이트 루트 링크 중복 제거)
    return `<nav class="crumb"><a href="${base}/${encodeURIComponent(parent.slug)}">${escapeHtml(pageLabel(parent))}</a><span>›</span><b>${escapeHtml(pageLabel(page))}</b></nav>`;
}

function buildThemeVars(theme: any): { vars: string; fontFamily: string; googleFontLink: string; navPos: 'top' | 'side' | 'right'; headerTitle: string; showTitle: boolean; showNavigation: boolean; showCounter: boolean } {
    const colors = theme?.colors && typeof theme.colors === 'object' ? theme.colors : {};
    const map: Record<string, string> = { primary: '--c-primary', bg: '--c-bg', text: '--c-text', muted: '--c-muted', accent: '--c-accent' };
    const hexRe = /^#[0-9A-Fa-f]{3,8}$/;
    const overrides: string[] = [];
    for (const k of Object.keys(map)) {
        if (typeof colors[k] === 'string' && hexRe.test(colors[k])) overrides.push(`${map[k]}:${colors[k]}`);
    }
    const font = theme?.font && typeof theme.font === 'object' ? theme.font : {};
    const fam = typeof font.family === 'string' && font.family.trim() ? font.family.replace(/["'<>]/g, '') : 'Pretendard';
    let googleFontLink = '';
    if (typeof font.googleFontUrl === 'string') {
        try { const u = new URL(font.googleFontUrl); if (u.protocol === 'https:' && u.hostname === 'fonts.googleapis.com') googleFontLink = `<link rel="stylesheet" href="${escapeHtml(u.toString())}">`; } catch { /* ignore */ }
    }
    const header = theme?.header && typeof theme.header === 'object' ? theme.header : {};
    const footer = theme?.footer && typeof theme.footer === 'object' ? theme.footer : {};
    const counter = theme?.counter && typeof theme.counter === 'object' ? theme.counter : {};
    return {
        vars: overrides.join('; '),
        // 'Pretendard'(편집기 기본값)는 자체 호스팅 가변 글꼴 이름 'Pretendard Variable'로 받는다.
        fontFamily: `'${fam}','Pretendard Variable','Pretendard',-apple-system,'Malgun Gothic',sans-serif`,
        googleFontLink,
        navPos: header.navPosition === 'side' ? 'side' : header.navPosition === 'right' ? 'right' : 'top',
        headerTitle: typeof header.title === 'string' && header.title.trim() ? header.title : '',
        showTitle: header.showTitle !== false,
        showNavigation: footer.showNavigation !== false,
        showCounter: counter.showCounter === true,
    };
}

function renderPageNavigation(currentPage: any, pages: Array<any>, siteSlug: string, showNavigation: boolean): string {
    if (!showNavigation) return '';
    const roots = pages.filter(p => p.parent_id == null).sort((a, b) => a.sort - b.sort);
    const kids = (id: number) => pages.filter(p => p.parent_id != null && Number(p.parent_id) === Number(id)).sort((a, b) => a.sort - b.sort);
    const flatPages: Array<any> = [];
    for (const r of roots) {
        flatPages.push(r);
        flatPages.push(...kids(r.id));
    }
    const curIdx = flatPages.findIndex(p => Number(p.id) === Number(currentPage.id));
    if (curIdx === -1) return '';
    
    const prev = curIdx > 0 ? flatPages[curIdx - 1] : null;
    const next = curIdx < flatPages.length - 1 ? flatPages[curIdx + 1] : null;
    if (!prev && !next) return '';

    const base = `/${encodeURIComponent(siteSlug)}`;
    const getPageLink = (p: any) => {
        if (p.parent_id == null) return `${base}/${encodeURIComponent(p.slug)}`;
        const parent = pages.find(parentPage => Number(parentPage.id) === Number(p.parent_id));
        return parent ? `${base}/${encodeURIComponent(parent.slug)}/${encodeURIComponent(p.slug)}` : `${base}/${encodeURIComponent(p.slug)}`;
    };
    const pageLabel = (p: any) => `${p.icon ? p.icon + ' ' : ''}${p.title}`;

    const prevHtml = prev ? `
        <a href="${getPageLink(prev)}" class="page-nav-card prev">
            <div class="page-nav-icon">
                <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path></svg>
            </div>
            <div style="flex: 1; text-align: right; min-width: 0;">
                <span class="page-nav-label">Previous</span>
                <span class="page-nav-title">${escapeHtml(pageLabel(prev))}</span>
            </div>
        </a>
    ` : `<div></div>`;

    const nextHtml = next ? `
        <a href="${getPageLink(next)}" class="page-nav-card next">
            <div style="flex: 1; text-align: left; min-width: 0;">
                <span class="page-nav-label">Next</span>
                <span class="page-nav-title">${escapeHtml(pageLabel(next))}</span>
            </div>
            <div class="page-nav-icon">
                <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
            </div>
        </a>
    ` : `<div></div>`;

    return `
        <div class="page-nav-container">
            ${prevHtml}
            ${nextHtml}
        </div>
    `;
}

// DB 는 JSON 문자열, 편집기는 이미 풀린 객체를 넘긴다 - 둘 다 받는다.
function parseJson(v: any): any {
    if (v && typeof v === 'object') return v;
    try { return JSON.parse(v || '{}') ?? {}; } catch { return {}; }
}

/** 블록 하나의 HTML (편집기 미리보기 부분 교체용). */
export function renderSectionHtml(s: { type: string; content: any }): string {
    return renderSection(s.type, parseJson(s.content));
}

/** 미리보기 문서에서 블록들을 감싸는 요소 id. 블록마다 data-sec-id 를 단 display:contents 상자로 감싼다. */
export const PREVIEW_SECTIONS_ID = '__secs';

export interface RenderPageOptions {
    /** 편집기 미리보기: 블록을 id 표시 상자로 감싸 블록 단위로 바꿔 끼울 수 있게 한다. 공개 HTML 에는 쓰지 않는다. */
    preview?: boolean;
    /** 게시 전 초안(서버 /preview). preview 도 초안으로 본다. 꼬리말이 '게시 전 미리보기'가 된다. */
    draft?: boolean;
}

/** D1 datetime('now')(UTC, 'YYYY-MM-DD HH:MM:SS') 또는 ISO 문자열 → 한국 시각 'YYYY-MM-DD HH:MM'. 못 읽으면 ''. */
export function formatKstDateTime(v: any): string {
    if (!v) return '';
    let s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
    const t = Date.parse(s);
    if (!Number.isFinite(t)) return '';
    return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

function footerText(site: any, opts: RenderPageOptions): string {
    if (opts.preview || opts.draft) return '게시 전 미리보기';
    const at = formatKstDateTime(site.published_at);
    return at ? `최종 게시: ${at}` : '게시 전';
}

export function renderPage(site: any, page: any, sections: Array<any>, pages: Array<any>, siteSlug: string, opts: RenderPageOptions = {}): string {
    const parts = sections.map(s => renderSectionHtml(s));
    let sectionsHtml = parts.join('\n');
    if (opts.preview && sectionsHtml) {
        sectionsHtml = `<div id="${PREVIEW_SECTIONS_ID}" style="display:contents">`
            + sections.map((s, i) => `<div data-sec-id="${Number(s.id)}" style="display:contents">${parts[i]}</div>`).join('')
            + '</div>';
    }

    const theme: any = parseJson(site.theme);
    const t = buildThemeVars(theme);
    const navSide = t.navPos !== 'top';   // 좌측 또는 우측 사이드바
    const navRight = t.navPos === 'right';
    const headerTitle = t.headerTitle || site.title;

    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(page.title)} · ${escapeHtml(site.title)}</title>
<link rel="stylesheet" href="/fonts/pretendard-1.3.9/pretendardvariable-dynamic-subset.css">
${t.googleFontLink}
<style>
  :root { --c-primary:#5B8DEF; --c-bg:color-mix(in srgb, var(--c-primary) 5%, #FFFFFF); --c-text:#1F2937; --c-muted:#6B7280; --c-border:#E5E7EB; --c-accent:#F472B6; ${t.vars} }
  * { box-sizing: border-box; }
  body { margin:0; font-family:${t.fontFamily}; color:var(--c-text); background:#F8FAFC; line-height:1.7; }
  .layout { ${navSide ? `display:flex; align-items:flex-start; min-height:100vh; ${navRight ? 'flex-direction:row-reverse;' : ''}` : ''} }
  .site-header { background:var(--c-bg); border-bottom:1px solid var(--c-border); padding:18px 20px; ${navSide ? `width:220px; min-height:100vh; display:flex; flex-direction:column; ${navRight ? 'border-left' : 'border-right'}:1px solid var(--c-border); border-bottom:none; flex-shrink:0;` : 'display:flex; align-items:center; flex-wrap:wrap; gap:16px;'} }
  .site-header h1 { margin:0; font-size:1.25rem; }
  .site-header h1 a { color:var(--c-text); text-decoration:none; }
  .site-header-row { ${navSide ? '' : 'display:flex; align-items:center; flex-wrap:wrap; gap:8px;'} }
  .site-nav { margin-top:${navSide ? '18px' : '0'}; }
  .nav-list { list-style:none; margin:0; padding:0; display:flex; gap:4px; flex-wrap:wrap; ${navSide ? 'flex-direction:column;' : ''} }
  .nav-li { position:relative; }
  .nav-li > a { display:inline-flex; align-items:center; gap:4px; color:var(--c-muted); text-decoration:none; font-size:.95rem; padding:6px 10px; border-radius:8px; }
  .nav-li.active > a, .nav-li > a.active, .nav-li > a:hover { color:var(--c-primary); font-weight:600; background:rgba(0,0,0,.03); }
  .nav-caret { font-size:.65em; ${navSide ? 'display:none;' : ''} }
  .nav-sub { list-style:none; margin:0; padding:${navSide ? '2px 0 4px 14px' : '6px'}; ${navSide ? '' : 'position:absolute; top:100%; left:0; min-width:170px; background:var(--c-bg); border:1px solid var(--c-border); border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.08); display:none; z-index:20;'} }
  ${navSide ? '' : '.nav-li.has-sub:hover .nav-sub, .nav-li.has-sub:focus-within .nav-sub { display:block; }'}
  .nav-sub li a { display:block; padding:7px 10px; color:var(--c-text); text-decoration:none; font-size:.9rem; border-radius:6px; }
  .nav-sub li a:hover, .nav-sub li a.active { background:rgba(0,0,0,.04); color:var(--c-primary); font-weight:600; }
  .nav-toggle, .nav-toggle-cb { display:none; }
  .content { flex:1; min-width:0; background:#FFFFFF; min-height:100vh; }
  main { max-width:760px; margin:0 auto; padding:32px 20px 80px; }
  main > .page-title { font-size:1.75rem; margin:0 0 24px; }
  .crumb { font-size:.8rem; color:var(--c-muted); margin:0 0 14px; display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
  .crumb a { color:var(--c-muted); text-decoration:none; } .crumb a:hover { color:var(--c-primary); } .crumb b { color:var(--c-text); }
  .sec { margin:0 0 24px; }
  .sec-text p { margin:0 0 12px; }
  .sec-text a { color:var(--c-primary); }
  .sec-text blockquote { margin:0 0 12px; padding:8px 16px; border-left:3px solid var(--c-primary); color:var(--c-muted); background:#fff; }
  .sec-text ul { margin:0 0 12px; padding-left:22px; }
  .sec-text ol { margin:0 0 12px; padding-left:24px; }
  .sec-text li { margin:2px 0; }
  .sec-text .md-h1 { font-size:1.5rem; font-weight:800; margin:18px 0 10px; }
  .sec-text .md-h2 { font-size:1.25rem; font-weight:700; margin:16px 0 8px; }
  .sec-text .md-h3 { font-size:1.05rem; font-weight:700; margin:14px 0 6px; }
  .sec-heading h2 { font-size:1.9rem; font-weight:800; margin:10px 0; letter-spacing:-.01em; }
  .sec-heading h3 { font-size:1.2rem; font-weight:700; margin:6px 0; color:var(--c-muted); }
  .sec-heading-bg { background:var(--c-primary); border-radius:12px; padding:14px 20px; }
  .sec-heading-bg h2, .sec-heading-bg h3 { color:#fff; margin:0; }
  .sec-divider hr { border:none; border-top:1px solid var(--c-border); margin:8px 0; }
  .sec-embed { overflow:hidden; }
  .sec-embed iframe { max-width:100%; border:0; }
  .sec-embed img { max-width:100%; height:auto; }
  .sec-link .btn { display:inline-block; background:var(--c-primary); color:#fff; padding:10px 22px; border-radius:10px; text-decoration:none; font-weight:600; }
  .sec-link .btn-link { color:var(--c-primary); text-decoration:underline; }
  .sec-link.align-left { text-align:left; } .sec-link.align-center { text-align:center; } .sec-link.align-right { text-align:right; }
  .sec-image figure { margin:0; }
  .sec-image img { width:100%; border-radius:12px; display:block; }
  .sec-image.img-normal { max-width:480px; } .sec-image.img-wide { max-width:680px; } .sec-image.img-full { max-width:100%; }
  .sec-image figcaption { color:var(--c-muted); font-size:.85rem; margin-top:6px; text-align:center; }
  .file-card { display:flex; align-items:center; gap:14px; border:1px solid var(--c-border); border-radius:12px; padding:14px 16px; background:var(--c-bg); }
  .file-ext { flex-shrink:0; width:48px; height:48px; border-radius:10px; background:var(--c-primary); color:#fff; font-size:.72rem; font-weight:800; display:flex; align-items:center; justify-content:center; letter-spacing:.02em; }
  .file-info { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
  .file-name { font-weight:700; color:var(--c-text); overflow-wrap:anywhere; }
  .file-size { font-size:.8rem; color:var(--c-muted); }
  .file-cap { margin:4px 0 0; font-size:.88rem; color:var(--c-muted); }
  .sec-file .file-dl { flex-shrink:0; display:inline-block; background:var(--c-primary); color:#fff; padding:9px 18px; border-radius:10px; text-decoration:none; font-weight:600; font-size:.92rem; }
  @media (max-width:480px) { .file-card { flex-wrap:wrap; } .sec-file .file-dl { width:100%; text-align:center; } }
  .yt { position:relative; width:100%; padding-top:56.25%; border-radius:12px; overflow:hidden; background:#000; }
  .yt iframe { position:absolute; inset:0; width:100%; height:100%; }
  .site-footer { text-align: center; color: #94A3B8; font-size: 10px; padding: 24px 20px; border-top: 1px solid var(--c-border); margin-top: 64px; opacity: 0.85; }
  .page-nav-container { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 48px; border-t: 1px solid var(--c-border); padding-top: 32px; }
  .page-nav-card { display: flex; align-items: center; gap: 16px; background: var(--c-bg); border: 1px solid var(--c-border); border-radius: 12px; padding: 16px 20px; text-decoration: none; transition: all 0.2s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.02); }
  .page-nav-card:hover { border-color: var(--c-primary); box-shadow: 0 4px 12px rgba(0,0,0,0.05); transform: translateY(-1px); }
  .page-nav-label { display: block; font-size: 10px; font-weight: 700; color: var(--c-muted); text-transform: uppercase; letter-spacing: 0.05em; line-height: 1.2; margin-bottom: 4px; }
  .page-nav-title { display: block; font-size: 0.95rem; font-weight: 700; color: var(--c-text); line-height: 1.3; }
  .page-nav-card:hover .page-nav-title { color: var(--c-primary); }
  .page-nav-icon { display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--c-muted); }
  .page-nav-card:hover .page-nav-icon { color: var(--c-primary); }
  .site-counter { display: inline-flex; align-items: center; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:10px; font-weight:700; border-radius:4px; overflow:hidden; border:1px solid var(--c-border); line-height:1; }
  .counter-label { background:#475569; color:#FFFFFF; padding:4px 6px; letter-spacing:0.05em; }
  .counter-val { background:var(--c-primary); color:#FFFFFF; padding:4px 8px; }
  .top-counter { margin-left: auto; align-self: center; }
  .bottom-counter { margin-top: auto; align-self: flex-start; }
  @media (max-width:640px){
    .layout{display:block;}
    .site-header{width:auto;min-height:0;border-right:none;border-bottom:1px solid var(--c-border);display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
    .site-header h1{flex:1;}
    .nav-toggle{display:inline-flex;cursor:pointer;font-size:1.3rem;line-height:1;padding:4px 10px;border:1px solid var(--c-border);border-radius:8px;color:var(--c-text);user-select:none;}
    .site-nav{display:none;flex-basis:100%;margin-top:6px;}
    .nav-toggle-cb:checked ~ .site-nav{display:block;}
    .nav-list{flex-direction:column;gap:2px;}
    .nav-caret{display:none;}
    .nav-sub{position:static;display:block;border:none;box-shadow:none;padding:2px 0 4px 14px;min-width:0;background:transparent;}
    .page-nav-container { grid-template-columns: 1fr; gap: 12px; }
    .bottom-counter { margin-top:0; margin-left:auto; align-self:center; }
  }
</style>
</head>
<body>
  <div class="layout">
    <header class="site-header">
      ${t.showTitle ? `<h1><a href="/${encodeURIComponent(siteSlug)}">${escapeHtml(headerTitle)}</a></h1>` : ''}
      ${navSide
        ? `${renderNav(pages, siteSlug, page)}${t.showCounter ? `<div class="site-counter bottom-counter"><span class="counter-label">VIEWS</span><span class="counter-val">${site.click_count ?? 0}</span></div>` : ''}`
        : `<div class="site-header-row">${renderNav(pages, siteSlug, page)}${t.showCounter ? `<div class="site-counter top-counter"><span class="counter-label">VIEWS</span><span class="counter-val">${site.click_count ?? 0}</span></div>` : ''}</div>`}
    </header>
    <div class="content">
      <main>
        ${renderBreadcrumb(page, pages, siteSlug)}
        <h1 class="page-title">${page.icon ? `<span class="page-icon" style="margin-right:8px; font-size:1.15em; vertical-align: middle;">${page.icon}</span>` : ''}<span style="vertical-align: middle;">${escapeHtml(page.title)}</span></h1>
        ${sectionsHtml || '<p style="color:var(--c-muted)">아직 콘텐츠가 없습니다.</p>'}
        ${renderPageNavigation(page, pages, siteSlug, t.showNavigation)}
      </main>
      <footer class="site-footer">
        ${escapeHtml(footerText(site, opts))}
      </footer>
    </div>
  </div>
</body>
</html>`;
}
