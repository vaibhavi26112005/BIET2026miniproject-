const SESSION_KEY = 'bizconnect_analytics_sid';
const DEDUPE_TTL_MS = 5 * 60 * 1000; // 5-minute window prevents duplicate events on re-render or accidental double trigger

const recordedSearches = new Map<string, number>();
const recordedViews = new Map<string, number>();
const recordedContacts = new Map<string, number>();

function generateUuidLike(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for environments without SubtleCrypto
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

let cachedSessionHash: string | null = null;

export async function getAnalyticsSessionHash(): Promise<string> {
  if (cachedSessionHash) return cachedSessionHash;
  let rawId = '';
  try {
    rawId = sessionStorage.getItem(SESSION_KEY) || '';
    if (!rawId) {
      rawId = generateUuidLike();
      sessionStorage.setItem(SESSION_KEY, rawId);
    }
  } catch {
    rawId = generateUuidLike();
  }
  cachedSessionHash = (await sha256Hex(rawId)).slice(0, 32);
  return cachedSessionHash;
}

export function shouldRecordSearchOnce(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return false;
  const now = Date.now();
  const prev = recordedSearches.get(normalized);
  if (prev && now - prev < DEDUPE_TTL_MS) return false;
  recordedSearches.set(normalized, now);
  return true;
}

export function shouldRecordViewOnce(productId: string): boolean {
  const now = Date.now();
  const prev = recordedViews.get(productId);
  if (prev && now - prev < 30 * 60 * 1000) return false;
  recordedViews.set(productId, now);
  return true;
}

export function shouldRecordContactOnce(productId: string, actionType: string): boolean {
  const key = `${productId}:${actionType}`;
  const now = Date.now();
  const prev = recordedContacts.get(key);
  if (prev && now - prev < DEDUPE_TTL_MS) return false;
  recordedContacts.set(key, now);
  return true;
}
