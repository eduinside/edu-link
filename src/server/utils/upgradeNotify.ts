// 등급 올리기(승급) 요청 실시간 메일 — docs/upgrade-notify-plan.md
// POST /api/auth/upgrade-request 가 저장에 성공하면 waitUntil 로 sendUpgradeRequestMail 을 부른다.
// 발송 성공 시 그 요청의 notified_at 에 시각을 적는다(비어 있으면 메일이 안 나간 요청).

export const UPGRADE_NOTIFY_TO_DEFAULT = 'parkjh85@gmail.com';
export const UPGRADE_NOTIFY_FROM = '에듀링크 <noreply@dgedu.link>';
export const ADMIN_URL = 'https://dgedu.link/dashboard/admin';

export interface UpgradeRequestMailRow {
    id: number;
    current_level: number;
    requested_level: number;
    reason: string;
    created_at: string; // UTC 'YYYY-MM-DD HH:MM:SS'
    email: string;
    name: string;
    affiliation: string | null;
}

export interface MailResult {
    sent: boolean;
    reason?: 'no-key' | 'send-failed';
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

/** Date → D1 datetime('now') 와 같은 UTC 'YYYY-MM-DD HH:MM:SS' */
export function toD1Utc(d: Date): string {
    return d.toISOString().slice(0, 19).replace('T', ' ');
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

export function buildUpgradeRequestMail(r: UpgradeRequestMailRow, pendingTotal: number) {
    const who = r.name || r.email;
    const subject = `[에듀링크] 등급 올리기 요청 - ${who} (${levelLabel(r.current_level)} → ${levelLabel(r.requested_level)})`;

    const cell = 'padding:6px 0;font-size:13px;vertical-align:top;';
    const keyCell = `${cell}color:#64748b;width:80px;`;
    const valCell = `${cell}color:#1e293b;`;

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
      <p style="color:#1e293b;font-size:15px;font-weight:700;margin:0 0 4px;">새 등급 올리기 요청이 들어왔습니다.</p>
      <p style="color:#64748b;font-size:13px;margin:0 0 18px;">지금 처리를 기다리는 요청은 모두 ${pendingTotal}건입니다.</p>
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px 18px;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="${keyCell}">이름</td><td style="${valCell}">${escapeHtml(r.name || '(이름 없음)')}</td></tr>
          <tr><td style="${keyCell}">이메일</td><td style="${valCell}">${escapeHtml(r.email)}</td></tr>
          <tr><td style="${keyCell}">소속</td><td style="${valCell}">${escapeHtml(r.affiliation || '-')}</td></tr>
          <tr><td style="${keyCell}">등급</td><td style="${valCell}">${levelLabel(r.current_level)} → ${levelLabel(r.requested_level)}</td></tr>
          <tr><td style="${keyCell}">사유</td><td style="${valCell}white-space:pre-wrap;">${escapeHtml(r.reason || '-')}</td></tr>
          <tr><td style="${keyCell}">요청 시각</td><td style="${valCell}">${toKstLabel(r.created_at)}</td></tr>
        </table>
      </div>
      <p style="margin:20px 0 0;text-align:center;">
        <a href="${ADMIN_URL}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 24px;border-radius:10px;">관리자 화면에서 처리하기</a>
      </p>
      <p style="color:#94a3b8;font-size:12px;margin:12px 0 0;text-align:center;">${ADMIN_URL} 의 '승급 요청' 탭</p>
    </div>
  </div>
</body>
</html>`;

    const text = [
        '새 등급 올리기 요청이 들어왔습니다.',
        `(지금 대기 중인 요청은 모두 ${pendingTotal}건)`,
        '',
        `이름: ${r.name || '(이름 없음)'}`,
        `이메일: ${r.email}`,
        `소속: ${r.affiliation || '-'}`,
        `등급: ${levelLabel(r.current_level)} → ${levelLabel(r.requested_level)}`,
        `사유: ${r.reason || '-'}`,
        `요청 시각: ${toKstLabel(r.created_at)}`,
        '',
        `관리자 화면: ${ADMIN_URL} ('승급 요청' 탭)`,
    ].join('\n');

    return { subject, html, text };
}

export async function sendUpgradeRequestMail(
    env: Pick<Env, 'DB' | 'RESEND_API_KEY' | 'ADMIN_NOTIFY_EMAIL'>,
    row: UpgradeRequestMailRow,
    opts: { fetcher?: Fetcher } = {},
): Promise<MailResult> {
    const fetcher: Fetcher = opts.fetcher ?? ((input, init) => fetch(input, init));
    if (!env.RESEND_API_KEY) {
        console.warn(`[승급 알림] RESEND_API_KEY 없음 - 요청 #${row.id} 메일을 보내지 못함`);
        return { sent: false, reason: 'no-key' };
    }

    try {
        const pending = await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM upgrade_requests WHERE status = 'pending'"
        ).first<{ n: number }>();
        const { subject, html, text } = buildUpgradeRequestMail(row, pending?.n ?? 1);
        const to = env.ADMIN_NOTIFY_EMAIL?.trim() || UPGRADE_NOTIFY_TO_DEFAULT;

        const res = await fetcher('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.RESEND_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from: UPGRADE_NOTIFY_FROM, to: [to], subject, html, text }),
        });
        if (!res.ok) {
            console.error(`[승급 알림] Resend 오류 ${res.status}: ${await res.text().catch(() => '')}`);
            return { sent: false, reason: 'send-failed' };
        }

        await env.DB.prepare(
            "UPDATE upgrade_requests SET notified_at = datetime('now') WHERE id = ?"
        ).bind(row.id).run();
        console.log(`[승급 알림] 요청 #${row.id} 메일 발송`);
        return { sent: true };
    } catch (e) {
        console.error(`[승급 알림] 요청 #${row.id} 메일 처리 실패`, e);
        return { sent: false, reason: 'send-failed' };
    }
}
