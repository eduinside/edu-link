// src/server/routes/links.ts
// 단축 링크 API — index.ts 에서 옮김(동작 그대로). 세션 /api 와 CLI용 키 /api/v1 이 같이 쓴다(docs/pages-cli-plan.md).
import { Hono } from 'hono';
import { generateRandomSlug, isValidCustomSlug } from '../utils/slug';

type UserVariables = { user: { id: number; email: string; name: string; level: number } };
type ApiApp = Hono<{ Bindings: Env; Variables: UserVariables }>;

export function registerLinkRoutes(api: ApiApp) {
    // 5. 내 단축 링크 목록 조회 (is_public 컬럼 추가 반환)
    api.get('/links', async (c) => {
        const user = c.get('user');
        try {
            const { results } = await c.env.DB.prepare(
                `SELECT id, slug, base_slug, custom_slug, original_url, title, description, click_count, is_active, is_public, expires_at, password, created_at, created_by
                 FROM urls
                 WHERE user_id = ? AND (kind IS NULL OR kind = 'link')
                 ORDER BY created_at DESC`
            )
            .bind(user.id)
            .all();
            return c.json({ success: true, links: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 6. 단축 링크 생성
    api.post('/links', async (c) => {
        const user = c.get('user');

        if (user.level < 2) {
            return c.json({ success: false, error: '인증사용자(레벨 2) 권한 이상만 단축 링크를 발행할 수 있습니다.' }, 403);
        }

        try {
            const body = await c.req.json();
            const { original_url, title, description, is_public, expires_at, password } = body;
            // 사용자가 입력한 슬러그는 custom_slug로 처리 (이름 호환: slug 또는 custom_slug)
            const inputCustomSlug = body.custom_slug ?? body.slug ?? null;

            if (!original_url) {
                return c.json({ success: false, error: 'original_url이 필요합니다.' }, 400);
            }
            try { new URL(original_url); } catch {
                return c.json({ success: false, error: '유효하지 않은 URL 형식입니다.' }, 400);
            }

            if (password && !/^\d{6}$/.test(password)) {
                return c.json({ success: false, error: '비밀번호는 숫자 6자리여야 합니다.' }, 400);
            }

            const reservedSlugs = await c.env.DB.prepare("SELECT slug FROM reserved_slugs").all<{ slug: string }>();
            const reservedSet = new Set(reservedSlugs.results.map(r => r.slug.toLowerCase()));

            // custom_slug 검증 (사용자가 입력한 경우만)
            let customSlug: string | null = null;
            if (inputCustomSlug && String(inputCustomSlug).trim()) {
                let cs = String(inputCustomSlug).trim();
                try { cs = decodeURIComponent(cs).normalize('NFC'); } catch { cs = cs.normalize('NFC'); }
                if (!isValidCustomSlug(cs)) {
                    return c.json({ success: false, error: '슬러그는 4~20자의 영숫자, 한글, 하이픈만 사용할 수 있습니다.' }, 400);
                }
                if (reservedSet.has(cs.toLowerCase())) {
                    return c.json({ success: false, error: '사용할 수 없는 예약 슬러그입니다.' }, 400);
                }
                const dup = await c.env.DB.prepare(
                    "SELECT id FROM urls WHERE base_slug = ? OR custom_slug = ? OR slug = ?"
                ).bind(cs, cs, cs).first();
                if (dup) {
                    return c.json({ success: false, error: '이미 사용 중인 슬러그입니다.' }, 400);
                }
                customSlug = cs;
            }

            // base_slug는 항상 자동 생성 (6자리 무작위, 중복 회피)
            let baseSlug = '';
            let attempts = 0;
            while (attempts < 10) {
                const candidate = generateRandomSlug(6);
                attempts++;
                if (reservedSet.has(candidate.toLowerCase())) continue;
                const exists = await c.env.DB.prepare(
                    "SELECT id FROM urls WHERE base_slug = ? OR custom_slug = ? OR slug = ?"
                ).bind(candidate, candidate, candidate).first();
                if (!exists) { baseSlug = candidate; break; }
            }
            if (!baseSlug) {
                return c.json({ success: false, error: '슬러그 생성에 실패했습니다. 다시 시도해주세요.' }, 500);
            }

            // title이 비어있으면 og:title 자동 추출 (실패해도 무시)
            let finalTitle = (title && title.trim()) ? title.trim() : '';
            if (!finalTitle) {
                try {
                    const res = await fetch(original_url, {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (compatible; EduLink/1.0; +https://dgedu.link)',
                            'Accept': 'text/html,application/xhtml+xml',
                        },
                        signal: AbortSignal.timeout(4000),
                        redirect: 'follow',
                    });
                    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
                        const reader = res.body?.getReader();
                        let html = '';
                        if (reader) {
                            let bytes = 0;
                            while (bytes < 15000) {
                                const { done, value } = await reader.read();
                                if (done) break;
                                html += new TextDecoder('utf-8', { fatal: false }).decode(value);
                                bytes += value.byteLength;
                                if (html.includes('</title>')) break;
                            }
                            await reader.cancel();
                        }
                        const og = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"'<>]+)["']/i)
                            || html.match(/<meta[^>]*content=["']([^"'<>]+)["'][^>]*property=["']og:title["']/i);
                        let t = og ? og[1] : '';
                        if (!t) {
                            const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
                            if (m) t = m[1];
                        }
                        finalTitle = t
                            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
                            .replace(/\s+/g, ' ').trim().slice(0, 100);
                    }
                } catch { /* ignore — title fetch is best-effort */ }
            }

            const publicFlag = is_public ? 1 : 0;
            const expiration = expires_at ? expires_at : null;
            const pass = password ? password : null;

            await c.env.DB.prepare(
                `INSERT INTO urls (slug, base_slug, custom_slug, original_url, title, description, is_public, expires_at, password, user_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).bind(baseSlug, baseSlug, customSlug, original_url, finalTitle, description || '', publicFlag, expiration, pass, user.id).run();

            // KV 캐싱: 만료/비밀번호 없는 활성 링크만, base_slug + custom_slug 모두
            if (!pass && !expiration) {
                await c.env.URL_CACHE.put(baseSlug, original_url);
                if (customSlug) await c.env.URL_CACHE.put(customSlug, original_url);
            }

            return c.json({
                success: true,
                slug: baseSlug,
                base_slug: baseSlug,
                custom_slug: customSlug,
                title: finalTitle,
                short_url: `https://${new URL(c.req.url).host}/${customSlug || baseSlug}`,
                original_url,
            });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 7. 단축 링크 수정
    api.patch('/links/:id', async (c) => {
        const user = c.get('user');
        const id = c.req.param('id');
    
        // 권한 레벨 2 (인증사용자) 이상 필요
        if (user.level < 2) {
            return c.json({ success: false, error: '인증사용자(레벨 2) 이상만 단축 링크를 수정할 수 있습니다.' }, 403);
        }
        try {
            const body = await c.req.json();
            const { original_url, title, description, is_active, is_public, expires_at, password, custom_slug } = body;

            const link = await c.env.DB.prepare("SELECT id, slug, base_slug, custom_slug, original_url, title, description, is_active, is_public, expires_at, password FROM urls WHERE id = ? AND user_id = ? AND (kind IS NULL OR kind = 'link')")
                .bind(id, user.id)
                .first<{ id: number; slug: string; base_slug: string; custom_slug: string | null; original_url: string; title: string | null; description: string | null; is_active: number; is_public: number; expires_at: string | null; password: string | null }>();

            if (!link) {
                return c.json({ success: false, error: '해당 링크를 찾을 수 없거나 권한이 없습니다.' }, 404);
            }

            if (password !== undefined && password !== null && password !== '' && !/^\d{6}$/.test(password)) {
                return c.json({ success: false, error: '비밀번호는 숫자 6자리여야 합니다.' }, 400);
            }

            let updatedUrl = link.original_url;
            if (original_url) {
                try {
                    new URL(original_url);
                    updatedUrl = original_url;
                } catch {
                    return c.json({ success: false, error: '유효하지 않은 URL 형식입니다.' }, 400);
                }
            }

            // custom_slug 처리: base_slug는 절대 변경하지 않음
            let updatedCustomSlug = link.custom_slug ?? null;
            if (custom_slug !== undefined) {
                if (!custom_slug || custom_slug.trim() === '') {
                    updatedCustomSlug = null;
                } else {
                    let cs = custom_slug.trim();
                    try { cs = decodeURIComponent(cs).normalize('NFC'); } catch { cs = cs.normalize('NFC'); }
                    const baseS2 = link.base_slug || link.slug;
                    if (cs === baseS2) {
                        updatedCustomSlug = null;
                    } else {
                        if (!isValidCustomSlug(cs)) {
                            return c.json({ success: false, error: '슬러그는 4~20자의 영숫자, 한글, 하이픈만 사용할 수 있습니다.' }, 400);
                        }
                        const reserved = await c.env.DB.prepare("SELECT slug FROM reserved_slugs").all<{ slug: string }>();
                        if (new Set(reserved.results.map(r => r.slug.toLowerCase())).has(cs.toLowerCase())) {
                            return c.json({ success: false, error: '사용할 수 없는 예약 슬러그입니다.' }, 400);
                        }
                        const dup = await c.env.DB.prepare(
                            "SELECT id FROM urls WHERE (base_slug = ? OR custom_slug = ? OR slug = ?) AND id != ?"
                        ).bind(cs, cs, cs, id).first();
                        if (dup) return c.json({ success: false, error: '이미 사용 중인 슬러그입니다.' }, 400);
                        updatedCustomSlug = cs;
                    }
                }
            }

            // 보내지 않은 필드는 그대로 둔다(CLI 가 일부만 바꿀 수 있게). 화면은 늘 전부 보낸다.
            const activeStatus = is_active !== undefined ? (is_active ? 1 : 0) : link.is_active;
            const nextTitle = title !== undefined ? (title || '') : (link.title || '');
            const nextDesc = description !== undefined ? (description || '') : (link.description || '');
            const publicStatus = is_public !== undefined ? (is_public ? 1 : 0) : link.is_public;
            const pass = password === '' ? null : (password !== undefined ? password : link.password);
            const expiration = expires_at === '' ? null : (expires_at !== undefined ? expires_at : link.expires_at);

            await c.env.DB.prepare(
                `UPDATE urls
                 SET custom_slug = ?, original_url = ?, title = ?, description = ?, is_active = ?, is_public = ?, expires_at = ?, password = ?, updated_at = datetime('now')
                 WHERE id = ?`
            ).bind(updatedCustomSlug, updatedUrl, nextTitle, nextDesc, activeStatus, publicStatus, expiration, pass, id).run();

            // KV 캐시 갱신
            const baseS = link.base_slug || link.slug;
            if (activeStatus === 1 && !pass && !expiration) {
                await c.env.URL_CACHE.put(baseS, updatedUrl);
                if (updatedCustomSlug) await c.env.URL_CACHE.put(updatedCustomSlug, updatedUrl);
                // 이전 custom_slug가 변경/제거된 경우 KV에서도 삭제
                if (link.custom_slug && link.custom_slug !== updatedCustomSlug) {
                    await c.env.URL_CACHE.delete(link.custom_slug);
                }
            } else {
                await c.env.URL_CACHE.delete(baseS);
                if (link.custom_slug) await c.env.URL_CACHE.delete(link.custom_slug);
                if (updatedCustomSlug && updatedCustomSlug !== link.custom_slug) await c.env.URL_CACHE.delete(updatedCustomSlug);
            }

            return c.json({ success: true, message: '성공적으로 수정되었습니다.' });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });


    // 슬러그 중복 체크 API
    api.get('/links/check-slug', async (c) => {
        const slug = c.req.query('slug');
        const excludeId = c.req.query('exclude_id');
        if (!slug) return c.json({ success: false, available: false, error: 'slug 파라미터가 필요합니다.' }, 400);
        let cs = slug.trim();
        try { cs = decodeURIComponent(cs).normalize('NFC'); } catch { cs = cs.normalize('NFC'); }
        if (!isValidCustomSlug(cs)) {
            return c.json({ success: true, available: false, reason: 'invalid', message: '4~20자의 영숫자, 한글, 하이픈만 사용할 수 있습니다.' });
        }
        const reserved = await c.env.DB.prepare("SELECT slug FROM reserved_slugs").all<{ slug: string }>();
        if (new Set(reserved.results.map(r => r.slug.toLowerCase())).has(cs.toLowerCase())) {
            return c.json({ success: true, available: false, reason: 'reserved', message: '예약된 슬러그입니다.' });
        }
        const query = excludeId
            ? "SELECT id FROM urls WHERE (base_slug = ? OR custom_slug = ? OR slug = ?) AND id != ?"
            : "SELECT id FROM urls WHERE base_slug = ? OR custom_slug = ? OR slug = ?";
        const params = excludeId ? [cs, cs, cs, excludeId] : [cs, cs, cs];
        const dup = await c.env.DB.prepare(query).bind(...params).first();
        if (dup) return c.json({ success: true, available: false, reason: 'taken', message: '이미 사용 중인 슬러그입니다.' });
        return c.json({ success: true, available: true });
    });

    // 8.1 링크 일별 클릭 통계 API (최근 30일)
    api.get('/links/:id/stats', async (c) => {
        const user = c.get('user');
        const id = c.req.param('id');
        try {
            const link = await c.env.DB.prepare(
                "SELECT id, slug, base_slug, custom_slug, original_url, title, click_count, created_at FROM urls WHERE id = ? AND user_id = ?"
            ).bind(id, user.id).first<{ id: number; slug: string; base_slug: string | null; custom_slug: string | null; original_url: string; title: string; click_count: number; created_at: string }>();

            if (!link) {
                return c.json({ success: false, error: '링크를 찾을 수 없거나 권한이 없습니다.' }, 404);
            }

            const { results } = await c.env.DB.prepare(
                `SELECT DATE(created_at) as date, COUNT(*) as clicks
                 FROM click_logs
                 WHERE url_id = ?
                 AND created_at >= datetime('now', '-30 days')
                 GROUP BY DATE(created_at)
                 ORDER BY date ASC`
            ).bind(id).all<{ date: string; clicks: number }>();

            return c.json({ success: true, link, daily_clicks: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 8. 단축 링크 삭제
    api.delete('/links/:id', async (c) => {
        const user = c.get('user');
        const id = c.req.param('id');
    
        if (user.level < 2) {
            return c.json({ success: false, error: '인증사용자(레벨 2) 이상만 단축 링크를 삭제할 수 있습니다.' }, 403);
        }
        try {
            const link = await c.env.DB.prepare("SELECT id, slug, base_slug, custom_slug FROM urls WHERE id = ? AND user_id = ? AND (kind IS NULL OR kind = 'link')")
                .bind(id, user.id)
                .first<{ id: number; slug: string; base_slug: string | null; custom_slug: string | null }>();

            if (!link) {
                return c.json({ success: false, error: '해당 링크를 찾을 수 없거나 권한이 없습니다.' }, 404);
            }

            await c.env.DB.prepare("DELETE FROM urls WHERE id = ?").bind(id).run();
            await c.env.URL_CACHE.delete(link.base_slug || link.slug);
            if (link.custom_slug) await c.env.URL_CACHE.delete(link.custom_slug);

            return c.json({ success: true, message: '단축 링크가 삭제되었습니다.' });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });
}
