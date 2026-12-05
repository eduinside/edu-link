import { describe, it, expect } from 'vitest';
import {
    normalizeSectionContent, sanitizeFileName, attachmentDisposition, fileExt, FILE_ALLOWED_EXT,
} from '../src/server/routes/sites';

describe('파일 블록 - 이름·형식', () => {
    it('경로·따옴표·제어문자를 지운다', () => {
        expect(sanitizeFileName('C:\\temp\\가정"통신문<1>.hwp')).toBe('가정통신문1.hwp');
        expect(sanitizeFileName('../../a/b.pdf')).toBe('b.pdf');
    });

    it('확장자 화이트리스트: 문서는 받고 html·svg·exe 는 막는다', () => {
        expect(FILE_ALLOWED_EXT[fileExt('계획.HWPX')]).toBeTruthy();
        expect(FILE_ALLOWED_EXT[fileExt('a.pdf')]).toBeTruthy();
        for (const n of ['a.html', 'a.htm', 'a.svg', 'a.exe', 'a.js', 'noext']) {
            expect(FILE_ALLOWED_EXT[fileExt(n)]).toBeUndefined();
        }
    });

    it('Content-Disposition 은 항상 attachment, 한글은 filename*', () => {
        const d = attachmentDisposition('3월 안내.pdf');
        expect(d.startsWith('attachment;')).toBe(true);
        expect(d).toContain("filename*=UTF-8''3%EC%9B%94%20%EC%95%88%EB%82%B4.pdf");
        expect(d).not.toMatch(/filename="[^"]*[^\x20-\x7e]/);
    });
});

describe('파일 블록 - 섹션 content 검증', () => {
    const url = '/media/sites/7/files/0b8f2c1e-1234-4abc-9def-0123456789ab';

    it('같은 사이트의 파일 주소는 통과', () => {
        const c = normalizeSectionContent('file', { url, name: '안내.pdf', size: 1234, caption: '설명' }, { siteId: 7 });
        expect(c).toEqual({ url, name: '안내.pdf', size: 1234, caption: '설명' });
    });

    it('다른 사이트의 파일·외부 주소·이미지 주소는 거부', () => {
        expect(() => normalizeSectionContent('file', { url, name: 'a.pdf' }, { siteId: 8 })).toThrow();
        expect(() => normalizeSectionContent('file', { url: 'https://evil.example/a.pdf' }, { siteId: 7 })).toThrow();
        expect(() => normalizeSectionContent('file', { url: '/media/sites/7/abc.webp' }, { siteId: 7 })).toThrow();
    });
});

describe('블록 복제', () => {
    it('파일 블록은 복제 대상에서 빠지고 나머지는 모두 들어간다', async () => {
        const { DUPLICABLE_SECTION_TYPES } = await import('../src/server/routes/sites');
        expect(DUPLICABLE_SECTION_TYPES).not.toContain('file');
        for (const t of ['text', 'heading', 'image', 'youtube', 'link', 'embed', 'divider']) {
            expect(DUPLICABLE_SECTION_TYPES).toContain(t);
        }
    });
});
