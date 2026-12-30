import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BridgeTask, RunnerMessage } from '@trace/bridge';
import {
  AgentUnavailable,
  failure,
  readRun,
  ThreadGone,
  type AgentDriver,
  type RunState,
} from '../src/agent.js';
import { Journal } from '../src/journal.js';
import { parseResult } from '../src/prompt.js';
import { areasOf, readWork, riskReasons, sharedFiles, snapshot, type Change } from '../src/risk.js';
import { Runner } from '../src/runner.js';
import { scrub } from '../src/scrub.js';
import { Threads } from '../src/threads.js';
import { enableProject, findCandidates, shortName } from '../src/projects.js';
import { configSchema } from '../src/config.js';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const block = (value: object) =>
  `Work done.\n\n\`\`\`trace-result\n${JSON.stringify(value)}\n\`\`\``;
const done = block({ status: 'done', message: 'Live', risk: 'normal' });
const ready = block({
  status: 'ship_ready',
  message: 'Ready',
  links: ['https://example.com/pr/1'],
  risk: 'normal',
});
const task = (extra: Partial<BridgeTask> = {}): BridgeTask => ({
  id: 1,
  kind: 'request',
  project: 'trace',
  threadId: null,
  title: 'Bigger logo',
  text: 'Make the logo bigger',
  author: 'Sara',
  lang: 'en',
  files: [],
  attempt: 0,
  ...extra,
});

async function setup() {
  const folder = await mkdtemp(join(tmpdir(), 'trace-runner-'));
  const emitted: RunnerMessage[] = [];
  const messages: string[] = [];
  const world = {
    folder,
    emitted,
    messages,
    starts: 0,
    workspace: folder as string | null,
    goneThreads: new Set<string>(),
    branches: [] as string[],
    replies: [] as Array<RunState | Error>,
    sendError: undefined as Error | undefined,
    changes: [{ status: 'M', path: 'apps/web/app/page.tsx' }] as Change[] | null,
    otherChanges: [] as Change[],
    asking: false,
    sinces: [] as unknown[],
  };
  const hand = (threadId: string, message: string) => {
    if (world.sendError) throw world.sendError;
    messages.push(message);
    return { threadId, runId: `run-${messages.length}` };
  };
  const locate = (marker: string) => {
    const index = messages.findLastIndex((message) => message.includes(marker));
    return index < 0 ? null : { threadId: 'th-1', runId: `run-${index + 1}` };
  };
  const driver: AgentDriver = {
    async start({ message, branch }) {
      world.branches.push(branch);
      const started = hand('th-1', message);
      world.starts += 1;
      return started;
    },
    send: async (threadId, message) => {
      if (world.goneThreads.has(threadId)) throw new ThreadGone('gone');
      return hand(threadId, message);
    },
    async check() {
      const next = world.replies.shift();
      if (!next) throw new Error('The test has no reply left');
      if (next instanceof Error) throw next;
      return next;
    },
    find: async (_thread, marker) => locate(marker),
    findStarted: async () => locate('[trace-task:1]'),
    workspace: async () => world.workspace,
    asking: async () => world.asking,
  };
  const make = async () => {
    const journal = new Journal(join(folder, 'journal.json'));
    await journal.load();
    const threads = new Threads(join(folder, 'threads.json'));
    await threads.load();
    return {
      journal,
      threads,
      runner: new Runner({
        config: {
          maxParallel: 2,
          token: 'runner-token-that-is-long-enough-1234',
          projects: {
            trace: {
              path: '/project',
              provider: 'p',
              model: 'm',
              options: {},
              worktreeBase: 'origin/main',
              riskyPaths: [],
            },
            ...Object.fromEntries(
              ['site-a', 'site-b'].map((name) => [
                name,
                {
                  path: '/samples',
                  provider: 'p',
                  model: 'm',
                  options: {},
                  worktreeBase: null,
                  riskyPaths: [],
                  threadId: 'owner-thread',
                  scope: `the ${name} site`,
                },
              ]),
            ),
          },
        },
        driver,
        look: async () => ({ commit: 'before', untracked: {} }),
        journal,
        threads,
        emit: (message) => void emitted.push(message),
        download: async () => new TextEncoder().encode('image'),
        filesRoot: join(folder, 'files'),
        work: async (where, _base, options) => {
          world.sinces.push(options?.since);
          const changes = where === folder ? world.changes : world.otherChanges;
          return (
            changes && {
              changes,
              head: 'abc',
              facts: {
                files: changes.length,
                additions: 3,
                deletions: 1,
                commits: 1,
                areas: areasOf(changes),
              },
            }
          );
        },
        pause: async () => undefined,
      }),
    };
  };
  return Object.assign(world, { make, ...(await make()) });
}

