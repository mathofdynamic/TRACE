import {
  active,
  addDays,
  buildReport,
  dayOf,
  eachTopic,
  maxPictures,
  maxVideos,
  minuteOfDay,
  reportText,
  retryDelayMs,
  startOfDay,
  taskLifetimeMs,
  weekText,
  type BoardTopic,
  type BridgeTask,
  type Facts,
  type Goal,
  type GoalResult,
  type Lang,
  type Note,
  type Outcome,
  type PanelAction,
  type PanelActionResult,
  type PanelHistory,
  type PanelProject,
  type PanelProjectPage,
  type PanelState,
  type PanelTask,
  type PanelTopic,
  type ProjectMemory,
  type Quoted,
  type RelayMessage,
  type RunnerMessage,
  type TaskFile,
  type TaskKind,
  type TaskState,
} from '@trace/bridge';
import {
  isTemporary,
  splitText,
  type Telegram,
  type TgCallback,
  type TgMessage,
  type TgUpdate,
  type TgUser,
} from './telegram.js';
import { langOf, say } from './text.js';

export type SqlValue = string | number | null | Uint8Array;
export type Sql = <T>(query: string, ...params: SqlValue[]) => T[];

export type HubDeps = {
  sql: Sql;
  telegram: Telegram;
  /** Returns false when no runner is connected. */
  sendToRunner: (message: RelayMessage) => boolean;
  runnerOnline: () => boolean;
  now: () => number;
  /** Speech to text; null when nothing could be understood. */
  transcribe: (fileId: string, lang: Lang) => Promise<string | null>;
  timeZone: string;
  /** Ask to be woken with `advance()` at this time. */
  wakeAt: (time: number) => void;
};

type State = TaskState;

type StoredFile = Omit<TaskFile, 'index'> & { fileId: string; voice?: boolean };
type TaskRow = {
  id: number;
  chat_id: number;
  topic_id: number;
  needs_topic: number;
  /** The person's message, for reactions. */
  message_id: number | null;
  /** The message inside the topic that answers point to. */
  reply_id: number | null;
  media_group: string | null;
  kind: TaskKind;
  author: string;
  text: string;
  lang: Lang;
  files: string;
  state: State;
  priority: number;
  attempts: number;
  noticed: number;
  last_error: string | null;
  next_at: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  outcome: string | null;
  confirmed_by: string | null;
  /** The older message this one answers, as JSON. */
  reply: string | null;
  /** Pictures of the result as Telegram keeps them, once they were sent. */
  shots: string | null;
  stopped_by: string | null;
  /** Videos of the result, by their place. */
  clips: string | null;
};
export type Clip = { fileId: string; caption: string; seconds: number; bytes: number };
type Shot = { fileId?: string; caption: string };
type GroupRow = {
  chat_id: number;
  project: string;
  title: string | null;
  paired_at: number;
  report_on: number;
  report_at: number;
  reported_day: string | null;
  /** The Friday of the last weekly report. */
  reported_week: string | null;
};
type TopicRow = {
  chat_id: number;
  topic_id: number;
  thread_id: string | null;
  link: string | null;
  title: string;
  /** Opened by the bot, so the bot may give it a better name. 2 means the name is final. */
  own: number;
  /** Set when this topic has a project of its own instead of the group's. */
  project: string | null;
};

const albumWaitMs = 2_500;
const pairLifetimeMs = 24 * 60 * 60_000;
const maxFileBytes = 20 * 1024 * 1024;
const pairAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const schema = [
  `CREATE TABLE IF NOT EXISTS groups (chat_id INTEGER PRIMARY KEY, project TEXT NOT NULL, title TEXT, paired_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pair_codes (code TEXT PRIMARY KEY, project TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS topics (chat_id INTEGER NOT NULL, topic_id INTEGER NOT NULL, thread_id TEXT, link TEXT, title TEXT NOT NULL, PRIMARY KEY (chat_id, topic_id))`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, topic_id INTEGER NOT NULL,
    needs_topic INTEGER NOT NULL DEFAULT 0, message_id INTEGER, reply_id INTEGER, media_group TEXT, kind TEXT NOT NULL,
    author TEXT NOT NULL, text TEXT NOT NULL, lang TEXT NOT NULL, files TEXT NOT NULL DEFAULT '[]',
    state TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
    noticed INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
    finished_at INTEGER, outcome TEXT, last_error TEXT, UNIQUE (chat_id, message_id))`,
  `CREATE INDEX IF NOT EXISTS tasks_open ON tasks (state, next_at)`,
  `CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS overlaps (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, project TEXT NOT NULL, task_a INTEGER NOT NULL, task_b INTEGER NOT NULL, files TEXT NOT NULL, total INTEGER NOT NULL, UNIQUE (task_a, task_b))`,
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS shots (task_id INTEGER NOT NULL, place INTEGER NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (task_id, place))`,
  `CREATE TABLE IF NOT EXISTS memories (project TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS goals (project TEXT PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS closed_notes (project TEXT NOT NULL, note TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (project, note))`,
  `CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL)`,
];

/** Columns added after the first release; an existing database gets them on start. */
const addedColumns: Array<[table: string, column: string, type: string]> = [
  ['tasks', 'started_at', 'INTEGER'],
  ['tasks', 'confirmed_by', 'TEXT'],
  ['tasks', 'reply', 'TEXT'],
  ['tasks', 'shots', 'TEXT'],
  ['tasks', 'stopped_by', 'TEXT'],
  ['tasks', 'clips', 'TEXT'],
  ['topics', 'own', 'INTEGER NOT NULL DEFAULT 0'],
  ['topics', 'project', 'TEXT'],
  ['groups', 'report_on', 'INTEGER NOT NULL DEFAULT 1'],
  ['groups', 'report_at', 'INTEGER NOT NULL DEFAULT 1260'],
  ['groups', 'reported_day', 'TEXT'],
  ['groups', 'reported_week', 'TEXT'],
];

export function displayName(user?: TgUser, senderChat?: { title?: string }) {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();
  return (name || user?.username || senderChat?.title || 'Someone').slice(0, 100);
}

