import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import {
  maxPictures,
  maxVideos,
  type BridgeTask,
  type Outcome,
  type RunnerMessage,
} from '@trace/bridge';
import {
  AgentUnavailable,
  ThreadGone,
  type AgentDriver,
  type RunState,
  type Started,
} from './agent.js';
import type { ProjectConfig, RunnerConfig } from './config.js';
import { isMoving, type Clip, type stills } from './media.js';
import type { Journal, JournalEntry } from './journal.js';
import {
  declinePrompt,
  deskPrompt,
  parseResult,
  requestPrompt,
  shipMarker,
  shipPrompt,
  taskMarker,
  type AgentResult,
  type Attachment,
  type Picture,
} from './prompt.js';
import {
  areasOf,
  readWork,
  riskReasons,
  sharedFiles,
  snapshot,
  type Snapshot,
  type Work,
} from './risk.js';
import { scrub } from './scrub.js';
import type { Threads } from './threads.js';

export type RunnerDeps = {
  config: Pick<RunnerConfig, 'projects' | 'maxParallel' | 'token'>;
  driver: AgentDriver;
  journal: Journal;
  threads: Threads;
  emit: (message: RunnerMessage) => void;
  download: (taskId: number, index: number) => Promise<Uint8Array>;
  filesRoot: string;
  /** Makes still pictures of a video or GIF. */
  stills?: (path: string, count: number) => ReturnType<typeof stills>;
  /** A picture ready to be passed on; null when it cannot be shown. */
  picture?: (path: string) => Promise<Uint8Array | null>;
  /** Gives a picture to the relay. It throws when that may work later. */
  upload?: (taskId: number, place: number, data: Uint8Array) => Promise<void>;
  /** A video made ready for Telegram in the given folder; null when it cannot be sent. */
  clip?: (path: string, target: string) => Promise<Clip | null>;
  /** Sends a video to the topic of a task. False when it is refused for good. */
  uploadClip?: (taskId: number, place: number, clip: Clip, caption: string) => Promise<boolean>;
  /** What General may not read, it may not show either. Null when it may. */
  hidden?: (path: string) => string | null;
  work?: typeof readWork;
  /** The page of what is known about a project; null when nothing is known yet. */
  memory?: (project: string) => string | null;
  look?: (folder: string) => Promise<Snapshot | undefined>;
  pause?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
};

const temporaryFailure =
  /rate.?limit|usage.?limit|limit reached|quota|overloaded|too many requests|\b(429|500|502|503|529)\b|timed? ?out|ECONN|ENOTFOUND|network|socket|interrupted|connection/i;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const words = {
  fa: {
    noProject: 'این پروژه روی سرور تنظیم نشده است.',
    threadGone:
      'گفت‌وگوی این تاپیک در T3 حذف شده بود، پس این کار متوقف شد. پیام بعدی یک گفت‌وگوی تازه شروع می‌کند.',
    linkedGone:
      'گفت‌وگویی که این تاپیک به آن وصل است دیگر در T3 نیست، پس این کار متوقف شد. صاحب پروژه باید تاپیک را دوباره وصل کند.',
    askedOwner: 'ایجنت داخل T3 سؤالی پرسیده. صاحب پروژه باید همان‌جا جواب بدهد.',
    askedInApp: 'ایجنت داخل برنامه سؤالی پرسیده و منتظر جواب است. جواب را همین‌جا بنویسید.',
    noVideo: (count: number) =>
      count > 1
        ? 'ویدیوها به تلگرام نرسیدند. فایل‌ها روی سرور هستند؛ بگویید تا دوباره بفرستم.'
        : 'ویدیو به تلگرام نرسید. فایلش روی سرور هست؛ بگویید تا دوباره بفرستم.',
    unreadable: 'نتوانستم تغییرات را بررسی کنم',
    agentSays: 'ایجنت این کار را پرریسک دانسته',
    stopAsked: 'کسی خواسته بود این کار متوقف شود',
    noFormat: 'ایجنت نتیجه را در قالب لازم نداد، پس چیزی خودکار منتشر نشد.',
  },
  en: {
    noProject: 'This project is not set up on the server.',
    threadGone:
      'This topic’s conversation was deleted in T3, so this task stopped. The next message starts a new conversation.',
    linkedGone:
      'The conversation this topic is connected to is no longer in T3, so this task stopped. The owner has to connect the topic again.',
    askedOwner: 'The agent asked something inside T3. The owner has to answer it there.',
    askedInApp: 'The agent asked something inside the app and is waiting. Please answer here.',
    noVideo: (count: number) =>
      `${count > 1 ? 'The videos' : 'The video'} did not reach Telegram. ${count > 1 ? 'The files are' : 'The file is'} on the server; ask me to send ${count > 1 ? 'them' : 'it'} again.`,
    unreadable: 'The changes could not be checked',
    agentSays: 'The agent rated this as risky',
    stopAsked: 'Somebody asked to stop this task',
    noFormat:
      'The agent did not report in the required form, so nothing was shipped automatically.',
  },
};

