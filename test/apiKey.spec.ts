import { describe, it, expect } from 'vitest';
import { scopeAllows, normalizeScope, readApiKey } from '../src/server/utils/apiKey';

describe('api key scopes', () => {
    it('all 키는 모든 범위', () => {
        expect(scopeAllows('all', 'all')).toBe(true);
        expect(scopeAllows('all', 'html')).toBe(true);
        expect(scopeAllows(null, 'all')).toBe(true); // 예전 키(칸 없음) = all
    });
    it('html 키는 html 만', () => {
        expect(scopeAllows('html', 'html')).toBe(true);
        expect(scopeAllows('html', 'all')).toBe(false);
    });
    it('새 키 기본은 html', () => {
        expect(normalizeScope(undefined)).toBe('html');
        expect(normalizeScope('all')).toBe('all');
        expect(normalizeScope('admin')).toBe('html');
    });
    it('헤더에서 키 읽기', () => {
        const h = (m: Record<string, string>) => (n: string) => m[n];
        expect(readApiKey(h({ authorization: 'Bearer abc' }))).toBe('abc');
        expect(readApiKey(h({ 'x-api-key': ' k ' }))).toBe('k');
        expect(readApiKey(h({}))).toBe('');
    });
});
