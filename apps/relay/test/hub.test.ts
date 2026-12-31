import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  goalProgress,
  type Note,
  type Outcome,
  type ProjectMemory,
  type RelayMessage,
} from '@trace/bridge';
import { Hub, type SqlValue } from '../src/hub.js';
import type { TgMessage, TgReply } from '../src/telegram.js';
import { splitText } from '../src/telegram.js';

const chat = { id: -100, type: 'supergroup', title: 'Team', is_forum: true };
const sara = { id: 7, first_name: 'Sara' };
const minute = 60_000;

function setup() {
  const db = new DatabaseSync(':memory:');
  const world = {
    now: Date.parse('2026-12-30T08:00:00Z'), // 11:30 in Tehran
    online: true,
    wake: 0,
    calls: [] as Array<{
      method: string;
      payload: Record<string, unknown>;
      files?: Record<string, Uint8Array>;
    }>,
    toRunner: [] as RelayMessage[],
    telegramReply: undefined as undefined | ((method: string) => TgReply | undefined),
    topic: 500,
    message: 1,
    update: 1,
    heard: null as string | null,
    hints: [] as string[],
  };
  const deps = {
    sql: <T>(query: string, ...params: SqlValue[]) => db.prepare(query).all(...params) as T[],
    telegram: async (
      method: string,
      payload: Record<string, unknown>,
      files?: Record<string, Uint8Array>,
    ) => {
      world.calls.push({ method, payload, ...(files ? { files } : {}) });
      const forced = world.telegramReply?.(method);
      if (forced) return forced;
      if (files) {
        const sent = Object.keys(files).map((name) => ({ photo: [{ file_id: `tg-${name}` }] }));
        return { ok: true as const, result: method === 'sendPhoto' ? sent[0] : sent };
      }
      return method === 'createForumTopic'
        ? { ok: true as const, result: { message_thread_id: ++world.topic } }
        : { ok: true as const, result: {} };
    },
    sendToRunner: (message: RelayMessage) => {
      if (world.online) world.toRunner.push(message);
      return world.online;
    },
    runnerOnline: () => world.online,
    now: () => world.now,
    wakeAt: (time: number) => void (world.wake = time),
    transcribe: async (_file: string, lang: string) => {
      world.hints.push(lang);
      return world.heard;
    },
    timeZone: 'Asia/Tehran',
  };
  let hub = new Hub(deps);
  return {
    world,
    db,
    get hub() {
      return hub;
    },
    restart: () => void (hub = new Hub(deps)),
    async say(text: string, extra: Partial<TgMessage> & { topic?: number } = {}) {
      const { topic, ...rest } = extra;
      const message: TgMessage = {
        message_id: world.message++,
        chat,
        from: sara,
        text,
        ...(topic ? { is_topic_message: true, message_thread_id: topic } : {}),
        ...rest,
      };
      await hub.handleUpdate({ update_id: world.update++, message });
      return message;
    },
    press: (data: string, chatId = chat.id) =>
      hub.handleUpdate({
        update_id: world.update++,
        callback_query: {
          id: 'q',
          from: { id: 9, first_name: 'Ali' },
          data,
          message: { message_id: 900, chat: { ...chat, id: chatId } },
        },
      }),
    async pair(project = 'trace') {
      const { code } = hub.createPairCode(project);
      await this.say(`/pair ${code}`);
      world.calls.length = 0;
    },
    tasks: () => world.toRunner.flatMap((m) => (m.type === 'task' ? [m.task] : [])),
    texts: () =>
      world.calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.payload.text)),
    result: (taskId: number, outcome: Partial<Outcome> = {}) =>
      hub.handleRunner({
        type: 'result',
        taskId,
        outcome: {
          status: 'done',
          message: 'Finished',
          links: [],
          reasons: [],
          shipped: false,
          ...outcome,
        },
      }),
    state: (id: number) =>
      (db.prepare('SELECT state FROM tasks WHERE id = ?').get(id) as { state: string }).state,
  };
}

let t: ReturnType<typeof setup>;
beforeEach(async () => {
  t = setup();
  await t.pair();
  t.db.exec('UPDATE groups SET report_on = 0'); // Reports have their own tests.
});

describe('groups', () => {
  it('ignores groups that were never paired, without replying', async () => {
    await t.say('do something', { chat: { ...chat, id: -200 } });
    expect(t.world.calls).toEqual([]);
    expect(t.tasks()).toEqual([]);
  });

  it('accepts a pairing code once and only in time', async () => {
    const other = { ...chat, id: -300 };
    const { code } = t.hub.createPairCode('trace');
    await t.say(`/pair ${code}`, { chat: other });
    await t.say('works', { chat: other });
    expect(t.tasks()).toHaveLength(1);
    await t.say(`/pair ${code}`, { chat: { ...chat, id: -400 } });
    await t.say('no', { chat: { ...chat, id: -400 } });
    const late = t.hub.createPairCode('trace').code;
    t.world.now += 25 * 60 * minute;
    await t.say(`/pair ${late}`, { chat: { ...chat, id: -500 } });
    await t.say('no', { chat: { ...chat, id: -500 } });
    expect(t.tasks()).toHaveLength(1);
  });

  it('ignores private chats and other bots', async () => {
    await t.say('hi', { chat: { id: 7, type: 'private' } });
    await t.say('spam', { from: { id: 8, is_bot: true, first_name: 'Bot' } });
    expect(t.tasks()).toEqual([]);
  });
});

