import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import {
    sendUpgradeRequestMail, buildUpgradeRequestMail, toKstLabel, toD1Utc, escapeHtml,
    UPGRADE_NOTIFY_TO_DEFAULT, ADMIN_URL, type UpgradeRequestMailRow,
} from '../src/server/utils/upgradeNotify';

async function resetDb() {
    await env.DB.batch([
        env.DB.prepare('DROP TABLE IF EXISTS upgrade_requests'),
        // 0008 + 0018 과 같은 모양
        env.DB.prepare(`CREATE TABLE upgrade_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, current_level INTEGER NOT NULL,
            requested_level INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
            reviewed_by INTEGER, reviewed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
            notified_at TEXT)`),
        env.DB.prepare(`INSERT INTO upgrade_requests (id, user_id, current_level, requested_level, reason, status) VALUES
            (1, 1, 1, 3, '설문을 만들고 싶습니다', 'pending'),
            (2, 2, 2, 3, '다른 요청', 'pending'),
            (3, 3, 2, 3, '처리됨', 'approved')`),
    ]);
}

const ROW: UpgradeRequestMailRow = {
    id: 1, current_level: 1, requested_level: 3, reason: '설문을 만들고 싶습니다',
    created_at: '2026-12-06 01:30:00', email: 'kim@dge.go.kr', name: '김<b>교사</b>', affiliation: '대구○○초',
};

function fakeFetch(status = 200) {
    const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
    const fetcher = async (url: string, init?: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init?.body)), headers: init?.headers as Record<string, string> });
        return new Response(status === 200 ? '{"id":"x"}' : 'bad', { status });
    };
    return { calls, fetcher };
}

async function notifiedAt(id: number) {
    const r = await env.DB.prepare('SELECT notified_at FROM upgrade_requests WHERE id = ?').bind(id).first<{ notified_at: string | null }>();
    return r!.notified_at;
}

const testEnv = (key: string | undefined = 're_test') => ({ DB: env.DB, RESEND_API_KEY: key, ADMIN_NOTIFY_EMAIL: undefined });

describe('승급 요청 실시간 메일', () => {
    beforeEach(resetDb);

    it('요청 한 건을 바로 보내고 그 요청에만 발송 시각을 적는다', async () => {
        const f = fakeFetch();
        const r = await sendUpgradeRequestMail(testEnv(), ROW, { fetcher: f.fetcher });
        expect(r).toEqual({ sent: true });
        expect(f.calls).toHaveLength(1);
        const { url, body, headers } = f.calls[0];
        expect(url).toBe('https://api.resend.com/emails');
        expect(headers.Authorization).toBe('Bearer re_test');
        expect(body.to).toEqual([UPGRADE_NOTIFY_TO_DEFAULT]);
        expect(body.from).toContain('noreply@dgedu.link');
        expect(body.subject).toBe('[에듀링크] 등급 올리기 요청 - 김<b>교사</b> (1-일반회원 → 3-고급사용자)');
        expect(body.html).toContain('kim@dge.go.kr');
        expect(body.html).toContain('대구○○초');
        expect(body.html).toContain('1-일반회원 → 3-고급사용자');
        expect(body.html).toContain('설문을 만들고 싶습니다');
        expect(body.html).toContain('12월 6일 10:30'); // 01:30 UTC = 10:30 KST
        expect(body.html).toContain(ADMIN_URL);
        expect(body.html).toContain('모두 2건'); // 대기 중 전체(처리된 1건 제외)
        expect(body.html).not.toContain('<b>교사</b>'); // 본문 HTML 은 이스케이프
        expect(body.html).not.toContain('—');
        expect(body.text).toContain('사유: 설문을 만들고 싶습니다');
        expect(await notifiedAt(1)).not.toBeNull();
        expect(await notifiedAt(2)).toBeNull();
    });

    it('Resend 가 실패하면 발송 시각을 적지 않는다', async () => {
        const r = await sendUpgradeRequestMail(testEnv(), ROW, { fetcher: fakeFetch(500).fetcher });
        expect(r).toEqual({ sent: false, reason: 'send-failed' });
        expect(await notifiedAt(1)).toBeNull();
    });

    it('fetch 자체가 던져도 오류를 밖으로 내보내지 않는다', async () => {
        const r = await sendUpgradeRequestMail(testEnv(), ROW, { fetcher: async () => { throw new Error('network'); } });
        expect(r).toEqual({ sent: false, reason: 'send-failed' });
        expect(await notifiedAt(1)).toBeNull();
    });

    it('키가 없으면 보내지 않는다', async () => {
        const f = fakeFetch();
        const r = await sendUpgradeRequestMail(testEnv(''), ROW, { fetcher: f.fetcher });
        expect(r).toEqual({ sent: false, reason: 'no-key' });
        expect(f.calls).toHaveLength(0);
        expect(await notifiedAt(1)).toBeNull();
    });

    it('ADMIN_NOTIFY_EMAIL 이 있으면 그 주소로 보낸다', async () => {
        const f = fakeFetch();
        await sendUpgradeRequestMail({ ...testEnv(), ADMIN_NOTIFY_EMAIL: 'other@example.com' }, ROW, { fetcher: f.fetcher });
        expect(f.calls[0].body.to).toEqual(['other@example.com']);
    });
});

describe('메일 글 만들기', () => {
    it('시각을 KST 로 바꾼다 (날짜 넘김 포함)', () => {
        expect(toKstLabel('2026-12-06 16:20:00')).toBe('12월 7일 01:20');
        expect(toKstLabel('이상한 값')).toBe('이상한 값');
        expect(toD1Utc(new Date('2026-12-06T07:05:09.123Z'))).toBe('2026-12-06 07:05:09');
    });
    it('HTML 특수 문자를 바꾼다', () => {
        expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    });
    it('이름이 없으면 제목에 이메일, 본문에 (이름 없음)', () => {
        const d = buildUpgradeRequestMail({ ...ROW, name: '', affiliation: null }, 1);
        expect(d.subject).toContain('kim@dge.go.kr');
        expect(d.html).toContain('(이름 없음)');
        expect(d.html).toContain('<td style="padding:6px 0;font-size:13px;vertical-align:top;color:#1e293b;">-</td>');
    });
});
