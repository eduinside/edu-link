import { describe, it, expect } from 'vitest';
import { maskAnswers, MASK_TEXT } from '../src/server/routes/v1';

describe('CLI 설문 응답 가리기', () => {
    const qs = [
        { id: 'q_0', type: 'short' },
        { id: 'q_1', type: 'phone' },
        { id: 'q_2', type: 'email' },
        { id: 'q_3', type: 'address' },
        { id: 'q_4', type: 'single' },
    ];
    it('전화·이메일·주소만 가린다', () => {
        const out = maskAnswers(qs, { q_0: '홍길동', q_1: '010-1234-5678', q_2: 'a@b.kr', q_3: '대구', q_4: '예' });
        expect(out).toEqual({ q_0: '홍길동', q_1: MASK_TEXT, q_2: MASK_TEXT, q_3: MASK_TEXT, q_4: '예' });
    });
    it('빈 답은 빈 값 그대로(응답률 계산용)', () => {
        const out = maskAnswers(qs, { q_1: '', q_2: null });
        expect(out).toEqual({ q_1: '', q_2: null });
    });
});