describe('topics and queue', () => {
  it('opens a topic for a request written in General', async () => {
    await t.say('Make the logo bigger');
    expect(t.world.calls.map((c) => c.method)).toContain('createForumTopic');
    expect(t.tasks()[0]).toMatchObject({ title: 'Make the logo bigger', threadId: null });
    const forward = t.world.calls.find((c) => c.method === 'forwardMessage');
    expect(forward?.payload).toMatchObject({ message_thread_id: 501 });
  });

  it('answers inside the new topic, pointing at the forwarded request', async () => {
    t.world.telegramReply = (method) =>
      method === 'forwardMessage' ? { ok: true, result: { message_id: 777 } } : undefined;
    await t.say('hello');
    await t.result(1);
    const answer = t.world.calls.find((c) => c.method === 'sendMessage');
    expect(answer?.payload).toMatchObject({
      message_thread_id: 501,
      reply_parameters: { message_id: 777 },
    });
  });

  it('writes the request out when it cannot be forwarded', async () => {
    t.world.telegramReply = (method) =>
      method === 'forwardMessage' ? { ok: false, code: 400, description: 'protected' } : undefined;
    await t.say('Make the logo bigger');
    expect(t.texts()[0]).toContain('Make the logo bigger');
    expect(t.tasks()).toHaveLength(1);
  });

  it('runs one task per topic, in order, in the same thread', async () => {
    await t.say('first', { topic: 10 });
    await t.say('second', { topic: 10 });
    await t.say('third', { topic: 10 });
    expect(t.tasks().map((x) => x.text)).toEqual(['first']);
    await t.hub.handleRunner({ type: 'started', taskId: t.tasks()[0]!.id, threadId: 'th-1' });
    await t.result(t.tasks()[0]!.id);
    expect(t.tasks().map((x) => x.text)).toEqual(['first', 'second']);
    expect(t.tasks()[1]!.threadId).toBe('th-1');
  });

  it('passes stickers and GIFs on as chat, and never opens a topic for one', async () => {
    const gif = { file_id: 'g', file_name: 'x.gif.mp4', mime_type: 'video/mp4' };
    const sticker = { file_id: 's', emoji: '👍', file_size: 9 };
    await t.say('', { text: undefined, animation: gif, document: gif });
    await t.say('', { text: undefined, sticker });
    expect(t.world.calls).toEqual([]);
    await t.say('hello', { topic: 9 }); // English, so what follows without words is too.
    await t.say('', { text: undefined, topic: 10, animation: gif, document: gif });
    await t.say('', { text: undefined, topic: 11, sticker });
    await t.say('', {
      text: undefined,
      topic: 12,
      sticker: { ...sticker, is_animated: true, thumbnail: { file_id: 'preview' } },
    });
    await t.say('', { text: undefined, topic: 13, sticker: { ...sticker, is_video: true } });
    const [, first, second, third, fourth] = t.tasks();
    expect(first!.files).toMatchObject([{ name: 'x.gif.mp4', kind: 'gif' }]);
    expect(second).toMatchObject({ text: '👍', lang: 'en' });
    expect(second!.files).toMatchObject([{ mime: 'image/webp', kind: 'sticker' }]);
    expect(t.hub.file(third!.id, 0)!.fileId).toBe('preview');
    expect(fourth!.files).toMatchObject([{ mime: 'video/webm', kind: 'sticker' }]);
  });

  it('takes round video messages', async () => {
    await t.say('', { text: undefined, topic: 10, video_note: { file_id: 'round' } });
    expect(t.tasks()[0]!.files).toMatchObject([{ name: 'video-2', mime: 'video/mp4' }]);
  });

  it('says which older message an answer is about', async () => {
    const older = { message_id: 70, from: { id: 1, first_name: 'TRACE', is_bot: true } };
    await t.say('change this', {
      topic: 10,
      reply_to_message: {
        ...older,
        caption: 'The new page',
        photo: [{ file_id: 'p', width: 1, height: 1, file_size: 5 }],
      },
    });
    expect(t.tasks()[0]).toMatchObject({
      text: 'change this',
      reply: { author: 'TRACE', text: 'The new page' },
      files: [{ name: 'photo-70.jpg', quoted: true }],
    });
    await t.say('only this', {
      topic: 11,
      reply_to_message: { ...older, text: 'One. Two.' },
      quote: { text: 'Two.' },
    });
    expect(t.tasks()[1]!.reply!.text).toBe('Two.\n\n(from: One. Two.)');
    // Every ordinary message in a topic points to the one that opened it.
    await t.say('plain', {
      topic: 12,
      reply_to_message: { message_id: 12, forum_topic_created: { name: 'X' } },
    });
    expect(t.tasks()[2]!.reply).toBeUndefined();
  });

  it('remembers what a quoted voice message said', async () => {
    t.world.heard = 'make the header blue';
    const voice = { file_id: 'v', mime_type: 'audio/ogg' };
    const spoken = await t.say('', { text: undefined, topic: 10, voice });
    await t.say('no, green', {
      topic: 11,
      reply_to_message: { message_id: spoken.message_id, from: sara, voice },
    });
    expect(t.tasks()[1]).toMatchObject({
      text: 'no, green',
      reply: { author: 'Sara', text: 'make the header blue' },
      files: [],
    });
  });

  it('leaves the bot’s own name out of the request', async () => {
    await t.say('@trace_agent_bot make the logo bigger', { topic: 10 });
    await t.say('ask @sara_bot_fan about it', { topic: 11 });
    expect(t.tasks().map((x) => x.text)).toEqual([
      'make the logo bigger',
      'ask @sara_bot_fan about it',
    ]);
  });

  it('runs different topics side by side', async () => {
    await t.say('a', { topic: 10 });
    await t.say('b', { topic: 11 });
    expect(t.tasks().map((x) => x.text)).toEqual(['a', 'b']);
  });

  it('uses the whole group as one conversation when topics are off', async () => {
    const plain = { ...chat, id: -600, is_forum: false };
    await t.say(`/pair ${t.hub.createPairCode('trace').code}`, { chat: plain });
    await t.say('one', { chat: plain, message_thread_id: 44 });
    await t.say('two', { chat: plain });
    expect(t.tasks().map((x) => x.text)).toEqual(['one']);
  });

  it('does not add a message twice when Telegram repeats it', async () => {
    const message = await t.say('once', { topic: 10 });
    await t.hub.handleUpdate({ update_id: t.world.update - 1, message });
    await t.hub.handleUpdate({ update_id: 9_999, message });
    await t.result(t.tasks()[0]!.id);
    expect(t.tasks()).toHaveLength(1);
  });

  it('joins an album into one request', async () => {
    const photo = (id: string) => [{ file_id: id, width: 9, height: 9, file_size: 10 }];
    const album = { topic: 10, media_group_id: 'g', text: undefined };
    await t.say('', { ...album, caption: 'Fix these', photo: photo('p1') });
    await t.say('', { ...album, photo: photo('p2') });
    expect(t.tasks()).toEqual([]);
    t.world.now = t.world.wake;
    await t.hub.advance();
    expect(t.tasks()).toHaveLength(1);
    expect(t.tasks()[0]).toMatchObject({ text: 'Fix these' });
    expect(t.tasks()[0]!.files).toHaveLength(2);
  });

  it('takes an edit into account until the agent has the message', async () => {
    await t.say('first', { topic: 10 });
    const second = await t.say('secnd', { topic: 10 });
    await t.hub.handleUpdate({
      update_id: 8_000,
      edited_message: { ...second, text: 'second, fixed' },
    });
    await t.result(t.tasks()[0]!.id);
    expect(t.tasks()[1]!.text).toBe('second, fixed');
  });

  it('keeps the request and explains once when it may not create topics', async () => {
    t.world.telegramReply = (method) =>
      method === 'createForumTopic'
        ? { ok: false, code: 400, description: 'not enough rights' }
        : undefined;
    await t.say('hello there');
    t.world.now += minute;
    await t.hub.advance();
    expect(t.texts()).toHaveLength(1);
    t.world.telegramReply = undefined;
    t.world.now += minute;
    await t.hub.advance();
    expect(t.tasks()).toHaveLength(1);
  });

  it('cancels only what is still waiting', async () => {
    await t.say('running', { topic: 10 });
    await t.say('waiting', { topic: 10 });
    await t.say('/cancel', { topic: 10 });
    await t.result(t.tasks()[0]!.id);
    expect(t.tasks()).toHaveLength(1);
  });
});

