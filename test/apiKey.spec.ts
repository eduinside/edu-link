import { describe, it, expect } from 'vitest';
import { scopeAllows, normalizeScope, readApiKey, canonicalScope } from '../src/server/utils/apiKey';

describe('api key scopes (shorten / cli)', () => {
    it('cli 키는 모두', () => {
        expect(scopeAllows('cli', 'cli')).toBe(true);
        expect(scopeAllows('cli', 'shorten')).toBe(true);
    });
    it('shorten 키는 단축주소 만들기만', () => {
        expect(scopeAllows('shorten', 'shorten')).toBe(true);
        expect(scopeAllows('shorten', 'cli')).toBe(false);
    });
    it('예전 값: all → shorten, html → cli', () => {
        expect(canonicalScope('all')).toBe('shorten');
        expect(canonicalScope(null)).toBe('shorten');
        expect(canonicalScope('html')).toBe('cli');
        expect(scopeAllows('all', 'cli')).toBe(false);
        expect(scopeAllows('all', 'shorten')).toBe(true);
        expect(scopeAllows('html', 'cli')).toBe(true);
        expect(scopeAllows(null, 'shorten')).toBe(true);
    });
    it('새 키 기본은 cli', () => {
        expect(normalizeScope(undefined)).toBe('cli');
        expect(normalizeScope('shorten')).toBe('shorten');
        expect(normalizeScope('admin')).toBe('cli');
    });
    it('헤더에서 키 읽기', () => {
        const h = (m: Record<string, string>) => (n: string) => m[n];
        expect(readApiKey(h({ authorization: 'Bearer abc' }))).toBe('abc');
        expect(readApiKey(h({ 'x-api-key': ' k ' }))).toBe('k');
        expect(readApiKey(h({}))).toBe('');
    });
});
