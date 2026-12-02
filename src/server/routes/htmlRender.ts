// src/server/routes/htmlRender.ts
// HTML 공유 2단계: 내용 서빙(u.dgedu.link) + 띠·iframe 껍데기(dgedu.link/{slug})
// 보안 모델은 docs/html-share-plan.md §1. 사용자 HTML 은 절대 메인 출처에서 응답하지 않는다.
import type { Context } from 'hono';
import { htmlCacheKey, REPORT_REASONS } from '../utils/htmlShare';

type AnyCtx = Context<{ Bindings: Env }, any, any>;

const CONTENT_PREFIX = 'u.';
const PREVIEW_TTL_SEC = 60 * 60; // 미리보기 서명 1시간

// ── 출처 계산 ────────────────────────────────────────────
// 메인 host 앞에 'u.' 을 붙인 곳이 내용 host. dgedu.link ↔ u.dgedu.link, localhost:8787 ↔ u.localhost:8787
export function isContentHost(url: URL): boolean {
    return url.hostname.startsWith(CONTENT_PREFIX);
}
export function contentOriginFor(url: URL): string {
    return `${url.protocol}//${CONTENT_PREFIX}${url.host}`;
}
function parentOriginFor(url: URL): string {
    return `${url.protocol}//${url.host.slice(CONTENT_PREFIX.length)}`;
}

// ── 미리보기 서명 (비공개 판·이전 판을 소유자에게만 보여 주기) ──
// u 호스트에는 로그인 쿠키가 가지 않으므로, API 가 발급한 짧은 서명으로 확인한다.
async function hmacHex(secret: string, msg: string): Promise<string> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
    return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function previewSecret(env: any): string {
    return (env.JWT_SECRET || 'edulink_jwt_secret_key_2026_xyz') + ':html-preview';
}
export async function signPreview(env: any, token: string, version: number): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + PREVIEW_TTL_SEC;
    const sig = await hmacHex(previewSecret(env), `${token}:${version}:${exp}`);
    return `${exp}.${sig.slice(0, 32)}`;
}
async function verifyPreview(env: any, token: string, version: number, p: string | undefined): Promise<boolean> {
    if (!p) return false;
    const [expStr, sig] = p.split('.');
    const exp = Number(expStr);
    if (!exp || !sig || exp < Math.floor(Date.now() / 1000)) return false;
    const want = (await hmacHex(previewSecret(env), `${token}:${version}:${exp}`)).slice(0, 32);
    if (want.length !== sig.length) return false;
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
    return diff === 0;
}

// ── 공개 정보 조회 (KV → D1) ─────────────────────────────
interface ServeInfo { id: number; v: number; ok: boolean; slug: string }

async function loadServeInfo(c: AnyCtx, token: string): Promise<ServeInfo | null> {
    const key = htmlCacheKey(token);
    try {
        const cached = await c.env.URL_CACHE.get(key);
        if (cached) return JSON.parse(cached) as ServeInfo;
    } catch { /* KV 실패 → D1 */ }
    const row = await c.env.DB.prepare(
        `SELECT h.id, h.current_version, h.is_public, h.blocked, u.base_slug, u.custom_slug
         FROM html_shares h JOIN urls u ON u.id = h.url_id WHERE h.token = ?`
    ).bind(token).first<{ id: number; current_version: number; is_public: number; blocked: number; base_slug: string; custom_slug: string | null }>();
    if (!row) return null;
    const info: ServeInfo = {
        id: row.id, v: row.current_version,
        ok: row.is_public === 1 && row.blocked === 0,
        slug: row.custom_slug || row.base_slug,
    };
    try { await c.env.URL_CACHE.put(key, JSON.stringify(info), { expirationTtl: 60 * 60 * 24 }); } catch { /* noop */ }
    return info;
}

