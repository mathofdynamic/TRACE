import { DurableObject } from 'cloudflare:workers';
import {
  maxVideoBytes,
  memorySchema,
  panelActionSchema,
  runnerMessageSchema,
  type Lang,
  type PanelAction,
  type ProjectMemory,
  type RelayMessage,
} from '@trace/bridge';
import { Hub, type Clip, type SqlValue } from './hub.js';
import {
  createTelegram,
  isTemporary,
  sendVideo,
  type TgMessage,
  type TgUpdate,
} from './telegram.js';

type Env = {
  HUB: DurableObjectNamespace<HubObject>;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  RUNNER_TOKEN: string;
  /** Held by the web panel. It can read tasks and answer confirmations. */
  PANEL_TOKEN?: string;
  AI?: Ai;
  TIME_ZONE?: string;
  /** Only for local tests against a fake Telegram. */
  TELEGRAM_API_BASE?: string;
};

export class HubObject extends DurableObject<Env> {
  private readonly hub: Hub;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.hub = new Hub({
      sql: <T>(query: string, ...params: SqlValue[]) =>
        ctx.storage.sql
          .exec(
            query,
            ...params.map((value) =>
              value instanceof Uint8Array ? (value.slice().buffer as ArrayBuffer) : value,
            ),
          )
          .toArray() as T[],
      telegram: createTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_API_BASE),
      sendToRunner: (message) => this.sendToRunner(message),
      runnerOnline: () => this.sockets().length > 0,
      now: () => Date.now(),
      transcribe: (fileId, lang) => this.transcribe(fileId, lang),
      timeZone: env.TIME_ZONE ?? 'Asia/Tehran',
      wakeAt: (time) => void ctx.storage.setAlarm(time),
    });
  }

  private sockets() {
    return this.ctx.getWebSockets('runner').filter((s) => s.readyState === WebSocket.OPEN);
  }

  private sendToRunner(message: RelayMessage) {
    const socket = this.sockets().at(-1);
    if (!socket) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  telegramUpdate(update: TgUpdate) {
    return this.hub.handleUpdate(update);
  }

  pairCode(project: string) {
    return this.hub.createPairCode(project);
  }

  panelState(days: number) {
    return this.hub.panelState(days);
  }

  panelTopic(chatId: number, topicId: number) {
    return this.hub.panelTopic(chatId, topicId);
  }

  panelProject(name: string) {
    return this.hub.panelProject(name);
  }

  panelHistory(days: number) {
    return this.hub.panelHistory(days);
  }

  saveMemory(memory: ProjectMemory) {
    this.hub.saveMemory(memory);
  }

  panelAction(action: PanelAction) {
    return this.hub.panelAction(action);
  }

  private async transcribe(fileId: string, language: Lang) {
    try {
      const audio = await this.download(fileId);
      if (!audio?.ok || !this.env.AI) return null;
      const bytes = new Uint8Array(await audio.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 32_768)
        binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      const result = (await this.env.AI.run('@cf/openai/whisper-large-v3-turbo', {
        audio: btoa(binary),
        language,
      })) as { text?: string };
      return result.text ?? null;
    } catch {
      console.warn('A voice message could not be transcribed');
      return null;
    }
  }

  async taskFile(taskId: number, index: number) {
    const file = this.hub.file(taskId, index);
    if (!file) return new Response('Not found', { status: 404 });
    const download = await this.download(file.fileId);
    if (!download?.ok) return new Response('File is not available', { status: 502 });
    return new Response(download.body, {
      headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' },
    });
  }

  async taskShot(taskId: number, place: number) {
    const fileId = this.hub.shot(taskId, place);
    const download = fileId ? await this.download(fileId) : null;
    if (!download) return new Response('Not found', { status: 404 });
    return new Response(download.ok ? download.body : null, {
      status: download.ok ? 200 : 502,
      headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' },
    });
  }

  saveShot(taskId: number, place: number, data: ArrayBuffer) {
    return this.hub.saveShot(taskId, place, new Uint8Array(data));
  }

  clipPlace(taskId: number, place: number) {
    return this.hub.clipPlace(taskId, place);
  }

  saveClip(taskId: number, place: number, clip: Clip) {
    this.hub.saveClip(taskId, place, clip);
  }

  async taskClip(taskId: number, place: number) {
    const clip = this.hub.clip(taskId, place);
    const download = clip ? await this.download(clip.fileId) : null;
    if (!download?.ok) return new Response('Not found', { status: 404 });
    return new Response(download.body, {
      headers: { 'content-type': 'video/mp4', 'cache-control': 'no-store' },
    });
  }

  private async download(fileId: string) {
    const base = this.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org';
    const reply = await createTelegram(this.env.TELEGRAM_BOT_TOKEN, base)('getFile', {
      file_id: fileId,
    });
    const path = reply.ok ? (reply.result as { file_path?: string }).file_path : undefined;
    return path ? fetch(`${base}/file/bot${this.env.TELEGRAM_BOT_TOKEN}/${path}`) : null;
  }

  override async fetch() {
    const pair = new WebSocketPair();
    for (const old of this.ctx.getWebSockets('runner')) old.close(4000, 'Replaced');
    this.ctx.acceptWebSocket(pair[1], ['runner']);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string') return;
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    const message = runnerMessageSchema.safeParse(json);
    if (!message.success) {
      console.warn('Ignored a runner message with an unknown shape');
      return;
    }
    await this.hub.handleRunner(message.data);
  }

  override async webSocketClose(socket: WebSocket, code: number) {
    socket.close(code === 1005 || code === 1006 ? 1000 : code);
    if (!this.sockets().some((other) => other !== socket)) this.hub.runnerLeft();
  }

  override async alarm() {
    await this.hub.advance();
  }
}