const seen = (report: AgentResult): Picture[] =>
  (report.images ?? []).map(({ path, caption }) => ({ path, caption: caption ?? undefined }));

const films = (report: AgentResult): Picture[] =>
  (report.videos ?? []).map(({ path, caption }) => ({ path, caption: caption ?? undefined }));

/** The changes of several repositories as one, with the folder in front of every path. */
function joined(all: Array<[string, Work]>): Work {
  const changes = all.flatMap(([folder, work]) =>
    all.length === 1
      ? work.changes
      : work.changes.map((change) => ({ ...change, path: `${basename(folder)}/${change.path}` })),
  );
  const sum = (key: 'files' | 'additions' | 'deletions' | 'commits') =>
    all.reduce((total, [, work]) => total + work.facts[key], 0);
  const main = all.find(([, work]) => work.changes.length)?.[1] ?? all[0]![1];
  return {
    changes,
    head: main.head,
    facts: {
      files: sum('files'),
      additions: sum('additions'),
      deletions: sum('deletions'),
      commits: sum('commits'),
      areas: areasOf(changes),
      branch: main.facts.branch,
    },
  };
}

const plain = (status: Outcome['status'], message: string): Outcome => ({
  status,
  message,
  links: [],
  reasons: [],
  shipped: false,
});

/** What the team gets, and the pictures that still have to be passed on. */
type Answer = Outcome & { pictures?: Picture[]; videos?: Picture[] };

export class Runner {
  private readonly open = new Set<number>();
  /** Tasks whose turn has come; the others only wait in line on this machine. */
  private readonly begun = new Set<number>();
  /** Somebody asked to stop these. */
  private readonly stopping = new Set<number>();
  private running = 0;
  private readonly line: Array<() => void> = [];
  /** Tasks for the same existing conversation go one after another. */
  private readonly lanes = new Map<string, Promise<void>>();

  constructor(private readonly deps: RunnerDeps) {}

  /** Results the relay has not acknowledged yet, for a fresh connection. */
  resend() {
    for (const { id, outcome } of this.deps.journal.finished())
      this.deps.emit({ type: 'result', taskId: id, outcome });
  }

  async acknowledged(taskId: number) {
    await this.deps.journal.delete(taskId);
    await rm(join(this.deps.filesRoot, String(taskId)), { recursive: true, force: true });
  }