export function topicTitle(text: string) {
  const line = text.replace(/\s+/g, ' ').trim() || 'TRACE';
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/** Calling the bot by name is a habit from other bots; here it only clutters the request. */
export const withoutMention = (text: string) => text.replace(/^\s*@\w+bot\b[\s:،,]*/i, '').trim();

/** Every decision about groups, topics, queues, retries and confirmations. Knows nothing of Cloudflare. */
export class Hub {
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly deps: HubDeps) {
    for (const statement of schema) deps.sql(statement);
    for (const [table, column, type] of addedColumns)
      if (!deps.sql(`SELECT 1 FROM pragma_table_info(?) WHERE name = ?`, table, column).length)
        deps.sql(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }

  createPairCode(project: string) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const code = [...bytes].map((byte) => pairAlphabet[byte % pairAlphabet.length]).join('');
    const now = this.deps.now();
    this.deps.sql('DELETE FROM pair_codes WHERE expires_at < ?', now);
    this.deps.sql('INSERT INTO pair_codes VALUES (?, ?, ?)', code, project, now + pairLifetimeMs);
    return { code, expiresAt: now + pairLifetimeMs };
  }

  file(taskId: number, index: number): StoredFile | undefined {
    const row = this.task(taskId);
    return row ? (JSON.parse(row.files) as StoredFile[])[index] : undefined;
  }

  /** Telegram's own copy of a picture of the result. */
  shot(taskId: number, place: number): string | undefined {
    const shots = this.task(taskId)?.shots;
    return shots ? (JSON.parse(shots) as Shot[])[place]?.fileId : undefined;
  }

  /** Keeps a picture until the result it belongs to arrives and can be sent. */
  saveShot(taskId: number, place: number, data: Uint8Array) {
    const { sql, now } = this.deps;
    const task = this.task(taskId);
    if (!task || !['sent', 'running'].includes(task.state) || place >= maxPictures) return false;
    sql('DELETE FROM shots WHERE at < ?', now() - taskLifetimeMs);
    sql('INSERT OR REPLACE INTO shots VALUES (?, ?, ?, ?)', taskId, place, data, now());
    return true;
  }

  clip(taskId: number, place: number): Clip | null {
    const clips = this.task(taskId)?.clips;
    return clips ? ((JSON.parse(clips) as Array<Clip | null>)[place] ?? null) : null;
  }

  /** Where a video of the result belongs. Null when the work is over or it is there already. */
  clipPlace(taskId: number, place: number) {
    const task = this.task(taskId);
    if (!task || !['sent', 'running'].includes(task.state) || place >= maxVideos) return null;
    if (this.clip(taskId, place)) return null;
    return {
      chat_id: task.chat_id,
      ...(task.topic_id ? { message_thread_id: task.topic_id } : {}),
      ...(task.reply_id
        ? { reply_parameters: { message_id: task.reply_id, allow_sending_without_reply: true } }
        : {}),
    };
  }

  saveClip(taskId: number, place: number, clip: Clip) {
    const known = this.task(taskId)?.clips;
    const clips = known ? (JSON.parse(known) as Array<Clip | null>) : [];
    clips[place] = clip;
    this.deps.sql(
      'UPDATE tasks SET clips = ? WHERE id = ?',
      JSON.stringify(Array.from(clips, (item) => item ?? null)),
      taskId,
    );
  }

  async handleUpdate(update: TgUpdate) {
    const { sql, now } = this.deps;
    if (sql('SELECT id FROM updates WHERE id = ?', update.update_id).length) return;
    if (update.message) await this.onMessage(update.message);
    else if (update.edited_message) this.onEdit(update.edited_message);
    else if (update.callback_query) await this.onButton(update.callback_query);
    // Recorded last: if anything above throws, Telegram sends the update again and unique keys
    // on the tasks keep it from being added twice.
    sql('INSERT OR IGNORE INTO updates VALUES (?, ?)', update.update_id, now());
    sql('DELETE FROM updates WHERE at < ?', now() - 3 * 24 * 60 * 60_000);
    await this.advance();
  }

  async handleRunner(message: RunnerMessage) {
    const { sql, now, sendToRunner } = this.deps;
    if (message.type === 'hello' || message.type === 'projects') {
      this.remember('runner', {
        name: message.type === 'hello' ? message.name : this.recall('runner')?.name,
        projects: message.projects,
        candidates: message.candidates,
      });
      if (message.type === 'projects') return;
      // Anything already handed over may have been lost with the old connection. The runner
      // recognises tasks it knows, so sending them again is safe.
      for (const row of sql<TaskRow>(
        `SELECT * FROM tasks WHERE state IN ('sent', 'running') ORDER BY id`,
      ))
        sendToRunner({ type: 'task', task: this.toBridgeTask(row) });
      this.direct();
      await this.advance();
      return;
    }
    const task = this.task(message.taskId);
    const active = task?.state === 'sent' || task?.state === 'running';
    if (message.type === 'started' && task && active) {
      sql(
        `UPDATE tasks SET state = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?`,
        now(),
        task.id,
      );
      sql(
        'UPDATE topics SET thread_id = ?, link = COALESCE(?, link) WHERE chat_id = ? AND topic_id = ?',
        message.threadId,
        message.link ?? null,
        task.chat_id,
        task.topic_id,
      );
      await this.react(task, '⚡');
    } else if (message.type === 'retry' && task && active) {
      const attempts = task.attempts + 1;
      sql(
        `UPDATE tasks SET state = 'queued', attempts = ?, next_at = ?, last_error = ? WHERE id = ?`,
        attempts,
        now() + retryDelayMs(attempts),
        message.reason,
        task.id,
      );
      if (attempts === 1) await this.post(task, say[task.lang].retrying);
    } else if (message.type === 'stop_refused' && task && active) {
      const text = say[task.lang];
      await this.post(task, message.reason === 'shipping' ? text.stopShipping : text.stopFailed);
    } else if (message.type === 'overlap' && task) {
      await this.onOverlap(task, message);
    } else if (message.type === 'result') {
      if (task && active) await this.finish(task, message.outcome);
      sendToRunner({ type: 'ack', taskId: message.taskId });
    }
    await this.advance();
  }

  /** Moves everything that can move. Calls are serialised so two events cannot dispatch twice. */
  advance() {
    const run = this.chain.then(() => this.step());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private task(id: number) {
    return this.deps.sql<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)[0];
  }

  private group(chatId: number) {
    return this.deps.sql<GroupRow>('SELECT * FROM groups WHERE chat_id = ?', chatId)[0];
  }

  private topic(chatId: number, topicId: number) {
    return this.deps.sql<TopicRow>(
      'SELECT * FROM topics WHERE chat_id = ? AND topic_id = ?',
      chatId,
      topicId,
    )[0];
  }

  private projectOf(chatId: number, topicId: number) {
    const project = this.topic(chatId, topicId)?.project ?? this.group(chatId)?.project ?? '';
    return project === eachTopic ? '' : project;
  }

  /** In a group without one project, learns the topic's name. True when it has a project. */
  private async known(message: TgMessage, topicId: number, lang: Lang) {
    const chatId = message.chat.id;
    const topic = this.topic(chatId, topicId);
    if (!topicId) return Boolean(topic?.project); // Silent until the owner connects General.
    const name =
      message.forum_topic_edited?.name ??
      message.forum_topic_created?.name ??
      message.reply_to_message?.forum_topic_created?.name;
    if (topic) {
      if (message.forum_topic_edited?.name)
        this.deps.sql(
          'UPDATE topics SET title = ? WHERE chat_id = ? AND topic_id = ?',
          topicTitle(message.forum_topic_edited.name),
          chatId,
          topicId,
        );
      return Boolean(topic.project);
    }
    this.deps.sql(
      'INSERT INTO topics (chat_id, topic_id, title, own) VALUES (?, ?, ?, 2)',
      chatId,
      topicId,
      topicTitle(name ?? `#${topicId}`),
    );
    // Said once: people should know that nobody is working on what they write here.
    await this.send(chatId, topicId, say[lang].notLinked, {});
    return false;
  }

  private async onMessage(message: TgMessage) {
    const { sql, now } = this.deps;
    const chatId = message.chat.id;
    if (message.migrate_to_chat_id) {
      for (const table of ['groups', 'topics', 'tasks'])
        sql(
          `UPDATE OR IGNORE ${table} SET chat_id = ? WHERE chat_id = ?`,
          message.migrate_to_chat_id,
          chatId,
        );
      return;
    }
    if (message.chat.type !== 'group' && message.chat.type !== 'supergroup') return;
    if (message.from?.is_bot && !message.sender_chat) return;

    const text = withoutMention(message.text ?? message.caption ?? '');
    const topicId = message.is_topic_message ? (message.message_thread_id ?? 0) : 0;
    const command = /^\/(pair|status|stop|cancel|help|start)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(
      text,
    );
    const lang = langOf(text, this.lastLang(chatId));
    const answer = (body: string) =>
      this.send(chatId, topicId, body, { replyTo: message.message_id });

    if (command?.[1]?.toLowerCase() === 'pair') {
      await this.pair(message, (command[2] ?? '').trim().toUpperCase(), answer);
      return;
    }
    const group = this.group(chatId);
    if (!group) return; // Unknown groups get silence, not hints.

    if (group.project === eachTopic && !(await this.known(message, topicId, lang))) return;

    if (command) {
      const name = command[1]!.toLowerCase();
      if (name === 'status') await answer(this.status(chatId, topicId));
      else if (name === 'stop') {
        const task = sql<TaskRow>(
          `SELECT * FROM tasks WHERE chat_id = ? AND topic_id = ? AND state IN ('sent', 'running') LIMIT 1`,
          chatId,
          topicId,
        )[0];
        const text = say[task?.lang ?? 'fa'];
        const problem = task
          ? this.stop(task, displayName(message.from, message.sender_chat))
          : 'nothing';
        if (problem === 'nothing') await answer(text.stopNothing);
        else if (problem === 'offline') await answer(text.stopOffline);
        else if (problem === 'shipping') await answer(text.stopShipping);
      } else if (name === 'cancel') {
        const dropped = sql<{ id: number }>(
          `UPDATE tasks SET state = 'cancelled', finished_at = ? WHERE chat_id = ? AND topic_id = ? AND needs_topic = 0 AND state IN ('collecting', 'queued') AND kind = 'request' RETURNING id`,
          now(),
          chatId,
          topicId,
        );
        await answer(say.fa.cancelled(dropped.length));
      } else await answer(say.fa.help);
      return;
    }

    const quoted = this.quotedBy(message);
    const files = [...collectFiles(message), ...quoted.files];
    const usable = files.filter((file) => (file.size ?? 0) <= maxFileBytes);
    const tooBig = files.find((file) => !file.quoted && (file.size ?? 0) > maxFileBytes);
    if (tooBig) await answer(say[lang].fileTooBig(tooBig.name));
    // A sticker says as much as its emoji; the picture goes along.
    const said = text || (message.sticker ? (message.sticker.emoji ?? '') : '');
    if (!said && usable.every((file) => file.quoted)) return; // Joins, pins and similar.
    // A group with one project gives every new request its own topic; otherwise General answers.
    const opensTopic = message.chat.is_forum && !topicId && group.project !== eachTopic;
    // A reaction is part of a conversation, but not a reason to open one.
    if (opensTopic && !text && usable.every((file) => file.kind || file.quoted)) return;

    // Photos sent together arrive as separate messages; they are one request.
    const album = message.media_group_id
      ? sql<TaskRow>(
          `SELECT * FROM tasks WHERE chat_id = ? AND media_group = ? AND state = 'collecting'`,
          chatId,
          message.media_group_id,
        )[0]
      : undefined;
    if (album) {
      const known = JSON.parse(album.files) as StoredFile[];
      const fresh = usable.filter((file) => !known.some((item) => item.fileId === file.fileId));
      const joined = [album.text, text].filter(Boolean).join('\n');
      sql(
        'UPDATE tasks SET files = ?, text = ?, lang = ?, next_at = ? WHERE id = ?',
        JSON.stringify([...known, ...fresh]),
        joined,
        langOf(joined, album.lang),
        now() + albumWaitMs,
        album.id,
      );
      return;
    }
    sql(
      `INSERT OR IGNORE INTO tasks (chat_id, topic_id, needs_topic, message_id, reply_id, media_group, kind, author, text, lang, files, reply, state, next_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'request', ?, ?, ?, ?, ?, 'collecting', ?, ?)`,
      chatId,
      topicId,
      opensTopic ? 1 : 0,
      message.message_id,
      opensTopic ? null : message.message_id,
      message.media_group_id ?? null,
      displayName(message.from, message.sender_chat),
      said,
      lang,
      JSON.stringify(usable),
      quoted.reply ? JSON.stringify(quoted.reply) : null,
      message.media_group_id ? now() + albumWaitMs : now(),
      now(),
    );
  }

  /** The language people last wrote in, for messages without words. */
  private lastLang(chatId: number, before = Number.MAX_SAFE_INTEGER) {
    return this.deps.sql<{ lang: Lang }>(
      `SELECT lang FROM tasks WHERE chat_id = ? AND id < ? AND text <> '' ORDER BY id DESC LIMIT 1`,
      chatId,
      before,
    )[0]?.lang;
  }

  /** What an answer points to. Without it, "change this one" means nothing to the agent. */
  private quotedBy(message: TgMessage): { reply?: Quoted; files: StoredFile[] } {
    const older = message.reply_to_message;
    // A message that answers nothing still points to the one that opened its topic.
    if (!older || older.forum_topic_created) return { files: [] };
    const files = collectFiles(older).filter((file) => !file.voice);
    // A voice message was turned into text when it arrived.
    const heard = older.voice
      ? this.deps.sql<{ text: string }>(
          'SELECT text FROM tasks WHERE chat_id = ? AND message_id = ?',
          message.chat.id,
          older.message_id,
        )[0]?.text
      : undefined;
    const whole =
      older.text ??
      older.caption ??
      heard ??
      (older.voice ? '(voice message)' : (older.sticker?.emoji ?? ''));
    const part = message.quote?.text;
    const text = part && part !== whole ? `${part}\n\n(from: ${whole})` : whole;
    return {
      reply: {
        author: displayName(older.from, older.sender_chat),
        text: text.slice(0, 4_000),
      },
      files: files.map((file) => ({ ...file, quoted: true })),
    };
  }

  /** An edit counts as long as the agent has not received the message. */
  private onEdit(message: TgMessage) {
    const text = withoutMention(message.text ?? message.caption ?? '');
    if (!text) return;
    this.deps.sql(
      `UPDATE tasks SET text = ?, lang = ? WHERE chat_id = ? AND message_id = ? AND state IN ('collecting', 'queued') AND attempts = 0`,
      text,
      langOf(text, this.lastLang(message.chat.id)),
      message.chat.id,
      message.message_id,
    );
  }

  private async pair(message: TgMessage, code: string, answer: (body: string) => Promise<unknown>) {
    const { sql, now } = this.deps;
    const match = sql<{ project: string }>(
      'DELETE FROM pair_codes WHERE code = ? AND expires_at >= ? RETURNING project',
      code,
      now(),
    )[0];
    if (!match) {
      await answer(say.fa.pairBad);
      return;
    }
    sql(
      'INSERT INTO groups (chat_id, project, title, paired_at) VALUES (?, ?, ?, ?) ON CONFLICT (chat_id) DO UPDATE SET project = excluded.project, title = excluded.title',
      message.chat.id,
      match.project,
      message.chat.title ?? null,
      now(),
    );
    // Sent inside a topic, it makes that topic known as well.
    const opened = message.reply_to_message?.forum_topic_created?.name;
    if (match.project === eachTopic && message.is_topic_message && message.message_thread_id)
      sql(
        'INSERT OR IGNORE INTO topics (chat_id, topic_id, title, own) VALUES (?, ?, ?, 2)',
        message.chat.id,
        message.message_thread_id,
        topicTitle(opened ?? `#${message.message_thread_id}`),
      );
    await answer(match.project === eachTopic ? say.fa.pairedEach : say.fa.paired(match.project));
  }

  /** Asks the server to end the running work. Null when it was asked; the answer comes later. */
  private stop(task: TaskRow, name: string): 'shipping' | 'offline' | null {
    if (task.kind !== 'request') return 'shipping';
    if (!this.deps.sendToRunner({ type: 'stop', taskId: task.id })) return 'offline';
    this.deps.sql('UPDATE tasks SET stopped_by = ? WHERE id = ?', name, task.id);
    return null;
  }

  private status(chatId: number, topicId: number) {
    const open = this.deps.sql<TaskRow>(
      `SELECT * FROM tasks WHERE chat_id = ? AND topic_id = ? AND state IN ('queued', 'sent', 'running', 'confirm') ORDER BY id`,
      chatId,
      topicId,
    );
    const active = open.find((task) => task.state !== 'queued');
    const link = this.topic(chatId, topicId)?.link;
    const body = say.fa.status({
      online: this.deps.runnerOnline(),
      active: active ? topicTitle(active.text) : null,
      queued: open.filter((task) => task.state === 'queued').length,
      error: open.find((task) => task.state === 'queued' && task.attempts)?.last_error ?? null,
    });
    return link ? `${body}\n${link}` : body;
  }

  private async onButton(query: TgCallback) {
    const { telegram } = this.deps;
    const match = /^(ok|no):(\d+)$/.exec(query.data ?? '');
    const task = match ? this.task(Number(match[2])) : undefined;
    const text = say[task?.lang ?? 'fa'];
    // The button only works in the group that owns the task.
    const valid = task && query.message?.chat.id === task.chat_id && this.group(task.chat_id);
    if (!match || !valid || task.state !== 'confirm') {
      await telegram('answerCallbackQuery', { callback_query_id: query.id, text: text.already });
      return;
    }
    await telegram('answerCallbackQuery', { callback_query_id: query.id });
    await this.decide(task, match[1] === 'ok', displayName(query.from), query.message!.message_id);
  }

  /** First answer wins, whether it comes from the chat or from the panel. */
  private async decide(task: TaskRow, approved: boolean, name: string, buttonsId?: number) {
    const { sql, now } = this.deps;
    const text = say[task.lang];
    sql(
      `UPDATE tasks SET state = 'done', finished_at = ?, confirmed_by = ? WHERE id = ?`,
      now(),
      approved ? name : null,
      task.id,
    );
    sql(
      `INSERT INTO tasks (chat_id, topic_id, kind, author, text, lang, state, priority, next_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', 1, ?, ?)`,
      task.chat_id,
      task.topic_id,
      approved ? 'ship' : 'decline',
      name,
      task.text,
      task.lang,
      now(),
      now(),
    );
    if (buttonsId)
      await this.deliver('editMessageReplyMarkup', {
        chat_id: task.chat_id,
        message_id: buttonsId,
        reply_markup: { inline_keyboard: [] },
      });
    await this.post(task, approved ? text.confirmed(name) : text.declined(name));
  }

  private async finish(task: TaskRow, outcome: Outcome) {
    const { sql, now } = this.deps;
    const text = say[task.lang];
    const state: State =
      outcome.status === 'confirm' || outcome.status === 'failed'
        ? outcome.status
        : outcome.status === 'stopped'
          ? 'cancelled'
          : 'done';
    // Stored before anything is sent, so a repeated result cannot post twice.
    sql(
      'UPDATE tasks SET state = ?, outcome = ?, finished_at = ? WHERE id = ?',
      state,
      JSON.stringify(outcome),
      now(),
      task.id,
    );
    if (outcome.status === 'stopped') {
      sql('DELETE FROM shots WHERE task_id = ?', task.id);
      const [{ count } = { count: 0 }] = sql<{ count: number }>(
        `SELECT COUNT(*) AS count FROM tasks WHERE chat_id = ? AND topic_id = ? AND state = 'queued'`,
        task.chat_id,
        task.topic_id,
      );
      await this.post(task, text.stopped(task.stopped_by, count));
      return;
    }
    const handed = this.handOver(task, outcome);
    await this.rename(task, outcome.title);
    const blocks = [
      outcome.status === 'failed' ? text.failed : '',
      outcome.message,
      handed.length ? text.handed(handed.map((topic) => topic.title)) : '',
      handed.length < (outcome.handoffs?.length ?? 0) ? text.notHanded : '',
      outcome.links.filter((link) => !outcome.message.includes(link)).join('\n'),
      state === 'confirm' ? text.confirmAsk : '',
      state === 'confirm' && outcome.reasons.length
        ? `${text.reasons}\n${outcome.reasons.map((reason) => `• ${reason}`).join('\n')}`
        : '',
    ];
    // Before the text, so the buttons stay the last thing in the topic.
    if (outcome.images?.length)
      await this.deliver('pictures', {
        task: task.id,
        captions: outcome.images.map((image) => image.caption ?? ''),
        chat_id: task.chat_id,
        ...(task.topic_id ? { message_thread_id: task.topic_id } : {}),
        ...(task.reply_id
          ? {
              reply_parameters: { message_id: task.reply_id, allow_sending_without_reply: true },
            }
          : {}),
      });
    await this.post(
      task,
      blocks.filter(Boolean).join('\n\n'),
      state === 'confirm'
        ? {
            inline_keyboard: [
              [
                { text: text.yes, callback_data: `ok:${task.id}` },
                { text: text.no, callback_data: `no:${task.id}` },
              ],
            ],
          }
        : undefined,
    );
    await this.react(task, state === 'failed' ? '👎' : outcome.status === 'done' ? '👍' : '🤔');
    for (const { topic, text: request } of handed)
      await this.send(task.chat_id, topic.topic_id, text.viaGeneral(task.author, request), {});
  }

  /**
   * General changes nothing itself: work becomes an ordinary task of the topic it belongs to, with
   * that topic's queue and confirmations. Only from General, and only to its own group.
   */
  private handOver(task: TaskRow, outcome: Outcome) {
    const { sql, now } = this.deps;
    if (task.topic_id !== 0 || this.group(task.chat_id)?.project !== eachTopic) return [];
    return (outcome.handoffs ?? []).flatMap(({ topicId, text }) => {
      const topic = topicId ? this.topic(task.chat_id, topicId) : undefined;
      if (!topic?.project) return [];
      sql(
        `INSERT INTO tasks (chat_id, topic_id, kind, author, text, lang, files, reply, state, next_at, created_at)
         VALUES (?, ?, 'request', ?, ?, ?, ?, ?, 'collecting', ?, ?)`,
        task.chat_id,
        topicId,
        task.author,
        text,
        task.lang,
        task.files,
        task.reply,
        now(),
        now(),
      );
      return [{ topic, title: topic.title, text }];
    });
  }

  /** The state of every connected topic, so General can say what is going on. */
  private board(chatId: number): BoardTopic[] {
    const { sql } = this.deps;
    const gist = (text: string, length = 160) => {
      const line = text.replace(/\s+/g, ' ').trim();
      return line.length > length ? `${line.slice(0, length - 1)}…` : line;
    };
    return sql<TopicRow>(
      'SELECT * FROM topics WHERE chat_id = ? AND topic_id > 0 AND project IS NOT NULL ORDER BY topic_id LIMIT 200',
      chatId,
    ).map((topic) => {
      const open = sql<TaskRow>(
        `SELECT * FROM tasks WHERE chat_id = ? AND topic_id = ? AND state IN ('collecting', 'queued', 'sent', 'running', 'confirm') ORDER BY id`,
        chatId,
        topic.topic_id,
      );
      const running = open.find((task) => task.state === 'sent' || task.state === 'running');
      const waiting = open.find((task) => task.state === 'confirm');
      return {
        topicId: topic.topic_id,
        title: topic.title.slice(0, 128),
        project: topic.project!,
        running: running ? gist(running.text) : null,
        queued: open.filter((task) => task.state === 'collecting' || task.state === 'queued')
          .length,
        waiting: waiting ? gist(waiting.text) : null,
        recent: sql<TaskRow>(
          `SELECT * FROM tasks WHERE chat_id = ? AND topic_id = ? AND state IN ('done', 'failed') AND outcome IS NOT NULL ORDER BY finished_at DESC, id DESC LIMIT 2`,
          chatId,
          topic.topic_id,
        ).map((task) => {
          const outcome = JSON.parse(task.outcome!) as Outcome;
          return {
            text: gist(task.text),
            status: outcome.shipped ? 'shipped' : outcome.status,
            message: gist(outcome.message, 300),
            at: task.finished_at ?? task.created_at,
          };
        }),
      };
    });
  }

  private async step() {
    const { sql, now } = this.deps;
    for (const task of sql<TaskRow>(
      `SELECT * FROM tasks WHERE state = 'collecting' AND next_at <= ? ORDER BY id`,
      now(),
    ))
      await this.enqueue(task);

    for (const task of sql<TaskRow>(
      `UPDATE tasks SET state = 'expired', finished_at = ? WHERE state IN ('collecting', 'queued') AND created_at <= ? RETURNING *`,
      now(),
      now() - taskLifetimeMs,
    ))
      await this.post(task, say[task.lang].expired);
    // Handed over, but the server has been gone ever since.
    if (!this.deps.runnerOnline())
      for (const task of sql<TaskRow>(
        `UPDATE tasks SET state = 'expired', finished_at = ? WHERE state IN ('sent', 'running') AND created_at <= ? RETURNING *`,
        now(),
        now() - taskLifetimeMs,
      ))
        await this.post(task, say[task.lang].expired);

    await this.sendReports();
    this.dispatch();
    await this.flushOutbox();

    const next = sql<{ at: number | null }>(
      `SELECT MIN(at) AS at FROM (
         SELECT MIN(next_at) AS at FROM tasks WHERE state = 'collecting'
         UNION ALL SELECT MIN(next_at) FROM tasks WHERE state = 'queued' AND next_at > ?
         UNION ALL SELECT MIN(created_at) + ? FROM tasks WHERE state IN ('queued', 'sent', 'running') AND created_at > ?
         UNION ALL SELECT MIN(next_at) FROM outbox)`,
      now(),
      taskLifetimeMs,
      now() - taskLifetimeMs,
    )[0]?.at;
    const report = this.nextReportAt();
    const wake = Math.min(next ?? Infinity, report ?? Infinity);
    if (Number.isFinite(wake)) this.deps.wakeAt(Math.max(wake, now() + 250));
  }

  private async enqueue(task: TaskRow) {
    const { sql, now, telegram } = this.deps;
    if (!(await this.understand(task))) return;
    let topicId = task.topic_id;
    let replyId = task.reply_id;
    if (task.needs_topic) {
      const title = topicTitle(task.text);
      const created = await telegram('createForumTopic', { chat_id: task.chat_id, name: title });
      if (!created.ok) {
        sql('UPDATE tasks SET next_at = ?, noticed = 1 WHERE id = ?', now() + 60_000, task.id);
        if (!isTemporary(created) && !task.noticed)
          await this.send(task.chat_id, 0, say[task.lang].needTopics, {
            replyTo: task.message_id ?? undefined,
          });
        return;
      }
      topicId = (created.result as { message_thread_id: number }).message_thread_id;
      sql(
        'UPDATE tasks SET topic_id = ?, needs_topic = 0, noticed = 0 WHERE id = ?',
        topicId,
        task.id,
      );
      sql(
        'INSERT OR IGNORE INTO topics (chat_id, topic_id, title, own) VALUES (?, ?, ?, 1)',
        task.chat_id,
        topicId,
        title,
      );
      // Forwarding keeps the author and the picture visible in the new topic.
      const forwarded = task.message_id
        ? await telegram('forwardMessage', {
            chat_id: task.chat_id,
            from_chat_id: task.chat_id,
            message_id: task.message_id,
            message_thread_id: topicId,
          })
        : null;
      if (forwarded?.ok) {
        replyId = (forwarded.result as { message_id?: number }).message_id ?? null;
        sql('UPDATE tasks SET reply_id = ? WHERE id = ?', replyId, task.id);
      } else
        await this.send(
          task.chat_id,
          topicId,
          say[task.lang].from(task.author, task.text || title),
          {},
        );
    }
    sql(
      'INSERT OR IGNORE INTO topics (chat_id, topic_id, title) VALUES (?, ?, ?)',
      task.chat_id,
      topicId,
      topicTitle(task.text),
    );
    const waiting = sql(
      `SELECT id FROM tasks WHERE chat_id = ? AND topic_id = ? AND state = 'confirm'`,
      task.chat_id,
      topicId,
    ).length;
    sql(`UPDATE tasks SET state = 'queued' WHERE id = ? AND state = 'collecting'`, task.id);
    const queued = { ...task, topic_id: topicId, reply_id: replyId };
    await this.react(queued, '👀');
    const other = sql<{ title: string }>(
      `SELECT t.title FROM tasks a JOIN topics t ON t.chat_id = a.chat_id AND t.topic_id = a.topic_id
       JOIN topics mine ON mine.thread_id = t.thread_id AND mine.chat_id = ? AND mine.topic_id = ?
       WHERE a.state = 'confirm' LIMIT 1`,
      task.chat_id,
      topicId,
    )[0]?.title;
    if (waiting) await this.post(queued, say[task.lang].waitsForConfirm);
    else if (other) await this.post(queued, say[task.lang].waitsForOther(other));
    else if (!this.deps.runnerOnline()) await this.post(queued, say[task.lang].offline);
  }

  /** Turns a voice message into text. False when there is nothing to work with. */
  private async understand(task: TaskRow) {
    const { sql, now, transcribe } = this.deps;
    const files = JSON.parse(task.files) as StoredFile[];
    const voice = files.find((file) => file.voice);
    if (!voice || task.text) return true;
    // Without a hint the model writes Persian speech in Latin letters.
    const spoken = this.lastLang(task.chat_id, task.id);
    const heard = (await transcribe(voice.fileId, spoken ?? 'fa'))?.trim();
    if (!heard) {
      sql(`UPDATE tasks SET state = 'cancelled', finished_at = ? WHERE id = ?`, now(), task.id);
      await this.send(task.chat_id, task.topic_id, say[task.lang].voice, {
        replyTo: task.message_id ?? undefined,
      });
      return false;
    }
    task.text = heard.slice(0, 8_000);
    task.lang = langOf(heard);
    task.files = JSON.stringify(files.filter((file) => !file.voice));
    sql(
      'UPDATE tasks SET text = ?, lang = ?, files = ? WHERE id = ?',
      task.text,
      task.lang,
      task.files,
      task.id,
    );
    await this.send(task.chat_id, task.topic_id, say[task.lang].heard(task.text), {
      replyTo: task.message_id ?? undefined,
    });
    return true;
  }

  private async rename(task: TaskRow, title: string | undefined) {
    const topic = this.topic(task.chat_id, task.topic_id);
    if (!title?.trim() || !topic) return;
    const name = topicTitle(title);
    // People's own topic names stay; ours are the first line of a message and can improve once.
    if (topic.own === 1 && topic.topic_id)
      await this.deliver('editForumTopic', {
        chat_id: topic.chat_id,
        message_thread_id: topic.topic_id,
        name,
      });
    if (topic.own !== 2)
      this.deps.sql(
        'UPDATE topics SET title = ?, own = 2 WHERE chat_id = ? AND topic_id = ?',
        name,
        topic.chat_id,
        topic.topic_id,
      );
  }

  private async onOverlap(task: TaskRow, message: Extract<RunnerMessage, { type: 'overlap' }>) {
    const other = this.task(message.otherTaskId);
    if (!other) return;
    const [a, b] = [task, other].sort((x, y) => x.id - y.id) as [TaskRow, TaskRow];
    const fresh = this.deps.sql(
      `INSERT OR IGNORE INTO overlaps (at, project, task_a, task_b, files, total) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      this.deps.now(),
      this.projectOf(task.chat_id, task.topic_id),
      a.id,
      b.id,
      JSON.stringify(message.files),
      message.total,
    ).length;
    if (!fresh) return;
    const list = message.files.map((file) => `• ${file}`).join('\n');
    const more = message.total - message.files.length;
    for (const [mine, theirs] of [
      [task, other],
      [other, task],
    ] as const)
      await this.post(
        mine,
        say[mine.lang].overlap(
          this.topic(theirs.chat_id, theirs.topic_id)?.title ?? topicTitle(theirs.text),
          list,
          more,
        ),
      );
  }

  private remember(key: string, value: Record<string, unknown>) {
    this.deps.sql(
      'INSERT INTO kv VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify({ ...value, at: this.deps.now() }),
    );
  }

  private recall(key: string) {
    const row = this.deps.sql<{ value: string }>('SELECT value FROM kv WHERE key = ?', key)[0];
    return row
      ? (JSON.parse(row.value) as {
          at: number;
          name?: string;
          projects?: string[];
          candidates?: string[];
        })
      : undefined;
  }

  /** The runner went away; keeps "last seen" honest. */
  runnerLeft() {
    this.remember('runner', { ...this.recall('runner') });
  }

  // ---- reports ----

  private topicsBetween(from: number, to: number, chatId?: number): PanelTopic[] {
    const rows = this.deps.sql<TaskRow>(
      `SELECT * FROM tasks WHERE needs_topic = 0 AND created_at < ? AND (created_at >= ? OR finished_at >= ? OR state IN ('queued', 'sent', 'running', 'confirm')) ORDER BY id`,
      to,
      from,
      from,
    );
    const topics = new Map<string, PanelTopic>();
    for (const row of rows) {
      if (chatId !== undefined && row.chat_id !== chatId) continue;
      const key = `${row.chat_id}:${row.topic_id}`;
      let topic = topics.get(key);
      if (!topic) {
        const known = this.topic(row.chat_id, row.topic_id);
        const group = this.group(row.chat_id);
        topic = {
          chatId: row.chat_id,
          topicId: row.topic_id,
          title: known?.title ?? topicTitle(row.text),
          link: known?.link ?? null,
          group: group?.title ?? '',
          project: this.projectOf(row.chat_id, row.topic_id),
          tasks: [],
        };
        topics.set(key, topic);
      }
      topic.tasks.push(toPanelTask(row));
    }
    return [...topics.values()];
  }

  private async sendReports() {
    const { sql, now, timeZone } = this.deps;
    const day = dayOf(now(), timeZone);
    for (const group of sql<GroupRow>('SELECT * FROM groups WHERE report_on = 1')) {
      if (group.reported_day === day || minuteOfDay(now(), timeZone) < group.report_at) continue;
      sql('UPDATE groups SET reported_day = ? WHERE chat_id = ?', day, group.chat_id);
      await this.sendWeek(group, day);
      const from = startOfDay(day, timeZone);
      // Talk in General is not work; what came out of it is counted in its topic.
      const talk = group.project === eachTopic ? 0 : null;
      const report = buildReport(
        this.topicsBetween(from, now() + 1, group.chat_id).filter(
          (topic) => topic.topicId !== talk,
        ),
        from,
        now() + 1,
      );
      if (!report.items.length) continue; // A quiet day gets no message.
      const lang = langOf(report.items.map((item) => item.title).join(' '));
      const name = group.project === eachTopic ? (group.title ?? '') : group.project;
      await this.send(group.chat_id, 0, reportText(report, name, lang, timeZone), {});
    }
  }

  /** Friday evening, the end of the working week: how every project of the group stands. */
  private async sendWeek(group: GroupRow, day: string) {
    const { sql, now, timeZone } = this.deps;
    const friday = new Date(`${day}T12:00:00Z`).getUTCDay() === 5;
    if (!friday || group.reported_week === day) return;
    sql('UPDATE groups SET reported_week = ? WHERE chat_id = ?', day, group.chat_id);
    const names = new Set(
      group.project === eachTopic
        ? sql<{ project: string }>(
            'SELECT DISTINCT project FROM topics WHERE chat_id = ? AND project IS NOT NULL',
            group.chat_id,
          ).map((row) => row.project)
        : [group.project],
    );
    const from = startOfDay(addDays(day, -6), timeZone);
    const pages = [...names].flatMap((name) => this.panelProject(name) ?? []);
    if (!pages.length) return;
    const lang = langOf(pages.map((page) => page.health?.why ?? page.title).join(' '));
    await this.send(group.chat_id, 0, weekText(pages, from, now(), lang, timeZone), {});
  }

  private nextReportAt() {
    const { sql, now, timeZone } = this.deps;
    const day = dayOf(now(), timeZone);
    const times = sql<GroupRow>('SELECT * FROM groups WHERE report_on = 1').map((group) => {
      const at = startOfDay(day, timeZone) + group.report_at * 60_000;
      return group.reported_day !== day && at > now()
        ? at
        : startOfDay(addDays(day, 1), timeZone) + group.report_at * 60_000;
    });
    return times.length ? Math.min(...times) : null;
  }

  // ---- panel ----

  panelState(days: number): PanelState {
    const { sql, now, timeZone, runnerOnline } = this.deps;
    const runner = this.recall('runner');
    const from = startOfDay(addDays(dayOf(now(), timeZone), 1 - days), timeZone);
    return {
      now: now(),
      timeZone,
      runner: {
        online: runnerOnline(),
        name: runner?.name ?? null,
        seenAt: runnerOnline() ? now() : (runner?.at ?? null),
        projects: runner?.projects ?? [],
        candidates: runner?.candidates ?? [],
      },
      groups: sql<GroupRow>('SELECT * FROM groups ORDER BY paired_at').map((group) => ({
        chatId: group.chat_id,
        title: group.title ?? '',
        project: group.project,
        pairedAt: group.paired_at,
        reportOn: group.report_on === 1,
        reportAt: group.report_at,
        topics:
          group.project === eachTopic
            ? [
                {
                  topicId: 0,
                  title: 'General',
                  project: this.topic(group.chat_id, 0)?.project ?? null,
                },
                ...sql<TopicRow>(
                  'SELECT * FROM topics WHERE chat_id = ? AND topic_id > 0 ORDER BY topic_id',
                  group.chat_id,
                ).map(({ topic_id, title, project }) => ({ topicId: topic_id, title, project })),
              ]
            : [],
      })),
      topics: this.topicsBetween(from, now() + 1),
      overlaps: sql<{
        at: number;
        project: string;
        task_a: number;
        task_b: number;
        files: string;
        total: number;
      }>('SELECT * FROM overlaps WHERE at >= ? ORDER BY at DESC LIMIT 50', from).map((row) => ({
        at: row.at,
        project: row.project,
        files: JSON.parse(row.files) as string[],
        total: row.total,
        topics: [row.task_a, row.task_b].flatMap((id) => {
          const task = this.task(id);
          if (!task) return [];
          const title = this.topic(task.chat_id, task.topic_id)?.title ?? topicTitle(task.text);
          return [{ chatId: task.chat_id, topicId: task.topic_id, title }];
        }),
      })),
      projects: this.memories().map((memory) => this.overview(memory)),
    };
  }

  /** The whole story of one topic, without a time limit. */
  panelTopic(chatId: number, topicId: number): PanelTopic | null {
    return (
      this.topicsBetween(0, this.deps.now() + 1, chatId).find(
        (topic) => topic.topicId === topicId,
      ) ?? null
    );
  }

  // ---- memory of the projects ----

  private goal(project: string): Goal | null {
    const row = this.deps.sql<{ data: string }>(
      'SELECT data FROM goals WHERE project = ?',
      project,
    )[0];
    return row ? (JSON.parse(row.data) as Goal) : null;
  }

  private setGoal(project: string, goal: Goal) {
    this.deps.sql('INSERT OR REPLACE INTO goals VALUES (?, ?)', project, JSON.stringify(goal));
  }

  /** The machine that reads the conversations has news about a project. */
  saveMemory(memory: ProjectMemory) {
    const { sql, now } = this.deps;
    sql(
      'INSERT OR REPLACE INTO memories VALUES (?, ?, ?)',
      memory.project,
      JSON.stringify(memory),
      now(),
    );
    const goal = this.goal(memory.project);
    if (!goal || goal.suggested) {
      if (memory.suggestion) this.setGoal(memory.project, { ...memory.suggestion, by: null });
      return;
    }
    let changed = false;
    for (const { id, proof, at } of memory.reached) {
      const result = goal.results.find((entry) => entry.id === id);
      // Somebody already looked at this and said no; only something newer asks again.
      if (result?.state !== 'open' || at <= (result.at ?? 0)) continue;
      Object.assign(result, { state: 'ready', proof, by: null, at } satisfies Partial<GoalResult>);
      changed = true;
    }
    if (changed) {
      this.setGoal(memory.project, goal);
      this.direct();
    }
  }

  /** Tells the runner what people decided, so that agents read it before they start. */
  private direct() {
    const { sql, sendToRunner } = this.deps;
    const goals = Object.fromEntries(
      sql<{ project: string; data: string }>('SELECT * FROM goals').map((row) => [
        row.project,
        JSON.parse(row.data) as Goal,
      ]),
    );
    const closed = sql<{ project: string; note: string; by: string; at: number }>(
      'SELECT * FROM closed_notes',
    ).map(({ project, note, by, at }) => ({ project, id: note, by, at }));
    sendToRunner({ type: 'direction', direction: { goals, closed } });
  }

  private memories(only?: string) {
    const { sql } = this.deps;
    const rows = only
      ? sql<{ data: string }>('SELECT data FROM memories WHERE project = ?', only)
      : sql<{ data: string }>('SELECT data FROM memories ORDER BY project');
    return rows.map((row) => {
      const memory = JSON.parse(row.data) as ProjectMemory;
      // Closed in the panel a moment ago; the runner writes it into the memory itself.
      for (const { note, by, at } of sql<{ note: string; by: string; at: number }>(
        'SELECT * FROM closed_notes WHERE project = ?',
        memory.project,
      ))
        for (const entry of [...memory.decisions, ...memory.risks, ...memory.open])
          if (entry.id === note && entry.state === 'active')
            Object.assign(entry, {
              state: note.startsWith('d') ? 'replaced' : 'closed',
              closedAt: at,
              closedBy: by,
            } satisfies Partial<Note>);
      return memory;
    });
  }

  private overview(memory: ProjectMemory): PanelProject {
    const { sql, now } = this.deps;
    const topic = sql<TopicRow>(
      'SELECT * FROM topics WHERE project = ? AND topic_id > 0 ORDER BY topic_id LIMIT 1',
      memory.project,
    )[0];
    const open = active(memory.open);
    return {
      project: memory.project,
      title: topic?.title ?? memory.project,
      about: memory.about,
      health: memory.health,
      goal: this.goal(memory.project),
      updatedAt: memory.updatedAt,
      lastWorkAt: memory.work.at(-1)?.at ?? null,
      week: memory.work.filter(
        (work) => work.at > now() - 7 * 24 * 60 * 60_000 && work.status === 'done',
      ).length,
      open: open.length,
      risks: active(memory.risks).length,
      decisions: active(memory.decisions).length,
      waits: open.filter((note) => note.person).slice(-20),
    };
  }

  panelProject(name: string): PanelProjectPage | null {
    const memory = this.memories(name)[0];
    if (!memory) return null;
    const topics = this.deps
      .sql<TopicRow>('SELECT * FROM topics WHERE project = ? AND topic_id > 0', name)
      .map(({ chat_id, topic_id, title, link }) => ({
        chatId: chat_id,
        topicId: topic_id,
        title,
        link,
      }));
    return { ...this.overview(memory), memory, topics };
  }

  /** The work of the last days and every note that still matters or changed in them. */
  panelHistory(days: number): PanelHistory {
    const from = this.deps.now() - days * 24 * 60 * 60_000;
    const history: PanelHistory = { work: [], notes: [], icons: {} };
    for (const { project, icon, work, decisions, risks, open } of this.memories()) {
      if (icon) history.icons[project] = icon;
      for (const { id, at, title, result, status, live, telegram, commits } of work)
        if (at >= from)
          history.work.push({
            ...{ project, id, at, title, result },
            ...{ status, live, telegram, commits },
          });
      for (const [kind, notes] of [
        ['decision', decisions],
        ['risk', risks],
        ['open', open],
      ] as const)
        for (const { id, at, text, why, state, person, closedAt } of notes)
          if (state === 'active' || (closedAt ?? at) >= from)
            history.notes.push({
              ...{ project, kind, id, at },
              text,
              why,
              state,
              person,
              closedAt,
            });
    }
    history.work.sort((a, b) => a.at - b.at);
    return history;
  }

  private steer(
    action: Extract<PanelAction, { type: 'goal' | 'goal_result' | 'close_note' }>,
  ): PanelActionResult {
    const { sql, now } = this.deps;
    const gone: PanelActionResult = { ok: false, error: 'changed' };
    const goal = this.goal(action.project);
    if (action.type === 'goal') {
      if (!this.memories(action.project).length && !this.hasProject(action.project)) return gone;
      this.setGoal(action.project, {
        text: action.text,
        results: action.results.map(({ id, text }) => {
          const known = goal?.results.find((result) => result.id === id);
          // Other words are another promise: what was shown for the old one proves nothing.
          return known?.text === text
            ? known
            : {
                id: known ? known.id : crypto.randomUUID().slice(0, 8),
                text,
                state: 'open',
                proof: null,
                by: null,
                at: now(),
              };
        }),
        suggested: false,
        by: action.by,
        at: now(),
      });
    } else if (action.type === 'goal_result') {
      const result = goal?.results.find((entry) => entry.id === action.result);
      if (!goal || goal.suggested || !result) return gone;
      Object.assign(result, {
        state: action.reached ? 'done' : 'open',
        by: action.by,
        at: now(),
      } satisfies Partial<GoalResult>);
      this.setGoal(action.project, goal);
    } else {
      const memory = this.memories(action.project)[0];
      const known = [
        ...(memory?.decisions ?? []),
        ...(memory?.risks ?? []),
        ...(memory?.open ?? []),
      ].some((note) => note.id === action.note && note.state === 'active');
      if (!known) return gone;
      sql(
        'INSERT OR IGNORE INTO closed_notes VALUES (?, ?, ?, ?)',
        action.project,
        action.note,
        action.by,
        now(),
      );
    }
    this.direct();
    return { ok: true };
  }

  private hasProject(name: string) {
    return Boolean(this.recall('runner')?.projects?.includes(name));
  }

  async panelAction(action: PanelAction): Promise<PanelActionResult> {
    const { sql, now, sendToRunner } = this.deps;
    const done: PanelActionResult = { ok: true };
    const gone: PanelActionResult = { ok: false, error: 'changed' };
    if (action.type === 'pair') {
      if (action.project !== eachTopic && !this.hasProject(action.project))
        return { ok: false, error: 'unknown_project' };
      return { ok: true, code: this.createPairCode(action.project).code };
    }
    if (action.type === 'link') {
      if (this.group(action.chatId)?.project !== eachTopic) return gone;
      if (action.project && !this.hasProject(action.project))
        return { ok: false, error: 'unknown_project' };
      const before = this.topic(action.chatId, action.topicId);
      const busy = sql(
        `SELECT 1 FROM tasks WHERE chat_id = ? AND topic_id = ? AND state IN ('collecting', 'queued', 'sent', 'running', 'confirm') LIMIT 1`,
        action.chatId,
        action.topicId,
      ).length;
      // Open work belongs to the old project's conversation; it must not land in another one.
      if (busy && before?.project !== action.project) return { ok: false, error: 'busy' };
      sql(
        `INSERT INTO topics (chat_id, topic_id, title, own, project) VALUES (?, ?, ?, 2, ?)
         ON CONFLICT (chat_id, topic_id) DO UPDATE SET title = COALESCE(?, title), own = 2,
           thread_id = CASE WHEN project IS excluded.project THEN thread_id END,
           link = CASE WHEN project IS excluded.project THEN link END,
           project = excluded.project`,
        action.chatId,
        action.topicId,
        action.title ?? (action.topicId ? `#${action.topicId}` : 'General'),
        action.project,
        action.title ?? null,
      );
      return done;
    }
    if (action.type === 'goal' || action.type === 'goal_result' || action.type === 'close_note')
      return this.steer(action);
    if (action.type === 'enable_project')
      return sendToRunner({ type: 'enable_project', name: action.name })
        ? done
        : { ok: false, error: 'offline' };
    if (action.type === 'unpair') {
      sql(
        `UPDATE tasks SET state = 'cancelled', finished_at = ? WHERE chat_id = ? AND state IN ('collecting', 'queued')`,
        now(),
        action.chatId,
      );
      return sql('DELETE FROM groups WHERE chat_id = ? RETURNING chat_id', action.chatId).length
        ? done
        : gone;
    }
    if (action.type === 'report') {
      // Moving the time to earlier today must not fire a report right away.
      const late = minuteOfDay(now(), this.deps.timeZone) >= action.at;
      const changed = sql(
        'UPDATE groups SET report_on = ?, report_at = ?, reported_day = CASE WHEN ? THEN ? ELSE reported_day END WHERE chat_id = ? RETURNING chat_id',
        action.on ? 1 : 0,
        action.at,
        late ? 1 : 0,
        dayOf(now(), this.deps.timeZone),
        action.chatId,
      ).length;
      await this.advance();
      return changed ? done : gone;
    }
    if (action.type === 'send') {
      const group = this.group(action.chatId);
      if (!group) return gone;
      const topic = action.topicId === null ? null : this.topic(action.chatId, action.topicId);
      if (action.topicId !== null && !topic) return gone;
      if (group.project === eachTopic && !topic?.project)
        return { ok: false, error: 'unknown_project' };
      const lang = langOf(action.text);
      if (topic && !action.quiet)
        await this.send(
          action.chatId,
          topic.topic_id,
          say[lang].viaPanel(action.by, action.text),
          {},
        );
      sql(
        `INSERT INTO tasks (chat_id, topic_id, needs_topic, kind, author, text, lang, state, next_at, created_at)
         VALUES (?, ?, ?, 'request', ?, ?, ?, 'collecting', ?, ?)`,
        action.chatId,
        topic?.topic_id ?? 0,
        topic ? 0 : 1,
        action.by,
        action.text,
        lang,
        now(),
        now(),
      );
      await this.advance();
      return done;
    }
    const task = this.task(action.taskId);
    if (!task) return gone;
    if (action.type === 'stop') {
      if (task.state !== 'sent' && task.state !== 'running') return gone;
      const problem = this.stop(task, action.by);
      return problem ? { ok: false, error: problem } : done;
    }
    if (action.type === 'confirm' || action.type === 'decline') {
      if (task.state !== 'confirm') return gone;
      await this.decide(task, action.type === 'confirm', action.by);
    } else if (action.type === 'cancel') {
      if (!['collecting', 'queued'].includes(task.state) || task.kind !== 'request') return gone;
      sql(`UPDATE tasks SET state = 'cancelled', finished_at = ? WHERE id = ?`, now(), task.id);
    } else {
      if (task.state !== 'queued') return gone;
      sql('UPDATE tasks SET next_at = ? WHERE id = ?', now(), task.id);
    }
    await this.advance();
    return done;
  }

  /**
   * Per topic only the oldest open task may run; a confirmation in between holds the queue.
   * Topics that share one conversation also take turns, and a confirmation holds them all: what
   * people approve must still be exactly what is there when it ships.
   */
  private dispatch() {
    const { sql, now, sendToRunner } = this.deps;
    const heads = sql<TaskRow>(
      `SELECT * FROM (
         SELECT *, ROW_NUMBER() OVER (PARTITION BY chat_id, topic_id ORDER BY priority DESC, id) AS place
         FROM tasks WHERE state = 'queued') AS q
       WHERE place = 1 AND next_at <= ? AND NOT EXISTS (
         SELECT 1 FROM tasks a WHERE a.chat_id = q.chat_id AND a.topic_id = q.topic_id
         AND a.state IN ('sent', 'running', 'confirm'))
       ORDER BY priority DESC, id`,
      now(),
    );
    const taken = new Set(
      sql<{ thread_id: string }>(
        `SELECT DISTINCT t.thread_id FROM tasks a JOIN topics t ON t.chat_id = a.chat_id AND t.topic_id = a.topic_id
         WHERE t.thread_id IS NOT NULL AND (a.state IN ('sent', 'running', 'confirm')
           OR (a.state = 'queued' AND a.kind = 'ship' AND a.next_at > ?))`,
        now(),
      ).map((row) => row.thread_id),
    );
    for (const row of heads) {
      const thread = this.topic(row.chat_id, row.topic_id)?.thread_id;
      if (thread && taken.has(thread)) continue;
      if (!sendToRunner({ type: 'task', task: this.toBridgeTask(row) })) return;
      sql(`UPDATE tasks SET state = 'sent' WHERE id = ?`, row.id);
      if (thread) taken.add(thread);
    }
  }

  private toBridgeTask(row: TaskRow): BridgeTask {
    const topic = this.topic(row.chat_id, row.topic_id);
    return {
      id: row.id,
      kind: row.kind,
      project: this.projectOf(row.chat_id, row.topic_id) || 'unknown',
      threadId: topic?.thread_id ?? null,
      title: topic?.title ?? topicTitle(row.text),
      text: row.text,
      author: row.author,
      lang: row.lang,
      files: (JSON.parse(row.files) as StoredFile[])
        .slice(0, 20)
        .map(({ name, mime, size, kind, quoted }, index) => ({
          index,
          name,
          mime,
          size,
          kind,
          quoted,
        })),
      ...(row.reply ? { reply: JSON.parse(row.reply) as Quoted } : {}),
      ...(row.topic_id === 0 && this.group(row.chat_id)?.project === eachTopic
        ? { board: this.board(row.chat_id) }
        : {}),
      attempt: row.attempts,
    };
  }

  private post(task: TaskRow, text: string, replyMarkup?: unknown) {
    return this.send(task.chat_id, task.topic_id, text, {
      replyTo: task.reply_id ?? undefined,
      replyMarkup,
    });
  }

  private async send(
    chatId: number,
    topicId: number,
    text: string,
    options: { replyTo?: number; replyMarkup?: unknown },
  ) {
    const parts = splitText(text);
    for (const [index, part] of parts.entries())
      await this.deliver('sendMessage', {
        chat_id: chatId,
        ...(topicId ? { message_thread_id: topicId } : {}),
        text: part,
        ...(index === 0 && options.replyTo
          ? {
              reply_parameters: { message_id: options.replyTo, allow_sending_without_reply: true },
            }
          : {}),
        ...(index === parts.length - 1 && options.replyMarkup
          ? { reply_markup: options.replyMarkup }
          : {}),
      });
  }

  private react(task: TaskRow, emoji: string) {
    if (!task.message_id) return Promise.resolve();
    // Only a nicety: a missing reaction is never retried.
    return this.deps
      .telegram('setMessageReaction', {
        chat_id: task.chat_id,
        message_id: task.message_id,
        reaction: [{ type: 'emoji', emoji }],
      })
      .then(() => undefined);
  }

  /** One request to Telegram. Pictures wait in the database, because the outbox only holds text. */
  private async call(method: string, payload: Record<string, unknown>) {
    const { sql, telegram } = this.deps;
    if (method !== 'pictures') return telegram(method, payload);
    const { task, captions, ...place } = payload as { task: number; captions: string[] };
    const shots = sql<{ place: number; data: ArrayBuffer | Uint8Array }>(
      'SELECT place, data FROM shots WHERE task_id = ? ORDER BY place',
      task,
    ).map((row) => ({ caption: captions[row.place] ?? '', data: new Uint8Array(row.data) }));
    if (!shots.length) return { ok: true, result: null } as const;
    const caption = (shot: { caption: string }) => (shot.caption ? { caption: shot.caption } : {});
    const reply =
      shots.length === 1
        ? await telegram(
            'sendPhoto',
            { ...place, ...caption(shots[0]!) },
            { photo: shots[0]!.data },
          )
        : await telegram(
            'sendMediaGroup',
            {
              ...place,
              media: shots.map((shot, i) => ({
                type: 'photo',
                media: `attach://shot${i}`,
                ...caption(shot),
              })),
            },
            Object.fromEntries(shots.map((shot, i) => [`shot${i}`, shot.data])),
          );
    if (isTemporary(reply)) return reply;
    if (reply.ok) {
      const sent = [reply.result].flat() as TgMessage[];
      sql(
        'UPDATE tasks SET shots = ? WHERE id = ?',
        JSON.stringify(
          shots.map((shot, i) => ({
            fileId: sent[i]?.photo?.at(-1)?.file_id,
            caption: shot.caption,
          })),
        ),
        task,
      );
    }
    sql('DELETE FROM shots WHERE task_id = ?', task);
    return reply;
  }

  /** Sends now, or keeps the message for later when Telegram is temporarily unavailable. */
  private async deliver(method: string, payload: Record<string, unknown>) {
    const { sql, now } = this.deps;
    const backlog = sql('SELECT id FROM outbox LIMIT 1').length > 0;
    const reply = backlog ? undefined : await this.call(method, payload);
    if (reply && !isTemporary(reply)) return;
    const wait = reply && !reply.ok ? (reply.retryAfterMs ?? 5_000) : 0;
    sql(
      'INSERT INTO outbox (method, payload, next_at) VALUES (?, ?, ?)',
      method,
      JSON.stringify(payload),
      now() + wait,
    );
  }

  private async flushOutbox() {
    const { sql, now } = this.deps;
    for (;;) {
      const item = sql<{
        id: number;
        method: string;
        payload: string;
        attempts: number;
        next_at: number;
      }>('SELECT * FROM outbox ORDER BY id LIMIT 1')[0];
      if (!item || item.next_at > now()) return;
      const reply = await this.call(item.method, JSON.parse(item.payload));
      if (isTemporary(reply) && item.attempts < 200) {
        const wait = !reply.ok && reply.retryAfterMs ? reply.retryAfterMs : 30_000;
        sql(
          'UPDATE outbox SET attempts = attempts + 1, next_at = ? WHERE id = ?',
          now() + wait,
          item.id,
        );
        return;
      }
      sql('DELETE FROM outbox WHERE id = ?', item.id);
    }
  }
}