const finished = (reply: string): RunState => ({ state: 'finished', reply });
let w: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => void (w = await setup()));
const last = () => w.emitted.at(-1)!;

describe('runner', () => {
  it('starts a thread, waits, and reports', async () => {
    w.replies.push({ state: 'working' }, finished(done));
    await w.runner.accept(task());
    expect(w.emitted.map((m) => m.type)).toEqual(['started', 'result']);
    expect(last()).toMatchObject({ outcome: { status: 'done', message: 'Live' } });
    expect(w.messages[0]).toContain('Make the logo bigger');
  });

  it('ships normal work by itself and keeps the links', async () => {
    w.replies.push(finished(ready), finished(done));
    await w.runner.accept(task());
    expect(w.messages).toHaveLength(2);
    expect(last()).toMatchObject({
      outcome: { status: 'done', links: ['https://example.com/pr/1'] },
    });
  });

  it('asks for a confirmation when the files are risky, whatever the agent says', async () => {
    w.changes = [{ status: 'M', path: 'packages/db/migrations/004.sql' }];
    w.replies.push(finished(ready));
    await w.runner.accept(task());
    expect(w.messages).toHaveLength(1);
    expect(last()).toMatchObject({ outcome: { status: 'confirm' } });
  });

  it('asks for a confirmation when the changes cannot be read', async () => {
    w.changes = null;
    w.replies.push(finished(ready));
    await w.runner.accept(task());
    expect(last()).toMatchObject({ outcome: { status: 'confirm' } });
  });

  it('never ships when the result format is missing or broken', async () => {
    for (const reply of ['All good, deploy it!', '```trace-result\n{"status":"ship_ready"\n```']) {
      w = await setup();
      w.replies.push(finished(reply));
      await w.runner.accept(task());
      expect(w.messages).toHaveLength(1);
      expect(last()).toMatchObject({ outcome: { status: 'question' } });
    }
  });

  it('retries when T3 is down, without starting twice', async () => {
    w.sendError = new AgentUnavailable('server not running');
    await w.runner.accept(task());
    expect(last()).toMatchObject({ type: 'retry' });
    w.sendError = undefined;
    w.replies.push(finished(done));
    await w.runner.accept(task());
    expect(w.starts).toBe(1);
    expect(last()).toMatchObject({ type: 'result' });
  });

  it('uses a new branch name for every try', async () => {
    w.sendError = new AgentUnavailable('branch already exists');
    await w.runner.accept(task());
    await w.runner.accept(task());
    expect(new Set(w.branches).size).toBe(2);
  });

  it('keeps waiting when it loses sight of T3 during a run', async () => {
    w.replies.push(new AgentUnavailable('gone'), new AgentUnavailable('gone'), finished(done));
    await w.runner.accept(task());
    expect(w.starts).toBe(1);
    expect(last()).toMatchObject({ outcome: { status: 'done' } });
  });

  it('retries a usage limit in the same thread and says the work was interrupted', async () => {
    w.replies.push({ state: 'failed', error: 'You have hit your usage limit' });
    await w.runner.accept(task());
    expect(last()).toMatchObject({ type: 'retry' });
    w.replies.push(finished(done));
    await w.runner.accept(task({ threadId: 'th-1', attempt: 1 }));
    expect(w.starts).toBe(1);
    expect(w.messages[1]).toContain('stopped midway');
  });

  it('stops waiting and says so when the conversation is deleted during a task', async () => {
    w.replies.push({ state: 'working' }, new ThreadGone('gone'));
    await w.runner.accept(task());
    expect(last()).toMatchObject({ type: 'result', outcome: { status: 'failed' } });
  });

  it('starts a new conversation when the old one was deleted', async () => {
    w.goneThreads.add('th-old');
    w.replies.push(finished(done));
    await w.runner.accept(task({ threadId: 'th-old' }));
    expect(w.starts).toBe(1);
    expect(w.emitted.find((m) => m.type === 'started')).toMatchObject({ threadId: 'th-1' });
    expect(last()).toMatchObject({ outcome: { status: 'done' } });
  });

  it('never restarts a release whose conversation was deleted', async () => {
    w.goneThreads.add('th-old');
    await w.runner.accept(task({ id: 5, kind: 'ship', threadId: 'th-old' }));
    expect(w.starts).toBe(0);
    expect(last()).toMatchObject({ outcome: { status: 'failed', shipped: false } });
  });

  it('recognises a deleted conversation in what T3 says', () => {
    expect(failure('Thread mcp:1 is no longer available. Thread ids belong')).toBeInstanceOf(
      ThreadGone,
    );
    expect(failure('The thread was not found. Thread ids')).toBeInstanceOf(ThreadGone);
    expect(failure('The server is not running')).toBeInstanceOf(AgentUnavailable);
  });

  it('asks for a confirmation while the separate folder is unknown, instead of judging the project folder', async () => {
    w.workspace = null;
    w.replies.push(finished(ready));
    await w.runner.accept(task());
    expect(last()).toMatchObject({ outcome: { status: 'confirm' } });
    expect(w.threads.get('th-1')).toBeUndefined();
  });

  it('continues the same run after a restart', async () => {
    await w.journal.set(1, { threadId: 'th-1', runId: 'run-1' });
    const again = await w.make();
    w.replies.push(finished(done));
    await again.runner.accept(task());
    expect(w.messages).toHaveLength(0);
    expect(last()).toMatchObject({ type: 'result' });
  });

  it('finds the thread again when it crashed right after starting it', async () => {
    w.messages.push('[trace-task:1] already delivered');
    await w.journal.set(1, { sending: true });
    const again = await w.make();
    w.replies.push(finished(done));
    await again.runner.accept(task());
    expect(w.messages).toHaveLength(1);
  });

  it('continues shipping after a restart instead of repeating the request', async () => {
    await w.journal.set(1, { threadId: 'th-1', shipping: true, interrupted: true });
    const again = await w.make();
    w.replies.push(finished(done));
    await again.runner.accept(task({ threadId: 'th-1' }));
    expect(w.messages).toHaveLength(1);
    expect(w.messages[0]).toContain('[trace-ship:1]');
  });

  it('repeats an unacknowledged result, and forgets it afterwards', async () => {
    w.replies.push(finished(done));
    await w.runner.accept(task());
    const again = await w.make();
    again.runner.resend();
    expect(last()).toMatchObject({ type: 'result', taskId: 1 });
    await again.runner.acknowledged(1);
    expect(JSON.parse(await readFile(join(w.folder, 'journal.json'), 'utf8'))).toEqual({});
  });

  it('passes a confirmed shipping step on with the name of who confirmed', async () => {
    w.replies.push(finished(done));
    await w.runner.accept(task({ id: 2, kind: 'ship', threadId: 'th-1', author: 'Ali' }));
    expect(w.messages[0]).toContain('Ali confirmed shipping this.');
  });

  it('keeps attachment names inside its own folder', async () => {
    w.replies.push(finished(done));
    await w.runner.accept(task({ files: [{ index: 0, name: '../../../.ssh/authorized_keys' }] }));
    expect(w.messages[0]).toContain(join(w.folder, 'files', '1', '0-authorized_keys'));
  });
});