  async accept(task: BridgeTask) {
    const known = this.deps.journal.get(task.id);
    if (known?.outcome) {
      this.deps.emit({ type: 'result', taskId: task.id, outcome: known.outcome });
      return;
    }
    if (this.open.has(task.id)) {
      if (known?.threadId) this.started(task, known);
      return;
    }
    this.open.add(task.id);
    const project = this.deps.config.projects[task.project];
    const leave = await this.enter(project?.threadId);
    // An answer in General must not wait for hours of work in other topics.
    const counts = !project?.desk;
    if (counts && this.running >= this.deps.config.maxParallel)
      await new Promise<void>((resolve) => this.line.push(resolve));
    if (counts) this.running += 1;
    try {
      if (this.stopping.has(task.id)) return; // Already answered while it waited in line.
      this.begun.add(task.id);
      const { pictures, videos, ...outcome } = await this.work(task);
      const missing = await this.show(task, project, videos ?? []);
      if (missing)
        outcome.message = `${outcome.message}\n\n${words[task.lang].noVideo(missing)}`.trim();
      const images = await this.share(task, project, pictures ?? []);
      const clean = this.clean({ ...outcome, ...(images.length ? { images } : {}) });
      await this.deps.journal.set(task.id, { ...this.deps.journal.get(task.id), outcome: clean });
      this.deps.emit({ type: 'result', taskId: task.id, outcome: clean });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.deps.log?.(`task ${task.id}: ${scrub(reason)}`);
      // Nobody wants a second try of what they asked to stop.
      if (this.stopping.has(task.id) && !this.deps.journal.get(task.id)?.shipping) {
        const outcome = plain('stopped', '');
        await this.deps.journal.set(task.id, { ...this.deps.journal.get(task.id), outcome });
        this.deps.emit({ type: 'result', taskId: task.id, outcome });
        return;
      }
      this.deps.emit({
        type: 'retry',
        taskId: task.id,
        reason: scrub(reason, [this.deps.config.token]).slice(0, 500),
      });
    } finally {
      this.open.delete(task.id);
      this.begun.delete(task.id);
      this.stopping.delete(task.id);
      if (counts) {
        this.running -= 1;
        this.line.shift()?.();
      }
      leave();
    }
  }

  /** Ends the agent's work on a task. A release is left alone: half of one is worse than all. */
  async stop(taskId: number) {
    const { journal, driver, emit, log } = this.deps;
    const entry = journal.get(taskId);
    if (!this.open.has(taskId) || entry?.outcome) return; // Its result is on the way already.
    if (entry?.shipping) {
      emit({ type: 'stop_refused', taskId, reason: 'shipping' });
      return;
    }
    // Stays set when stopping fails, so that the work at least does not release itself.
    this.stopping.add(taskId);
    if (!this.begun.has(taskId)) {
      const outcome = plain('stopped', '');
      await journal.set(taskId, { ...entry, outcome });
      emit({ type: 'result', taskId, outcome });
      return;
    }
    if (!entry?.runId || !entry.threadId) return; // Ended as soon as the agent has it.
    const ended = await driver.stop(entry.threadId, entry.runId).catch((error: unknown) => {
      log?.(`task ${taskId}: stop: ${scrub(error instanceof Error ? error.message : '')}`);
      return false;
    });
    const now = journal.get(taskId);
    if (now?.outcome) return;
    if (ended && now) await journal.set(taskId, { ...now, stopped: true });
    else emit({ type: 'stop_refused', taskId, reason: 'failed' });
  }

  /** Passes the pictures on. The answer matters more: whatever cannot be shown is left out. */
  private async share(task: BridgeTask, project: ProjectConfig | undefined, pictures: Picture[]) {
    const { picture, upload, hidden, log, pause = wait } = this.deps;
    const shown: Array<{ caption?: string }> = [];
    if (!picture || !upload) return shown;
    for (const { path, caption } of pictures) {
      if (shown.length >= maxPictures) break;
      try {
        const refusal = project?.desk ? (hidden?.(path) ?? null) : null;
        if (refusal || !isAbsolute(path)) throw new Error(refusal ?? 'not an absolute path');
        const data = await picture(path);
        if (!data) throw new Error('it has no shape that can be shown');
        for (let turn = 1; ; turn += 1)
          try {
            await upload(task.id, shown.length, data);
            break;
          } catch (error) {
            if (turn === 5) throw error;
            await pause(turn * 3_000);
          }
        const text = scrub(caption ?? '', [this.deps.config.token]).slice(0, 200);
        shown.push(text ? { caption: text } : {});
      } catch (error) {
        const reason = error instanceof Error ? error.message.split('\n')[0]! : '';
        log?.(`task ${task.id}: a picture was left out: ${scrub(reason).slice(0, 200)}`);
      }
    }
    return shown;
  }