function toPanelTask(row: TaskRow): PanelTask {
  const outcome = row.outcome ? (JSON.parse(row.outcome) as Outcome) : null;
  return {
    id: row.id,
    kind: row.kind,
    author: row.author,
    text: row.text,
    lang: row.lang,
    state: row.state,
    outcome: outcome?.status ?? null,
    message: outcome?.message ?? null,
    links: outcome?.links ?? [],
    reasons: outcome?.reasons ?? [],
    shipped: outcome?.shipped ?? false,
    facts: (outcome?.facts as Facts | undefined) ?? null,
    karchin: outcome?.karchin ?? null,
    confirmedBy: row.confirmed_by,
    attempts: row.attempts,
    lastError: row.state === 'queued' ? row.last_error : null,
    files: (JSON.parse(row.files) as StoredFile[]).map(({ name, mime }) => ({
      name,
      image: Boolean(mime?.startsWith('image/')),
    })),
    videos: row.clips
      ? (JSON.parse(row.clips) as Array<Clip | null>).map((clip) => ({
          caption: clip?.caption ?? '',
          seconds: clip?.seconds ?? 0,
          playable: Boolean(clip && clip.bytes <= maxFileBytes),
        }))
      : [],
    images: row.shots ? (JSON.parse(row.shots) as Shot[]).map((shot) => shot.caption) : [],
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

function collectFiles(message: Omit<TgMessage, 'chat'>): StoredFile[] {
  const files: StoredFile[] = [];
  const photo = message.photo?.at(-1); // Telegram lists sizes from small to large.
  if (photo)
    files.push({
      fileId: photo.file_id,
      name: `photo-${message.message_id}.jpg`,
      mime: 'image/jpeg',
      size: photo.file_size,
    });
  const { sticker } = message;
  // The moving kind made of drawing commands cannot be opened as a picture; its preview can.
  const picture = sticker?.is_animated ? sticker.thumbnail : sticker;
  if (picture)
    files.push({
      fileId: picture.file_id,
      name: `sticker-${message.message_id}.${sticker?.is_video ? 'webm' : 'webp'}`,
      mime: sticker?.is_video ? 'video/webm' : 'image/webp',
      size: picture.file_size,
      kind: 'sticker',
    });
  for (const [kind, file] of [
    [message.animation ? 'gif' : 'file', message.document ?? message.animation],
    ['video', message.video ?? message.video_note],
    ['audio', message.audio],
  ] as const)
    if (file)
      files.push({
        fileId: file.file_id,
        name: (file.file_name ?? `${kind}-${message.message_id}`).slice(0, 200),
        mime: file.mime_type ?? (kind === 'video' ? 'video/mp4' : undefined),
        size: file.file_size,
        ...(kind === 'gif' ? { kind } : {}),
      });
  if (message.voice)
    files.push({
      fileId: message.voice.file_id,
      name: `voice-${message.message_id}.ogg`,
      mime: message.voice.mime_type,
      size: message.voice.file_size,
      voice: true,
    });
  return files;
}