/** A video goes straight on to its topic; only its name in Telegram is kept. */
async function passClip(
  request: Request,
  url: URL,
  env: Env,
  hub: DurableObjectStub<HubObject>,
  taskId: number,
  place: number,
) {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (!request.body || !length || length > maxVideoBytes)
    return new Response('Too large', { status: 413 });
  const target = await hub.clipPlace(taskId, place);
  if (!target) return new Response(null, { status: 409 });
  const number = (key: string) => Math.max(Math.round(Number(url.searchParams.get(key)) || 0), 0);
  const caption = (url.searchParams.get('caption') ?? '').slice(0, 200);
  const reply = await sendVideo(
    env.TELEGRAM_BOT_TOKEN,
    env.TELEGRAM_API_BASE,
    {
      ...target,
      caption: caption || undefined,
      width: number('width') || undefined,
      height: number('height') || undefined,
      duration: number('seconds') || undefined,
      supports_streaming: true,
    },
    request.body,
    length,
  );
  if (!reply.ok) {
    console.warn(`A video was not taken (${reply.code}): ${reply.description}`);
    return new Response(reply.description, { status: isTemporary(reply) ? 503 : 422 });
  }
  const sent = reply.result as TgMessage;
  await hub.saveClip(taskId, place, {
    fileId: (sent.video ?? sent.animation ?? sent.document)?.file_id ?? '',
    caption,
    seconds: number('seconds'),
    bytes: length,
  });
  return new Response(null, { status: 204 });
}

