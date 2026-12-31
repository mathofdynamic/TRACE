import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Direction, Goal, ProjectMemory } from '@trace/bridge';
import { ThreadGone } from '../src/agent.js';
import { Capture, unread, type Talk } from '../src/capture.js';
import { projectIcon } from '../src/icon.js';
import { clip } from '../src/media.js';
import { emptyMemory, memoryPage, MemoryStore, remember, wasSaid } from '../src/memory.js';
import { deskPrompt, requestPrompt } from '../src/prompt.js';
import { readerPrompt, type Findings, type Subject } from '../src/reader.js';
import { placeRules, rulesFile } from '../src/rules.js';
import { roundText, toRounds, type ThreadMessage } from '../src/rounds.js';

type Found = Findings['projects'][number];
const found = (change: Partial<Found> = {}): Found => ({
  project: 'shop',
  about: 'A shop',
  health: { state: 'on_track', why: 'Fine' },
  work: [],
  decisions: [],
  risks: [],
  open: [],
  closed: [],
  reached: [],
  goal: null,
  ...change,
});
const fact = (text: string, at = 1_000) => ({ at, text, telegram: false, commits: [] });
const user = (runId: string, text: string): ThreadMessage => ({ role: 'user', runId, text });
const agent = (text: string): ThreadMessage => ({ role: 'assistant', runId: null, text });

describe('rounds of a conversation', () => {
  it('keeps the request of a Telegram task and drops our own instructions', () => {
    const [round] = toRounds([
      user(
        'r1',
        '[trace-task:5]\nRequest from Sara, exactly as written:\n<request>\nMake it blue\n</request>\nHow to work: …',
      ),
      agent('Looking'),
      agent('Done\n```trace-result\n{"status":"done","message":"It is blue"}\n```'),
    ]);
    expect(round).toMatchObject({ author: 'Sara', request: 'Make it blue' });
    expect(round!.replies.at(-1)).toContain('Told the team (done): It is blue');
    expect(roundText(round!, 1, '2026-12-31')).not.toContain('How to work');
  });

  it('gives notes without a run to the round before them, and joins messages of one run', () => {
    const rounds = toRounds([
      agent('from before'),
      user('r1', 'One'),
      user('r1', 'and this'),
      agent('Yes'),
      { role: 'user', runId: null, text: 'a background job ended' },
      agent('It ended'),
      user('r2', 'Two'),
    ]);
    expect(rounds.map((round) => [round.request, round.replies.length])).toEqual([
      ['One\n\nand this', 2],
      ['Two', 0],
    ]);
  });

  it('never lets a key out', () => {
    const [round] = toRounds([user('r1', 'API_KEY=abcdefghijkl1234'), agent('ok')]);
    expect(roundText(round!, 1, '2026-12-31')).not.toContain('abcdefghijkl1234');
  });

  it('reads only what is new, also what was added to the last round', () => {
    const rounds = toRounds([user('r1', 'One'), agent('a'), agent('b'), user('r2', 'Two')]);
    expect(unread(rounds, { runId: 'r1', replies: 2 }).map((r) => r.runId)).toEqual(['r2']);
    expect(unread(rounds, { runId: 'r1', replies: 1 })[0]!.replies).toEqual(['b']);
    expect(unread(rounds, { runId: 'r2', replies: 0 })).toEqual([]);
    expect(unread(rounds, { runId: 'gone', replies: 0 }).map((r) => r.runId)).toEqual(['r2']);
  });
});

