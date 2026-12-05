import { describe, it, expect } from 'vitest';
import { renderMarkdown, linkifyRawUrls } from '../src/server/routes/siteRender';

const md = (s: string) => linkifyRawUrls(renderMarkdown(s));

describe('본문 마크다운 - 밑줄이 든 주소', () => {
    it('[이름](주소) 의 주소에 밑줄이 있어도 깨지지 않는다', () => {
        const h = md('[자료](https://example.com/my_file_v2)');
        expect(h).toContain('href="https://example.com/my_file_v2"');
        expect(h).not.toContain('<em>');
    });
    it('그냥 적은 주소의 밑줄도 그대로', () => {
        const h = md('https://a.com/a_b_c 참고');
        expect(h).toContain('href="https://a.com/a_b_c"');
        expect(h).not.toContain('<em>');
    });
    it('낱말 안의 밑줄(snake_case_name)은 기울임으로 바꾸지 않는다', () => {
        expect(md('snake_case_name 변수')).not.toContain('<em>');
    });
    it('띄어 쓴 _기울임_ 과 *기울임*, **굵게** 는 그대로 된다', () => {
        const h = md('이건 _기울임_ 과 *별표* 와 **굵게**');
        expect(h).toContain('<em>기울임</em>');
        expect(h).toContain('<em>별표</em>');
        expect(h).toContain('<strong>굵게</strong>');
    });
    it('링크 이름 안의 굵게는 된다', () => {
        expect(md('[**공지**](https://x.com/a_b_c)')).toContain('<strong>공지</strong>');
    });
});

describe('본문 마크다운 - 제목·번호 목록', () => {
    it('# ## ### 제목', () => {
        const h = md('# 큰 제목\n## 중간\n### 작은');
        expect(h).toContain('<h2 class="md-h1">큰 제목</h2>');
        expect(h).toContain('<h3 class="md-h2">중간</h3>');
        expect(h).toContain('<h4 class="md-h3">작은</h4>');
    });
    it('#뒤에 띄어쓰기가 없으면 제목이 아니다 (#해시태그)', () => {
        expect(md('#해시태그')).toContain('<p>#해시태그</p>');
    });
    it('1. 2. 번호 목록, 시작 번호 유지', () => {
        const h = md('3. 셋\n4. 넷');
        expect(h).toContain('<ol start="3">');
        expect(h).toContain('<li>셋</li>');
        expect(h).toContain('</ol>');
    });
    it('점 목록과 번호 목록이 이어지면 따로 닫힌다', () => {
        const h = md('- 가\n1. 하나');
        expect(h).toMatch(/<ul>\s*<li>가<\/li>\s*<\/ul>\s*<ol>\s*<li>하나<\/li>\s*<\/ol>/);
    });
    it('HTML 은 여전히 글자로만 나온다', () => {
        expect(md('# <script>x</script>')).not.toContain('<script>');
    });
});