// ── 내용 host 전용 처리 ──────────────────────────────────
// GET /{token}/v{n}  만 응답. 그 밖의 경로는 모두 404 (API·SPA·리다이렉트 없음).
export async function handleContentHost(c: AnyCtx): Promise<Response> {
    const url = new URL(c.req.url);
    const notFound = () => new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return notFound();
    if (url.pathname === '/robots.txt') {
        return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
    }
    const m = /^\/([A-Za-z0-9]{8,32})\/v(\d{1,6})$/.exec(url.pathname);
    if (!m) return notFound();
    const token = m[1];
    const version = Number(m[2]);

    try {
        const info = await loadServeInfo(c, token);
        if (!info) return notFound();

        const isPreview = await verifyPreview(c.env, token, version, url.searchParams.get('p') ?? undefined);
        if (!isPreview) {
            // 공개 접근은 '공개·차단 아님·현재 판' 만
            if (!info.ok || version !== info.v) return notFound();
            // iframe 밖에서 직접 열면 띠(신고 버튼)가 있는 메인 주소로 보낸다
            if (c.req.header('sec-fetch-dest') === 'document') {
                return Response.redirect(`${parentOriginFor(url)}/${encodeURIComponent(info.slug)}`, 302);
            }
        }

        const ver = await c.env.DB.prepare(
            "SELECT r2_key FROM html_share_versions WHERE share_id = ? AND version = ?"
        ).bind(info.id, version).first<{ r2_key: string }>();
        if (!ver || !c.env.MEDIA) return notFound();
        const obj = await c.env.MEDIA.get(ver.r2_key);
        if (!obj) return notFound();

        return new Response(c.req.method === 'HEAD' ? null : obj.body, {
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Content-Security-Policy': `frame-ancestors ${parentOriginFor(url)}`,
                'X-Content-Type-Options': 'nosniff',
                'X-Robots-Tag': 'noindex, nofollow',
                'Referrer-Policy': 'strict-origin-when-cross-origin',
                'Cache-Control': isPreview ? 'private, no-store' : 'public, max-age=60',
            },
        });
    } catch (err) {
        console.error('[html-content] error:', err);
        return new Response('Server Error', { status: 500 });
    }
}

