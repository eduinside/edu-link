// src/client/components/api-cache.ts
// 대시보드 목록 요청 짧은 메모리 캐시 (stale-while-revalidate).
// - 요청 1회 바닥값이 약 230ms(무료 플랜, 한국→LA 엣지)라서, 탭을 오갈 때마다 다시 받으면 매번 '불러오는 중'이 보인다.
// - 홈·탭이 같은 주소를 같이 쓰고, 탭을 열면 캐시를 먼저 보여 준 뒤 뒤에서 새로 받는다.
// - 같은 주소를 동시에 부르면 요청 하나로 합친다.
// - 저장소(localStorage 등)에 남기지 않는다: 새로 고침·로그아웃하면 사라진다. (개인정보 최소)

type Entry = { data: any; at: number };

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<any>>();

function keyOf(url: string, headers?: Record<string, string>): string {
  // 개발용 모의 권한별로 섞이지 않게
  return `${url}|${headers?.['x-mock-role'] ?? ''}`;
}

/** 캐시에 있으면 바로 돌려준다 (없으면 undefined). 화면 첫 그리기에 쓴다. */
export function peekJson<T = any>(url: string, headers?: Record<string, string>): T | undefined {
  return store.get(keyOf(url, headers))?.data as T | undefined;
}

/**
 * GET JSON. maxAge(ms) 안에 받은 것이 있으면 그것을, 아니면 새로 받는다.
 * 성공 응답(success !== false)만 보관한다.
 */
export async function getJson<T = any>(
  url: string,
  headers?: Record<string, string>,
  opts: { maxAge?: number } = {},
): Promise<T> {
  const key = keyOf(url, headers);
  const maxAge = opts.maxAge ?? 0;
  const hit = store.get(key);
  if (hit && maxAge > 0 && Date.now() - hit.at < maxAge) return hit.data as T;

  const running = inflight.get(key);
  if (running) return running as Promise<T>;

  const p = fetch(url, headers ? { headers } : undefined)
    .then((r) => r.json())
    .then((data) => {
      if (data && data.success !== false) store.set(key, { data, at: Date.now() });
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p as Promise<T>;
}

/** 주소가 prefix 로 시작하는 캐시를 지운다 (지우기·만들기 뒤 홈 숫자를 맞출 때). 인자 없으면 전부. */
export function invalidateJson(prefix?: string): void {
  if (!prefix) { store.clear(); return; }
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}

/** 브라우저가 한가할 때 미리 받아 둔다 */
export function prefetchJson(urls: string[], headers?: Record<string, string>, maxAge = 15_000): void {
  const run = () => urls.forEach((u) => { getJson(u, headers, { maxAge }).catch(() => {}); });
  const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined;
  if (ric) ric(run, { timeout: 1500 }); else setTimeout(run, 200);
}

/** 대시보드 요청 머리글 (개발용 모의 권한 포함). Dashboard 의 getHeaders 와 같은 값 */
export function dashHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const mock = localStorage.getItem('mock_role');
    if (mock) h['x-mock-role'] = mock;
  } catch { /* 무시 */ }
  return h;
}

export const LEVEL_HINT_KEY = 'edulink_lv';

/**
 * 대시보드 주소로 들어오면 앱 시작과 동시에 첫 화면 자료를 받기 시작한다.
 * Dashboard 코드 조각(lazy)을 받는 동안 요청이 같이 오가므로 첫 화면이 요청 1회만큼 빨라진다.
 * Dashboard 는 같은 주소를 getJson 으로 부르므로 진행 중인 요청을 그대로 이어받는다.
 */
export function warmDashboard(): void {
  const h = dashHeaders();
  ['/api/auth/me', '/api/links', '/api/keys'].forEach((u) => { getJson(u, h).catch(() => {}); });
  getJson('/api/notices').catch(() => {});
  let lv = 0;
  try { lv = Number(localStorage.getItem(LEVEL_HINT_KEY)) || 0; } catch { /* 무시 */ }
  if (lv >= 3) ['/api/surveys', '/api/sites', '/api/html-shares'].forEach((u) => { getJson(u, h).catch(() => {}); });
}