describe('server away', () => {
  it('waits for the server and starts when it returns', async () => {
    t.world.online = false;
    await t.say('later', { topic: 10 });
    expect(t.texts()).toHaveLength(1);
    t.world.online = true;
    await t.hub.handleRunner({
      type: 'hello',
      protocol: 1,
      name: 'home',
      projects: ['trace'],
      candidates: ['shop'],
    });
    expect(t.tasks().map((x) => x.text)).toEqual(['later']);
  });

  it('hands open tasks over again after a reconnect or a relay restart', async () => {
    await t.say('x', { topic: 10 });
    t.restart();
    await t.hub.handleRunner({
      type: 'hello',
      protocol: 1,
      name: 'home',
      projects: ['trace'],
      candidates: ['shop'],
    });
    expect(t.tasks().map((x) => x.id)).toEqual([1, 1]);
  });

  it('retries every minute ten times, then every fifteen, and tells the topic once', async () => {
    await t.say('x', { topic: 10 });
    const waits: number[] = [];
    for (let i = 0; i < 13; i += 1) {
      await t.hub.handleRunner({ type: 'retry', taskId: 1, reason: 'T3 is down' });
      const sent = t.tasks().length;
      waits.push((t.world.wake - t.world.now) / minute);
      t.world.now = t.world.wake - 1;
      await t.hub.advance();
      expect(t.tasks()).toHaveLength(sent);
      t.world.now += 1;
      await t.hub.advance();
      expect(t.tasks()).toHaveLength(sent + 1);
    }
    expect(waits).toEqual([...Array(10).fill(1), 15, 15, 15]);
    expect(t.texts()).toHaveLength(1);
  });

  it('shows why a task is stuck in /status', async () => {
    await t.say('x', { topic: 10 });
    await t.hub.handleRunner({ type: 'retry', taskId: 1, reason: 'T3 is not running' });
    await t.say('/status', { topic: 10 });
    expect(t.texts().at(-1)).toContain('T3 is not running');
  });

  it('gives up after a week and lets the next task run', async () => {
    await t.say('old', { topic: 10 });
    await t.hub.handleRunner({ type: 'retry', taskId: 1, reason: 'down' });
    t.world.now += 6 * 24 * 60 * minute;
    await t.say('new', { topic: 10 });
    await t.hub.handleRunner({ type: 'retry', taskId: 1, reason: 'still down' });
    t.world.now += 1.1 * 24 * 60 * minute;
    await t.hub.advance();
    expect(t.state(1)).toBe('expired');
    expect(t.tasks().at(-1)!.text).toBe('new');
  });

  it('closes a running task when the server has been gone for a week', async () => {
    await t.say('old', { topic: 10 });
    t.world.online = false;
    t.world.now += 8 * 24 * 60 * minute;
    await t.hub.advance();
    expect(t.state(1)).toBe('expired');
  });
});

describe('confirmation', () => {
  const risky = { status: 'confirm' as const, message: 'Ready', reasons: ['Changes payments'] };

  it('holds the topic until someone confirms, then ships before anything else', async () => {
    await t.say('change prices', { topic: 10 });
    await t.hub.handleRunner({ type: 'started', taskId: 1, threadId: 'th-1' });
    await t.result(1, risky);
    await t.say('next one', { topic: 10 });
    expect(t.tasks()).toHaveLength(1);
    await t.press('ok:1');
    expect(t.tasks()[1]).toMatchObject({ kind: 'ship', author: 'Ali', threadId: 'th-1' });
    await t.result(t.tasks()[1]!.id);
    expect(t.tasks()[2]).toMatchObject({ kind: 'request', text: 'next one' });
  });

  it('counts only the first answer', async () => {
    await t.say('x', { topic: 10 });
    await t.result(1, risky);
    await t.press('no:1');
    await t.press('ok:1');
    expect(t.tasks().map((x) => x.kind)).toEqual(['request', 'decline']);
  });

  it('refuses a button pressed from another group', async () => {
    await t.say('x', { topic: 10 });
    await t.result(1, risky);
    await t.press('ok:1', -999);
    expect(t.state(1)).toBe('confirm');
  });

  it('cannot confirm a task that is not waiting for it', async () => {
    await t.say('x', { topic: 10 });
    await t.press('ok:1');
    expect(t.tasks()).toHaveLength(1);
  });
});

describe('delivery to Telegram', () => {
  it('posts a repeated result once and acknowledges both', async () => {
    await t.say('x', { topic: 10 });
    await t.result(1);
    await t.result(1);
    expect(t.texts()).toEqual(['Finished']);
    expect(t.world.toRunner.filter((m) => m.type === 'ack')).toHaveLength(2);
  });

  it('keeps messages in order while Telegram is down and sends each once', async () => {
    await t.say('x', { topic: 10 });
    t.world.telegramReply = () => ({ ok: false, code: 0, description: 'down' });
    await t.result(1, { message: 'A' });
    await t.say('/status', { topic: 10 });
    t.world.calls.length = 0;
    t.world.telegramReply = undefined;
    t.world.now += minute;
    await t.hub.advance();
    expect(t.texts()).toHaveLength(2);
    expect(t.texts()[0]).toBe('A');
  });

  it('splits long text without losing any of it', () => {
    const text = Array.from({ length: 900 }, (_, i) => `line ${i}`).join('\n');
    const parts = splitText(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= 4000)).toBe(true);
    expect(parts.join('\n')).toBe(text);
  });
});

describe('voice', () => {
  const voice = { voice: { file_id: 'v1', mime_type: 'audio/ogg' }, text: undefined, topic: 10 };

  it('turns a voice message into a request and shows what it understood', async () => {
    t.world.heard = 'لوگو را بزرگ‌تر کن';
    await t.say('', voice);
    expect(t.tasks()[0]).toMatchObject({ text: 'لوگو را بزرگ‌تر کن', lang: 'fa', files: [] });
    expect(t.texts()[0]).toContain('لوگو را بزرگ‌تر کن');
  });

  it('listens for the language the group last wrote in', async () => {
    t.world.heard = 'x';
    await t.say('', voice);
    await t.say('Please fix the menu', { topic: 11 });
    await t.say('', { ...voice, topic: 12 });
    expect(t.world.hints).toEqual(['fa', 'en']);
  });

  it('asks for text when nothing was understood', async () => {
    await t.say('', voice);
    expect(t.tasks()).toEqual([]);
    expect(t.texts()).toHaveLength(1);
  });
});

