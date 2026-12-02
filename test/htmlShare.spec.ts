import { describe, it, expect } from 'vitest';
import { validateHtmlUpload, extractHtmlTitle, generateShareToken, htmlPolicyFor, cleanTitle } from '../src/server/utils/htmlShare';

const enc = (s: string) => new TextEncoder().encode(s);
const MB = 1024 * 1024;

describe('validateHtmlUpload', () => {
    it('정상 HTML 은 통과', () => {
        const r = validateHtmlUpload(enc('<!DOCTYPE html><html><body>hi</body></html>'), 'a.html', 2 * MB);
        expect(r.ok).toBe(true);
    });

    it('.htm 확장자·대문자도 통과', () => {
        expect(validateHtmlUpload(enc('<div>x</div>'), 'A.HTM', 2 * MB).ok).toBe(true);
    });

    it('BOM 이 붙은 파일도 통과하고 BOM 은 빠진다', () => {
        const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc('<html></html>')]);
        const r = validateHtmlUpload(bytes, 'a.html', 2 * MB);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.text.startsWith('<html>')).toBe(true);
    });

    it('확장자가 다르면 거부', () => {
        expect(validateHtmlUpload(enc('<html></html>'), 'a.txt', 2 * MB).ok).toBe(false);
        expect(validateHtmlUpload(enc('<html></html>'), 'a.html.exe', 2 * MB).ok).toBe(false);
    });

    it('빈 파일·크기 초과 거부', () => {
        expect(validateHtmlUpload(new Uint8Array(0), 'a.html', 2 * MB).ok).toBe(false);
        const big = enc('<html>' + 'a'.repeat(2 * MB) + '</html>');
        const r = validateHtmlUpload(big, 'a.html', 2 * MB);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error).toContain('2MB');
    });

    it('UTF-8 이 아니면 거부', () => {
        const euckr = new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, 0xc7, 0xd1]); // <html>한(EUC-KR)
        expect(validateHtmlUpload(euckr, 'a.html', 2 * MB).ok).toBe(false);
    });

    it('HTML 표시가 없거나 NUL 이 있으면 거부', () => {
        expect(validateHtmlUpload(enc('그냥 글입니다'), 'a.html', 2 * MB).ok).toBe(false);
        expect(validateHtmlUpload(enc('<html>\u0000</html>'), 'a.html', 2 * MB).ok).toBe(false);
    });
});

describe('extractHtmlTitle', () => {
    it('<title> 을 꺼내고 공백·엔티티를 정리', () => {
        expect(extractHtmlTitle('<head><title>\n  우리 반 &amp; 퀴즈 </title></head>')).toBe('우리 반 & 퀴즈');
    });
    it('없으면 빈 문자열', () => {
        expect(extractHtmlTitle('<html></html>')).toBe('');
    });
    it('100자로 자른다', () => {
        expect(extractHtmlTitle(`<title>${'가'.repeat(150)}</title>`)).toHaveLength(100);
        expect(cleanTitle('  a   b  ')).toBe('a b');
    });
});

describe('generateShareToken / htmlPolicyFor', () => {
    it('16자, 겹치지 않음', () => {
        const a = generateShareToken();
        const b = generateShareToken();
        expect(a).toHaveLength(16);
        expect(a).not.toBe(b);
        expect(a).toMatch(/^[A-Za-z0-9]+$/);
    });
    it('레벨별 정책', () => {
        expect(htmlPolicyFor(3)).toEqual({ maxFileBytes: 2 * MB, dailyLimit: 20 });
        expect(htmlPolicyFor(4).dailyLimit).toBeNull();
    });
});

describe('cleanReport', () => {
    it('reason whitelist and detail trim', async () => {
        const { cleanReport } = await import('../src/server/utils/htmlShare');
        expect(cleanReport('phishing', '  a   b ')).toEqual({ reason: 'phishing', detail: 'a b' });
        expect(cleanReport('nope', '')).toBeNull();
        expect(cleanReport('etc', 'x'.repeat(500))?.detail).toHaveLength(300);
    });
});

describe('fmtKst', () => {
    it('UTC 를 한국 시간으로', async () => {
        const { fmtKst } = await import('../src/server/routes/htmlRender');
        expect(fmtKst('2026-12-01 22:37:05')).toBe('2026년 12월 2일 07:37');
        expect(fmtKst('2026-12-31T15:00:00Z')).toBe('2027년 1월 1일 00:00');
        expect(fmtKst(null)).toBe('알 수 없음');
        expect(fmtKst('nope')).toBe('알 수 없음');
    });
});
