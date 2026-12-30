import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { BridgeTask, Outcome, RunnerMessage } from '@trace/bridge';
import {
  AgentUnavailable,
  ThreadGone,
  type AgentDriver,
  type RunState,
  type Started,
} from './agent.js';
import type { ProjectConfig, RunnerConfig } from './config.js';
import type { Journal, JournalEntry } from './journal.js';
import {
  declinePrompt,
  parseResult,
  requestPrompt,
  shipMarker,
  shipPrompt,
  taskMarker,
  type AgentResult,
} from './prompt.js';
import { readWork, riskReasons, sharedFiles, snapshot, type Snapshot, type Work } from './risk.js';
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
  work?: typeof readWork;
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
    unreadable: 'نتوانستم تغییرات را بررسی کنم',
    agentSays: 'ایجنت این کار را پرریسک دانسته',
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
    unreadable: 'The changes could not be checked',
    agentSays: 'The agent rated this as risky',
    noFormat:
      'The agent did not report in the required form, so nothing was shipped automatically.',
  },
};

const plain = (status: Outcome['status'], message: string): Outcome => ({
  status,
  message,
  links: [],
  reasons: [],
  shipped: false,
});

export class Runner {
  private readonly open = new Set<number>();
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
    const leave = await this.enter(this.deps.config.projects[task.project]?.threadId);
    if (this.running >= this.deps.config.maxParallel)
      await new Promise<void>((resolve) => this.line.push(resolve));
    this.running += 1;
    try {
      const outcome = await this.work(task);
      const clean = this.clean(outcome);
      await this.deps.journal.set(task.id, { ...this.deps.journal.get(task.id), outcome: clean });
      this.deps.emit({ type: 'result', taskId: task.id, outcome: clean });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.deps.log?.(`task ${task.id}: ${scrub(reason)}`);
      this.deps.emit({
        type: 'retry',
        taskId: task.id,
        reason: scrub(reason, [this.deps.config.token]).slice(0, 500),
      });
    } finally {
      this.running -= 1;
      this.open.delete(task.id);
      this.line.shift()?.();
      leave();
    }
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

  private async work(task: BridgeTask): Promise<Outcome> {
    const { journal, threads } = this.deps;
    const project = this.deps.config.projects[task.project];
    if (!project) return plain('failed', words[task.lang].noProject);

    let entry: JournalEntry = {
      ...journal.get(task.id),
      ...(task.threadId ? { threadId: task.threadId } : {}),
      // Decided on this machine, so nothing from outside can point a topic at another conversation.
      ...(project.threadId ? { threadId: project.threadId } : {}),
    };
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
    const threadId = entry.threadId!;
    await this.remember(task, project, threadId);

    let answer = await this.reply(task, entry, project);
    if ('outcome' in answer) return answer.outcome;
    const links = new Set(answer.report.links);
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
          reasons,
          facts,
          ...about,
        };
      entry = await this.ship(task, { ...entry, shipping: true, runId: undefined });
      answer = await this.reply(task, entry, project);
      if ('outcome' in answer) return { ...answer.outcome, facts, ...about };
      shipped = true;
      for (const link of answer.report.links) links.add(link);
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
    const message = requestPrompt(task, files, {
      first: !entry.threadId,
      interrupted: Boolean(entry.interrupted),
      linked: project.threadId ? { scope: project.scope } : undefined,
    });
    if (project.threadId && !entry.since) {
      const folder = await this.remember(task, project, project.threadId);
      if (folder) entry = { ...entry, since: await (this.deps.look ?? snapshot)(folder) };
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
        return {
          outcome: plain('question', `${run.reply.slice(-3_000)}\n\n${text.noFormat}`),
        };
      }
      if (run.state === 'failed') {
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
    const since = this.deps.journal.get(task.id)?.since;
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
    if (report.risk === 'risky')
      reasons.push(...(report.riskReasons.length ? report.riskReasons : [text.agentSays]));
    return [...new Set(reasons)];
  }

  private async fetchFiles(task: BridgeTask) {
    if (!task.files.length) return [];
    const folder = join(this.deps.filesRoot, String(task.id));
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const paths: string[] = [];
    for (const file of task.files) {
      // The name comes from a chat message: keep only a harmless last part.
      const name = basename(file.name)
        .replace(/[^\p{L}\p{N}._-]+/gu, '_')
        .replace(/^\.+/, '');
      const path = join(folder, `${file.index}-${name || 'file'}`);
      await writeFile(path, await this.deps.download(task.id, file.index), { mode: 0o600 });
      paths.push(path);
    }
    return paths;
  }
}