describe('what the panel learns', () => {
  it('reports what changed, the better title, the KarChin task and that it shipped', async () => {
    const named = { title: 'لوگوی بزرگ‌تر', karchin: 'kt-1' };
    w.replies.push(
      finished(block({ status: 'ship_ready', message: 'Ready', risk: 'normal', ...named })),
      finished(block({ status: 'done', message: 'Live', risk: 'normal' })),
    );
    await w.runner.accept(task());
    expect(last()).toMatchObject({
      outcome: { shipped: true, ...named, facts: { files: 1, areas: ['apps/web'] } },
    });
    expect(w.threads.get('th-1')?.shippedHead).toBe('abc');
  });

  it('does not call a declined or failed release shipped', async () => {
    w.replies.push(finished(done));
    await w.runner.accept(task({ id: 2, kind: 'decline', threadId: 'th-1' }));
    expect(last()).toMatchObject({ outcome: { shipped: false } });
    w.replies.push(finished(block({ status: 'failed', message: 'x', risk: 'normal' })));
    await w.runner.accept(task({ id: 3, kind: 'ship', threadId: 'th-1' }));
    expect(last()).toMatchObject({ outcome: { status: 'failed', shipped: false } });
  });

  it('warns about a conversation that changed the same file, and still finishes', async () => {
    await w.threads.set('th-9', { project: 'trace', folder: '/elsewhere', taskId: 9 });
    await w.threads.set('th-8', { project: 'other', folder: '/elsewhere', taskId: 8 });
    w.otherChanges = [{ status: 'M', path: 'apps/web/app/page.tsx' }];
    w.replies.push(finished(ready), finished(done));
    await w.runner.accept(task());
    const warnings = w.emitted.filter((m) => m.type === 'overlap');
    expect(warnings).toEqual([
      { type: 'overlap', taskId: 1, otherTaskId: 9, files: ['apps/web/app/page.tsx'], total: 1 },
    ]);
    expect(last()).toMatchObject({ outcome: { status: 'done' } });
  });

  it('ignores lockfiles when comparing', () => {
    const lock = [{ status: 'M', path: 'pnpm-lock.yaml' }];
    expect(sharedFiles(lock, lock)).toEqual([]);
  });
});

