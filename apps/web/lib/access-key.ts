import { verifyOAuthState, type TraceUser } from '@trace/auth';

const shortest = 32;

/** An installation without GitHub sign-in opens with one long key, set by its owner. */
export function accessKey(value = process.env.TRACE_ACCESS_KEY) {
  return value && value.length >= shortest ? value : null;
}

/** Compared through digests, so the time taken says nothing about the key. */
export async function opensWith(given: unknown, key = accessKey()) {
  return key !== null && typeof given === 'string' && (await verifyOAuthState(key, given));
}

/** The key belongs to the first person in `TRACE_PANEL_USERS`. */
export async function keyOwner(users = process.env.TRACE_PANEL_USERS): Promise<TraceUser | null> {
  const login = (users ?? '').split(',')[0]?.trim();
  if (!login) return null;
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`access-key:${login}`)),
  );
  digest[6] = (digest[6]! & 0x0f) | 0x50;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return {
    id: hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'),
    name: login,
    email: `${login}@users.noreply.github.com`,
    image: null,
    githubLogin: login,
  };
}
