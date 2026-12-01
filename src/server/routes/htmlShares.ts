// src/server/routes/htmlShares.ts
// HTML 공유 API (docs/html-share-plan.md 1단계)
// 기존 `api` Hono 인스턴스(authMiddleware 적용됨)에 등록한다.
// 접속 통계는 기존 GET /api/links/:url_id/stats 를 그대로 쓴다.
import { Hono } from 'hono';
import { isValidCustomSlug } from '../utils/slug';
import {
    HTML_MIN_LEVEL, HTML_KEEP_VERSIONS, htmlPolicyFor, validateHtmlUpload,
    extractHtmlTitle, cleanTitle, generateShareToken, htmlR2Key, htmlCacheKey, cleanReport,
} from '../utils/htmlShare';
import { signPreview, contentOriginFor } from './htmlRender';
import { readApiKey, verifyApiKey } from '../utils/apiKey';
import { normalizeSlug, loadReservedSet, slugTaken, issueBaseSlug, deleteMediaByPrefix, todayKstDateKey } from './sites';

type UserVariables = { user: { id: number; email: string; name: string; level: number } };
type ApiApp = Hono<{ Bindings: Env; Variables: UserVariables }>;

const LEVEL_ERROR = 'HTML 공유는 고급사용자(레벨 3) 이상 권한이 필요합니다.';
const NOT_FOUND = 'HTML 공유를 찾을 수 없거나 권한이 없습니다.';
const SLUG_FORMAT_ERROR = '주소는 4~20자의 영숫자, 한글, 하이픈만 사용할 수 있습니다.';

interface OwnedShare {
    id: number; url_id: number; token: string; current_version: number;
    base_slug: string; custom_slug: string | null; slug: string;
}

async function ownedShare(c: any, id: string | number, userId: number): Promise<OwnedShare | null> {
    return await c.env.DB.prepare(
        `SELECT h.id, h.url_id, h.token, h.current_version, u.base_slug, u.custom_slug, u.slug
         FROM html_shares h JOIN urls u ON u.id = h.url_id
         WHERE h.id = ? AND h.user_id = ?`
    ).bind(id, userId).first();
}

async function dropServeCache(c: any, token: string) {
    try { await c.env.URL_CACHE.delete(htmlCacheKey(token)); } catch { /* KV 실패는 무시 */ }
}

// 업로드 공통: 쿼터 확인 → 파일 검사. 성공 시 본문 바이트와 파일 이름을 돌려준다.
async function readUpload(c: any, user: UserVariables['user'], form: FormData):
    Promise<{ ok: true; bytes: Uint8Array; text: string; fileName: string; quotaKey: string; quotaUsed: number; dailyLimit: number | null } | { ok: false; res: Response }> {
    const policy = htmlPolicyFor(user.level);
    const quotaKey = `html_quota:${user.id}:${todayKstDateKey()}`;
    let quotaUsed = 0;
    if (policy.dailyLimit !== null) {
        try { quotaUsed = Number((await c.env.URL_CACHE.get(quotaKey)) || '0'); } catch { quotaUsed = 0; }
        if (quotaUsed >= policy.dailyLimit) {
            return { ok: false, res: c.json({ success: false, error: `하루 올리기 한도(${policy.dailyLimit}번)를 넘었습니다. 내일 다시 올려 주세요.` }, 429) };
        }
    }
    const file = form.get('file');
    if (!file || typeof file === 'string') {
        return { ok: false, res: c.json({ success: false, error: '파일이 필요합니다.' }, 400) };
    }
    const f = file as File;
    // 큰 파일을 통째로 읽기 전에 크기부터 거른다
    if (f.size > policy.maxFileBytes) {
        return { ok: false, res: c.json({ success: false, error: `파일 크기는 ${Math.round(policy.maxFileBytes / (1024 * 1024))}MB 이하여야 합니다.` }, 400) };
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const check = validateHtmlUpload(bytes, f.name, policy.maxFileBytes);
    if (!check.ok) return { ok: false, res: c.json({ success: false, error: check.error }, 400) };
    return { ok: true, bytes, text: check.text, fileName: f.name.slice(0, 200), quotaKey, quotaUsed, dailyLimit: policy.dailyLimit };
}

function chargeQuota(c: any, quotaKey: string, quotaUsed: number, dailyLimit: number | null) {
    if (dailyLimit === null) return;
    try {
        c.executionCtx.waitUntil(c.env.URL_CACHE.put(quotaKey, String(quotaUsed + 1), { expirationTtl: 60 * 60 * 48 }));
    } catch { /* noop */ }
}

async function putHtml(c: any, key: string, bytes: Uint8Array) {
    await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: 'text/html; charset=utf-8' } });
}

