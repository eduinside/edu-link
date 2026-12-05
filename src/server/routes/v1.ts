// src/server/routes/v1.ts
// CLI용 키로 쓰는 관리 API (/api/v1/…). docs/pages-cli-plan.md §3·§6
// 세션 /api 핸들러(register*Routes)를 그대로 다시 붙이고, 인증만 API 키(범위 'cli')로 바꾼다.
// 기존 /api/v1/shorten·/qr·/resource-stats·/html 은 index.ts·htmlShares.ts 에 그대로 있다(경로 겹치지 않음).
import { Hono } from 'hono';
import { readApiKey, verifyApiKey } from '../utils/apiKey';
import { rateLimitMiddleware } from '../middleware/rateLimit';
import { htmlPolicyFor } from '../utils/htmlShare';
import { registerLinkRoutes } from './links';
import { registerSurveyRoutes } from './surveys';
import { registerHtmlShareRoutes } from './htmlShares';
import {
    registerSiteRoutes, registerPageRoutes, registerSectionRoutes, registerMediaRoutes, registerPublishRoutes,
    FILE_MAX_BYTES, FILE_PER_PAGE, FILE_ALLOWED_EXT, todayKstDateKey,
} from './sites';

type UserVariables = { user: { id: number; email: string; name: string; level: number } };

// 배포되는 명령(scripts/edulink.mjs)의 최신 판. 명령을 고치면 둘 다 올린다.
export const CLI_VERSION = '0.1.1';

// 그림 올리기 제한 — sites.ts MEDIA_POLICY_BY_LEVEL 과 같은 값(바꾸면 같이 바꿀 것)
const IMAGE_POLICY: Record<number, { maxFileBytes: number; dailyLimit: number | null }> = {
    3: { maxFileBytes: 5 * 1024 * 1024, dailyLimit: 30 },
    4: { maxFileBytes: 10 * 1024 * 1024, dailyLimit: null },
};
const FILE_DAILY: Record<number, number | null> = { 3: 10, 4: null };

// 설문 응답에서 가리는 문항 유형 (운영자 결정 2026-12-06)
export const MASKED_QUESTION_TYPES = ['phone', 'email', 'address'];
export const MASK_TEXT = '(가림)';

export function maskAnswers(questions: Array<{ id: string; type: string }>, answers: Record<string, any>): Record<string, any> {
    const hide = new Set(questions.filter((q) => MASKED_QUESTION_TYPES.includes(q.type)).map((q) => q.id));
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(answers || {})) {
        const empty = v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
        out[k] = hide.has(k) && !empty ? MASK_TEXT : v;
    }
    return out;
}

// 키 인증: 범위 'cli' 키만. 성공하면 세션 핸들러가 쓰는 c.var.user 를 채운다.
const apiKeyAuth = async (c: any, next: any) => {
    const r = await verifyApiKey(c.env.DB, readApiKey((n: string) => c.req.header(n)), 'cli', 3);
    if (!r.ok) {
        // 본문을 읽지 않고 응답하면 같은 연결의 다음 요청이 깨질 수 있어 비워 둔다(html-publish-cli-plan §6)
        if (c.req.method !== 'GET' && c.req.method !== 'HEAD') { try { await c.req.arrayBuffer(); } catch { /* noop */ } }
        return c.json({ success: false, error: r.error }, r.status);
    }
    c.set('user', { ...r.owner.user, affiliation: '' });
    try {
        c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").bind(r.owner.keyId).run());
    } catch { /* noop */ }
    await next();
};

const PREFIXES = ['/whoami', '/links', '/surveys', '/sites', '/pages', '/sections', '/html-shares'];

