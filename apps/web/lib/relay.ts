import type {
  PanelAction,
  PanelActionResult,
  PanelHistory,
  PanelProjectPage,
  PanelState,
  PanelTopic,
} from '@trace/bridge';
import type { TraceSession } from '@trace/auth';
import { getRequestTraceSession } from './request-database';

type Settings = { url: string; token: string };

function settings(): Settings | null {
  const url = process.env.TRACE_RELAY_URL;
  const token = process.env.TRACE_PANEL_TOKEN;
  return url && token ? { url, token } : null;
}

/** GitHub logins that may see and answer work. Nobody, unless it is set. */
export function mayUsePanel(login: string, allowed = process.env.TRACE_PANEL_USERS) {
  return (allowed ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
    .includes(login.toLowerCase());
}

export type PanelAccess =
  | { kind: 'signed-out' }
  | { kind: 'refused'; session: TraceSession }
  | { kind: 'allowed'; session: TraceSession };

export async function panelAccess(headers: Headers): Promise<PanelAccess> {
  const session = await getRequestTraceSession(headers);
  if (!session?.user) return { kind: 'signed-out' };
  return { kind: mayUsePanel(session.user.githubLogin) ? 'allowed' : 'refused', session };
}

/** For API routes: a response when the caller may not continue. */
export async function refusePanel(headers: Headers) {
  const access = await panelAccess(headers);
  if (access.kind === 'allowed') return { session: access.session, refusal: null };
  const status = access.kind === 'signed-out' ? 401 : 403;
  return { session: null, refusal: Response.json({ error: access.kind }, { status }) };
}

export class RelayError extends Error {
  constructor(readonly reason: 'not-configured' | 'unreachable' | 'not-found') {
    super(reason);
  }
}

export async function relayFetch(path: string, init: RequestInit = {}) {
  const config = settings();
  if (!config) throw new RelayError('not-configured');
  let response: Response;
  try {
    response = await fetch(new URL(path, config.url), {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${config.token}` },
      cache: 'no-store',
      signal: AbortSignal.any([AbortSignal.timeout(12_000), ...(init.signal ? [init.signal] : [])]),
    });
  } catch {
    throw new RelayError('unreachable');
  }
  if (response.status === 404) throw new RelayError('not-found');
  if (!response.ok && response.status !== 400) throw new RelayError('unreachable');
  return response;
}

type Answer = { bytes: Uint8Array<ArrayBuffer> };

/**
 * Reads something from the relay. Now and then an answer hangs halfway on its way here, so a second
 * request sets out while the first is still waited for, and whichever is complete first counts.
 */
export async function relayRead(path: string, after: readonly number[] = [0, 1_500, 4_000]) {
  const stop = new AbortController();
  const attempt = async (wait: number): Promise<Answer> => {
    if (wait)
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, wait);
        stop.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('Not needed any more'));
        });
      });
    const response = await relayFetch(path, { signal: stop.signal });
    try {
      return { bytes: new Uint8Array(await response.arrayBuffer()) };
    } catch {
      throw new RelayError('unreachable');
    }
  };
  // What is certainly wrong is said at once instead of being asked again.
  const certain = (error: unknown) => error instanceof RelayError && error.reason !== 'unreachable';
  try {
    return await new Promise<Answer>((resolve, reject) => {
      let left = after.length;
      for (const wait of after)
        attempt(wait).then(resolve, (error: unknown) => {
          left -= 1;
          if (certain(error) || !left) reject(error as Error);
        });
    });
  } finally {
    stop.abort();
  }
}

const read = async <T>(path: string) =>
  JSON.parse(new TextDecoder().decode((await relayRead(path)).bytes)) as T;

export const loadState = async (days: number): Promise<PanelState> => ({
  projects: [], // A relay from before the memory does not send them.
  ...(await read<Omit<PanelState, 'projects'>>(`/panel/state?days=${days}`)),
});

export const loadTopic = (chatId: number, topicId: number) =>
  read<PanelTopic>(`/panel/topics/${chatId}/${topicId}`);

export const loadHistory = (days: number) => read<PanelHistory>(`/panel/history?days=${days}`);

export const loadProject = (name: string) =>
  read<PanelProjectPage>(`/panel/projects/${encodeURIComponent(name)}`);

let drawn: Record<string, string> | null = null;
/** Logos hardly ever change, so a page never waits for them twice. */
export async function loadIcons() {
  const fresh = loadHistory(1).then(({ icons }) => (drawn = icons));
  if (!drawn) return fresh.catch(() => ({}));
  void fresh.catch(() => undefined);
  return drawn;
}

export const sendAction = async (action: PanelAction) =>
  (await (
    await relayFetch('/panel/actions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(action),
    })
  ).json()) as PanelActionResult;

export function relayFailure(error: unknown) {
  const reason = error instanceof RelayError ? error.reason : 'unreachable';
  const status = reason === 'not-found' ? 404 : reason === 'not-configured' ? 503 : 502;
  return Response.json({ error: reason }, { status });
}
