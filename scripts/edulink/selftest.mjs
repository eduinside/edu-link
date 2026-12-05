// edulink.mjs 순수 함수 시험 (node --test scripts/edulink/selftest.mjs 또는 npm run test:cli)
// vitest(Workers 풀)는 node:fs 를 쓰는 명령 파일을 못 돌리므로 Node 기본 시험 도구로 따로 돌린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, serializeBlocks, blockKey, diffBlocks, parseCsv, validateSurvey, parseDirectiveArgs, flattenPages, parseYouTube, remoteToBlock } from './edulink.mjs';

const SAMPLE = `---
title: 알림장
icon: 📢
---
이번 주 준비물은 **색연필**입니다.
- 월: 체육복

@heading 학교 행사 {level=3 bg}
@image assets/campus.jpg {alt="봄 교정" caption="4월 교정" width=wide}
@youtube https://youtu.be/dQw4w9WgXcQ {start=30 title="학예회 영상"}
@link [참가 신청하기](https://forms.gle/x) {style=button align=center newtab=false}
@divider
@text {format=plain}
글자 그대로
\\@멘션처럼 보이는 줄
@text
둘째 본문
@embed
\`\`\`html
<iframe src="https://padlet.com/x"></iframe>
\`\`\`
@file assets/안내.hwpx {caption="11월 가정통신문" name="11월 안내.hwpx"}
`;

test('페이지 파싱: 머리말과 블록 8종', () => {
  const { meta, blocks, errors } = parsePage(SAMPLE);
  assert.deepEqual(errors, []);
  assert.equal(meta.title, '알림장');
  assert.equal(meta.icon, '📢');
  assert.deepEqual(blocks.map((b) => b.type), ['text', 'heading', 'image', 'youtube', 'link', 'divider', 'text', 'text', 'embed', 'file']);
  assert.equal(blocks[0].text, '이번 주 준비물은 **색연필**입니다.\n- 월: 체육복');
  assert.deepEqual({ ...blocks[1], line: 0 }, { type: 'heading', line: 0, text: '학교 행사', level: 3, bg: true });
  assert.equal(blocks[2].alt, '봄 교정'); assert.equal(blocks[2].width, 'wide');
  assert.equal(blocks[3].videoId, 'dQw4w9WgXcQ'); assert.equal(blocks[3].start, 30);
  assert.equal(blocks[4].label, '참가 신청하기'); assert.equal(blocks[4].newTab, false); assert.equal(blocks[4].align, 'center');
  assert.equal(blocks[6].format, 'plain'); assert.equal(blocks[6].text, '글자 그대로\n@멘션처럼 보이는 줄');
  assert.equal(blocks[7].text, '둘째 본문');
  assert.equal(blocks[8].html, '<iframe src="https://padlet.com/x"></iframe>');
  assert.equal(blocks[9].name, '11월 안내.hwpx');
});

test('왕복: serialize → parse 하면 같은 열쇠', () => {
  const { blocks } = parsePage(SAMPLE);
  const again = parsePage(serializeBlocks(blocks)).blocks;
  assert.deepEqual(again.map(blockKey), blocks.map(blockKey));
});

test('본문 속 --- 와 @ 줄은 왕복에서 지켜진다', () => {
  const blocks = [{ type: 'text', format: 'markdown', text: '위\n---\n@아래' }, { type: 'text', format: 'markdown', text: '다음' }];
  const again = parsePage(serializeBlocks(blocks)).blocks;
  assert.deepEqual(again.map(blockKey), blocks.map(blockKey));
});

test('모르는 블록은 줄 번호와 함께 오류', () => {
  const { errors } = parsePage('첫 줄\n@foo bar');
  assert.equal(errors.length, 1); assert.equal(errors[0].line, 2);
});

test('속성 읽기', () => {
  assert.deepEqual(parseDirectiveArgs('제목 글 {level=3 bg}'), { main: '제목 글', attrs: { level: '3', bg: true } });
  assert.deepEqual(parseDirectiveArgs("a.png {alt='작은 따옴표'}"), { main: 'a.png', attrs: { alt: '작은 따옴표' } });
  assert.deepEqual(parseDirectiveArgs('괄호 없음'), { main: '괄호 없음', attrs: {} });
});

test('유튜브 주소', () => {
  assert.equal(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('https://vimeo.com/1'), null);
});

test('차이 계산: 같으면 그대로, 같은 종류는 고치기, 나머지는 지우기·만들기', () => {
  const T = (t) => ({ type: 'text', format: 'markdown', text: t });
  const local = [T('a'), { type: 'divider' }, T('c2'), T('d')];
  const remote = [T('a'), T('b'), T('c'), { type: 'divider' }].map((b, i) => ({ ...b, id: 100 + i }));
  const df = diffBlocks(local, remote);
  // a, divider 는 그대로. c2 ↔ b(첫 남은 text) 고치기, d ↔ c 고치기, 지우기 없음
  assert.equal(df.keep.length, 2);
  assert.equal(df.update.length, 2);
  assert.equal(df.create.length, 0);
  assert.deepEqual(df.delete, []);
  const df2 = diffBlocks([T('x')], [{ type: 'divider', id: 1 }]);
  assert.equal(df2.create.length, 1); assert.deepEqual(df2.delete, [0]);
});

test('그림: 서버 그림 sha 가 같으면 같은 블록', () => {
  const media = { '/media/sites/1/a.webp': 'abc' };
  const r = remoteToBlock({ id: 5, type: 'image', content: JSON.stringify({ url: '/media/sites/1/a.webp', alt: '', caption: '', width: 'normal' }) }, media);
  const l = { type: 'image', sha: 'abc', alt: '', caption: '', width: 'normal' };
  assert.equal(blockKey(r), blockKey(l));
  assert.notEqual(blockKey({ ...l, sha: 'zzz' }), blockKey(r));
});

test('페이지 트리 검사: 2단계·slug', () => {
  const errors = [];
  flattenPages([{ slug: 'home', title: '홈' }, { slug: 'faq', title: '짧음' }, { slug: 'menu', title: '메뉴', children: [{ slug: 'sub1', title: '하위', children: [{ slug: 'deep', title: '깊음' }] }] }], errors);
  assert.ok(errors.some((e) => e.message.includes("'faq'")));
  assert.ok(errors.some((e) => e.message.includes('2단계')));
});

test('CSV', () => {
  const rows = parseCsv('﻿url,slug,title\r\nhttps://a.kr,abcd,"쉼표, 포함"\r\n\r\nhttps://b.kr,,"따옴표 ""x"""\n');
  assert.deepEqual(rows, [{ url: 'https://a.kr', slug: 'abcd', title: '쉼표, 포함' }, { url: 'https://b.kr', slug: '', title: '따옴표 "x"' }]);
});

test('설문 검사', () => {
  assert.deepEqual(validateSurvey({ title: 't', questions: [{ type: 'short', label: '이름' }] }), []);
  const e = validateSurvey({ title: '', questions: [{ type: 'single', label: '고르기' }, { type: 'nope', label: 'x' }], password: '12' });
  assert.equal(e.length, 4);
});
