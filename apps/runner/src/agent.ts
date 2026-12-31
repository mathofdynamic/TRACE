import { spawn } from 'node:child_process';
import type { ProjectConfig } from './config.js';
import type { Talk } from './capture.js';
import { stopRun } from './stop.js';

export type RunState =
  | { state: 'working' }
  | { state: 'waiting' }
  | { state: 'finished'; reply: string }
  | { state: 'failed'; error: string };

export type Started = { threadId: string; runId: string; link?: string };

/** What the runner needs from an agent app. T3 is the first; others can be added beside it. */
export type AgentDriver = {
  start(input: {
    project: ProjectConfig;
    title: string;
    branch: string;
    message: string;
  }): Promise<Started>;
  send(threadId: string, message: string): Promise<Started>;
  check(threadId: string, runId: string): Promise<RunState>;
  /** Finds a run by text in its message, for when we crashed before learning its id. */
  find(threadId: string, marker: string): Promise<Started | null>;
  findStarted(project: ProjectConfig, title: string): Promise<Started | null>;
  workspace(threadId: string): Promise<string | null>;
  /** Ends one run and nothing else in its conversation. False when there was nothing to end. */
  stop(threadId: string, runId: string): Promise<boolean>;
  /** The conversation waits for its owner; a message now would count as the answer. */
  asking(threadId: string): Promise<boolean>;
  /** The latest messages of a conversation, for the project's memory. */
  talk(threadId: string, messages: number): Promise<Talk>;
};

/** The agent app could not be reached or refused for a reason that may pass. */
export class AgentUnavailable extends Error {}

/** The conversation was deleted in the agent app. Waiting will not bring it back. */
export class ThreadGone extends Error {}

const gone = /^Thread \S+ is no longer available|^The thread was not found/;

export const failure = (message: string) =>
  gone.test(message) ? new ThreadGone(message) : new AgentUnavailable(message);

type Exec = (args: string[], input?: string) => Promise<string>;

export const runT3: Exec = (args, input) =>
  new Promise((resolve, reject) => {
    // Arguments go as a list and messages through stdin; nothing passes through a shell.
    const child = spawn(process.env.TRACE_T3_BIN ?? 't3', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 90_000,
    });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (err += chunk));
    child.stdin.on('error', () => undefined);
    child.on('error', (error) => reject(new AgentUnavailable(error.message)));
    child.on('close', (code) =>
      code === 0
        ? resolve(out)
        : reject(failure((err || out).trim().slice(0, 400) || `t3 exited ${code}`)),
    );
    child.stdin.end(input ?? '');
  });

type T3Message = { role: string; runId: string | null; createdBy?: string; text: string };
type T3Show = {
  thread: {
    status: string;
    link?: string;
    latestRunId: string | null;
    activeRunId: string | null;
    pendingRequestCount?: number;
    updatedAt?: string;
    worktreePath: string | null;
    projectId: string;
  };
  messages: T3Message[];
  error: unknown;
};

const stopped = new Set(['failed', 'interrupted', 'cancelled', 'error']);

export function readRun(show: T3Show, runId: string): RunState {
  const { thread, messages } = show;
  const isActive = thread.activeRunId === runId;
  const isLatest = thread.latestRunId === runId;
  if (isActive) return thread.pendingRequestCount ? { state: 'waiting' } : { state: 'working' };
  // A run that has not begun is `queued` with nothing active: that is not the same as finished.
  if (isLatest && ['queued', 'running', 'starting', 'waiting'].includes(thread.status))
    return { state: 'working' };
  const reply = messages
    .filter((message) => message.role === 'assistant' && message.runId === runId)
    .map((message) => message.text)
    .join('\n\n')
    .trim();
  if (isLatest && stopped.has(thread.status)) {
    const error = typeof show.error === 'string' ? show.error : JSON.stringify(show.error ?? '');
    return { state: 'failed', error: error.length > 2 ? error : reply || thread.status };
  }
  if (reply) return { state: 'finished', reply };
  if (isLatest)
    return { state: 'failed', error: `The run ended without a reply (${thread.status})` };
  return { state: 'working' };
}

export function createT3Driver(exec: Exec = runT3): AgentDriver {
  const show = async (threadId: string, messages: number) =>
    JSON.parse(
      await exec(['thread', 'show', '--json', '--messages', String(messages), threadId]),
    ) as T3Show;
  return {
    async start({ project, title, branch, message }) {
      const args = ['thread', 'start', '--json', '--title', title];
      args.push('--provider', project.provider, '--model', project.model);
      for (const [key, value] of Object.entries(project.options))
        args.push('--option', `${key}=${value}`);
      if (project.worktreeBase) args.push('--worktree', project.worktreeBase, '--branch', branch);
      const started = JSON.parse(await exec([...args, project.path, '-'], message)) as Started;
      const link = await show(started.threadId, 1)
        .then((value) => value.thread.link)
        .catch(() => undefined);
      return { threadId: started.threadId, runId: started.runId, link };
    },
    async send(threadId, message) {
      const sent = JSON.parse(
        await exec(['thread', 'send', '--json', threadId, '-'], message),
      ) as Started;
      return { threadId, runId: sent.runId, link: sent.link };
    },
    async check(threadId, runId) {
      return readRun(await show(threadId, 30), runId);
    },
    async find(threadId, marker) {
      const { thread, messages } = await show(threadId, 30);
      const mine = messages.findLast((m) => m.role === 'user' && m.text.includes(marker));
      return mine?.runId ? { threadId, runId: mine.runId, link: thread.link } : null;
    },
    async findStarted(project, title) {
      const threads = JSON.parse(
        await exec(['thread', 'list', '--json', '--project', project.path]),
      ) as Array<{ threadId: string; title: string; latestRunId: string | null; link?: string }>;
      const found = threads.find((thread) => thread.title === title);
      return found?.latestRunId
        ? { threadId: found.threadId, runId: found.latestRunId, link: found.link }
        : null;
    },
    async workspace(threadId) {
      return (await show(threadId, 1)).thread.worktreePath;
    },
    stop: (threadId, runId) => stopRun(exec, threadId, runId),
    async asking(threadId) {
      return Boolean((await show(threadId, 1)).thread.pendingRequestCount);
    },
    async talk(threadId, count) {
      const { thread, messages } = await show(threadId, count);
      return {
        busy:
          Boolean(thread.activeRunId) ||
          ['queued', 'running', 'starting', 'waiting'].includes(thread.status),
        updatedAt: Date.parse(thread.updatedAt ?? '') || Date.now(),
        latestRunId: thread.latestRunId,
        messages,
      };
    },
  };
}
