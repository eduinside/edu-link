// 등급 올리기(승급) 요청 하루 묶음 메일 — docs/upgrade-notify-plan.md
// 매일 07:00 UTC(16:00 KST) cron 이 runUpgradeDigest 를 부른다.
// 고르기: status='pending' AND notified_at IS NULL → Resend 성공 시 고른 id 에만 notified_at 기록.

export const UPGRADE_NOTIFY_TO_DEFAULT = 'parkjh85@gmail.com';
export const UPGRADE_NOTIFY_FROM = '에듀링크 <noreply@dgedu.link>';
export const ADMIN_URL = 'https://dgedu.link/dashboard/admin';
const MAX_ROWS = 200;

export interface UpgradeRequestRow {
    id: number;
    current_level: number;
    requested_level: number;
    reason: string;
    created_at: string; // UTC 'YYYY-MM-DD HH:MM:SS'
    email: string;
    name: string;
    affiliation: string | null;
}

export interface DigestResult {
    sent: boolean;
    count: number;
    reason?: 'no-new' | 'no-key' | 'send-failed';
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const LEVEL_LABELS: Record<number, string> = {
    1: '1-일반회원',
    2: '2-인증사용자',
    3: '3-고급사용자',
    4: '4-최고관리자',
};

export function levelLabel(level: number): string {
    return LEVEL_LABELS[level] ?? `${level}단계`;
}

export function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** D1 의 UTC 'YYYY-MM-DD HH:MM:SS' → KST 'M월 D일 HH:MM' */
export function toKstLabel(utc: string): string {
    const d = new Date(utc.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return utc;
    const k = new Date(d.getTime() + 9 * 3600 * 1000);
    const hh = String(k.getUTCHours()).padStart(2, '0');
    const mm = String(k.getUTCMinutes()).padStart(2, '0');
    return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${hh}:${mm}`;
}

function kstDateLabel(now: Date): string {
    const k = new Date(now.getTime() + 9 * 3600 * 1000);
    return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}

export async function findNewUpgradeRequests(db: D1Database): Promise<UpgradeRequestRow[]> {
    const { results } = await db.prepare(
        `SELECT r.id, r.current_level, r.requested_level, r.reason, r.created_at,
                u.email, u.name, u.affiliation
         FROM upgrade_requests r
         JOIN users u ON r.user_id = u.id
         WHERE r.status = 'pending' AND r.notified_at IS NULL
         ORDER BY r.created_at ASC, r.id ASC
         LIMIT ${MAX_ROWS}`
    ).all<UpgradeRequestRow>();
    return results ?? [];
}

export function buildUpgradeDigest(rows: UpgradeRequestRow[], pendingTotal: number, now: Date) {
    const subject = `[에듀링크] 등급 올리기 요청 ${rows.length}건 (${kstDateLabel(now)})`;

    const cell = 'padding:6px 0;font-size:13px;vertical-align:top;';
    const keyCell = `${cell}color:#64748b;width:80px;`;
    const valCell = `${cell}color:#1e293b;`;

    const cards = rows.map((r, i) => {
        const name = escapeHtml(r.name || '(이름 없음)');
        const aff = escapeHtml(r.affiliation || '-');
        return `<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px 18px;margin:0 0 12px;">
  <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#1e293b;">${i + 1}. ${name}</p>
  <table style="width:100%;border-collapse:collapse;">
    <tr><td style="${keyCell}">이메일</td><td style="${valCell}">${escapeHtml(r.email)}</td></tr>
    <tr><td style="${keyCell}">소속</td><td style="${valCell}">${aff}</td></tr>
    <tr><td style="${keyCell}">등급</td><td style="${valCell}">${levelLabel(r.current_level)} → ${levelLabel(r.requested_level)}</td></tr>
    <tr><td style="${keyCell}">사유</td><td style="${valCell}white-space:pre-wrap;">${escapeHtml(r.reason || '-')}</td></tr>
    <tr><td style="${keyCell}">요청 시각</td><td style="${valCell}">${toKstLabel(r.created_at)}</td></tr>
  </table>
</div>`;
    }).join('\n');

    const html = `<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"></head>
<body style="font-family:'Apple SD Gothic Neo',sans-serif;background:#f5f7fa;margin:0;padding:32px 0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">
    <div style="background:linear-gradient(135deg,#2563eb,#4f46e5);padding:24px 32px;">
      <h1 style="color:#fff;margin:0;font-size:20px;font-weight:900;">에듀링크</h1>
      <p style="color:rgba(255,255,255,0.85);margin:4px 0 0;font-size:12px;">등급 올리기 요청 알림</p>
    </div>
    <div style="padding:24px 32px;">
      <p style="color:#1e293b;font-size:15px;font-weight:700;margin:0 0 4px;">새 등급 올리기 요청이 ${rows.length}건 들어왔습니다.</p>
      <p style="color:#64748b;font-size:13px;margin:0 0 18px;">지금 처리를 기다리는 요청은 모두 ${pendingTotal}건입니다.</p>
      ${cards}
      <p style="margin:20px 0 0;text-align:center;">
        <a href="${ADMIN_URL}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 24px;border-radius:10px;">관리자 화면에서 처리하기</a>
      </p>
      <p style="color:#94a3b8;font-size:12px;margin:12px 0 0;text-align:center;">${ADMIN_URL} 의 '승급 요청' 탭</p>
    </div>
    <div style="background:#f8fafc;padding:14px 32px;border-top:1px solid #e2e8f0;">
      <p style="color:#94a3b8;font-size:11px;margin:0;text-align:center;">매일 오후 4시에 그 사이 들어온 요청을 모아 보냅니다. 새 요청이 없는 날은 보내지 않습니다.</p>
    </div>
  </div>
</body>
</html>`;

    const text = [
        `새 등급 올리기 요청 ${rows.length}건 (지금 대기 중인 요청은 모두 ${pendingTotal}건)`,
        '',
        ...rows.map((r, i) => [
            `${i + 1}. ${r.name || '(이름 없음)'} <${r.email}>`,
            `   소속: ${r.affiliation || '-'}`,
            `   등급: ${levelLabel(r.current_level)} → ${levelLabel(r.requested_level)}`,
            `   사유: ${r.reason || '-'}`,
            `   요청 시각: ${toKstLabel(r.created_at)}`,
        ].join('\n')),
        '',
        `관리자 화면: ${ADMIN_URL} ('승급 요청' 탭)`,
    ].join('\n');

    return { subject, html, text };
}

export async function runUpgradeDigest(
    env: Pick<Env, 'DB' | 'RESEND_API_KEY' | 'ADMIN_NOTIFY_EMAIL'>,
    opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<DigestResult> {
    const fetcher: Fetcher = opts.fetcher ?? ((input, init) => fetch(input, init));
    const now = opts.now ?? new Date();

    const rows = await findNewUpgradeRequests(env.DB);
    if (rows.length === 0) {
        console.log('[승급 알림] 새 요청 없음 - 보내지 않음');
        return { sent: false, count: 0, reason: 'no-new' };
    }
    if (!env.RESEND_API_KEY) {
        console.warn(`[승급 알림] RESEND_API_KEY 없음 - 새 요청 ${rows.length}건을 보내지 못함`);
        return { sent: false, count: rows.length, reason: 'no-key' };
    }

    const pending = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM upgrade_requests WHERE status = 'pending'"
    ).first<{ n: number }>();
    const { subject, html, text } = buildUpgradeDigest(rows, pending?.n ?? rows.length, now);
    const to = env.ADMIN_NOTIFY_EMAIL?.trim() || UPGRADE_NOTIFY_TO_DEFAULT;

    let res: Response;
    try {
        res = await fetcher('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.RESEND_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from: UPGRADE_NOTIFY_FROM, to: [to], subject, html, text }),
        });
    } catch (e) {
        console.error('[승급 알림] Resend 요청 실패', e);
        return { sent: false, count: rows.length, reason: 'send-failed' };
    }
    if (!res.ok) {
        console.error(`[승급 알림] Resend 오류 ${res.status}: ${await res.text().catch(() => '')}`);
        return { sent: false, count: rows.length, reason: 'send-failed' };
    }

    await env.DB.prepare(
        "UPDATE upgrade_requests SET notified_at = datetime('now') WHERE id IN (SELECT value FROM json_each(?))"
    ).bind(JSON.stringify(rows.map(r => r.id))).run();

    console.log(`[승급 알림] ${rows.length}건 발송`);
    return { sent: true, count: rows.length };
}