describe('real Git folders', () => {
  const git = (folder: string, ...args: string[]) =>
    execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      stdio: 'pipe',
    }).toString();

  async function repository(root: string, name: string) {
    const folder = join(root, name);
    await mkdir(folder, { recursive: true });
    git(folder, 'init', '-q', '-b', 'main');
    await writeFile(join(folder, 'a.txt'), 'one\n');
    git(folder, 'add', '.');
    git(folder, 'commit', '-qm', 'first');
    return folder;
  }

  it('counts committed, uncommitted and new files, and nothing already released', async () => {
    const folder = await repository(w.folder, 'work');
    git(folder, 'switch', '-qc', 'topic');
    await writeFile(join(folder, 'a.txt'), 'one\ntwo\n');
    git(folder, 'commit', '-qam', 'second');
    await mkdir(join(folder, 'src/ui'), { recursive: true });
    await writeFile(join(folder, 'src/ui/new.ts'), 'x\n');
    const work = await readWork(folder, 'main');
    expect(work?.facts).toMatchObject({ files: 2, additions: 1, commits: 1, branch: 'topic' });
    expect(work?.facts.areas).toEqual(['/', 'src/ui']);
    git(folder, 'add', '.');
    git(folder, 'commit', '-qm', 'third');
    const { head } = (await readWork(folder, 'main'))!;
    expect((await readWork(folder, 'main', { shippedHead: head }))?.facts.files).toBe(0);
    expect(await readWork(join(w.folder, 'missing'), 'main')).toBeNull();
  });

  it('finds projects and switches on only what it found', async () => {
    const root = join(w.folder, 'projects');
    await repository(root, 'Team Assistant');
    await mkdir(join(root, 'not-git'));
    process.env.TRACE_RUNNER_CONFIG = join(w.folder, 'config.json');
    process.env.TRACE_T3_BIN = '/bin/true';
    const config = configSchema.parse({
      relayUrl: 'https://relay.example',
      token: 'x'.repeat(40),
      name: 'home',
      roots: [root],
      projects: {},
    });
    expect(shortName('/x/Team Assistant')).toBe('Team-Assistant');
    expect([...(await findCandidates(config)).keys()]).toEqual(['Team-Assistant']);
    expect(await enableProject(config, 'not-git')).toBe(false);
    expect(await enableProject(config, 'Team-Assistant')).toBe(true);
    expect(config.projects['Team-Assistant']).toMatchObject({ worktreeBase: 'main' });
    expect((await findCandidates(config)).size).toBe(0);
    const saved = await readFile(join(w.folder, 'config.json'), 'utf8');
    expect(configSchema.parse(JSON.parse(saved)).projects).toHaveProperty('Team-Assistant');
  });
});