  /** Sends the videos before the answer. Returns how many did not get through. */
  private async show(task: BridgeTask, project: ProjectConfig | undefined, videos: Picture[]) {
    const { clip, uploadClip, log, pause = wait } = this.deps;
    if (!clip || !uploadClip || project?.desk) return 0;
    let missing = 0;
    const folder = join(this.deps.filesRoot, String(task.id));
    for (const [place, { path, caption }] of videos.slice(0, maxVideos).entries())
      try {
        if (!isAbsolute(path)) throw new Error('not an absolute path');
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const ready = await clip(path, join(folder, `clip-${place}.mp4`));
        if (!ready) throw new Error('it cannot be made small enough');
        const text = scrub(caption ?? '', [this.deps.config.token]).slice(0, 200);
        for (let turn = 1; ; turn += 1)
          try {
            if (!(await uploadClip(task.id, place, ready, text))) missing += 1;
            break;
          } catch (error) {
            if (turn === 5) throw error;
            await pause(turn * 5_000);
          }
      } catch (error) {
        missing += 1;
        const reason = error instanceof Error ? error.message.split('\n')[0]! : '';
        log?.(`task ${task.id}: a video was not sent: ${scrub(reason).slice(0, 200)}`);
      }
    return missing;
  }

  private async enter(lane: string | undefined) {
    if (!lane) return () => undefined;
    let leave = () => undefined as void;
    const mine = new Promise<void>((resolve) => (leave = resolve));
    const before = this.lanes.get(lane);
    this.lanes.set(lane, mine);
    await before;
    return () => {
      if (this.lanes.get(lane) === mine) this.lanes.delete(lane);
      leave();
    };
  }

  private clean(outcome: Outcome): Outcome {
    const hide = (text: string) => scrub(text, [this.deps.config.token]);
    return {
      ...outcome,
      message: hide(outcome.message).slice(0, 12_000),
      links: outcome.links.filter((link) => hide(link) === link),
      reasons: outcome.reasons.map((reason) => hide(reason).slice(0, 300)).slice(0, 20),
      ...(outcome.handoffs
        ? {
            handoffs: outcome.handoffs.map(({ topicId, text }) => ({ topicId, text: hide(text) })),
          }
        : {}),
    };
  }

  private started(task: BridgeTask, entry: JournalEntry) {
    if (entry.threadId)
      this.deps.emit({
        type: 'started',
        taskId: task.id,
        threadId: entry.threadId,
        link: entry.link,
      });
  }

  private async work(task: BridgeTask): Promise<Answer> {
    const { journal, threads } = this.deps;
    const project = this.deps.config.projects[task.project];
    if (!project) return plain('failed', words[task.lang].noProject);

    let entry: JournalEntry = {
      ...journal.get(task.id),
      ...(task.threadId ? { threadId: task.threadId } : {}),
      // Decided on this machine, so nothing from outside can point a topic at another conversation.
      ...(project.threadId ? { threadId: project.threadId } : {}),
    };
    if (entry.stopped) return plain('stopped', '');
    // A restart in the middle of shipping must continue shipping, not repeat the request.
    if (!entry.runId)
      try {
        entry =
          entry.shipping && task.kind === 'request'
            ? await this.ship(task, entry)
            : await this.hand(task, project, entry);
      } catch (error) {
        if (!(error instanceof ThreadGone)) throw error;
        if (project.threadId) return plain('failed', words[task.lang].linkedGone);
        // A release belongs to work that is gone with its conversation; a request can start anew.
        if (task.kind !== 'request' || entry.shipping)
          return plain('failed', words[task.lang].threadGone);
        await journal.delete(task.id);
        entry = await this.hand(task, project, {});
      }
    this.started(task, entry);
    // Asked while the agent was just getting the task.
    if (this.stopping.has(task.id) && !entry.shipping && !journal.get(task.id)?.stopped)
      await this.stop(task.id);
    const threadId = entry.threadId!;
    await this.remember(task, project, threadId);

    let answer = await this.reply(task, entry, project);
    if ('outcome' in answer) return answer.outcome;
    if (project.desk) {
      const { status, message, handoffs } = answer.report;
      return {
        // There is nothing to release here, whatever the agent says.
        ...plain(status === 'ship_ready' ? 'question' : status, message),
        links: answer.report.links,
        pictures: seen(answer.report),
        ...(handoffs?.length && status === 'done' ? { handoffs } : {}),
      };
    }
    const links = new Set(answer.report.links);
    const pictures = seen(answer.report);
    const videos = films(answer.report);
    const about = {
      title: answer.report.title?.slice(0, 80) || undefined,
      karchin: answer.report.karchin || undefined,
    };
    // Read before shipping: afterwards there is no difference left to describe.
    const work = task.kind === 'request' ? await this.read(task, threadId, project, true) : null;
    const facts = work?.facts.files ? work.facts : undefined;
    if (facts) await this.compare(task, threadId, project);
    let shipped = task.kind === 'ship' || (task.kind === 'request' && Boolean(entry.shipping));

    if (task.kind === 'request' && answer.report.status === 'ship_ready' && !entry.shipping) {
      const reasons = this.risks(task, project, work, answer.report);
      if (reasons.length)
        return {
          ...plain('confirm', answer.report.message),
          links: [...links],
          pictures,
          videos,
          reasons,
          facts,
          ...about,
        };
      entry = await this.ship(task, { ...entry, shipping: true, runId: undefined });
      answer = await this.reply(task, entry, project);
      if ('outcome' in answer) return { ...answer.outcome, facts, ...about };
      shipped = true;
      for (const link of answer.report.links) links.add(link);
      pictures.push(...seen(answer.report));
      videos.push(...films(answer.report));
    }
    const { status, message } = answer.report;
    shipped &&= status === 'done';
    if (shipped) {
      const released = await this.read(task, threadId, project, true);
      const known = threads.get(threadId);
      if (released && known) await threads.set(threadId, { ...known, shippedHead: released.head });
    }
    return {
      // After the shipping step there is nothing left to approve, only something to look at.
      ...plain(status === 'ship_ready' ? 'question' : status, message),
      links: [...links].slice(0, 10),
      pictures,
      videos,
      shipped,
      facts,
      ...about,
    };
  }

