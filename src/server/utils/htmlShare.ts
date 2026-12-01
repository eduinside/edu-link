// src/server/utils/htmlShare.ts
// HTML 공유: 업로드 검사·제목 추출·토큰 발급 (순수 함수, vitest 대상)
import { READABLE_CHARSET } from './slug';

export const HTML_MIN_LEVEL = 3;
export const HTML_KEEP_VERSIONS = 5;
export const HTML_TITLE_MAX = 100;

export interface HtmlPolicy { maxFileBytes: number; dailyLimit: number | null } // null = 무제한
const HTML_POLICY_BY_LEVEL: Record<number, HtmlPolicy> = {
    3: { maxFileBytes: 2 * 1024 * 1024, dailyLimit: 20 },
    4: { maxFileBytes: 5 * 1024 * 1024, dailyLimit: null },
};
export function htmlPolicyFor(level: number): HtmlPolicy {
    return HTML_POLICY_BY_LEVEL[level] || HTML_POLICY_BY_LEVEL[3];
}

// 앞부분에 이 중 하나가 있어야 HTML 로 본다(대략적인 확인).
const HTML_MARKERS = ['<!doctype html', '<html', '<head', '<body', '<script', '<style', '<meta', '<div', '<main', '<svg'];

export type HtmlCheck =
    | { ok: true; text: string }
    | { ok: false; error: string };

export function validateHtmlUpload(bytes: Uint8Array, fileName: string, maxBytes: number): HtmlCheck {
    const name = String(fileName || '').toLowerCase();
    if (!name.endsWith('.html') && !name.endsWith('.htm')) {
        return { ok: false, error: '.html 파일을 올려 주세요.' };
    }
    if (bytes.byteLength === 0) {
        return { ok: false, error: '빈 파일입니다.' };
    }
    if (bytes.byteLength > maxBytes) {
        return { ok: false, error: `파일 크기는 ${formatMb(maxBytes)} 이하여야 합니다.` };
    }
    let text: string;
    try {
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
    } catch {
        return { ok: false, error: 'UTF-8 로 저장한 HTML 파일을 올려 주세요.' };
    }
    if (text.includes('\u0000')) {
        return { ok: false, error: 'HTML 파일이 아닙니다.' };
    }
    const head = text.slice(0, 4096).toLowerCase();
    if (!HTML_MARKERS.some((m) => head.includes(m))) {
        return { ok: false, error: 'HTML 파일이 아닙니다.' };
    }
    return { ok: true, text };
}

function formatMb(bytes: number): string {
    const mb = bytes / (1024 * 1024);
    return Number.isInteger(mb) ? `${mb}MB` : `${mb.toFixed(1)}MB`;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

export function extractHtmlTitle(html: string): string {
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html));
    if (!m) return '';
    return m[1]
        .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e] ?? e)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, HTML_TITLE_MAX);
}

export function cleanTitle(raw: unknown): string {
    return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, HTML_TITLE_MAX);
}

// 내용 주소용 토큰. 추측하기 어렵게 16자.
export function generateShareToken(length = 16): string {
    const rnd = new Uint32Array(length);
    crypto.getRandomValues(rnd);
    let out = '';
    for (let i = 0; i < length; i++) out += READABLE_CHARSET[rnd[i] % READABLE_CHARSET.length];
    return out;
}

export function htmlR2Key(token: string, version: number): string {
    return `html/${token}/v${version}.html`;
}

// KV 에 두는 공개 서빙 정보 키 (2단계에서 사용). 변경 시마다 지운다.
export function htmlCacheKey(token: string): string {
    return `html:${token}`;
}

// 신고 사유 (띠의 신고 창과 관리자 화면이 같이 쓴다)
export const REPORT_REASONS: Record<string, string> = {
    phishing: '로그인·개인정보를 속여서 받으려 함',
    harmful: '학생에게 해로운 내용',
    privacy: '다른 사람의 개인정보가 드러남',
    etc: '그 밖의 문제',
};
export function cleanReport(reason: unknown, detail: unknown): { reason: string; detail: string } | null {
    const r = String(reason ?? '');
    if (!(r in REPORT_REASONS)) return null;
    return { reason: r, detail: String(detail ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) };
}
