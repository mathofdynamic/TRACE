import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';

type Exec = (args: string[]) => Promise<string>;

/**
 * T3's command line cannot stop a run, but its local connection can. The key for it is made for
 * this one request, may do nothing but steer threads, and is taken back right after.
 */
export async function stopRun(
  exec: Exec,
  threadId: string,
  runId: string,
  connect: typeof dispatch = dispatch,
): Promise<boolean> {
  const { url } = JSON.parse(await exec(['mcp', 'url', '--json'])) as { url: string };
  const { token, sessionId } = JSON.parse(
    await exec([
      ...['auth', 'session', 'issue', '--scope', 'orchestration:operate'],
      ...['--ttl', '2m', '--label', 'TRACE stop', '--json'],
    ]),
  ) as { token: string; sessionId: string };
  try {
    const run = { threadId, runId };
    // A run that has not begun is taken out of the line; one that works is interrupted.
    return (
      (await connect(url, token, {
        type: 'run.interrupt',
        reason: 'Stopped from TRACE',
        ...run,
      })) || (await connect(url, token, { type: 'queued-run.cancel', ...run }))
    );
  } finally {
    await exec(['auth', 'session', 'revoke', sessionId]).catch(() => undefined);
  }
}

/** False when T3 refuses, for example because the run is already over. */
export function dispatch(server: string, token: string, command: Record<string, unknown>) {
  return new Promise<boolean>((resolve, reject) => {
    const url = new URL('/ws?orchestrationProtocol=2', server);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url, {
      headers: { authorization: `Bearer ${token}` },
      handshakeTimeout: 10_000,
    });
    const timer = setTimeout(() => end(new Error('T3 did not answer')), 15_000);
    const end = (result: boolean | Error) => {
      clearTimeout(timer);
      socket.close();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    socket.on('error', (error) => end(new Error(error.message)));
    socket.on('open', () =>
      socket.send(
        JSON.stringify({
          _tag: 'Request',
          id: '1',
          tag: 'orchestration.dispatchCommand',
          payload: { ...command, commandId: `trace:${randomUUID()}` },
          headers: [],
        }),
      ),
    );
    socket.on('message', (data) => {
      const message = JSON.parse(String(data)) as { _tag?: string; exit?: { _tag?: string } };
      if (message._tag === 'Exit') end(message.exit?._tag === 'Success');
      else if (message._tag === 'Defect') end(new Error('T3 did not understand the request'));
    });
  });
}