describe('topic names', () => {
  it('improves its own topic name once and never touches a name people chose', async () => {
    await t.say('hey can you maybe make that logo thing bigger');
    await t.result(1, { title: 'Bigger logo' });
    await t.say('another', { topic: 501 });
    await t.result(2, { title: 'Something else' });
    await t.say('mine', { topic: 10 });
    await t.result(3, { title: 'Agent title' });
    const renames = t.world.calls.filter((c) => c.method === 'editForumTopic');
    expect(renames.map((c) => c.payload.name)).toEqual(['Bigger logo']);
  });
});

describe('overlap', () => {
  it('tells both topics once', async () => {
    await t.say('a', { topic: 10 });
    await t.say('b', { topic: 11 });
    const overlap = { type: 'overlap' as const, files: ['src/a.ts'], total: 1 };
    await t.hub.handleRunner({ ...overlap, taskId: 1, otherTaskId: 2 });
    await t.hub.handleRunner({ ...overlap, taskId: 2, otherTaskId: 1 });
    const sent = t.world.calls.filter((c) => c.method === 'sendMessage');
    expect(sent.map((c) => c.payload.message_thread_id)).toEqual([10, 11]);
    expect(t.hub.panelState(1).overlaps[0]).toMatchObject({ files: ['src/a.ts'] });
  });
});

describe('daily report', () => {
  const at = (time: string) => void (t.world.now = Date.parse(`2026-12-30T${time}Z`));
  beforeEach(() => t.db.exec('UPDATE groups SET report_on = 1'));

  it('arrives once, at the chosen local time', async () => {
    await t.say('Make the logo bigger', { topic: 10 });
    await t.result(1, { message: 'The logo is bigger now.', shipped: true });
    t.world.calls.length = 0;
    expect(new Date(t.world.wake).toISOString()).toBe('2026-12-30T17:30:00.000Z'); // 21:00 Tehran
    at('17:29:00');
    await t.hub.advance();
    expect(t.texts()).toEqual([]);
    at('17:30:00');
    await t.hub.advance();
    await t.hub.advance();
    expect(t.texts()).toHaveLength(1);
    expect(t.texts()[0]).toContain('The logo is bigger now.');
    expect(t.texts()[0]).toContain('Sara');
  });

  it('says nothing on a quiet day', async () => {
    at('18:00:00');
    await t.hub.advance();
    expect(t.texts()).toEqual([]);
  });

  it('does not fire at once when the time moves to earlier today', async () => {
    await t.say('x', { topic: 10 });
    t.world.calls.length = 0;
    await t.hub.panelAction({ type: 'report', chatId: chat.id, on: true, at: 60 });
    expect(t.texts()).toEqual([]);
  });
});

describe('panel', () => {
  const hello = () =>
    t.hub.handleRunner({
      type: 'hello',
      protocol: 1,
      name: 'home',
      projects: ['trace'],
      candidates: ['shop'],
    });

  it('shows the server, groups and tasks', async () => {
    await hello();
    await t.say('x', { topic: 10 });
    await t.hub.handleRunner({
      type: 'started',
      taskId: 1,
      threadId: 'th-1',
      link: 'https://t3.example/1',
    });
    const state = t.hub.panelState(1);
    expect(state.runner).toMatchObject({ online: true, name: 'home', candidates: ['shop'] });
    expect(state.groups[0]).toMatchObject({ project: 'trace', title: 'Team' });
    expect(state.topics[0]).toMatchObject({ link: 'https://t3.example/1' });
    expect(state.topics[0]!.tasks[0]).toMatchObject({ state: 'running', author: 'Sara' });
    expect(t.hub.panelTopic(chat.id, 10)?.tasks).toHaveLength(1);
    expect(t.hub.panelTopic(chat.id, 99)).toBeNull();
  });

  it('confirms from the panel, once', async () => {
    await t.say('x', { topic: 10 });
    await t.result(1, { status: 'confirm', message: 'Ready' });
    const confirm = { type: 'confirm' as const, taskId: 1, by: 'Owner' };
    expect(await t.hub.panelAction(confirm)).toEqual({ ok: true });
    expect(await t.hub.panelAction(confirm)).toMatchObject({ ok: false });
    expect(t.tasks()[1]).toMatchObject({ kind: 'ship', author: 'Owner' });
    expect(t.hub.panelTopic(chat.id, 10)!.tasks[0]!.confirmedBy).toBe('Owner');
  });

  it('sends a request to a new or an existing topic, and shows it in Telegram', async () => {
    await t.hub.panelAction({
      type: 'send',
      chatId: chat.id,
      topicId: null,
      text: 'From the panel',
      by: 'Owner',
    });
    expect(t.tasks()[0]).toMatchObject({ text: 'From the panel', author: 'Owner' });
    expect(t.texts()[0]).toContain('From the panel');
    const unknown = { type: 'send' as const, chatId: -1, topicId: null, text: 'x', by: 'Owner' };
    expect(await t.hub.panelAction(unknown)).toMatchObject({ ok: false });
  });

  it('gives codes only for projects the server has', async () => {
    await hello();
    expect(await t.hub.panelAction({ type: 'pair', project: 'nope' })).toMatchObject({ ok: false });
    const paired = await t.hub.panelAction({ type: 'pair', project: 'trace' });
    expect(paired).toMatchObject({ ok: true, code: expect.stringMatching(/^[A-Z0-9]{8}$/) });
  });

  it('retries now, cancels, and disconnects a group', async () => {
    await t.say('x', { topic: 10 });
    await t.say('y', { topic: 10 });
    await t.hub.handleRunner({ type: 'retry', taskId: 1, reason: 'down' });
    await t.hub.panelAction({ type: 'retry', taskId: 1 });
    expect(t.tasks().map((x) => x.id)).toEqual([1, 1]);
    await t.hub.panelAction({ type: 'cancel', taskId: 2 });
    expect(t.state(2)).toBe('cancelled');
    await t.hub.panelAction({ type: 'unpair', chatId: chat.id });
    await t.say('ignored', { topic: 10 });
    expect(t.tasks()).toHaveLength(2);
  });
});

