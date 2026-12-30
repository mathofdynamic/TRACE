import type { PanelAction, PanelActionResult, PanelState, PanelTopic } from '@trace/bridge';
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
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new RelayError('unreachable');
  }
  if (response.status === 404) throw new RelayError('not-found');
  if (!response.ok && response.status !== 400) throw new RelayError('unreachable');
  return response;
}

export const loadState = async (days: number) =>
  (await (await relayFetch(`/panel/state?days=${days}`)).json()) as PanelState;

export const loadTopic = async (chatId: number, topicId: number) =>
  (await (await relayFetch(`/panel/topics/${chatId}/${topicId}`)).json()) as PanelTopic;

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