describe('memory of a project', () => {
  const rounds = new Map([
    [1, { ...fact('We always ask **before** we delete', 1_000), commits: ['a', 'b'] }],
    [2, { ...fact('The export is not built yet', 2_000), commits: ['b'], telegram: true }],
  ]);

  it('checks itself whether the quoted words were said', () => {
    expect(wasSaid('we always ask before we delete', rounds.get(1)!.text)).toBe(true);
    expect(wasSaid('we always … before we delete', rounds.get(1)!.text)).toBe(true);
    expect(wasSaid('we never ask before we delete', rounds.get(1)!.text)).toBe(false);
    expect(wasSaid('ask', rounds.get(1)!.text)).toBe(false);
    const memory = remember(
      emptyMemory('shop'),
      found({
        decisions: [
          { round: 2, text: 'Ask first', why: null, quote: 'always ask before', replaces: null },
          { round: 1, text: 'Made up', why: null, quote: 'nobody ever said this', replaces: null },
        ],
      }),
      rounds,
      9,
    );
    expect(memory.decisions.map((note) => note.proof!.found)).toEqual([true, false]);
  });

  it('continues known work, counts each commit once and keeps the reason', () => {
    const work = {
      update: null,
      title: 'Export',
      request: 'Build it',
      why: 'Customers asked',
      result: 'Half',
      status: 'partly' as const,
      live: false,
      checked: null,
    };
    const one = remember(
      emptyMemory('shop'),
      found({ work: [{ ...work, rounds: [1, 2] }] }),
      rounds,
      9,
    );
    expect(one.work[0]).toMatchObject({ id: 'w1', at: 2_000, commits: 2, telegram: true });
    const two = remember(
      one,
      found({ work: [{ ...work, update: 'w1', rounds: [1], why: null, status: 'done' }] }),
      new Map([[1, fact('Finished', 5_000)]]),
      9,
    );
    expect(two.work).toHaveLength(1);
    expect(two.work[0]).toMatchObject({ status: 'done', why: 'Customers asked', at: 5_000 });
  });

  it('replaces decisions, closes what ended and never closes an unknown id', () => {
    const quote = 'The export is not built yet';
    let memory = remember(
      emptyMemory('shop'),
      found({
        decisions: [{ round: 1, text: 'Blue', why: null, quote, replaces: null }],
        open: [{ round: 2, text: 'Export', why: null, quote, person: true }],
      }),
      rounds,
      9,
    );
    memory = remember(
      memory,
      found({
        decisions: [{ round: 1, text: 'Green', why: null, quote, replaces: 'd1' }],
        closed: [
          { id: 'o1', round: 1, quote },
          { id: 'o7', round: 1, quote },
        ],
      }),
      rounds,
      9,
    );
    expect(memory.decisions.map((note) => [note.id, note.state])).toEqual([
      ['d1', 'replaced'],
      ['d2', 'active'],
    ]);
    expect(memory.open.map((note) => note.state)).toEqual(['closed']);
    const wrong = remember(memory, found({ closed: [{ id: 'd2', round: 1, quote }] }), rounds, 9);
    expect(wrong.decisions.map((note) => note.state)).toEqual(['replaced', 'replaced']);
    const page = memoryPage(memory, null);
    expect(page).toContain('Green');
    expect(page).not.toContain('Blue');
  });
});