// ── 메인 host: 띠 + iframe 껍데기 ─────────────────────────
function esc(s: string): string {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function noticePage(title: string, message: string, status: number): Response {
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - 에듀링크</title><meta name="robots" content="noindex">
<style>body{margin:0;font-family:'Pretendard',-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#F8FAFC;color:#1F2937}
.box{text-align:center;padding:24px}h1{font-size:1.25rem;margin:0 0 8px}p{color:#6B7280;margin:0 0 20px}a{color:#2563EB;font-weight:600;text-decoration:none}</style></head>
<body><div class="box"><h1>${esc(title)}</h1><p>${esc(message)}</p><a href="/">에듀링크 홈으로</a></div></body></html>`;
    return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function serveHtmlShell(c: AnyCtx, urlId: number): Promise<Response> {
    const share = await c.env.DB.prepare(
        `SELECT h.id, h.token, h.title, h.current_version, h.is_public, h.blocked, v.created_at AS version_at
         FROM html_shares h
         LEFT JOIN html_share_versions v ON v.share_id = h.id AND v.version = h.current_version
         WHERE h.url_id = ?`
    ).bind(urlId).first<{ id: number; token: string; title: string; current_version: number; is_public: number; blocked: number; version_at: string | null }>();

    if (!share) return noticePage('없는 주소입니다', '주소를 다시 확인해 주세요.', 404);
    if (share.blocked === 1) return noticePage('공개가 중지된 파일입니다', '관리자가 이 파일의 공개를 중지했습니다.', 410);
    if (share.is_public !== 1) return noticePage('게시되지 않은 파일입니다', '만든 사람이 아직 게시하지 않았거나 게시를 해제했습니다.', 404);

    recordClick(c, urlId);

    const url = new URL(c.req.url);
    const src = `${contentOriginFor(url)}/${share.token}/v${share.current_version}`;
    const title = esc(share.title);
    const updatedAt = fmtKst(share.version_at);
    const reasonRadios = Object.entries(REPORT_REASONS)
        .map(([k, label]) => `<label><input type="radio" name="reason" value="${k}"> ${esc(label)}</label>`).join('');
    const html = `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta property="og:title" content="${title}"><meta property="og:site_name" content="에듀링크">
<link rel="icon" href="/favicon.ico">
<style>
:root{--bar:#FFFFFF;--line:#E5E7EB;--ink:#1F2937;--muted:#6B7280;--brand:#2563EB}
@media (prefers-color-scheme:dark){:root{--bar:#111827;--line:#1F2937;--ink:#F3F4F6;--muted:#9CA3AF;--brand:#60A5FA}}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:var(--bar)}
body{display:flex;flex-direction:column;font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Malgun Gothic',sans-serif;color:var(--ink)}
.bar{flex:0 0 auto;height:40px;display:flex;align-items:center;gap:10px;padding:0 12px;border-bottom:1px solid var(--line);background:var(--bar);font-size:13px}
.home{display:flex;align-items:center;gap:6px;color:var(--ink);text-decoration:none;font-weight:700;flex:0 0 auto}
.home img{width:20px;height:20px}
.sep{width:1px;height:16px;background:var(--line);flex:0 0 auto}
.title{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.note{color:var(--muted);font-size:12px;white-space:nowrap;flex:0 0 auto}
.sp{flex:1}
.btn{flex:0 0 auto;border:1px solid var(--line);background:transparent;color:var(--ink);border-radius:6px;height:28px;padding:0 10px;font:inherit;font-size:12px;cursor:pointer}
.btn:hover{border-color:var(--brand);color:var(--brand)}
iframe{flex:1 1 auto;width:100%;border:0;display:block;background:#FFFFFF}
@media (max-width:640px){.note,.home span{display:none}}
dialog{border:1px solid var(--line);border-radius:12px;padding:20px;width:min(420px,calc(100vw - 32px));background:var(--bar);color:var(--ink)}
dialog::backdrop{background:rgba(15,23,42,.45)}
dialog h2{font-size:16px;margin:0 0 4px}dialog .sub{font-size:12px;color:var(--muted);margin:0 0 12px}
dialog label{display:flex;gap:8px;align-items:center;font-size:13px;padding:4px 0;cursor:pointer}
dialog textarea{width:100%;margin-top:8px;border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit;font-size:13px;background:transparent;color:inherit;resize:vertical}
dialog .row{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
dialog .msg{font-size:12px;min-height:16px;margin:8px 0 0;color:var(--brand)}
.btn.pri{background:var(--brand);border-color:var(--brand);color:#fff}
.info{position:relative;flex:0 0 auto}
.tip{position:absolute;right:0;top:34px;z-index:10;min-width:200px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bar);color:var(--ink);box-shadow:0 8px 24px rgba(15,23,42,.15);font-size:12px;line-height:1.6;white-space:nowrap}
.tip[hidden]{display:none}
.tip b{display:block;font-size:11px;color:var(--muted);font-weight:600}
.tip .when{font-size:13px;font-weight:600}
</style></head>
<body>
<header class="bar">
  <a class="home" href="/" title="에듀링크"><img src="/edulink_logo.png" alt=""><span>에듀링크</span></a>
  <span class="sep"></span>
  <span class="title">${title}</span>
  <span class="note">사용자가 올린 파일</span>
  <span class="sp"></span>
  <span class="info">
    <button class="btn" type="button" id="up" aria-expanded="false" aria-controls="upt">업데이트</button>
    <span class="tip" id="upt" role="tooltip" hidden><b>마지막 업데이트</b><span class="when">${esc(updatedAt)}</span><br>${share.current_version}번째 판</span>
  </span>
  <button class="btn" type="button" id="fs">전체 화면</button>
  <button class="btn" type="button" id="rp">신고</button>
</header>
<dialog id="rd">
  <form id="rf" method="dialog">
    <h2>이 파일 신고하기</h2>
    <p class="sub">관리자가 확인하고 문제가 있으면 공개를 중지합니다. 신고한 사람은 알려지지 않습니다.</p>
    ${reasonRadios}
    <textarea name="detail" maxlength="300" rows="3" placeholder="자세한 내용 (선택)"></textarea>
    <p class="msg" id="rm" role="status"></p>
    <div class="row"><button class="btn" type="button" id="rc">닫기</button><button class="btn pri" type="submit" id="rs">신고 보내기</button></div>
  </form>
</dialog>
<iframe id="app" src="${esc(src)}" title="${title}"
  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
  allow="fullscreen; clipboard-write; autoplay"></iframe>
<script>
(function(){var b=document.getElementById('up'),t=document.getElementById('upt');
function set(o){t.hidden=!o;b.setAttribute('aria-expanded',o?'true':'false');}
b.addEventListener('click',function(e){e.stopPropagation();set(t.hidden);});
document.addEventListener('click',function(e){if(!t.hidden&&!t.contains(e.target))set(false);});
document.addEventListener('keydown',function(e){if(e.key==='Escape')set(false);});
window.addEventListener('blur',function(){set(false);});})();
document.getElementById('fs').addEventListener('click',function(){var f=document.getElementById('app');(f.requestFullscreen||f.webkitRequestFullscreen||function(){}).call(f);});
(function(){var d=document.getElementById('rd'),f=document.getElementById('rf'),m=document.getElementById('rm'),b=document.getElementById('rs');
document.getElementById('rp').addEventListener('click',function(){m.textContent='';b.disabled=false;f.reset();d.showModal();});
document.getElementById('rc').addEventListener('click',function(){d.close();});
f.addEventListener('submit',function(e){e.preventDefault();var r=f.querySelector('input[name=reason]:checked');if(!r){m.textContent='신고 이유를 골라 주세요.';return;}
b.disabled=true;m.textContent='보내는 중...';
fetch('/api/html-report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:${JSON.stringify(share.token)},reason:r.value,detail:f.detail.value})})
.then(function(x){return x.json();}).then(function(j){if(j.success){m.textContent='신고를 받았습니다. 고맙습니다.';setTimeout(function(){d.close();},1500);}else{m.textContent=j.error||'보내지 못했습니다.';b.disabled=false;}})
.catch(function(){m.textContent='보내지 못했습니다. 잠시 뒤 다시 해 주세요.';b.disabled=false;});});})();
</script>
</body></html>`;
    return new Response(html, {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Frame-Options': 'SAMEORIGIN',
        },
    });
}

// D1 UTC 'YYYY-MM-DD HH:MM:SS' → 한국 시간 '2026년 12월 2일 07:37'
export function fmtKst(utc: string | null | undefined): string {
    if (!utc) return '알 수 없음';
    const d = new Date(utc.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? '' : 'Z'));
    if (isNaN(d.getTime())) return '알 수 없음';
    const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}

// 클릭 통계 (기존 링크와 같은 click_logs). 실패해도 화면은 나간다.
function recordClick(c: AnyCtx, urlId: number) {
    const ua = c.req.header('user-agent') || '';
    const referer = c.req.header('referer') || '';
    const country = c.req.header('cf-ipcountry') || 'unknown';
    const ip = c.req.header('cf-connecting-ip') || 'unknown';
    try {
        c.executionCtx.waitUntil((async () => {
            try {
                const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';
                const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
                const ipHash = Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
                await c.env.DB.batch([
                    c.env.DB.prepare("UPDATE urls SET click_count = click_count + 1 WHERE id = ?").bind(urlId),
                    c.env.DB.prepare(
                        "INSERT INTO click_logs (url_id, ip_hash, country, referer, user_agent, device_type) VALUES (?, ?, ?, ?, ?, ?)"
                    ).bind(urlId, ipHash, country, referer, ua, device),
                ]);
            } catch (e) { console.error('[html-shell] click log failed:', e); }
        })());
    } catch { /* noop */ }
}