describe('upgrade', () => {
  it('keeps the data of the first release', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE groups (chat_id INTEGER PRIMARY KEY, project TEXT NOT NULL, title TEXT, paired_at INTEGER NOT NULL);
      INSERT INTO groups VALUES (-1, 'trace', 'Old', 5);
      CREATE TABLE topics (chat_id INTEGER NOT NULL, topic_id INTEGER NOT NULL, thread_id TEXT, link TEXT, title TEXT NOT NULL, PRIMARY KEY (chat_id, topic_id));
      CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, topic_id INTEGER NOT NULL, needs_topic INTEGER NOT NULL DEFAULT 0, message_id INTEGER, reply_id INTEGER, media_group TEXT, kind TEXT NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL, lang TEXT NOT NULL, files TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, noticed INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, created_at INTEGER NOT NULL, finished_at INTEGER, outcome TEXT, last_error TEXT, UNIQUE (chat_id, message_id));`);
    const make = () =>
      new Hub({
        sql: <T>(query: string, ...params: SqlValue[]) => db.prepare(query).all(...params) as T[],
        telegram: async () => ({ ok: true, result: {} }),
        sendToRunner: () => false,
        runnerOnline: () => false,
        now: () => 10,
        wakeAt: () => undefined,
        transcribe: async () => null,
        timeZone: 'Asia/Tehran',
      });
    make();
    expect(make().panelState(1).groups).toEqual([
      {
        chatId: -1,
        title: 'Old',
        project: 'trace',
        pairedAt: 5,
        reportOn: true,
        reportAt: 1260,
        topics: [],
      },
    ]);
  });
});

describe('pictures of the result', () => {
  const image = (value: number) => new Uint8Array([0xff, 0xd8, value]);
  async function finished(count: number) {
    await t.say('change the page', { topic: 10 });
    const { id } = t.tasks()[0]!;
    for (let i = 0; i < count; i += 1) expect(t.hub.saveShot(id, i, image(i))).toBe(true);
    t.world.calls.length = 0;
    return id;
  }
  const order = () =>
    t.world.calls.map((c) => c.method).filter((method) => method.startsWith('send'));
  const left = () => t.db.prepare('SELECT COUNT(*) AS n FROM shots').get() as { n: number };

  it('go before the answer, in its topic, and stay visible in the panel', async () => {
    const id = await finished(2);
    await t.result(id, { status: 'confirm', images: [{ caption: 'Desktop' }, {}] });
    expect(order()).toEqual(['sendMediaGroup', 'sendMessage']);
    const album = t.world.calls.find((c) => c.method === 'sendMediaGroup')!;
    expect(album.payload).toMatchObject({
      message_thread_id: 10,
      media: [
        { type: 'photo', media: 'attach://shot0', caption: 'Desktop' },
        { type: 'photo', media: 'attach://shot1' },
      ],
    });
    expect([...album.files!.shot1!]).toEqual([0xff, 0xd8, 1]);
    expect(t.hub.shot(id, 1)).toBe('tg-shot1');
    expect(t.hub.shot(id, 2)).toBeUndefined();
    expect(t.hub.panelTopic(chat.id, 10)!.tasks[0]!.images).toEqual(['Desktop', '']);
    expect(left().n).toBe(0);
  });

  it('are sent as one photo when there is one', async () => {
    const id = await finished(1);
    await t.result(id, { images: [{ caption: 'Phone' }] });
    expect(order()).toEqual(['sendPhoto', 'sendMessage']);
    expect(t.world.calls[0]!.payload.caption).toBe('Phone');
  });

  it('wait with the answer while Telegram is down, and arrive once', async () => {
    const id = await finished(1);
    t.world.telegramReply = () => ({ ok: false, code: 502, description: 'down' });
    await t.result(id, { images: [{}] });
    expect(left().n).toBe(1);
    t.world.telegramReply = undefined;
    t.world.calls.length = 0;
    t.world.now += 5 * minute;
    await t.hub.advance();
    expect(order()).toEqual(['sendPhoto', 'sendMessage']);
    await t.hub.advance();
    expect(order()).toHaveLength(2);
    expect(left().n).toBe(0);
  });

  it('never hold back the answer when Telegram refuses them', async () => {
    const id = await finished(1);
    t.world.telegramReply = (method) =>
      method === 'sendPhoto' ? { ok: false, code: 400, description: 'bad photo' } : undefined;
    await t.result(id, { images: [{}] });
    expect(t.texts()).toEqual(['Finished']);
    expect(left().n).toBe(0);
    expect(t.hub.panelTopic(chat.id, 10)!.tasks[0]!.images).toEqual([]);
  });

  it('are only taken for work that is going on', async () => {
    const id = await finished(0);
    expect(t.hub.saveShot(id, 6, image(1))).toBe(false);
    expect(t.hub.saveShot(999, 0, image(1))).toBe(false);
    await t.result(id);
    expect(t.hub.saveShot(id, 0, image(1))).toBe(false);
  });
});

describe('videos of the result', () => {
  const video = (bytes = 5_000_000) => ({ fileId: 'v1', caption: 'Teaser', seconds: 30, bytes });

  it('have a place in the topic of running work, once, and can be played in the panel', async () => {
    await t.say('make a teaser', { topic: 10 });
    const { id } = t.tasks()[0]!;
    expect(t.hub.clipPlace(id, 0)).toMatchObject({ chat_id: chat.id, message_thread_id: 10 });
    expect(t.hub.clipPlace(id, 3)).toBeNull();
    expect(t.hub.clipPlace(99, 0)).toBeNull();
    t.hub.saveClip(id, 1, video(30_000_000));
    t.hub.saveClip(id, 0, video());
    expect(t.hub.clipPlace(id, 0)).toBeNull();
    await t.result(id);
    expect(t.hub.clipPlace(id, 2)).toBeNull();
    expect(t.hub.clip(id, 0)?.fileId).toBe('v1');
    expect(t.hub.clip(id, 2)).toBeNull();
    expect(t.hub.panelTopic(chat.id, 10)!.tasks[0]!.videos).toEqual([
      { caption: 'Teaser', seconds: 30, playable: true },
      { caption: 'Teaser', seconds: 30, playable: false },
    ]);
  });
});

describe('stopping', () => {
  const stops = () => t.world.toRunner.filter((m) => m.type === 'stop');

  it('ends the running task, says who did it and goes on with the next', async () => {
    await t.say('first', { topic: 10 });
    await t.say('second', { topic: 10 });
    const [first] = t.tasks();
    await t.say('/stop', { topic: 10, from: { id: 9, first_name: 'Ali' } });
    expect(stops()).toEqual([{ type: 'stop', taskId: first!.id }]);
    expect(t.state(first!.id)).toBe('sent');
    t.world.calls.length = 0;
    await t.result(first!.id, { status: 'stopped', message: '' });
    expect(t.state(first!.id)).toBe('cancelled');
    expect(t.texts()[0]).toMatch(/^Ali stopped this task\.[^]*1 more in the queue/);
    expect(t.tasks().at(-1)!.text).toBe('second');
    expect(t.hub.panelTopic(chat.id, 10)!.tasks[0]!.outcome).toBe('stopped');
  });

  it('leaves a release alone, and says when nothing runs or nobody can be asked', async () => {
    await t.say('/stop', { topic: 10 });
    expect(t.texts().at(-1)).toContain('کاری در حال انجام نیست');
    await t.say('work', { topic: 10 });
    t.world.online = false;
    await t.say('/stop', { topic: 10 });
    expect(t.texts().at(-1)).toContain('offline');
    t.world.online = true;
    const { id } = t.tasks()[0]!;
    await t.hub.handleRunner({ type: 'stop_refused', taskId: id, reason: 'shipping' });
    expect(t.texts().at(-1)).toContain('being released');
    await t.result(id, { status: 'confirm' });
    await t.press(`ok:${id}`);
    await t.say('/stop', { topic: 10 });
    expect(t.texts().at(-1)).toContain('being released');
    expect(stops()).toEqual([]);
  });

  it('works from the panel, once the task runs', async () => {
    await t.say('work', { topic: 10 });
    const { id } = t.tasks()[0]!;
    const press = () => t.hub.panelAction({ type: 'stop', taskId: id, by: 'Owner' });
    expect(await press()).toEqual({ ok: true });
    expect(stops()).toHaveLength(1);
    await t.result(id, { status: 'stopped', message: '' });
    expect(t.texts().at(-1)).toContain('Owner stopped this task.');
    expect(await press()).toEqual({ ok: false, error: 'changed' });
  });
});

describe('a group where every topic has its own project', () => {
  const name = (title: string) => ({ reply_to_message: { forum_topic_created: { name: title } } });
  async function many() {
    const s = setup();
    await s.hub.handleRunner({
      type: 'hello',
      protocol: 1,
      name: 'pc',
      projects: ['shop', 'crm', 'blog'],
      candidates: [],
    });
    const made = await s.hub.panelAction({ type: 'pair', project: '*' });
    await s.say(`/pair ${made.ok ? made.code : ''}`);
    s.world.toRunner.length = 0;
    s.world.calls.length = 0;
    const link = (topicId: number, project: string | null, title?: string) =>
      s.hub.panelAction({ type: 'link', chatId: chat.id, topicId, project, title });
    const tasks = () => s.world.toRunner.flatMap((m) => (m.type === 'task' ? [m.task] : []));
    const texts = () =>
      s.world.calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.payload.text));
    return { s, link, tasks, texts };
  }

  it('knows the topic in which the group was paired', async () => {
    const s = setup();
    const made = await s.hub.panelAction({ type: 'pair', project: '*' });
    await s.say(`/pair ${made.ok ? made.code : ''}`, { topic: 7, ...name('Bugs') });
    expect(s.hub.panelState(1).groups[0]!.topics).toContainEqual({
      topicId: 7,
      title: 'Bugs',
      project: null,
    });
  });

  it('sends each topic to its own project and keeps the topic names people chose', async () => {
    const { s, link, tasks } = await many();
    expect(await link(11, 'shop', 'SHOP')).toEqual({ ok: true });
    await link(12, 'crm', 'CRM');
    await s.say('bigger logo', { topic: 11 });
    await s.say('new field', { topic: 12 });
    expect(tasks().map((t) => [t.project, t.title])).toEqual([
      ['shop', 'SHOP'],
      ['crm', 'CRM'],
    ]);
    await s.hub.handleRunner({
      type: 'result',
      taskId: tasks()[0]!.id,
      outcome: {
        status: 'done',
        message: 'ok',
        links: [],
        reasons: [],
        shipped: false,
        title: 'Another name',
      },
    });
    expect(s.world.calls.some((c) => c.method === 'editForumTopic')).toBe(false);
    const state = s.hub.panelState(1);
    expect(state.groups[0]!.topics).toEqual([
      { topicId: 0, title: 'General', project: null },
      { topicId: 11, title: 'SHOP', project: 'shop' },
      { topicId: 12, title: 'CRM', project: 'crm' },
    ]);
    expect(state.topics.map((t) => t.project)).toEqual(['shop', 'crm']);
  });

  it('stays silent in General until it is connected, and says once that a topic is not', async () => {
    const { s, tasks, texts } = await many();
    await s.say('hello all');
    expect(texts()).toEqual([]);
    await s.say('hi', { topic: 13, ...name('Ideas') });
    await s.say('hi again', { topic: 13 });
    expect(texts()).toHaveLength(1);
    expect(tasks()).toEqual([]);
    expect(s.hub.panelState(1).groups[0]!.topics).toEqual([
      { topicId: 0, title: 'General', project: null },
      { topicId: 13, title: 'Ideas', project: null },
    ]);
  });

  it('answers in General and tells it what is going on in the topics', async () => {
    const { s, link, tasks, texts } = await many();
    await link(0, 'blog');
    await link(11, 'shop', 'SHOP');
    await link(12, 'crm', 'CRM');
    const answer = (taskId: number, outcome: Partial<Outcome>) =>
      s.hub.handleRunner({
        type: 'result',
        taskId,
        outcome: {
          status: 'done',
          message: 'ok',
          links: [],
          reasons: [],
          shipped: false,
          ...outcome,
        },
      });
    await s.say('bigger logo', { topic: 11 });
    await answer(tasks()[0]!.id, { message: 'The logo is bigger', shipped: true });
    await s.say('drop the table', { topic: 12 });
    await answer(tasks()[1]!.id, { status: 'confirm' });
    await s.say('another field', { topic: 12 });
    s.world.calls.length = 0;
    const asked = await s.say('what is going on?');
    expect(s.world.calls.some((c) => c.method === 'createForumTopic')).toBe(false);
    expect(tasks()[2]).toMatchObject({
      project: 'blog',
      title: 'General',
      board: [
        {
          topicId: 11,
          project: 'shop',
          running: null,
          queued: 0,
          waiting: null,
          recent: [{ text: 'bigger logo', status: 'shipped', message: 'The logo is bigger' }],
        },
        { topicId: 12, title: 'CRM', queued: 1, waiting: 'drop the table' },
      ],
    });
    expect(tasks()[0]!.board).toBeUndefined();
    await answer(tasks()[2]!.id, { message: 'All quiet' });
    const reply = s.world.calls.find((c) => c.payload.text === 'All quiet')!.payload;
    expect(reply.message_thread_id).toBeUndefined();
    expect(reply.reply_parameters).toMatchObject({ message_id: asked.message_id });
    expect(texts()).toEqual(['All quiet']);
  });

  it('passes work from General to its topic, with its files, once', async () => {
    const { s, link, tasks, texts } = await many();
    await link(0, 'blog');
    await link(11, 'shop', 'SHOP');
    await link(12, null, 'Ideas');
    await s.say('', {
      text: undefined,
      caption: 'use this logo in the shop',
      photo: [{ file_id: 'p', width: 1, height: 1 }],
    });
    const result = {
      type: 'result' as const,
      taskId: tasks()[0]!.id,
      outcome: {
        status: 'done' as const,
        message: 'Sure',
        links: [],
        reasons: [],
        shipped: false,
        handoffs: [
          { topicId: 11, text: 'Use the attached logo' },
          { topicId: 12, text: 'not connected' },
          { topicId: 99, text: 'does not exist' },
        ],
      },
    };
    await s.hub.handleRunner(result);
    await s.hub.handleRunner(result);
    expect(tasks()).toHaveLength(2);
    expect(tasks()[1]).toMatchObject({
      project: 'shop',
      text: 'Use the attached logo',
      author: 'Sara',
      files: [{ mime: 'image/jpeg' }],
    });
    expect(s.hub.file(tasks()[1]!.id, 0)!.fileId).toBe('p');
    expect(texts()).toHaveLength(2);
    expect(texts()[0]).toMatch(/Sure[^]*“SHOP”[^]*couldn’t pass/);
    expect(texts()[1]).toContain('Sara, from General:');
    expect(
      s.world.calls.find((c) => String(c.payload.text).includes('from General'))!.payload
        .message_thread_id,
    ).toBe(11);
  });

  it('lets only General pass work on', async () => {
    const { s, link, tasks } = await many();
    await link(11, 'shop');
    await link(12, 'crm');
    await s.say('hi', { topic: 11 });
    await s.hub.handleRunner({
      type: 'result',
      taskId: tasks()[0]!.id,
      outcome: {
        status: 'done',
        message: 'ok',
        links: [],
        reasons: [],
        shipped: false,
        handoffs: [{ topicId: 12, text: 'do something there' }],
      },
    });
    expect(tasks()).toHaveLength(1);
  });

  it('keeps talk in General out of the daily report', async () => {
    const { s, link, tasks, texts } = await many();
    await link(0, 'blog');
    await s.say('hello');
    await s.hub.handleRunner({
      type: 'result',
      taskId: tasks()[0]!.id,
      outcome: { status: 'done', message: 'hi', links: [], reasons: [], shipped: false },
    });
    s.world.calls.length = 0;
    s.world.now = Date.parse('2026-12-30T18:30:00Z'); // 22:00 in Tehran
    await s.hub.advance();
    expect(texts()).toEqual([]);
  });

  it('lets topics that share one conversation take turns, and others run beside them', async () => {
    const { s, link, tasks } = await many();
    await link(11, 'shop');
    await link(12, 'crm');
    await link(13, 'blog');
    for (const topic of [11, 12]) {
      await s.say('intro', { topic });
      const { id } = tasks().at(-1)!;
      await s.hub.handleRunner({ type: 'started', taskId: id, threadId: 'shared' });
      await s.hub.handleRunner({
        type: 'result',
        taskId: id,
        outcome: { status: 'done', message: 'ok', links: [], reasons: [], shipped: false },
      });
    }
    s.world.toRunner.length = 0;
    for (const topic of [11, 12, 13]) await s.say('work', { topic });
    expect(tasks().map((t) => t.project)).toEqual(['shop', 'blog']);
    await s.hub.handleRunner({
      type: 'result',
      taskId: tasks()[0]!.id,
      outcome: { status: 'done', message: 'ok', links: [], reasons: [], shipped: false },
    });
    expect(tasks().map((t) => t.project)).toEqual(['shop', 'blog', 'crm']);
  });

  it('holds every topic of a shared conversation until a confirmation is answered', async () => {
    const { s, link, tasks, texts } = await many();
    await link(11, 'shop', 'SHOP');
    await link(12, 'crm', 'CRM');
    const finish = async (status: 'done' | 'confirm') => {
      const { id } = tasks().at(-1)!;
      await s.hub.handleRunner({ type: 'started', taskId: id, threadId: 'shared' });
      await s.hub.handleRunner({
        type: 'result',
        taskId: id,
        outcome: { status, message: 'ok', links: [], reasons: [], shipped: false },
      });
      return id;
    };
    await s.say('intro', { topic: 12 });
    await finish('done');
    await s.say('risky work', { topic: 11 });
    const risky = await finish('confirm');
    s.world.toRunner.length = 0;
    await s.say('other work', { topic: 12 });
    expect(tasks()).toEqual([]);
    expect(texts().at(-1)).toContain('SHOP');
    await s.press(`ok:${risky}`);
    expect(tasks().map((t) => [t.kind, t.project])).toEqual([['ship', 'shop']]);
    await s.hub.handleRunner({ type: 'retry', taskId: tasks()[0]!.id, reason: 'limit' });
    expect(tasks()).toHaveLength(1);
    s.world.now += minute;
    await s.hub.advance();
    expect(tasks().map((t) => t.kind)).toEqual(['ship', 'ship']);
    s.world.toRunner.shift();
    await finish('done');
    expect(tasks().map((t) => [t.kind, t.project])).toEqual([
      ['ship', 'shop'],
      ['request', 'crm'],
    ]);
  });

  it('does not move open work to another project', async () => {
    const { s, link } = await many();
    await link(11, 'shop');
    await s.say('work', { topic: 11 });
    expect(await link(11, 'crm')).toEqual({ ok: false, error: 'busy' });
    expect(await link(11, 'nothing')).toEqual({ ok: false, error: 'unknown_project' });
    expect(await link(11, 'shop')).toEqual({ ok: true });
  });

  it('can ask for something without showing the request, and refuses an unconnected topic', async () => {
    const { s, link, tasks, texts } = await many();
    await link(11, 'shop');
    const send = (topicId: number | null) =>
      s.hub.panelAction({
        type: 'send',
        chatId: chat.id,
        topicId,
        text: 'introduce it',
        by: 'Owner',
        quiet: true,
      });
    expect(await send(11)).toEqual({ ok: true });
    expect(texts()).toEqual([]);
    expect(tasks()).toHaveLength(1);
    expect(await send(null)).toEqual({ ok: false, error: 'unknown_project' });
  });

  it('only accepts links in such a group', async () => {
    const s = setup();
    const { code } = s.hub.createPairCode('trace');
    await s.say(`/pair ${code}`);
    expect(
      await s.hub.panelAction({ type: 'link', chatId: chat.id, topicId: 5, project: null }),
    ).toEqual({ ok: false, error: 'changed' });
  });
});

describe('memory of the projects', () => {
  const memory = (change: Partial<ProjectMemory> = {}): ProjectMemory => ({
    version: 1,
    project: 'trace',
    updatedAt: 1,
    about: 'A tool',
    health: { state: 'at_risk', why: 'Payments fail for some people', at: 1 },
    work: [
      {
        id: 'w1',
        at: Date.parse('2026-12-29T10:00:00Z'),
        title: 'New checkout',
        request: 'Build it',
        why: null,
        result: 'Built',
        status: 'done',
        live: true,
        checked: null,
        telegram: false,
        commits: 2,
      },
    ],
    decisions: [note('d1', 'Cards only')],
    risks: [],
    open: [{ ...note('o1', 'Bank contract'), person: true }],
    suggestion: {
      text: 'People can pay',
      results: [
        { id: 's1', text: 'A card works', state: 'ready', proof: 'Seen', by: null, at: null },
        { id: 's2', text: 'Refunds work', state: 'open', proof: null, by: null, at: null },
      ],
      suggested: true,
      by: null,
      at: 1,
    },
    reached: [],
    ...change,
  });
  const note = (id: string, text: string): Note => ({
    id,
    at: 1,
    text,
    why: null,
    proof: { quote: text, found: true },
    state: 'active',
    closedAt: null,
    closedBy: null,
    person: false,
  });
  const accept = (results = [{ id: 's1' as string | null, text: 'A card works' }]) =>
    t.hub.panelAction({
      type: 'goal',
      project: 'trace',
      text: 'People can pay',
      results,
      by: 'Mo',
    });
  const directions = () =>
    t.world.toRunner.flatMap((message) =>
      message.type === 'direction' ? [message.direction] : [],
    );
  const goal = () => t.hub.panelProject('trace')!.goal!;

  it('shows a project with a goal that counts nothing until a person accepts it', async () => {
    t.hub.saveMemory(memory());
    const [project] = t.hub.panelState(1).projects;
    expect(project).toMatchObject({ project: 'trace', week: 1, open: 1, decisions: 1 });
    expect(project!.waits.map((entry) => entry.id)).toEqual(['o1']);
    expect(goalProgress(goal())).toBeNull();
    await accept();
    expect(goalProgress(goal())).toEqual({ done: 0, total: 1 });
    expect(goal().results[0]).toMatchObject({ state: 'ready', proof: 'Seen' });
    await t.hub.panelAction({
      type: 'goal_result',
      project: 'trace',
      result: 's1',
      reached: true,
      by: 'Mo',
    });
    expect(goalProgress(goal())).toEqual({ done: 1, total: 1 });
    expect(directions().at(-1)!.goals.trace!.results[0]).toMatchObject({ state: 'done', by: 'Mo' });
    expect(t.hub.panelProject('nothing')).toBeNull();
  });

  it('gives the history of all projects, with logos, inside the asked days', () => {
    const old = { ...memory().work[0]!, id: 'w2', at: Date.parse('2026-10-01T10:00:00Z') };
    const closed = { ...note('r1', 'Solved long ago'), state: 'closed' as const, closedAt: 5 };
    t.hub.saveMemory(
      memory({
        icon: 'data:image/png;base64,AAAA',
        work: [old, ...memory().work],
        risks: [closed],
      }),
    );
    const history = t.hub.panelHistory(30);
    expect(history.work.map((work) => [work.project, work.id])).toEqual([['trace', 'w1']]);
    expect(history.notes.map((entry) => entry.kind)).toEqual(['decision', 'open']);
    expect(history.icons).toEqual({ trace: 'data:image/png;base64,AAAA' });
    expect(t.hub.panelHistory(200).work).toHaveLength(2);
  });

  it('keeps an accepted goal, and starts a result anew when its words change', async () => {
    t.hub.saveMemory(memory());
    await accept([
      { id: 's1', text: 'Every card works' },
      { id: null, text: 'Invoices arrive' },
    ]);
    t.hub.saveMemory(memory({ suggestion: { ...memory().suggestion!, text: 'Something else' } }));
    expect(goal().text).toBe('People can pay');
    expect(goal().results.map((result) => [result.text, result.state, result.proof])).toEqual([
      ['Every card works', 'open', null],
      ['Invoices arrive', 'open', null],
    ]);
    expect(new Set(goal().results.map((result) => result.id)).size).toBe(2);
  });

  it('asks about a reached result, and after a no only when something new happened', async () => {
    t.hub.saveMemory(memory());
    await accept([{ id: 's2', text: 'Refunds work' }]);
    const says = (at: number) =>
      t.hub.saveMemory(memory({ reached: [{ id: 's2', proof: 'A refund arrived', at }] }));
    says(t.world.now + 1);
    expect(goal().results[0]).toMatchObject({ state: 'ready', proof: 'A refund arrived' });
    t.world.now += 1_000;
    await t.hub.panelAction({
      type: 'goal_result',
      project: 'trace',
      result: 's2',
      reached: false,
      by: 'Mo',
    });
    says(t.world.now - 500);
    expect(goal().results[0]!.state).toBe('open');
    says(t.world.now + 500);
    expect(goal().results[0]!.state).toBe('ready');
  });

  it('hides what a person closed at once, tells the runner, and refuses unknown entries', async () => {
    t.hub.saveMemory(memory());
    const close = (id: string) =>
      t.hub.panelAction({ type: 'close_note', project: 'trace', note: id, by: 'Mo' });
    expect(await close('o1')).toEqual({ ok: true });
    expect(await close('o1')).toEqual({ ok: false, error: 'changed' });
    expect(await close('d9')).toEqual({ ok: false, error: 'changed' });
    expect(t.hub.panelState(1).projects[0]).toMatchObject({ open: 0, waits: [] });
    expect(directions().at(-1)!.closed).toMatchObject([{ project: 'trace', id: 'o1', by: 'Mo' }]);
    t.restart();
    t.world.toRunner.length = 0;
    await t.hub.handleRunner({
      type: 'hello',
      protocol: 1,
      name: 'home',
      projects: ['trace'],
      candidates: [],
    });
    expect(directions()).toHaveLength(1);
  });

  it('reports the week once, on Friday evening, the projects in trouble first', async () => {
    t.db.exec('UPDATE groups SET report_on = 1');
    t.hub.saveMemory(memory());
    const at = async (time: string) => {
      t.world.now = Date.parse(time);
      await t.hub.advance();
      await t.hub.advance();
    };
    await at('2026-12-31T18:00:00Z');
    expect(t.texts()).toEqual([]);
    await at('2027-01-01T18:00:00Z');
    expect(t.texts()).toHaveLength(1);
    expect(t.texts()[0]).toContain('trace: at risk\nPayments fail for some people');
    expect(t.texts()[0]).toContain('Latest: New checkout');
    expect(t.texts()[0]).toContain('Oldest: Bank contract');
    await at('2027-01-02T18:00:00Z');
    expect(t.texts()).toHaveLength(1);
  });
});
