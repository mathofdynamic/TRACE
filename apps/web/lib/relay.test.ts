import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadState, mayUsePanel, RelayError, sendAction, relayRead } from './relay';

vi.mock('./request-database', () => ({ getRequestTraceSession: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('who may use the panel', () => {
  it('lets nobody in unless they are named', () => {
    expect(mayUsePanel('someone', undefined)).toBe(false);
    expect(mayUsePanel('someone', '')).toBe(false);
    expect(mayUsePanel('', '')).toBe(false);
    expect(mayUsePanel('one', 'someone')).toBe(false);
    expect(mayUsePanel('Someone', ' other, someone ')).toBe(true);
  });
});

describe('talking to the relay', () => {
  it('says what is wrong instead of failing silently', async () => {
    await expect(loadState(1)).rejects.toEqual(new RelayError('not-configured'));
    vi.stubEnv('TRACE_RELAY_URL', 'https://relay.example');
    vi.stubEnv('TRACE_PANEL_TOKEN', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(loadState(1)).rejects.toMatchObject({ reason: 'unreachable' });
  });

  it('sends the key in a header and never in the address', async () => {
    vi.stubEnv('TRACE_RELAY_URL', 'https://relay.example');
    vi.stubEnv('TRACE_PANEL_TOKEN', 'secret');
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    await sendAction({ type: 'retry', taskId: 1 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe('https://relay.example/panel/actions');
    expect(init.headers.authorization).toBe('Bearer secret');
  });
});

describe('reading from the relay', () => {
  const answer = (value: unknown) => new Response(JSON.stringify(value));
  const hang = (init?: RequestInit) =>
    new Promise<Response>((_, reject) =>
      init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))),
    );
  beforeEach(() => {
    vi.stubEnv('TRACE_RELAY_URL', 'https://relay.example');
    vi.stubEnv('TRACE_PANEL_TOKEN', 'secret');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('asks once when the answer comes, and again beside one that hangs', async () => {
    const calls = vi.fn(async () => answer({ ok: 1 }));
    vi.stubGlobal('fetch', calls);
    expect(new TextDecoder().decode((await relayRead('/x', [0, 20])).bytes)).toBe('{"ok":1}');
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(calls).toHaveBeenCalledTimes(1);

    let count = 0;
    vi.stubGlobal('fetch', (_: URL, init?: RequestInit) =>
      (count += 1) === 1 ? hang(init) : Promise.resolve(answer({ ok: 2 })),
    );
    expect(new TextDecoder().decode((await relayRead('/x', [0, 20])).bytes)).toBe('{"ok":2}');
  });

  it('does not ask again for what is not there, and gives up after the last try', async () => {
    const missing = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', missing);
    await expect(relayRead('/x', [0, 20])).rejects.toMatchObject({ reason: 'not-found' });
    expect(missing).toHaveBeenCalledTimes(1);
    const broken = vi.fn(async () => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', broken);
    await expect(relayRead('/x', [0, 5])).rejects.toMatchObject({ reason: 'unreachable' });
    expect(broken).toHaveBeenCalledTimes(2);
  });
});