  private ship(task: BridgeTask, entry: JournalEntry) {
    return this.deliver(task, entry, shipMarker(task.id), () =>
      this.deps.driver.send(entry.threadId!, shipPrompt(task, task.id)),
    );
  }

  /** Gives the task to the agent exactly once, also when an earlier try crashed halfway. */
  private async hand(task: BridgeTask, project: ProjectConfig, entry: JournalEntry) {
    const { driver } = this.deps;
    if (project.threadId && (await driver.asking(project.threadId)))
      throw new AgentUnavailable('The conversation is waiting for its owner to answer a question');
    if (task.kind !== 'request') {
      if (!entry.threadId) throw new Error('A shipping step needs an existing thread');
      const message =
        task.kind === 'ship'
          ? shipPrompt(task, task.id, task.author)
          : declinePrompt(task, task.id);
      return this.deliver(task, { ...entry, shipping: true }, shipMarker(task.id), () =>
        driver.send(entry.threadId!, message),
      );
    }
    const files = await this.fetchFiles(task);
    const message = project.desk
      ? deskPrompt(task, files, { places: this.places(), now: Date.now() })
      : requestPrompt(task, files, {
          first: !entry.threadId,
          interrupted: Boolean(entry.interrupted),
          linked: project.threadId ? { scope: project.scope } : undefined,
          memory: project.private ? undefined : (this.deps.memory?.(task.project) ?? undefined),
          closed: project.private,
        });
    if (project.threadId && !entry.since && !entry.sinceEach) {
      const look = this.deps.look ?? snapshot;
      const folder = await this.remember(task, project, project.threadId);
      if (project.folders?.length) {
        const each: NonNullable<JournalEntry['sinceEach']> = {};
        for (const place of project.folders) {
          const state = await look(place);
          if (state) each[place] = state;
        }
        entry = { ...entry, sinceEach: each };
      } else if (folder) entry = { ...entry, since: await look(folder) };
    }
    if (entry.threadId)
      return this.deliver(task, entry, taskMarker(task.id), () =>
        driver.send(entry.threadId!, message),
      );
    const title = `${task.title} · TR-${task.id}`;
    // Unique per try: a failed start can leave its branch behind, which would block every retry.
    const branch = `trace/tr-${task.id}-${randomBytes(3).toString('hex')}`;
    return this.deliver(
      task,
      entry,
      taskMarker(task.id),
      () => driver.start({ project, title, branch, message }),
      () => driver.findStarted(project, title),
    );
  }