export function buildV1App() {
    const v1 = new Hono<{ Bindings: Env; Variables: UserVariables }>();
    const limit = rateLimitMiddleware({ limit: 120, windowSec: 60 });
    // '*' 로 걸면 공개 /api/v1/qr 등에도 걸리므로 관리 경로에만
    for (const p of PREFIXES) {
        v1.use(p, limit, apiKeyAuth);
        v1.use(`${p}/*`, limit, apiKeyAuth);
    }

    // GET /api/v1/whoami — 키 확인 + 오늘 남은 한도 + 제한값(명령이 숫자를 박지 않게)
    v1.get('/whoami', async (c) => {
        const user = c.get('user');
        const day = todayKstDateKey();
        const used = async (k: string) => { try { return Number((await c.env.URL_CACHE.get(`${k}:${user.id}:${day}`)) || '0'); } catch { return 0; } };
        const img = IMAGE_POLICY[user.level] || IMAGE_POLICY[3];
        const fileDaily = user.level >= 4 ? null : (FILE_DAILY[user.level] ?? FILE_DAILY[3]);
        const html = htmlPolicyFor(user.level);
        const left = (lim: number | null, n: number) => (lim === null ? null : Math.max(0, lim - n));
        const origin = new URL(c.req.url).origin;
        return c.json({
            success: true,
            user: { name: user.name, level: user.level },
            key: 'cli',
            limits: {
                image: { maxBytes: img.maxFileBytes, dailyLimit: img.dailyLimit, remaining: left(img.dailyLimit, await used('media_quota')), types: ['jpg', 'jpeg', 'png', 'webp', 'gif'] },
                file: { maxBytes: FILE_MAX_BYTES, dailyLimit: fileDaily, remaining: left(fileDaily, await used('file_quota')), perPage: FILE_PER_PAGE, ext: Object.keys(FILE_ALLOWED_EXT) },
                html: { maxBytes: html.maxFileBytes, dailyLimit: html.dailyLimit, remaining: left(html.dailyLimit, await used('html_quota')) },
                page: { maxDepth: 2, slug: '4~20자 영숫자·한글·하이픈', textMax: 20000, embedMax: 20000, headingMax: 300 },
                blocks: ['text', 'heading', 'image', 'youtube', 'link', 'embed', 'divider', 'file'],
                rate: { perMinute: 120 },
            },
            cli: { version: CLI_VERSION, url: `${origin}/tools/edulink/edulink.mjs`, skill: `${origin}/tools/edulink/SKILL.md` },
        });
    });

    // 설문 응답: CLI 에서는 개인정보 문항(전화·이메일·주소)을 가린다. CSV 는 웹에서만.
    // 세션 핸들러보다 먼저 등록해 같은 경로를 이 핸들러가 받는다.
    v1.get('/surveys/:id/responses.csv', (c) => c.json({ success: false, error: '응답 CSV 는 웹 대시보드에서 받아 주세요.' }, 404));
    v1.get('/surveys/:id/responses', async (c) => {
        const user = c.get('user');
        if (user.level < 3) return c.json({ success: false, error: '권한이 없습니다.' }, 403);
        try {
            const survey = await c.env.DB.prepare(
                "SELECT id, title, survey_config, response_count, response_limit, is_active FROM urls WHERE id = ? AND user_id = ? AND kind = 'survey'"
            ).bind(c.req.param('id'), user.id).first<{ id: number; title: string; survey_config: string; response_count: number; response_limit: number | null; is_active: number }>();
            if (!survey) return c.json({ success: false, error: '설문을 찾을 수 없습니다.' }, 404);
            let cfg: any = {};
            try { cfg = JSON.parse(survey.survey_config || '{}'); } catch { /* noop */ }
            const questions = (Array.isArray(cfg.questions) ? cfg.questions : []).map((q: any) => ({
                id: String(q.id), type: String(q.type), label: String(q.label ?? ''), options: Array.isArray(q.options) ? q.options : undefined, scale: q.scale,
            }));
            const { results } = await c.env.DB.prepare(
                "SELECT id, answers_json, submitted_at FROM survey_responses WHERE url_id = ? ORDER BY submitted_at ASC"
            ).bind(survey.id).all<{ id: number; answers_json: string; submitted_at: string }>();
            const responses = (results as Array<{ id: number; answers_json: string; submitted_at: string }>).map((r) => {
                let ans: Record<string, any> = {};
                try { ans = JSON.parse(r.answers_json || '{}'); } catch { /* noop */ }
                return { id: r.id, submitted_at: r.submitted_at, answers: maskAnswers(questions, ans) };
            });
            return c.json({
                success: true,
                survey: { id: survey.id, title: survey.title, is_active: survey.is_active, response_limit: survey.response_limit, questions },
                masked: questions.filter((q: any) => MASKED_QUESTION_TYPES.includes(q.type)).map((q: any) => q.id),
                responses,
            });
        } catch (err: any) {
            return c.json({ success: false, error: err.message }, 500);
        }
    });

    // 세션 핸들러 재사용 (동작·검사·한도 모두 화면과 같다)
    registerLinkRoutes(v1 as any);
    registerSurveyRoutes(v1 as any);
    registerSiteRoutes(v1 as any);
    registerPageRoutes(v1 as any);
    registerSectionRoutes(v1 as any);
    registerMediaRoutes(v1 as any);
    registerPublishRoutes(v1 as any);
    registerHtmlShareRoutes(v1 as any);

    return v1;
}
