import { describe, it, expect, beforeEach } from 'vitest';
import { env, createScheduledController, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import {
    runUpgradeDigest, buildUpgradeDigest, toKstLabel, escapeHtml,
    UPGRADE_NOTIFY_TO_DEFAULT, ADMIN_URL, type UpgradeRequestRow,
} from '../src/server/utils/upgradeNotify';
import worker from '../src/server/index';

const NOW = new Date('2026-12-06T07:00:00Z');

async function resetDb() {
    await env.DB.batch([
        env.DB.prepare('DROP TABLE IF EXISTS upgrade_requests'),
        env.DB.prepare('DROP TABLE IF EXISTS users'),
        env.DB.prepare(`CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',
            affiliation TEXT DEFAULT '', level INTEGER NOT NULL DEFAULT 1)`),
        // 0008 + 0018 과 같은 모양
        env.DB.prepare(`CREATE TABLE upgrade_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, current_level INTEGER NOT NULL,
            requested_level INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
            reviewed_by INTEGER, reviewed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
            notified_at TEXT)`),
        env.DB.prepare(`INSERT INTO users (id, email, name, affiliation, level) VALUES
            (1, 'kim@dge.go.kr', '김교사', '대구○○초', 1),
            (2, 'lee@dge.go.kr', '이<b>교사</b>', '', 2)`),
    ]);
}

async function addRequest(userId: number, cur: number, req: number, reason: string, extra: { status?: string; notified?: boolean; created?: string } = {}) {
    await env.DB.prepare(
        `INSERT INTO upgrade_requests (user_id, current_level, requested_level, reason, status, created_at, notified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(userId, cur, req, reason, extra.status ?? 'pending', extra.created ?? '2026-12-06 01:30:00',
        extra.notified ? '2026-12-05 07:00:00' : null).run();
}

function fakeFetch(status = 200) {
    const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
    const fetcher = async (url: string, init?: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init?.body)), headers: init?.headers as Record<string, string> });
        return new Response(status === 200 ? '{"id":"x"}' : 'bad', { status });
    };
    return { calls, fetcher };
}

async function notifiedCount() {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM upgrade_requests WHERE notified_at IS NOT NULL').first<{ n: number }>();
    return r!.n;
}

const testEnv = (key: string | undefined = 're_test') => ({ DB: env.DB, RESEND_API_KEY: key, ADMIN_NOTIFY_EMAIL: undefined });

describe('승급 요청 하루 묶음 메일', () => {
    beforeEach(resetDb);

    it('새 요청이 없으면 보내지 않는다', async () => {
        await addRequest(1, 1, 3, '이미 알림', { notified: true });
        await addRequest(2, 2, 3, '이미 처리', { status: 'approved' });
        const f = fakeFetch();
        const r = await runUpgradeDigest(testEnv(), { fetcher: f.fetcher, now: NOW });
        expect(r).toEqual({ sent: false, count: 0, reason: 'no-new' });
        expect(f.calls).toHaveLength(0);
    });

    it('새 요청을 한 통으로 보내고 알린 표시를 한 뒤, 다시 돌리면 보내지 않는다', async () => {
        await addRequest(1, 1, 3, '설문을 만들고 싶습니다');
        await addRequest(2, 2, 3, 'API 연동', { created: '2026-12-06 03:05:00' });
        await addRequest(1, 1, 2, '어제 알림', { notified: true, status: 'pending' });
        const f = fakeFetch();
        const r = await runUpgradeDigest(testEnv(), { fetcher: f.fetcher, now: NOW });
        expect(r).toEqual({ sent: true, count: 2 });
        expect(f.calls).toHaveLength(1);
        const { url, body, headers } = f.calls[0];
        expect(url).toBe('https://api.resend.com/emails');
        expect(headers.Authorization).toBe('Bearer re_test');
        expect(body.to).toEqual([UPGRADE_NOTIFY_TO_DEFAULT]);
        expect(body.from).toContain('noreply@dgedu.link');
        expect(body.subject).toBe('[에듀링크] 등급 올리기 요청 2건 (12월 6일)');
        expect(body.html).toContain('kim@dge.go.kr');
        expect(body.html).toContain('대구○○초');
        expect(body.html).toContain('1-일반회원 → 3-고급사용자');
        expect(body.html).toContain('설문을 만들고 싶습니다');
        expect(body.html).toContain('12월 6일 10:30'); // 01:30 UTC = 10:30 KST
        expect(body.html).toContain(ADMIN_URL);
        expect(body.html).toContain('모두 3건'); // 대기 중 전체
        expect(body.html).not.toContain('<b>교사</b>'); // 사용자 입력은 이스케이프
        expect(body.html).not.toContain('—');
        expect(body.text).toContain('사유: API 연동');
        expect(await notifiedCount()).toBe(3);

        const again = fakeFetch();
        const r2 = await runUpgradeDigest(testEnv(), { fetcher: again.fetcher, now: NOW });
        expect(r2.sent).toBe(false);
        expect(again.calls).toHaveLength(0);
    });

    it('Resend 가 실패하면 표시하지 않아 다음에 다시 보낸다', async () => {
        await addRequest(1, 1, 3, '사유');
        const bad = fakeFetch(500);
        const r = await runUpgradeDigest(testEnv(), { fetcher: bad.fetcher, now: NOW });
        expect(r).toEqual({ sent: false, count: 1, reason: 'send-failed' });
        expect(await notifiedCount()).toBe(0);

        const ok = fakeFetch();
        const r2 = await runUpgradeDigest(testEnv(), { fetcher: ok.fetcher, now: NOW });
        expect(r2).toEqual({ sent: true, count: 1 });
    });

    it('키가 없으면 보내지 않고 표시도 하지 않는다', async () => {
        await addRequest(1, 1, 3, '사유');
        const f = fakeFetch();
        const r = await runUpgradeDigest(testEnv(''), { fetcher: f.fetcher, now: NOW });
        expect(r).toEqual({ sent: false, count: 1, reason: 'no-key' });
        expect(f.calls).toHaveLength(0);
        expect(await notifiedCount()).toBe(0);
    });

    it('ADMIN_NOTIFY_EMAIL 이 있으면 그 주소로 보낸다', async () => {
        await addRequest(1, 1, 3, '사유');
        const f = fakeFetch();
        await runUpgradeDigest({ ...testEnv(), ADMIN_NOTIFY_EMAIL: 'other@example.com' }, { fetcher: f.fetcher, now: NOW });
        expect(f.calls[0].body.to).toEqual(['other@example.com']);
    });

    it('Worker scheduled 처리기가 묶음 메일을 돌린다 (키 없음 → 표시 안 함)', async () => {
        await addRequest(1, 1, 3, '사유');
        const ctrl = createScheduledController({ scheduledTime: NOW.getTime(), cron: '0 7 * * *' });
        const ctx = createExecutionContext();
        await worker.scheduled(ctrl, { ...env, RESEND_API_KEY: undefined } as Env, ctx);
        await waitOnExecutionContext(ctx);
        expect(await notifiedCount()).toBe(0);
    });
});

describe('메일 글 만들기', () => {
    it('시각을 KST 로 바꾼다 (날짜 넘김 포함)', () => {
        expect(toKstLabel('2026-12-06 16:20:00')).toBe('12월 7일 01:20');
        expect(toKstLabel('이상한 값')).toBe('이상한 값');
    });
    it('HTML 특수 문자를 바꾼다', () => {
        expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    });
    it('제목 날짜는 KST 기준', () => {
        const row: UpgradeRequestRow = { id: 1, current_level: 2, requested_level: 3, reason: 'r', created_at: '2026-12-06 15:10:00', email: 'a@b.kr', name: '', affiliation: null };
        const d = buildUpgradeDigest([row], 1, new Date('2026-12-06T15:30:00Z'));
        expect(d.subject).toContain('12월 7일');
        expect(d.html).toContain('(이름 없음)');
    });
});
