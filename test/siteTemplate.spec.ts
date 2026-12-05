import { describe, it, expect } from 'vitest';
import { renderPage, renderSectionHtml, PREVIEW_SECTIONS_ID, formatKstDateTime } from '../src/shared/siteTemplate';

// 편집기 브라우저 미리보기(docs/editor-perf-research.md §3 A·B)가 공개 렌더와 같은 결과를 내는지
const site = { id: 1, title: '우리 반', theme: JSON.stringify({ colors: { primary: '#ff0000' } }), home_page_id: 1, published_at: null, click_count: 3 };
const pages = [
    { id: 1, parent_id: null, slug: 'home', title: '홈', depth: 0, sort: 0, icon: null },
    { id: 2, parent_id: null, slug: 'about', title: '소개', depth: 0, sort: 1, icon: null },
];
const secs = [
    { id: 10, type: 'heading', content: JSON.stringify({ text: '제목', level: 2 }) },
    { id: 11, type: 'text', content: JSON.stringify({ text: '**굵게** 본문', format: 'markdown' }) },
    { id: 12, type: 'link', content: JSON.stringify({ label: '버튼', url: 'javascript:alert(1)' }) },
];

describe('siteTemplate', () => {
    it('DB 문자열과 편집기 객체(content·theme)를 똑같이 그린다', () => {
        const asObj = secs.map(s => ({ ...s, content: JSON.parse(s.content) }));
        const a = renderPage(site, pages[0], secs, pages, 'abc');
        const b = renderPage({ ...site, theme: JSON.parse(site.theme) }, pages[0], asObj, pages, 'abc');
        expect(b).toBe(a);
    });

    it('공개 HTML 에는 미리보기 표시가 없다', () => {
        const html = renderPage(site, pages[0], secs, pages, 'abc');
        expect(html).not.toContain('data-sec-id');
        expect(html).not.toContain(PREVIEW_SECTIONS_ID);
    });

    it('미리보기는 블록마다 data-sec-id 상자로 감싸고, 안의 HTML 은 공개 블록과 같다', () => {
        const html = renderPage(site, pages[0], secs, pages, 'abc', { preview: true });
        expect(html).toContain(`id="${PREVIEW_SECTIONS_ID}"`);
        for (const s of secs) {
            expect(html).toContain(`<div data-sec-id="${s.id}" style="display:contents">${renderSectionHtml(s)}</div>`);
        }
        // 안전하지 않은 주소 버튼은 미리보기에서도 그리지 않는다
        expect(renderSectionHtml(secs[2])).toBe('');
    });

    it('블록이 하나도 없으면 미리보기도 안내 문구를 보여 준다', () => {
        const html = renderPage(site, pages[1], [], pages, 'abc', { preview: true });
        expect(html).toContain('아직 콘텐츠가 없습니다.');
        expect(html).not.toContain(PREVIEW_SECTIONS_ID);
    });
});

// 게시 꼬리말: 스냅샷을 만든 뒤 published_at 을 갱신하던 탓에 '미게시 상태'·이전 시각이 박히던 문제
describe('게시 꼬리말', () => {
    it('D1 UTC 시각을 한국 시각으로 바꾼다', () => {
        expect(formatKstDateTime('2026-12-06 05:05:09')).toBe('2026-12-06 14:05');
        expect(formatKstDateTime('2026-12-31 15:30:00')).toBe('2027-01-01 00:30');
        expect(formatKstDateTime('2026-12-06T05:05:09.000Z')).toBe('2026-12-06 14:05');
        expect(formatKstDateTime(null)).toBe('');
        expect(formatKstDateTime('엉뚱한 값')).toBe('');
    });

    it('게시 렌더에는 넘겨 받은 이번 게시 시각이 들어간다', () => {
        const html = renderPage({ ...site, published_at: '2026-12-06 05:05:09' }, pages[0], secs, pages, 'abc');
        expect(html).toContain('최종 게시: 2026-12-06 14:05');
        expect(html).not.toContain('미게시 상태');
    });

    it('초안·편집기 미리보기는 게시 전 미리보기로 적는다', () => {
        const pub = { ...site, published_at: '2026-12-06 05:05:09' };
        expect(renderPage(pub, pages[0], secs, pages, 'abc', { draft: true })).toContain('게시 전 미리보기');
        expect(renderPage(pub, pages[0], secs, pages, 'abc', { preview: true })).toContain('게시 전 미리보기');
        expect(renderPage(pub, pages[0], secs, pages, 'abc', { preview: true })).not.toContain('최종 게시');
    });
});