// 최근 HTML_KEEP_VERSIONS 판만 남기고 나머지 R2 객체·행 삭제 (현재 판은 항상 남긴다)
async function pruneVersions(c: any, shareId: number, currentVersion: number) {
    const { results } = await c.env.DB.prepare(
        "SELECT version, r2_key FROM html_share_versions WHERE share_id = ? ORDER BY version DESC"
    ).bind(shareId).all();
    const rows = results as Array<{ version: number; r2_key: string }>;
    const drop = rows.slice(HTML_KEEP_VERSIONS).filter((r) => r.version !== currentVersion);
    if (!drop.length) return;
    try { await c.env.MEDIA.delete(drop.map((r) => r.r2_key)); } catch { /* noop */ }
    await c.env.DB.batch(drop.map((r) =>
        c.env.DB.prepare("DELETE FROM html_share_versions WHERE share_id = ? AND version = ?").bind(shareId, r.version)
    ));
}

// ── 올리기 공용 (대시보드 /api/html-shares 와 키 인증 /api/v1/html 이 같이 쓴다) ──
type Uploader = UserVariables['user'];

// 새로 만들기. form: file, title?, custom_slug|slug?, publish?
export async function createShareFromForm(c: any, user: Uploader, form: FormData): Promise<Response> {
    if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
    if (!c.env.MEDIA) return c.json({ success: false, error: '파일 저장소가 설정되지 않았습니다.' }, 500);
    let r2Key: string | null = null;
    let urlId: number | null = null;
    let shareId: number | null = null;
    try {
        const up = await readUpload(c, user, form);
        if (!up.ok) return up.res;

        const title = cleanTitle(form.get('title')) || extractHtmlTitle(up.text) || cleanTitle(up.fileName.replace(/\.html?$/i, '')) || '제목 없음';

        const reservedSet = await loadReservedSet(c);
        let customSlug: string | null = null;
        const rawSlug = form.get('custom_slug') ?? form.get('slug');
        if (typeof rawSlug === 'string' && rawSlug.trim()) {
            const cs = normalizeSlug(rawSlug);
            if (!isValidCustomSlug(cs)) return c.json({ success: false, error: SLUG_FORMAT_ERROR }, 400);
            if (reservedSet.has(cs.toLowerCase())) return c.json({ success: false, error: '사용할 수 없는 예약 주소입니다.' }, 400);
            if (await slugTaken(c, cs)) return c.json({ success: false, error: '이미 사용 중인 주소입니다.' }, 400);
            customSlug = cs;
        }
        const baseSlug = await issueBaseSlug(c, reservedSet);
        if (!baseSlug) return c.json({ success: false, error: '주소를 만들지 못했습니다. 다시 시도해 주세요.' }, 500);
        const publicSlug = customSlug || baseSlug;

        // 1) R2 본문 (토큰 기준 키라 D1 행보다 먼저 저장 가능)
        const token = generateShareToken();
        r2Key = htmlR2Key(token, 1);
        await putHtml(c, r2Key, up.bytes);

        // 2) urls 행 (kind='html', original_url 은 placeholder — 리다이렉트에 쓰지 않음)
        const urlRes = await c.env.DB.prepare(
            `INSERT INTO urls (slug, base_slug, custom_slug, original_url, title, description, is_public, user_id, kind)
             VALUES (?, ?, ?, ?, ?, '', 0, ?, 'html')`
        ).bind(baseSlug, baseSlug, customSlug, '/' + publicSlug, title, user.id).run();
        urlId = Number(urlRes.meta.last_row_id);

        // 3) html_shares + 첫 판
        // publish=0 이면 미게시로 올린다(미리보기 후 게시). 기본은 바로 게시.
        const isPublic = form.get('publish') === '0' ? 0 : 1;
        const shareRes = await c.env.DB.prepare(
            "INSERT INTO html_shares (user_id, url_id, token, title, current_version, is_public) VALUES (?, ?, ?, ?, 1, ?)"
        ).bind(user.id, urlId, token, title, isPublic).run();
        shareId = Number(shareRes.meta.last_row_id);

        await c.env.DB.batch([
            c.env.DB.prepare(
                "INSERT INTO html_share_versions (share_id, version, r2_key, size, file_name) VALUES (?, 1, ?, ?, ?)"
            ).bind(shareId, r2Key, up.bytes.byteLength, up.fileName),
            c.env.DB.prepare("UPDATE urls SET html_share_id = ? WHERE id = ?").bind(shareId, urlId),
        ]);

        chargeQuota(c, up.quotaKey, up.quotaUsed, up.dailyLimit);
        return c.json({
            success: true, id: shareId, url_id: urlId, token, title,
            base_slug: baseSlug, custom_slug: customSlug, slug: publicSlug, version: 1,
        });
    } catch (err: any) {
        // 중간 실패 시 만든 것 되돌리기
        try {
            if (shareId) await c.env.DB.prepare("DELETE FROM html_shares WHERE id = ?").bind(shareId).run();
            if (urlId) await c.env.DB.prepare("DELETE FROM urls WHERE id = ?").bind(urlId).run();
            if (r2Key) await c.env.MEDIA.delete(r2Key);
        } catch { /* noop */ }
        return c.json({ success: false, error: err.message }, 500);
    }
}