async function same(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(actual)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

const chatPath = /^\/panel\/topics\/(-?\d+)\/(\d+)$/;
const shotPath = /^(?:\/panel)?\/shots\/(\d+)\/(\d+)$/;
/** A row in the database holds at most two megabytes. */
const maxShotBytes = 1_900_000;
const clipPath = /^(?:\/panel)?\/clips\/(\d+)\/(\d+)$/;
const projectPath = /^\/panel\/projects\/([\w.-]{1,80})$/;
const memoryPath = /^\/memory\/([\w.-]{1,80})$/;
const filePath = /^\/panel\/files\/(\d+)\/(\d+)$/;

async function panel(request: Request, url: URL, hub: DurableObjectStub<HubObject>) {
  if (request.method === 'POST' && url.pathname === '/panel/actions') {
    const action = panelActionSchema.safeParse(await request.json().catch(() => null));
    if (!action.success) return Response.json({ ok: false, error: 'invalid' }, { status: 400 });
    return Response.json(await hub.panelAction(action.data));
  }
  if (request.method !== 'GET') return new Response('Not found', { status: 404 });
  if (url.pathname === '/panel/state') {
    const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 7, 1), 92);
    return Response.json(await hub.panelState(days));
  }
  if (url.pathname === '/panel/history') {
    const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 35, 1), 400);
    return Response.json(await hub.panelHistory(days));
  }
  const topic = chatPath.exec(url.pathname);
  if (topic) {
    const found = await hub.panelTopic(Number(topic[1]), Number(topic[2]));
    return found ? Response.json(found) : new Response('Not found', { status: 404 });
  }
  const project = projectPath.exec(url.pathname);
  if (project) {
    const found = await hub.panelProject(project[1]!);
    return found ? Response.json(found) : new Response('Not found', { status: 404 });
  }
  const file = filePath.exec(url.pathname);
  if (file) return hub.taskFile(Number(file[1]), Number(file[2]));
  const clip = clipPath.exec(url.pathname);
  if (clip) return hub.taskClip(Number(clip[1]), Number(clip[2]));
  const shot = shotPath.exec(url.pathname);
  if (shot) return hub.taskShot(Number(shot[1]), Number(shot[2]));
  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const hub = env.HUB.get(env.HUB.idFromName('main'));

    if (url.pathname === '/health') return Response.json({ service: 'relay', status: 'ok' });

    if (url.pathname === '/telegram' && request.method === 'POST') {
      const secret = request.headers.get('x-telegram-bot-api-secret-token');
      if (!(await same(secret, env.TELEGRAM_WEBHOOK_SECRET)))
        return new Response('Unauthorized', { status: 401 });
      await hub.telegramUpdate((await request.json()) as TgUpdate);
      return new Response('ok');
    }

    const bearer = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? null;
    if (url.pathname.startsWith('/panel/')) {
      if (!(await same(bearer, env.PANEL_TOKEN)))
        return new Response('Unauthorized', { status: 401 });
      return panel(request, url, hub);
    }
    if (!(await same(bearer, env.RUNNER_TOKEN)))
      return new Response('Unauthorized', { status: 401 });

    if (url.pathname === '/runner' && request.headers.get('upgrade') === 'websocket')
      return hub.fetch(request);
    if (url.pathname === '/pair' && request.method === 'POST') {
      const { project } = (await request.json()) as { project?: unknown };
      if (typeof project !== 'string' || !/^[\w.-]{1,80}$/.test(project))
        return new Response('Invalid project', { status: 400 });
      return Response.json(await hub.pairCode(project));
    }
    const clip = clipPath.exec(url.pathname);
    if (clip && request.method === 'PUT')
      return passClip(request, url, env, hub, Number(clip[1]), Number(clip[2]));
    const project = memoryPath.exec(url.pathname)?.[1];
    if (project && request.method === 'PUT') {
      const text = await request.text();
      if (text.length > maxShotBytes / 2) return new Response('Too large', { status: 413 });
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      const memory = memorySchema.safeParse(json);
      if (!memory.success || memory.data.project !== project)
        return new Response('Invalid memory', { status: 400 });
      await hub.saveMemory(memory.data);
      return new Response(null, { status: 204 });
    }
    const shot = shotPath.exec(url.pathname);
    if (shot && request.method === 'PUT') {
      if (Number(request.headers.get('content-length') ?? Infinity) > maxShotBytes)
        return new Response('Too large', { status: 413 });
      const data = await request.arrayBuffer();
      if (!data.byteLength || data.byteLength > maxShotBytes)
        return new Response('Too large', { status: 413 });
      const kept = await hub.saveShot(Number(shot[1]), Number(shot[2]), data);
      return new Response(null, { status: kept ? 204 : 409 });
    }
    const file = /^\/files\/(\d+)\/(\d+)$/.exec(url.pathname);
    if (file) return hub.taskFile(Number(file[1]), Number(file[2]));
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
