// src/server/utils/apiKey.ts
// OpenAPI v1 API 키 확인 + 범위(scope) 검사. docs/pages-cli-plan.md §3
// 범위(쓸 곳) 두 가지:
//   'shorten' — 단축주소용 키: 다른 사이트에서 /api/v1/shorten 으로 단축주소 만들기만
//   'cli'     — CLI용 키: Claude Code 등에서 HTML·단축주소·설문·페이지 관리 전부(/api/v1/*)
// 예전 값은 읽을 때 바꿔 본다: 'all' → 'shorten', 'html' → 'cli' (0017 마이그레이션 전후 모두 안전)
export type ApiKeyScope = 'shorten' | 'cli';
export const API_KEY_SCOPES: ApiKeyScope[] = ['cli', 'shorten'];

// 저장된 값 하나를 지금 범위로 읽기
export function canonicalScope(raw: unknown): ApiKeyScope {
    const s = String(raw ?? '').trim();
    if (s === 'cli' || s === 'html') return 'cli';
    return 'shorten'; // 'shorten' | 'all' | 빈 값(아주 예전 키)
}

// 발급 요청 값 → 저장할 값 (새 키 기본은 CLI용)
export function normalizeScope(raw: unknown): ApiKeyScope {
    return raw === 'shorten' || raw === 'all' ? 'shorten' : 'cli';
}

// 키가 가진 범위로 필요한 범위를 쓸 수 있는가. cli 키는 shorten 도 된다.
export function scopeAllows(keyScopes: string | null | undefined, needed: ApiKeyScope): boolean {
    const have = String(keyScopes ?? '').split(',').map(canonicalScope);
    if (have.includes('cli')) return true;
    return needed === 'shorten';
}

export function readApiKey(headers: { get(name: string): string | null | undefined } | ((n: string) => string | undefined)): string {
    const get = typeof headers === 'function' ? headers : (n: string) => headers.get(n) ?? undefined;
    const auth = get('authorization') || get('Authorization') || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    return (get('x-api-key') || '').trim();
}

export async function sha256Hex(s: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface ApiKeyOwner { keyId: number; user: { id: number; email: string; name: string; level: number }; scopes: string }

export const SCOPE_ERROR = '이 API Key 는 단축주소 만들기 전용입니다. CLI 기능에는 개발자 도구에서 발급한 CLI용 키가 필요합니다.';

// 성공: { ok: true, owner } / 실패: { ok: false, status, error }
export async function verifyApiKey(db: D1Database, token: string, needed: ApiKeyScope, minLevel = 3):
    Promise<{ ok: true; owner: ApiKeyOwner } | { ok: false; status: 401 | 403; error: string }> {
    if (!token) return { ok: false, status: 401, error: 'API Key 가 없습니다. x-api-key 또는 Authorization: Bearer 헤더에 넣어 주세요.' };
    const row = await db.prepare(
        `SELECT k.id AS key_id, k.scopes, u.id, u.email, u.name, u.level
         FROM api_keys k JOIN users u ON u.id = k.user_id
         WHERE k.key_hash = ? AND k.is_active = 1`
    ).bind(await sha256Hex(token)).first<{ key_id: number; scopes: string; id: number; email: string; name: string; level: number }>();
    if (!row) return { ok: false, status: 401, error: '유효하지 않거나 비활성화된 API Key 입니다.' };
    if (row.level < minLevel) return { ok: false, status: 403, error: '이 API Key 주인의 등급으로는 쓸 수 없습니다.' };
    if (!scopeAllows(row.scopes, needed)) return { ok: false, status: 403, error: SCOPE_ERROR };
    return { ok: true, owner: { keyId: row.key_id, scopes: canonicalScope(row.scopes), user: { id: row.id, email: row.email, name: row.name, level: row.level } } };
}