describe('reading conversations', () => {
  let root: string;
  beforeEach(async () => (root = await mkdtemp(join(tmpdir(), 'trace-memory-'))));
  afterEach(() => rm(root, { recursive: true, force: true }));

  function setup(projects: Record<string, object>) {
    const world = {
      now: 10_000_000,
      talk: { busy: false, updatedAt: 1, latestRunId: 'r1', messages: [] } as Talk,
      asked: [] as Array<{ subjects: Subject[]; rounds: string[] }>,
      answer: (): Findings => ({ projects: [found()] }),
      sent: [] as ProjectMemory[],
      online: true,
      deleted: '',
      looked: [] as string[],
    };
    const base = { path: '/p', provider: 'x', model: 'y', options: {}, worktreeBase: null };
    const config = {
      projects: Object.fromEntries(
        Object.entries(projects).map(([name, value]) => [
          name,
          { ...base, riskyPaths: [], ...value },
        ]),
      ),
      memory: { folder: root, model: 'm', quietMinutes: 5 },
    };
    const make = (started: Array<{ threadId: string; project: string }> = []) =>
      new Capture({
        started: () => started,
        config,
        store: new MemoryStore(root),
        statePath: join(root, 'state.json'),
        talk: async (threadId) => {
          world.looked.push(threadId);
          if (threadId === world.deleted) throw new ThreadGone('gone');
          return world.talk;
        },
        read: async (subjects, rounds) => {
          world.asked.push({ subjects, rounds });
          return world.answer();
        },
        send: async (memory) => {
          if (!world.online) throw new Error('offline');
          world.sent.push(memory);
        },
        times: async () => new Map(),
        commits: async () => [],
        now: () => world.now,
      });
    return { world, make, capture: make() };
  }

  it('waits until a conversation is quiet, reads it once and goes on after a restart', async () => {
    const { world, make, capture } = setup({ shop: { threadId: 't' } });
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    world.talk.updatedAt = world.now - 60_000;
    await capture.look();
    world.talk.busy = true;
    world.now += 10 * 60_000;
    await capture.look();
    expect(world.asked).toHaveLength(0);
    world.talk.busy = false;
    await capture.look();
    await capture.look();
    expect(world.asked).toHaveLength(1);
    expect(world.sent.map((memory) => memory.project)).toEqual(['shop']);

    const again = make();
    await again.load();
    world.talk = {
      ...world.talk,
      updatedAt: world.now,
      messages: [...world.talk.messages, user('r2', 'Two'), agent('Also done')],
    };
    world.now += 10 * 60_000;
    await again.look();
    expect(world.asked).toHaveLength(2);
    expect(world.asked[1]!.rounds).toHaveLength(1);
    expect(world.asked[1]!.rounds[0]).toContain('Two');
  });

  it('also reads what topics started themselves, but not beside a connected conversation', async () => {
    const { world, make } = setup({ shop: {}, blog: { threadId: 'b' } });
    const capture = make([
      { threadId: 's', project: 'shop' },
      { threadId: 'x', project: 'blog' },
      { threadId: 'y', project: 'gone' },
    ]);
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    await capture.look();
    expect(world.asked.map(({ subjects }) => subjects[0]!.name).sort()).toEqual(['blog', 'shop']);
  });

  it('never reads a private project, connected or started by a topic', async () => {
    const { world, make } = setup({
      clinic: { threadId: 'c', private: true },
      closed: { private: true },
      shop: { threadId: 't' },
    });
    const capture = make([{ threadId: 'x', project: 'closed' }]);
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    await capture.look();
    await capture.directed({ goals: {}, closed: [] });
    await capture.resend();
    expect(new Set(world.looked)).toEqual(new Set(['t']));
    expect(new Set(world.sent.map((memory) => memory.project))).toEqual(new Set(['shop']));
  });

  it('gives each project of a shared conversation only its own part', async () => {
    const { world, capture } = setup({
      blue: { threadId: 't', scope: 'the blue site' },
      green: { threadId: 't', scope: 'the green site' },
      other: {},
      general: { desk: true, threadId: 'g' },
    });
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    world.answer = () => ({
      projects: [found({ project: 'green', about: 'Green' }), found({ project: 'nonsense' })],
    });
    await capture.look();
    expect(world.asked).toHaveLength(1);
    expect(world.asked[0]!.subjects.map((subject) => subject.name)).toEqual(['blue', 'green']);
    expect(readerPrompt(world.asked[0]!.subjects, [])).toContain('only about: the blue site');
    expect(world.sent.map((memory) => memory.project)).toEqual(['green']);
  });

  it('reads the same part again after a failure, and waits before that', async () => {
    const { world, capture } = setup({ shop: { threadId: 't' } });
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    const works = world.answer;
    world.answer = () => {
      throw new Error('usage limit');
    };
    await capture.look();
    await capture.look();
    expect(world.asked).toHaveLength(1);
    world.answer = works;
    world.now += 3 * 60 * 60_000;
    await capture.look();
    expect(world.asked).toHaveLength(2);
    expect(world.sent).toHaveLength(1);
  });

  it('goes on with the others when a conversation was deleted', async () => {
    const { world, capture } = setup({ old: { threadId: 'gone' }, shop: { threadId: 't' } });
    world.deleted = 'gone';
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    await capture.look();
    await capture.look();
    expect(world.sent.map((memory) => memory.project)).toEqual(['shop']);
    expect(world.looked.filter((threadId) => threadId === 'gone')).toHaveLength(1);
  });

  it('keeps what could not be sent and sends it later', async () => {
    const { world, capture } = setup({ shop: { threadId: 't' } });
    world.talk.messages = [user('r1', 'One'), agent('Done')];
    world.online = false;
    await capture.look();
    expect(world.sent).toHaveLength(0);
    world.online = true;
    await capture.look();
    expect(world.sent).toHaveLength(1);
  });

  it('writes the goal people set and what they closed into the page agents read', async () => {
    const { world, capture } = setup({ shop: { threadId: 't' } });
    world.talk.messages = [user('r1', 'The export is not built yet'), agent('Right')];
    world.answer = () => ({
      projects: [
        found({
          open: [
            {
              round: 1,
              text: 'Build the export',
              why: null,
              quote: 'The export is not built yet',
              person: false,
            },
          ],
        }),
      ],
    });
    await capture.look();
    const goal: Goal = {
      text: 'Sell online',
      results: [{ id: 's1', text: 'Pay', state: 'open', proof: null, by: null, at: null }],
      suggested: false,
      by: 'Mo',
      at: 5,
    };
    const direction: Direction = {
      goals: { shop: goal },
      closed: [{ project: 'shop', id: 'o1', by: 'Mo', at: 6 }],
    };
    await capture.directed(direction);
    const page = await readFile(join(root, 'shop', 'MEMORY.md'), 'utf8');
    expect(page).toContain('Sell online (0/1)');
    expect(page).not.toContain('Build the export');
    expect(world.sent.at(-1)!.open[0]).toMatchObject({ state: 'closed', closedBy: 'Mo' });
    const count = world.sent.length;
    await capture.directed(direction);
    expect(world.sent).toHaveLength(count);
  });
});