// 새 판 올리기 (같은 주소에서 내용 바꾸기). share 는 소유 확인이 끝난 것.
export async function replaceShareFromForm(c: any, user: Uploader, share: OwnedShare, form: FormData): Promise<Response> {
    if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
    if (!c.env.MEDIA) return c.json({ success: false, error: '파일 저장소가 설정되지 않았습니다.' }, 500);
    let r2Key: string | null = null;
    try {
        const up = await readUpload(c, user, form);
        if (!up.ok) return up.res;

        const maxRow = await c.env.DB.prepare(
            "SELECT COALESCE(MAX(version), 0) AS v FROM html_share_versions WHERE share_id = ?"
        ).bind(share.id).first() as { v: number } | null;
        const version = Number(maxRow?.v || 0) + 1;

        r2Key = htmlR2Key(share.token, version);
        await putHtml(c, r2Key, up.bytes);

        await c.env.DB.batch([
            c.env.DB.prepare(
                "INSERT INTO html_share_versions (share_id, version, r2_key, size, file_name) VALUES (?, ?, ?, ?, ?)"
            ).bind(share.id, version, r2Key, up.bytes.byteLength, up.fileName),
            c.env.DB.prepare(
                "UPDATE html_shares SET current_version = ?, updated_at = datetime('now') WHERE id = ?"
            ).bind(version, share.id),
        ]);
        r2Key = null; // 이후 실패해도 본문은 지우지 않는다

        await pruneVersions(c, share.id, version);
        await dropServeCache(c, share.token);
        chargeQuota(c, up.quotaKey, up.quotaUsed, up.dailyLimit);
        return c.json({ success: true, version, id: share.id, slug: share.custom_slug || share.base_slug });
    } catch (err: any) {
        if (r2Key) { try { await c.env.MEDIA.delete(r2Key); } catch { /* noop */ } }
        return c.json({ success: false, error: err.message }, 500);
    }
}

