// src/server/utils/apiKey.ts
// OpenAPI v1 API 키 확인 + 범위(scope) 검사. 범위: 'all' | 'html'
export type ApiKeyScope = 'all' | 'html';
export const API_KEY_SCOPES: ApiKeyScope[] = ['all', 'html'];

export function normalizeScope(raw: unknown): ApiKeyScope {
    return raw === 'all' ? 'all' : 'html'; // 새 키 기본은 좁은 범위
}

// 키가 가진 범위로 필요한 범위를 쓸 수 있는가
export function scopeAllows(keyScopes: string | null | undefined, needed: ApiKeyScope): boolean {
    const have = String(keyScopes || 'all').split(',').map((s) => s.trim());
    if (have.includes('all')) return true;
    return needed !== 'all' && have.includes(needed);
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
    if (!scopeAllows(row.scopes, needed)) return { ok: false, status: 403, error: '이 API Key 의 범위로는 쓸 수 없는 기능입니다.' };
    return { ok: true, owner: { keyId: row.key_id, scopes: row.scopes, user: { id: row.id, email: row.email, name: row.name, level: row.level } } };
}