  private async deliver(
    task: BridgeTask,
    entry: JournalEntry,
    marker: string,
    send: () => Promise<Started>,
    find: () => Promise<Started | null> = () => this.deps.driver.find(entry.threadId!, marker),
  ) {
    const { journal } = this.deps;
    const before = journal.get(task.id);
    // `sending` left over from a crash: the agent may already have this message.
    const earlier = before?.sending && !before.interrupted ? await find() : null;
    if (!earlier) await journal.set(task.id, { ...entry, sending: true });
    const sent = earlier ?? (await send());
    const next: JournalEntry = {
      ...entry,
      threadId: sent.threadId,
      runId: sent.runId,
      link: sent.link ?? entry.link,
      sending: false,
      interrupted: false,
    };
    await journal.set(task.id, next);
    return next;
  }

  /** Waits as long as the agent works. Losing sight of T3 is not a failure of the task. */
  private async reply(
    task: BridgeTask,
    entry: JournalEntry,
    project: ProjectConfig,
  ): Promise<{ report: AgentResult } | { outcome: Outcome }> {
    const { driver, journal, pause = wait } = this.deps;
    const text = words[task.lang];
    let blind = 0;
    for (let turn = 1; ; turn += 1) {
      if (journal.get(task.id)?.stopped) return { outcome: plain('stopped', '') };
      let run: RunState;
      try {
        run = await driver.check(entry.threadId!, entry.runId!);
        blind = 0;
      } catch (error) {
        if (error instanceof ThreadGone)
          return {
            outcome: plain('failed', project.threadId ? text.linkedGone : text.threadGone),
          };
        if (!(error instanceof AgentUnavailable)) throw error;
        blind += 1;
        await pause(Math.min(blind * 5_000, 60_000));
        continue;
      }
      if (run.state === 'waiting')
        return {
          outcome: plain('question', project.threadId ? text.askedOwner : text.askedInApp),
        };
      if (run.state === 'finished') {
        const report = parseResult(run.reply);
        if (report) return { report };
        // In General an answer is only an answer; elsewhere the block decides about releasing.
        if (project.desk) return { outcome: plain('done', run.reply.slice(-3_000)) };
        return {
          outcome: plain('question', `${run.reply.slice(-3_000)}\n\n${text.noFormat}`),
        };
      }
      if (run.state === 'failed') {
        // T3 can report the end before it has confirmed the request to stop.
        if (this.stopping.has(task.id) && !entry.shipping) return { outcome: plain('stopped', '') };
        if (!temporaryFailure.test(run.error))
          return { outcome: plain('failed', run.error.slice(0, 1_000)) };
        await journal.set(task.id, {
          ...entry,
          runId: undefined,
          sending: false,
          interrupted: true,
        });
        throw new AgentUnavailable(run.error);
      }
      // About once a minute, early enough to warn before both sides are finished.
      if (turn % 15 === 0) await this.compare(task, entry.threadId!, project);
      await pause(4_000);
    }
  }

  /**
   * Notes where this conversation works. The agent app reports a separate folder only a moment
   * after it started, and the project's own folder must never stand in for it: the risk check
   * would then judge somebody else's files.
   */
  private async remember(task: BridgeTask, project: ProjectConfig, threadId: string) {
    const { threads, driver } = this.deps;
    if (project.threadId) {
      // Its own separate folder when it has one, otherwise the project's.
      const folder = await driver.workspace(threadId).catch(() => undefined);
      if (folder === undefined) return undefined;
      await threads.set(threadId, {
        project: task.project,
        folder: folder ?? project.path,
        taskId: task.id,
      });
      return folder ?? project.path;
    }
    const known = threads.get(threadId);
    let folder = project.worktreeBase
      ? known?.folder === project.path
        ? undefined
        : known?.folder
      : project.path;
    folder ??= (await driver.workspace(threadId).catch(() => null)) ?? undefined;
    if (folder) await threads.set(threadId, { project: task.project, folder, taskId: task.id });
    return folder;
  }