describe('reading T3', () => {
  const thread = {
    status: 'completed',
    latestRunId: 'r2',
    activeRunId: null as string | null,
    worktreePath: null,
    projectId: 'p',
  };
  const message = { role: 'assistant', runId: 'r1', text: 'old' };

  it('does not mistake a queued run for a finished one', () => {
    const show = { thread: { ...thread, status: 'queued' }, messages: [message], error: null };
    expect(readRun(show, 'r2')).toEqual({ state: 'working' });
    expect(readRun(show, 'r1')).toEqual({ state: 'finished', reply: 'old' });
  });

  it('sees a question, a failure and a silent end', () => {
    const waiting = { ...thread, status: 'running', activeRunId: 'r2', pendingRequestCount: 1 };
    expect(readRun({ thread: waiting, messages: [], error: null }, 'r2').state).toBe('waiting');
    const failed = { thread: { ...thread, status: 'failed' }, messages: [], error: 'boom' };
    expect(readRun(failed, 'r2')).toEqual({ state: 'failed', error: 'boom' });
    expect(readRun({ thread, messages: [], error: null }, 'r2').state).toBe('failed');
  });
});

describe('safety helpers', () => {
  it('flags risky paths and leaves ordinary ones alone', () => {
    const paths = (...list: string[]) =>
      riskReasons(
        list.map((path) => ({ status: 'M', path })),
        'en',
      );
    for (const path of [
      'packages/db/drizzle-d1/0002_x.sql',
      'apps/web/app/api/auth/route.ts',
      'src/billing/plan.ts',
      '.github/workflows/ci.yml',
      'apps/relay/wrangler.jsonc',
      '.env.production',
    ])
      expect(paths(path), path).toHaveLength(1);
    expect(
      paths('README.md', 'apps/web/app/page.tsx', 'src/author-card.tsx', 'src/keyboard.ts'),
    ).toEqual([]);
  });

  it('hides secrets and keeps ordinary text', () => {
    // Built at run time so no secret-shaped text is stored in the repository.
    const bot = `123456789:${'A'.repeat(35)}`;
    const text = `Token ${bot} and API_KEY=abc123xyz and postgres://u:pw@host/db`;
    const clean = scrub(text);
    for (const secret of [bot, 'abc123xyz', 'u:pw']) expect(clean).not.toContain(secret);
    const plain = 'دکمه بزرگ‌تر شد. See https://example.com/pr/12 at 10:30.';
    expect(scrub(plain)).toBe(plain);
  });

  it('reads the last result block and drops unsafe links', () => {
    const reply = `${block({ status: 'failed', message: 'x' })}\n${block({
      status: 'done',
      message: 'y',
      links: ['javascript:alert(1)', 'https://ok.example'],
    })}`;
    expect(parseResult(reply)).toMatchObject({
      status: 'done',
      links: ['https://ok.example'],
      risk: 'risky',
    });
  });
});

