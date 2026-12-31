import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {
  memorySchema,
  panelActionSchema,
  runnerMessageSchema,
  type RelayMessage,
} from '../../packages/trace-bridge/src/index.ts';
import { Hub, type SqlValue } from '../../apps/relay/src/hub.ts';

/**
 * The real queue engine behind the panel's address, without Telegram or a server.
 * Tests play both of those parts through `/test/...`.
 */
function createHub() {
  const db = new DatabaseSync(':memory:');
  let topic = 100;
  return new Hub({
    sql: <T,>(query: string, ...params: SqlValue[]) => db.prepare(query).all(...params) as T[],
    telegram: async (method, _payload, files) => ({
      ok: true,
      result: files
        ? Object.keys(files).map((name) => ({ message_id: 1, photo: [{ file_id: name }] }))
        : method === 'createForumTopic'
          ? { message_thread_id: ++topic }
          : { message_id: 1 },
    }),
    sendToRunner: (message: RelayMessage) => {
      if (message.type === 'enable_project') {
        const { projects, candidates } = hub.panelState(1).runner;
        void hub.handleRunner({
          type: 'projects',
          projects: [...projects, message.name],
          candidates: candidates.filter((name) => name !== message.name),
        });
      }
      return true;
    },
    runnerOnline: () => true,
    now: () => Date.now(),
    wakeAt: () => undefined,
    transcribe: async () => null,
    timeZone: 'Asia/Tehran',
  });
}
let hub = createHub();
/** The smallest PNG there is. */
const dot = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://relay');
  const send = (value: unknown, status = 200) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  let body = '';
  for await (const chunk of request) body += String(chunk);
  if (url.pathname === '/health') return send({ ok: true });
  if (url.pathname === '/test/reset') {
    hub = createHub();
    return send({ ok: true });
  }
  if (url.pathname === '/test/telegram') {
    await hub.handleUpdate(JSON.parse(body));
    return send(hub.panelState(1));
  }
  if (url.pathname === '/test/runner') {
    await hub.handleRunner(runnerMessageSchema.parse(JSON.parse(body)));
    return send(hub.panelState(1));
  }
  if (url.pathname === '/test/memory') {
    hub.saveMemory(memorySchema.parse(JSON.parse(body)));
    return send({ ok: true });
  }
  if (url.pathname === '/test/shot') {
    const { taskId, place } = JSON.parse(body) as { taskId: number; place: number };
    return send(hub.saveShot(taskId, place, dot));
  }
  if (request.headers.authorization !== `Bearer ${process.env.TRACE_PANEL_TOKEN}`)
    return send({}, 401);
  if (url.pathname === '/panel/actions') {
    const action = panelActionSchema.safeParse(JSON.parse(body));
    return action.success ? send(await hub.panelAction(action.data)) : send({ ok: false }, 400);
  }
  if (url.pathname === '/panel/state')
    return send(hub.panelState(Number(url.searchParams.get('days'))));
  if (url.pathname === '/panel/history')
    return send(hub.panelHistory(Number(url.searchParams.get('days'))));
  const project = /^\/panel\/projects\/([\w.-]+)$/.exec(url.pathname);
  if (project) {
    const found = hub.panelProject(project[1]!);
    return found ? send(found) : send({}, 404);
  }
  const shot = /^\/panel\/shots\/(\d+)\/(\d+)$/.exec(url.pathname);
  if (shot) {
    if (!hub.shot(Number(shot[1]), Number(shot[2]))) return send({}, 404);
    response.writeHead(200, { 'content-type': 'application/octet-stream' });
    return response.end(dot);
  }
  const match = /^\/panel\/topics\/(-?\d+)\/(\d+)$/.exec(url.pathname);
  const topic = match && hub.panelTopic(Number(match[1]), Number(match[2]));
  return topic ? send(topic) : send({}, 404);
}).listen(Number(process.env.PORT), '127.0.0.1');