describe('rules in the project folder', () => {
  let folder: string;
  beforeEach(async () => (folder = await mkdtemp(join(tmpdir(), 'trace-rules-'))));
  afterEach(() => rm(folder, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args])
      .toString()
      .trim();
  const pages = [{ name: 'shop', page: '/m/shop/MEMORY.md' }];

  it('stay out of Git, keep other notes, and change only when something changed', async () => {
    git('init', '-q');
    const path = join(folder, rulesFile);
    await writeFile(path, 'My own note\n');
    expect(await placeRules(folder, pages)).toBe(true);
    expect(await placeRules(folder, pages)).toBe(false);
    expect(await placeRules(folder, [...pages, { name: 'blog', page: '/m/blog.md' }])).toBe(true);
    const text = await readFile(path, 'utf8');
    expect(text.startsWith('My own note\n')).toBe(true);
    expect(text.match(/## Project memory/g)).toHaveLength(1);
    expect(text).toContain('/m/blog.md');
    expect(git('status', '--porcelain')).toBe('');
  });

  it('leave a file alone that the project shares with everybody, and a missing folder', async () => {
    git('init', '-q');
    await writeFile(join(folder, rulesFile), 'Shared');
    git('add', rulesFile);
    expect(await placeRules(folder, pages)).toBe(false);
    expect(await readFile(join(folder, rulesFile), 'utf8')).toBe('Shared');
    expect(await placeRules(join(folder, 'missing'), pages)).toBe(false);
  });
});

describe('videos', () => {
  const ffmpeg = process.env.TRACE_TEST_FFMPEG ?? 'ffmpeg';
  const has = spawnSync(ffmpeg, ['-version']).status === 0;
  it.runIf(has)(
    'go out as they are when they fit, and smaller when they do not',
    async () => {
      const folder = await mkdtemp(join(tmpdir(), 'trace-clip-'));
      const film = join(folder, 'film.mp4');
      const noise = ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=4,noise=alls=60:allf=t'];
      const sound = ['-f', 'lavfi', '-i', 'sine=d=4', '-shortest', '-pix_fmt', 'yuv420p'];
      execFileSync(ffmpeg, ['-v', 'error', ...noise, ...sound, '-crf', '12', film]);
      const { size } = await stat(film);
      const same = await clip(film, join(folder, 'a.mp4'), { ffmpeg, maxBytes: size + 90_000 });
      expect(same).toMatchObject({ width: 640, height: 360 });
      expect(Math.abs((await stat(same!.path)).size - size)).toBeLessThan(20_000);
      const small = await clip(film, join(folder, 'b.mp4'), { ffmpeg, maxBytes: 700_000 });
      expect(small!.seconds).toBeCloseTo(4, 0);
      expect((await stat(small!.path)).size).toBeLessThanOrEqual(700_000);
      expect(await clip(film, join(folder, 'c.mp4'), { ffmpeg, maxBytes: 90_000 })).toBeNull();
      await rm(folder, { recursive: true });
    },
    60_000,
  );
});

describe('logo of a project', () => {
  it('comes from the usual places or the settings, and is left out when it is too big', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'trace-icon-'));
    const project = { path: folder, area: 'site' };
    expect(await projectIcon(project, 'missing')).toBeUndefined();
    await mkdir(join(folder, 'site/public'), { recursive: true });
    await writeFile(join(folder, 'site/public/favicon.svg'), '<svg/>');
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`;
    expect(await projectIcon(project, 'missing')).toBe(svg);
    const own = join(folder, 'own.svg');
    await writeFile(own, 'x'.repeat(30_000));
    expect(await projectIcon({ ...project, icon: own }, 'missing')).toBeUndefined();
    await rm(folder, { recursive: true });
  });
});

describe('agents and the memory', () => {
  const task = {
    id: 1,
    kind: 'request' as const,
    project: 'shop',
    threadId: null,
    title: 'Shop',
    text: 'Why blue?',
    author: 'Sara',
    lang: 'en' as const,
    files: [],
    attempt: 0,
  };
  it('are told where it is, and to speak up when a request goes against a decision', () => {
    const options = { first: true, interrupted: false };
    expect(requestPrompt(task, [], { ...options, memory: '/m/shop/MEMORY.md' })).toMatch(
      /\/m\/shop\/MEMORY\.md[\s\S]*goes against a decision/,
    );
    expect(requestPrompt(task, [], options)).not.toContain('memory');
  });

  it('are told to stay inside a private project', () => {
    const options = { first: true, interrupted: false };
    expect(requestPrompt(task, [], { ...options, closed: true })).toMatch(
      /Do not open, search or quote other T3 threads/,
    );
    expect(requestPrompt(task, [], options)).not.toContain('kept apart');
  });

  it('General finds the page of every topic', () => {
    const topic = {
      topicId: 4,
      title: 'Shop',
      project: 'shop',
      running: null,
      queued: 0,
      waiting: null,
      recent: [],
    };
    const prompt = deskPrompt({ ...task, board: [topic] }, [], {
      places: { shop: { path: '/p', memory: '/m/shop/MEMORY.md' } },
      now: 0,
    });
    expect(prompt).toContain('memory /m/shop/MEMORY.md');
  });
});