describe('topics connected to an existing conversation', () => {
  const linked = (extra: Partial<BridgeTask> = {}) =>
    task({ project: 'site-a', title: 'SITE A', ...extra });

  it('uses the conversation chosen on this machine, never one named from outside', async () => {
    w.replies = [{ state: 'finished', reply: done }];
    await w.runner.accept(linked({ threadId: 'someone-elses-thread' }));
    expect(w.starts).toBe(0);
    expect(w.emitted[0]).toMatchObject({ type: 'started', threadId: 'owner-thread' });
    expect(w.messages[0]).toContain('the site-a site');
    expect(w.messages[0]).toContain('between you and the owner');
  });

  it('waits its turn when another topic uses the same conversation', async () => {
    w.replies = [
      { state: 'finished', reply: done },
      { state: 'finished', reply: done },
    ];
    await Promise.all([
      w.runner.accept(linked({ id: 1 })),
      w.runner.accept(linked({ id: 2, project: 'site-b', title: 'SITE B' })),
    ]);
    expect(w.emitted.map((m) => [m.type, 'taskId' in m && m.taskId])).toEqual([
      ['started', 1],
      ['result', 1],
      ['started', 2],
      ['result', 2],
    ]);
  });

  it('never answers a question meant for the owner', async () => {
    w.asking = true;
    await w.runner.accept(linked());
    expect(w.messages).toEqual([]);
    expect(w.emitted).toEqual([expect.objectContaining({ type: 'retry' })]);
  });

  it('judges only what this task changed, and asks when it can see nothing', async () => {
    w.changes = [];
    w.replies = [{ state: 'finished', reply: ready }];
    await w.runner.accept(linked());
    expect(w.sinces).toContainEqual({ commit: 'before', untracked: {} });
    expect(w.emitted.at(-1)).toMatchObject({ outcome: { status: 'confirm' } });
  });

  it('ships visible, ordinary changes by itself', async () => {
    w.replies = [finished(ready), finished(done)];
    await w.runner.accept(linked());
    expect(w.messages).toHaveLength(2);
    expect(last()).toMatchObject({ outcome: { status: 'done', shipped: true } });
  });

  it('does not open a new conversation when the connected one is gone', async () => {
    w.goneThreads.add('owner-thread');
    await w.runner.accept(linked());
    expect(w.starts).toBe(0);
    expect(w.emitted.at(-1)).toMatchObject({ type: 'result', outcome: { status: 'failed' } });
  });

  it('tells a task its own edits from the ones that were already there', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'trace-since-'));
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        encoding: 'utf8',
      });
    git('init', '-q');
    for (const file of ['a.txt', 'b.txt']) await writeFile(join(folder, file), 'one\n');
    git('add', '.');
    git('commit', '-qm', 'first');
    await writeFile(join(folder, 'a.txt'), 'older edit\n');
    await writeFile(join(folder, 'old-new.txt'), 'x');
    const before = git('status', '--porcelain');
    const since = await snapshot(folder);
    expect(git('status', '--porcelain')).toBe(before);
    expect(git('stash', 'list')).toBe('');
    expect((await readWork(folder, 'origin/HEAD', { since }))?.changes).toEqual([]);
    await writeFile(join(folder, 'b.txt'), 'two\n');
    git('commit', '-qm', 'second', 'b.txt');
    await writeFile(join(folder, 'new.txt'), 'x');
    await writeFile(join(folder, 'old-new.txt'), 'changed');
    const work = await readWork(folder, 'origin/HEAD', { since });
    expect(work?.changes.map((change) => change.path).sort()).toEqual([
      'b.txt',
      'new.txt',
      'old-new.txt',
    ]);
  });
});