export function registerHtmlShareRoutes(api: ApiApp) {
    // GET /api/html-shares — 내 목록
    api.get('/html-shares', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const { results } = await c.env.DB.prepare(
                `SELECT h.id, h.title, h.token, h.current_version, h.is_public, h.blocked, h.blocked_reason,
                        h.report_count, h.created_at, h.updated_at,
                        u.id AS url_id, u.slug, u.base_slug, u.custom_slug, u.click_count,
                        v.size, v.file_name,
                        (SELECT COUNT(*) FROM html_share_versions x WHERE x.share_id = h.id) AS version_count
                 FROM html_shares h
                 JOIN urls u ON u.id = h.url_id
                 LEFT JOIN html_share_versions v ON v.share_id = h.id AND v.version = h.current_version
                 WHERE h.user_id = ?
                 ORDER BY h.updated_at DESC`
            ).bind(user.id).all();
            return c.json({ success: true, shares: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // GET /api/html-shares/:id — 상세 + 판 기록
    api.get('/html-shares/:id', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const share = await c.env.DB.prepare(
                `SELECT h.id, h.title, h.token, h.current_version, h.is_public, h.blocked, h.blocked_reason,
                        h.report_count, h.created_at, h.updated_at,
                        u.id AS url_id, u.slug, u.base_slug, u.custom_slug, u.click_count
                 FROM html_shares h JOIN urls u ON u.id = h.url_id
                 WHERE h.id = ? AND h.user_id = ?`
            ).bind(c.req.param('id'), user.id).first();
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);
            const { results: versions } = await c.env.DB.prepare(
                "SELECT version, size, file_name, created_at FROM html_share_versions WHERE share_id = ? ORDER BY version DESC"
            ).bind(share.id).all();
            return c.json({ success: true, share, versions });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // GET /api/html-shares/:id/preview?v=n — 소유자 미리보기 주소 (비공개·이전 판도 1시간 동안 열림)
    api.get('/html-shares/:id/preview', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const share = await ownedShare(c, c.req.param('id'), user.id);
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);
            const v = Number(c.req.query('v') || share.current_version);
            const row = await c.env.DB.prepare(
                "SELECT version FROM html_share_versions WHERE share_id = ? AND version = ?"
            ).bind(share.id, v).first();
            if (!row) return c.json({ success: false, error: '그 판을 찾을 수 없습니다.' }, 404);
            const p = await signPreview(c.env, share.token, v);
            const url = `${contentOriginFor(new URL(c.req.url))}/${share.token}/v${v}?p=${p}`;
            return c.json({ success: true, url, version: v });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // POST /api/html-shares — multipart: file, title?, custom_slug?, publish?
    api.post('/html-shares', async (c) => {
        try {
            return await createShareFromForm(c, c.get('user'), await c.req.formData());
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // PUT /api/html-shares/:id/file — 새 판 올리기 (같은 주소에서 내용 바꾸기)
    api.put('/html-shares/:id/file', async (c) => {
        const user = c.get('user');
        try {
            const share = await ownedShare(c, c.req.param('id'), user.id);
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);
            return await replaceShareFromForm(c, user, share, await c.req.formData());
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // POST /api/html-shares/:id/restore/:version — 이전 판을 현재 판으로
    api.post('/html-shares/:id/restore/:version', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const share = await ownedShare(c, c.req.param('id'), user.id);
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);
            const version = Number(c.req.param('version'));
            const row = await c.env.DB.prepare(
                "SELECT version FROM html_share_versions WHERE share_id = ? AND version = ?"
            ).bind(share.id, version).first();
            if (!row) return c.json({ success: false, error: '그 판을 찾을 수 없습니다.' }, 404);
            await c.env.DB.prepare(
                "UPDATE html_shares SET current_version = ?, updated_at = datetime('now') WHERE id = ?"
            ).bind(version, share.id).run();
            await dropServeCache(c, share.token);
            return c.json({ success: true, version });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // PATCH /api/html-shares/:id — title / is_public / custom_slug
    api.patch('/html-shares/:id', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const share = await ownedShare(c, c.req.param('id'), user.id);
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);
            const body = await c.req.json();
            const { title, is_public, custom_slug } = body ?? {};

            if (custom_slug !== undefined) {
                let next: string | null = null;
                if (custom_slug && String(custom_slug).trim()) {
                    const cs = normalizeSlug(custom_slug);
                    if (cs !== share.base_slug) {
                        if (!isValidCustomSlug(cs)) return c.json({ success: false, error: SLUG_FORMAT_ERROR }, 400);
                        const reservedSet = await loadReservedSet(c);
                        if (reservedSet.has(cs.toLowerCase())) return c.json({ success: false, error: '사용할 수 없는 예약 주소입니다.' }, 400);
                        if (await slugTaken(c, cs, share.url_id)) return c.json({ success: false, error: '이미 사용 중인 주소입니다.' }, 400);
                        next = cs;
                    }
                }
                await c.env.DB.prepare(
                    "UPDATE urls SET custom_slug = ?, original_url = ?, updated_at = datetime('now') WHERE id = ?"
                ).bind(next, '/' + (next || share.base_slug), share.url_id).run();
                if (share.custom_slug && share.custom_slug !== next) {
                    try { await c.env.URL_CACHE.delete(share.custom_slug); } catch { /* noop */ }
                }
            }

            const sets: string[] = [];
            const binds: any[] = [];
            if (title !== undefined) {
                const t = cleanTitle(title);
                if (!t) return c.json({ success: false, error: '제목이 비어 있습니다.' }, 400);
                sets.push('title = ?'); binds.push(t);
                await c.env.DB.prepare("UPDATE urls SET title = ? WHERE id = ?").bind(t, share.url_id).run();
            }
            if (is_public !== undefined) {
                sets.push('is_public = ?'); binds.push(is_public ? 1 : 0);
            }
            if (sets.length) {
                sets.push("updated_at = datetime('now')");
                await c.env.DB.prepare(`UPDATE html_shares SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, share.id).run();
            }
            await dropServeCache(c, share.token);
            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // DELETE /api/html-shares/:id — R2 본문 전부 + 행 + urls 회수
    api.delete('/html-shares/:id', async (c) => {
        const user = c.get('user');
        if (user.level < HTML_MIN_LEVEL) return c.json({ success: false, error: LEVEL_ERROR }, 403);
        try {
            const share = await ownedShare(c, c.req.param('id'), user.id);
            if (!share) return c.json({ success: false, error: NOT_FOUND }, 404);

            await deleteMediaByPrefix(c, `html/${share.token}/`);
            await c.env.DB.batch([
                c.env.DB.prepare("DELETE FROM html_share_reports WHERE share_id = ?").bind(share.id),
                c.env.DB.prepare("DELETE FROM html_share_versions WHERE share_id = ?").bind(share.id),
                c.env.DB.prepare("DELETE FROM click_logs WHERE url_id = ?").bind(share.url_id),
                c.env.DB.prepare("DELETE FROM html_shares WHERE id = ?").bind(share.id),
                c.env.DB.prepare("DELETE FROM urls WHERE id = ?").bind(share.url_id),
            ]);
            await dropServeCache(c, share.token);
            for (const s of [share.slug, share.base_slug, share.custom_slug]) {
                if (s) { try { await c.env.URL_CACHE.delete(s); } catch { /* noop */ } }
            }
            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });
}

// ─────────────────────────────────────────────────────────────
// 4단계: 신고(비로그인) + 관리자 공개 중지
// ─────────────────────────────────────────────────────────────

type PublicApp = Hono<{ Bindings: Env }>;

async function sha256Hex(s: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// POST /api/html-report — 띠의 '신고' 창에서 부른다. app 에 직접 등록(로그인 미들웨어보다 먼저).
export function registerHtmlReportRoute(app: PublicApp) {
    app.post('/api/html-report', async (c) => {
        try {
            const body = await c.req.json().catch(() => ({}));
            const token = String((body as any)?.token ?? '');
            const cleaned = cleanReport((body as any)?.reason, (body as any)?.detail);
            if (!/^[A-Za-z0-9]{8,32}$/.test(token) || !cleaned) {
                return c.json({ success: false, error: '신고 내용을 다시 확인해 주세요.' }, 400);
            }
            const share = await c.env.DB.prepare("SELECT id FROM html_shares WHERE token = ?").bind(token).first<{ id: number }>();
            if (!share) return c.json({ success: false, error: '없는 파일입니다.' }, 404);

            const ipHash = await sha256Hex(c.req.header('cf-connecting-ip') || 'unknown');
            // 같은 사람(IP)이 같은 파일을 하루에 여러 번 신고해도 한 번으로 센다
            const dedupKey = `html_report:${share.id}:${ipHash.slice(0, 16)}`;
            try {
                if (await c.env.URL_CACHE.get(dedupKey)) return c.json({ success: true, duplicate: true });
            } catch { /* KV 실패 시 그냥 기록 */ }

            await c.env.DB.batch([
                c.env.DB.prepare("INSERT INTO html_share_reports (share_id, reason, detail, ip_hash) VALUES (?, ?, ?, ?)")
                    .bind(share.id, cleaned.reason, cleaned.detail || null, ipHash),
                c.env.DB.prepare("UPDATE html_shares SET report_count = report_count + 1 WHERE id = ?").bind(share.id),
            ]);
            try { await c.env.URL_CACHE.put(dedupKey, '1', { expirationTtl: 60 * 60 * 24 }); } catch { /* noop */ }
            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });
}

// /api/admin/html-shares — adminApi(최고관리자 확인됨)에 등록
export function registerHtmlShareAdminRoutes(adminApi: ApiApp) {
    // 전체 목록 (신고 많은 순 → 최근 수정 순)
    adminApi.get('/html-shares', async (c) => {
        try {
            const { results } = await c.env.DB.prepare(
                `SELECT h.id, h.title, h.token, h.current_version, h.is_public, h.blocked, h.blocked_reason,
                        h.report_count, h.created_at, h.updated_at,
                        u.id AS url_id, u.slug, u.base_slug, u.custom_slug, u.click_count,
                        us.name AS owner_name, us.email AS owner_email,
                        v.size
                 FROM html_shares h
                 JOIN urls u ON u.id = h.url_id
                 LEFT JOIN users us ON us.id = h.user_id
                 LEFT JOIN html_share_versions v ON v.share_id = h.id AND v.version = h.current_version
                 ORDER BY h.report_count DESC, h.updated_at DESC
                 LIMIT 500`
            ).all();
            return c.json({ success: true, shares: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 신고 내역
    adminApi.get('/html-shares/:id/reports', async (c) => {
        try {
            const { results } = await c.env.DB.prepare(
                "SELECT id, reason, detail, created_at FROM html_share_reports WHERE share_id = ? ORDER BY created_at DESC LIMIT 100"
            ).bind(c.req.param('id')).all();
            return c.json({ success: true, reports: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 공개 중지 / 해제 (+ 신고 수 초기화)
    adminApi.patch('/html-shares/:id', async (c) => {
        try {
            const body = await c.req.json();
            const share = await c.env.DB.prepare("SELECT id, token FROM html_shares WHERE id = ?")
                .bind(c.req.param('id')).first<{ id: number; token: string }>();
            if (!share) return c.json({ success: false, error: '없는 파일입니다.' }, 404);
            const sets: string[] = [];
            const binds: any[] = [];
            if (body?.blocked !== undefined) {
                const blocked = body.blocked ? 1 : 0;
                sets.push('blocked = ?', 'blocked_reason = ?');
                binds.push(blocked, blocked ? (String(body.reason ?? '').trim().slice(0, 200) || null) : null);
            }
            if (body?.reset_reports) sets.push('report_count = 0');
            if (!sets.length) return c.json({ success: false, error: '바꿀 내용이 없습니다.' }, 400);
            await c.env.DB.prepare(`UPDATE html_shares SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, share.id).run();
            if (body?.reset_reports) {
                await c.env.DB.prepare("DELETE FROM html_share_reports WHERE share_id = ?").bind(share.id).run();
            }
            await dropServeCache(c, share.token);
            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });
}

// ─────────────────────────────────────────────────────────────
// 로컬에서 바로 올리기: /api/v1/html (API 키, 범위 'html' 또는 'all')
// docs/html-publish-cli-plan.md
// ─────────────────────────────────────────────────────────────
export function registerHtmlV1Routes(app: PublicApp) {
    const auth = async (c: any) => {
        const r = await verifyApiKey(c.env.DB, readApiKey((n: string) => c.req.header(n)), 'html', HTML_MIN_LEVEL);
        if (!r.ok) {
            // 본문을 읽지 않고 응답하면 같은 연결의 다음 요청이 깨질 수 있어 비워 둔다
            if (c.req.method !== 'GET') { try { await c.req.arrayBuffer(); } catch { /* noop */ } }
            return { res: c.json({ success: false, error: r.error }, r.status) };
        }
        try {
            c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").bind(r.owner.keyId).run());
        } catch { /* noop */ }
        return { user: r.owner.user };
    };
    const origin = (c: any) => new URL(c.req.url).origin;

    // GET /api/v1/html — 키 주인의 목록
    app.get('/api/v1/html', async (c) => {
        const a = await auth(c);
        if ('res' in a) return a.res;
        const { results } = await c.env.DB.prepare(
            `SELECT h.id, h.title, h.current_version, h.is_public, h.blocked, h.updated_at,
                    u.base_slug, u.custom_slug, u.click_count
             FROM html_shares h JOIN urls u ON u.id = h.url_id
             WHERE h.user_id = ? ORDER BY h.updated_at DESC`
        ).bind(a.user.id).all();
        const o = origin(c);
        return c.json({ success: true, shares: (results as any[]).map((r) => ({ ...r, url: `${o}/${r.custom_slug || r.base_slug}` })) });
    });

    // POST /api/v1/html — 새로 만들기 (multipart: file, title?, slug?, publish?)
    app.post('/api/v1/html', async (c) => {
        const a = await auth(c);
        if ('res' in a) return a.res;
        try {
            const res = await createShareFromForm(c, a.user, await c.req.formData());
            return await withUrl(res, origin(c));
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // PUT /api/v1/html/:slug — 그 주소에 새 판 (multipart: file)
    app.put('/api/v1/html/:slug', async (c) => {
        const a = await auth(c);
        if ('res' in a) return a.res;
        try {
            // 본문을 먼저 읽는다. 읽지 않고 404 를 주면 keep-alive 연결이 깨져 다음 요청(POST)이 실패한다.
            const form = await c.req.formData();
            const slug = normalizeSlug(c.req.param('slug'));
            const share = await c.env.DB.prepare(
                `SELECT h.id, h.url_id, h.token, h.current_version, u.base_slug, u.custom_slug, u.slug
                 FROM html_shares h JOIN urls u ON u.id = h.url_id
                 WHERE (u.base_slug = ? OR u.custom_slug = ? OR u.slug = ?) AND h.user_id = ?`
            ).bind(slug, slug, slug, a.user.id).first<OwnedShare>();
            if (!share) return c.json({ success: false, error: '그 주소의 내 HTML 공유가 없습니다.' }, 404);
            const res = await replaceShareFromForm(c, a.user, share, form);
            return await withUrl(res, origin(c));
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });
}

// 성공 응답에 공개 주소(url)를 붙인다
async function withUrl(res: Response, origin: string): Promise<Response> {
    if (!res.ok) return res;
    const data: any = await res.json();
    if (data?.slug) data.url = `${origin}/${data.slug}`;
    return new Response(JSON.stringify(data), { status: res.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
