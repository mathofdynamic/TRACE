import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadState, mayUsePanel, RelayError, sendAction } from './relay';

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
