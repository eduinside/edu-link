// src/server/routes/surveys.ts
// 설문 API — index.ts 에서 옮김. 세션 /api 와 CLI용 키 /api/v1 이 같이 쓴다(docs/pages-cli-plan.md).
import { Hono } from 'hono';
import { generateRandomSlug, isValidCustomSlug } from '../utils/slug';

type UserVariables = { user: { id: number; email: string; name: string; level: number } };
type ApiApp = Hono<{ Bindings: Env; Variables: UserVariables }>;

export function registerSurveyRoutes(api: ApiApp) {
    // 5b. 설문지 목록 조회 (level >= 3)
    api.get('/surveys', async (c) => {
        const user = c.get('user');
        if (user.level < 3) {
            return c.json({ success: false, error: '설문지 기능은 고급사용자(레벨 3) 이상 권한이 필요합니다.' }, 403);
        }
        try {
            const { results } = await c.env.DB.prepare(
                `SELECT id, slug, base_slug, custom_slug, title, survey_config, response_limit, response_count, is_active, expires_at, password, created_at
                 FROM urls
                 WHERE user_id = ? AND kind = 'survey'
                 ORDER BY created_at DESC`
            ).bind(user.id).all();
            return c.json({ success: true, surveys: results });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 5c. 설문지 생성
    api.post('/surveys', async (c) => {
        const user = c.get('user');
        if (user.level < 3) {
            return c.json({ success: false, error: '설문지 기능은 고급사용자(레벨 3) 이상 권한이 필요합니다.' }, 403);
        }
        try {
            const body = await c.req.json();
            const { title, survey_config, response_limit, expires_at, password } = body;
            const inputCustomSlug = body.custom_slug ?? body.slug ?? null;
            if (!title || !String(title).trim()) {
                return c.json({ success: false, error: '설문 제목이 필요합니다.' }, 400);
            }
            if (!survey_config || typeof survey_config !== 'object') {
                return c.json({ success: false, error: 'survey_config가 필요합니다.' }, 400);
            }
            if (password && !/^\d{6}$/.test(password)) {
                return c.json({ success: false, error: '비밀번호는 숫자 6자리여야 합니다.' }, 400);
            }

            const reservedSlugs = await c.env.DB.prepare("SELECT slug FROM reserved_slugs").all<{ slug: string }>();
            const reservedSet = new Set(reservedSlugs.results.map(r => r.slug.toLowerCase()));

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
                if (dup) return c.json({ success: false, error: '이미 사용 중인 슬러그입니다.' }, 400);
                customSlug = cs;
            }

            let baseSlug = '';
            for (let i = 0; i < 10; i++) {
                const cand = generateRandomSlug(6);
                if (reservedSet.has(cand.toLowerCase())) continue;
                const dup = await c.env.DB.prepare(
                    "SELECT id FROM urls WHERE base_slug = ? OR custom_slug = ? OR slug = ?"
                ).bind(cand, cand, cand).first();
                if (!dup) { baseSlug = cand; break; }
            }
            if (!baseSlug) {
                return c.json({ success: false, error: '슬러그 생성에 실패했습니다.' }, 500);
            }

            const limitVal = Number.isFinite(Number(response_limit)) && Number(response_limit) > 0 ? Number(response_limit) : null;
            const expiration = expires_at ? expires_at : null;
            const pass = password ? password : null;

            const result = await c.env.DB.prepare(
                `INSERT INTO urls (slug, base_slug, custom_slug, original_url, title, description, is_public, expires_at, password, user_id, kind, survey_config, response_limit)
                 VALUES (?, ?, ?, '', ?, '', 0, ?, ?, ?, 'survey', ?, ?)`
            ).bind(baseSlug, baseSlug, customSlug, String(title).trim(), expiration, pass, user.id, JSON.stringify(survey_config), limitVal).run();

            return c.json({
                success: true,
                id: result.meta.last_row_id,
                base_slug: baseSlug,
                custom_slug: customSlug,
                slug: customSlug || baseSlug,
            });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 5d. 설문지 수정
    api.patch('/surveys/:id', async (c) => {
        const user = c.get('user');
        if (user.level < 3) {
            return c.json({ success: false, error: '설문지 기능은 고급사용자(레벨 3) 이상 권한이 필요합니다.' }, 403);
        }
        const id = c.req.param('id');
        try {
            const body = await c.req.json();
            const { title, survey_config, response_limit, expires_at, password, is_active, custom_slug } = body;

            const row = await c.env.DB.prepare(
                "SELECT id, base_slug, custom_slug, title, is_active, response_limit, password, expires_at FROM urls WHERE id = ? AND user_id = ? AND kind = 'survey'"
            ).bind(id, user.id).first<{ id: number; base_slug: string; custom_slug: string | null; title: string | null; is_active: number; response_limit: number | null; password: string | null; expires_at: string | null }>();
            if (!row) return c.json({ success: false, error: '설문을 찾을 수 없거나 권한이 없습니다.' }, 404);

            if (password !== undefined && password !== null && password !== '' && !/^\d{6}$/.test(password)) {
                return c.json({ success: false, error: '비밀번호는 숫자 6자리여야 합니다.' }, 400);
            }

            let updatedCustomSlug = row.custom_slug;
            if (custom_slug !== undefined) {
                if (!custom_slug || String(custom_slug).trim() === '') {
                    updatedCustomSlug = null;
                } else {
                    let cs = String(custom_slug).trim();
                    try { cs = decodeURIComponent(cs).normalize('NFC'); } catch { cs = cs.normalize('NFC'); }
                    if (cs === row.base_slug) {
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
            const activeStatus = is_active !== undefined ? (is_active ? 1 : 0) : row.is_active;
            const nextTitle = title !== undefined ? String(title ?? '').trim() : (row.title || '');
            const pass = password === '' ? null : (password !== undefined ? password : row.password);
            const expiration = expires_at === '' ? null : (expires_at !== undefined ? expires_at : row.expires_at);
            const cfg = survey_config !== undefined ? JSON.stringify(survey_config) : null;
            const limitVal = response_limit === undefined ? row.response_limit
                : (response_limit === '' || response_limit === null ? null
                    : (Number.isFinite(Number(response_limit)) && Number(response_limit) > 0 ? Number(response_limit) : null));

            if (cfg !== null) {
                await c.env.DB.prepare(
                    `UPDATE urls SET custom_slug = ?, title = ?, survey_config = ?, response_limit = ?, expires_at = ?, password = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
                ).bind(updatedCustomSlug, nextTitle, cfg, limitVal, expiration, pass, activeStatus, id).run();
            } else {
                await c.env.DB.prepare(
                    `UPDATE urls SET custom_slug = ?, title = ?, response_limit = ?, expires_at = ?, password = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
                ).bind(updatedCustomSlug, nextTitle, limitVal, expiration, pass, activeStatus, id).run();
            }

            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 5e. 설문지 삭제
    api.delete('/surveys/:id', async (c) => {
        const user = c.get('user');
        if (user.level < 3) {
            return c.json({ success: false, error: '설문지 기능은 고급사용자(레벨 3) 이상 권한이 필요합니다.' }, 403);
        }
        const id = c.req.param('id');
        try {
            const r = await c.env.DB.prepare("DELETE FROM urls WHERE id = ? AND user_id = ? AND kind = 'survey'")
                .bind(id, user.id).run();
            if (r.meta.changes === 0) return c.json({ success: false, error: '설문을 찾을 수 없습니다.' }, 404);
            return c.json({ success: true });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 5f. 설문 응답 결과 (JSON)
    api.get('/surveys/:id/responses', async (c) => {
        const user = c.get('user');
        if (user.level < 3) return c.json({ success: false, error: '권한이 없습니다.' }, 403);
        const id = c.req.param('id');
        try {
            const survey = await c.env.DB.prepare(
                "SELECT id, title, survey_config FROM urls WHERE id = ? AND user_id = ? AND kind = 'survey'"
            ).bind(id, user.id).first<{ id: number; title: string; survey_config: string }>();
            if (!survey) return c.json({ success: false, error: '설문을 찾을 수 없습니다.' }, 404);

            const { results } = await c.env.DB.prepare(
                "SELECT id, answers_json, submitted_at FROM survey_responses WHERE url_id = ? ORDER BY submitted_at DESC"
            ).bind(id).all<{ id: number; answers_json: string; submitted_at: string }>();

            const responses = results.map(r => ({ id: r.id, submitted_at: r.submitted_at, answers: JSON.parse(r.answers_json) }));
            return c.json({ success: true, survey: { ...survey, survey_config: JSON.parse(survey.survey_config) }, responses });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 5g. 설문 응답 CSV 다운로드
    api.get('/surveys/:id/responses.csv', async (c) => {
        const user = c.get('user');
        if (user.level < 3) return c.text('forbidden', 403);
        const id = c.req.param('id');
        try {
            const survey = await c.env.DB.prepare(
                "SELECT id, title, survey_config FROM urls WHERE id = ? AND user_id = ? AND kind = 'survey'"
            ).bind(id, user.id).first<{ id: number; title: string; survey_config: string }>();
            if (!survey) return c.text('not found', 404);

            const config = JSON.parse(survey.survey_config) as { questions: Array<{ id: string; label: string; type: string }> };
            const questions = config.questions || [];

            const { results } = await c.env.DB.prepare(
                "SELECT answers_json, submitted_at FROM survey_responses WHERE url_id = ? ORDER BY submitted_at ASC"
            ).bind(id).all<{ answers_json: string; submitted_at: string }>();

            const escapeCsv = (v: any) => {
                if (v === null || v === undefined) return '';
                const s = Array.isArray(v) ? v.join(' | ')
                    : (typeof v === 'object' ? JSON.stringify(v) : String(v));
                if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
                return s;
            };
            const header = ['제출일시', ...questions.map(q => q.label)];
            const lines = [header.map(escapeCsv).join(',')];
            for (const r of results) {
                const ans = JSON.parse(r.answers_json) as Record<string, any>;
                const row = [r.submitted_at, ...questions.map(q => escapeCsv(ans[q.id]))];
                lines.push(row.join(','));
            }
            const csv = '﻿' + lines.join('\r\n');
            const filename = encodeURIComponent((survey.title || 'survey') + '_responses.csv');
            return new Response(csv, {
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
                },
            });
        } catch (err: any) {
            return c.text('error: ' + err.message, 500);
        }
    });
}