  /** Null when the folder is not known or cannot be read; that counts as risky. */
  private async read(
    task: BridgeTask,
    threadId: string,
    project: ProjectConfig,
    fetch = false,
  ): Promise<Work | null> {
    const folder = await this.remember(task, project, threadId);
    if (!folder) return null;
    const { since, sinceEach } = this.deps.journal.get(task.id) ?? {};
    if (project.threadId && project.folders?.length) {
      const all: Array<[string, Work]> = [];
      for (const place of project.folders) {
        const before = sinceEach?.[place];
        const work =
          before && (await (this.deps.work ?? readWork)(place, 'origin/HEAD', { since: before }));
        if (!work) return null; // What cannot be seen in one of them counts as risky.
        all.push([place, work]);
      }
      return joined(all);
    }
    if (project.threadId && !since) return null;
    return (this.deps.work ?? readWork)(folder, project.worktreeBase ?? 'origin/HEAD', {
      shippedHead: this.deps.threads.get(threadId)?.shippedHead,
      fetch,
      since,
    });
  }

  /** Warns when another unfinished conversation changed the same files. Never blocks the work. */
  private async compare(task: BridgeTask, threadId: string, project: ProjectConfig) {
    if (!project.worktreeBase) return; // One shared folder: every change would look shared.
    try {
      const mine = await this.read(task, threadId, project);
      if (!mine?.changes.length) return;
      for (const other of this.deps.threads.others(threadId, task.project)) {
        const theirs = await (this.deps.work ?? readWork)(other.folder, project.worktreeBase, {
          shippedHead: other.shippedHead,
        });
        const files = theirs ? sharedFiles(mine.changes, theirs.changes) : [];
        if (files.length)
          this.deps.emit({
            type: 'overlap',
            taskId: task.id,
            otherTaskId: other.taskId,
            files: files.slice(0, 8).map((file) => file.slice(-300)),
            total: files.length,
          });
      }
    } catch (error) {
      this.deps.log?.(`overlap check: ${error instanceof Error ? error.message : ''}`);
    }
  }

  private risks(task: BridgeTask, project: ProjectConfig, work: Work | null, report: AgentResult) {
    const text = words[task.lang];
    // Several repositories in one folder hide their changes from us: seeing nothing is no proof.
    const visible = work && (!project.threadId || work.changes.length > 0);
    const reasons = visible
      ? riskReasons(work.changes, task.lang, project.riskyPaths)
      : [text.unreadable];
    if (this.stopping.has(task.id)) reasons.push(text.stopAsked);
    if (report.risk === 'risky')
      reasons.push(...(report.riskReasons.length ? report.riskReasons : [text.agentSays]));
    return [...new Set(reasons)];
  }

  private places() {
    return Object.fromEntries(
      Object.entries(this.deps.config.projects)
        .filter(([, project]) => !project.desk && !project.private)
        .map(([name, { path, folders, scope }]) => [
          name,
          { path, folders, scope, memory: this.deps.memory?.(name) ?? undefined },
        ]),
    );
  }

  private async fetchFiles(task: BridgeTask): Promise<Attachment[]> {
    if (!task.files.length) return [];
    const folder = join(this.deps.filesRoot, String(task.id));
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const found: Attachment[] = [];
    for (const file of task.files) {
      // The name comes from a chat message: keep only a harmless last part.
      const name = basename(file.name)
        .replace(/[^\p{L}\p{N}._-]+/gu, '_')
        .replace(/^\.+/, '');
      const bytes = await this.deps.download(task.id, file.index);
      // The preview of a sticker can be a JPEG, and a picture has to be called what it is.
      const jpeg = file.kind === 'sticker' && bytes[0] === 0xff && bytes[1] === 0xd8;
      const path = join(
        folder,
        `${file.index}-${(jpeg ? name.replace(/\.\w+$/, '.jpg') : name) || 'file'}`,
      );
      await writeFile(path, bytes, { mode: 0o600 });
      const { kind, quoted } = file;
      if (!isMoving(file)) {
        found.push({ path, kind, quoted });
        continue;
      }
      const clip = await this.deps.stills?.(path, kind ? 3 : 8).catch((error: unknown) => {
        const reason = error instanceof Error ? error.message.split('\n')[0]! : '';
        this.deps.log?.(`task ${task.id}: no stills: ${scrub(reason)}`);
        return null;
      });
      found.push({ path, kind, quoted, stills: clip?.files ?? null, seconds: clip?.seconds });
    }
    return found;
  }
}
