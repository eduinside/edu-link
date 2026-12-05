// Worker secrets (wrangler secret put 으로 설정, wrangler types에 포함 안 됨)
interface Env {
    JWT_SECRET?: string;
    RESEND_API_KEY?: string;
    KAKAO_CLIENT_ID?: string;
    // 승급 요청 하루 묶음 메일 받는 주소 (없으면 parkjh85@gmail.com) — docs/upgrade-notify-plan.md
    ADMIN_NOTIFY_EMAIL?: string;
}
