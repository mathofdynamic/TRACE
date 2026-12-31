import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Direction, Goal, Note, ProjectMemory } from '@trace/bridge';
import { z } from 'zod';
import { ThreadGone } from './agent.js';
import { writePrivate, type ProjectConfig, type RunnerConfig } from './config.js';
import { remember, type MemoryStore, type RoundFacts } from './memory.js';
import type { Findings, Subject } from './reader.js';
import { roundText, toRounds, type Round, type ThreadMessage } from './rounds.js';

const run = promisify(execFile);

export type Talk = {
  busy: boolean;
  updatedAt: number;
  latestRunId: string | null;
  messages: ThreadMessage[];
};

const placeSchema = z.object({
  /** The last round that was read, and how many of its answers. */
  runId: z.string(),
  replies: z.number().int(),
  at: z.number(),
  /** Tells an unchanged conversation without reading it again. */
  updatedAt: z.number(),
});
const stateSchema = z.object({
  places: z.record(z.string(), placeSchema),
  direction: z.object({ goals: z.any(), closed: z.any() }).nullable(),
  /** Memories the relay has not confirmed yet. */
  unsent: z.array(z.string()),
});
type State = z.infer<typeof stateSchema>;

export type CaptureDeps = {
  config: Pick<RunnerConfig, 'projects' | 'memory'>;
  store: MemoryStore;
  statePath: string;
  talk: (threadId: string, messages: number) => Promise<Talk>;
  read: (subjects: Subject[], rounds: string[]) => Promise<Findings>;
  /** Gives a project's memory to the relay. It throws when that may work later. */
  send: (memory: ProjectMemory) => Promise<void>;
  /** Conversations that topics started by themselves, for projects without a connected one. */
  started?: () => Array<{ threadId: string; project: string }>;
  times?: (threadId: string) => Promise<Map<string, { from: number; to: number }>>;
  commits?: typeof commitsBetween;
  now?: () => number;
  log?: (line: string) => void;
};

const batchChars = 90_000;

/** When rounds began and ended. T3 does not say so itself; without its database "now" has to do. */
export async function roundTimes(threadId: string) {
  const times = new Map<string, { from: number; to: number }>();
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const path = join(process.env.T3CODE_HOME ?? join(homedir(), '.t3'), 'userdata/statev2.sqlite');
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      for (const row of db
        .prepare(
          'SELECT run_id, requested_at, completed_at FROM orchestration_v2_projection_runs WHERE thread_id = ?',
        )
        .all(threadId) as Array<Record<string, string | null>>) {
        const from = Date.parse(row.requested_at ?? '');
        const to = Date.parse(row.completed_at ?? '');
        if (row.run_id && from) times.set(row.run_id, { from, to: to || from });
      }
    } finally {
      db.close();
    }
  } catch {
    // Another version of the app may keep them differently.
  }
  return times;
}

/** Commits made in these folders in that time, on any branch. */
export async function commitsBetween(
  folders: string[],
  area: string | undefined,
  from: number,
  to: number,
) {
  const found: string[] = [];
  for (const folder of folders) {
    const args = ['-C', folder, 'log', '--branches', '--remotes', '--no-merges', '--format=%H'];
    args.push(`--since=${new Date(from).toISOString()}`, `--until=${new Date(to).toISOString()}`);
    if (area) args.push('--', area);
    const { stdout } = await run('git', args, { timeout: 60_000, maxBuffer: 8 << 20 }).catch(
      () => ({ stdout: '' }),
    );
    found.push(...stdout.split('\n').filter(Boolean));
  }
  return found;
}

/** Reads the connected conversations whenever they are quiet, and keeps the projects' memory. */
export class Capture {
  private state: State = { places: {}, direction: null, unsent: [] };
  private busy = false;
  private pauseUntil = 0;
  /** Deleted conversations. Asking for them again would only fail again. */
  private readonly gone = new Set<string>();
  private failures = 0;
  private changing: Promise<void> = Promise.resolve();

  constructor(private readonly deps: CaptureDeps) {}

  private now = () => (this.deps.now ?? Date.now)();
  private save = () => writePrivate(this.deps.statePath, JSON.stringify(this.state));

  async load() {
    try {
      this.state = stateSchema.parse(JSON.parse(await readFile(this.deps.statePath, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private get direction(): Direction {
    return (this.state.direction as Direction | null) ?? { goals: {}, closed: [] };
  }

  goal = (project: string): Goal | null => this.direction.goals[project] ?? null;

  /** Writes happen one after another, so a click in the panel never undoes what was just read. */
  private change(work: () => Promise<void>) {
    const next = this.changing.then(work);
    this.changing = next.catch(() => undefined);
    return next;
  }

  /** People set goals and closed entries in the panel. */
  directed(direction: Direction) {
    return this.change(async () => {
      this.state.direction = direction;
      for (const [name, project] of Object.entries(this.deps.config.projects)) {
        if (project.desk || project.private) continue;
        const memory = await this.deps.store.load(name);
        if (!memory.updatedAt) continue;
        const ended = direction.closed.filter((entry) => entry.project === name);
        let touched = false;
        for (const { id, by, at } of ended)
          for (const note of [...memory.decisions, ...memory.risks, ...memory.open])
            if (note.id === id && note.state === 'active') {
              Object.assign(note, {
                state: id.startsWith('d') ? 'replaced' : 'closed',
                closedAt: at,
                closedBy: by,
              } satisfies Partial<Note>);
              touched = true;
            }
        await this.deps.store.save(memory, this.goal(name));
        if (touched) this.unsent(name);
      }
      await this.save();
    }).then(() => this.flush());
  }

  /** Everything again, for a relay that may have lost it. */
  async resend() {
    for (const [name, project] of Object.entries(this.deps.config.projects))
      if (!project.desk && !project.private && (await this.deps.store.load(name)).updatedAt)
        this.unsent(name);
    await this.flush();
  }

  private unsent(name: string) {
    if (!this.state.unsent.includes(name)) this.state.unsent.push(name);
  }

  private async flush() {
    for (const name of [...this.state.unsent]) {
      try {
        await this.deps.send(await this.deps.store.load(name));
        this.state.unsent = this.state.unsent.filter((other) => other !== name);
      } catch (error) {
        this.deps.log?.(`memory ${name}: not sent: ${error instanceof Error ? error.message : ''}`);
        break; // The next look tries again.
      }
    }
    await this.save();
  }

  /** Connected conversations with the projects that share them. */
  private conversations() {
    const found = new Map<string, Array<[string, ProjectConfig]>>();
    for (const entry of Object.entries(this.deps.config.projects)) {
      const { threadId, desk, private: closed } = entry[1];
      if (threadId && !desk && !closed)
        found.set(threadId, [...(found.get(threadId) ?? []), entry]);
    }
    for (const { threadId, project } of this.deps.started?.() ?? []) {
      const config = this.deps.config.projects[project];
      if (config && !config.desk && !config.private && !config.threadId)
        found.set(threadId, [[project, config]]);
    }
    return found;
  }

  /** One look at everything. Called again and again; does nothing while an earlier one runs. */
  async look() {
    if (this.busy || this.now() < this.pauseUntil) return;
    this.busy = true;
    try {
      for (const [threadId, projects] of this.conversations()) {
        if (this.gone.has(threadId)) continue;
        try {
          while (await this.step(threadId, projects)) this.failures = 0;
        } catch (error) {
          if (error instanceof ThreadGone) {
            this.gone.add(threadId);
            continue;
          }
          // Most often a usage limit: all conversations would run into it.
          this.failures += 1;
          this.pauseUntil = this.now() + Math.min(5 * 2 ** this.failures, 120) * 60_000;
          this.deps.log?.(
            `memory ${projects[0]![0]}: ${error instanceof Error ? error.message : ''}`,
          );
          break;
        }
      }
      if (this.state.unsent.length) await this.flush();
    } finally {
      this.busy = false;
    }
  }

  /** Reads the next part of one conversation. True when there may be more. */
  async step(threadId: string, projects: Array<[string, ProjectConfig]>) {
    const { config, talk, read, store } = this.deps;
    const quietMs = (config.memory?.quietMinutes ?? 5) * 60_000;
    const place = this.state.places[threadId];
    const glance = await talk(threadId, 1);
    if (place && glance.updatedAt === place.updatedAt) return false;
    if (glance.busy || glance.updatedAt > this.now() - quietMs) return false;
    const whole = await talk(threadId, 100_000);
    if (whole.busy) return false;
    const rounds = toRounds(whole.messages);
    const fresh = unread(rounds, place);
    const times = await (this.deps.times ?? roundTimes)(threadId);
    const facts = new Map<number, RoundFacts>();
    const texts: string[] = [];
    let size = 0;
    let last: Round | undefined;
    for (const [i, round] of fresh.entries()) {
      const span = times.get(round.runId);
      // The end of a round that went on after it was read has no time of its own.
      const later = i === 0 && round.runId === place?.runId;
      const at = later ? whole.updatedAt : (span?.to ?? whole.updatedAt);
      const words = roundText(round, i + 1, new Date(at).toISOString().slice(0, 10));
      if (texts.length && size + words.length > batchChars) break;
      size += words.length;
      texts.push(words);
      facts.set(i + 1, { at, text: words, telegram: Boolean(round.author), commits: [] });
      last = round;
    }
    const more = texts.length < fresh.length;
    if (last) {
      const subjects = await Promise.all(
        projects.map(async ([name, { scope }]) => ({
          name,
          scope,
          memory: await store.load(name),
          goal: this.goal(name),
        })),
      );
      const found = await read(subjects, texts);
      await this.change(async () => {
        for (const [name, project] of projects) {
          const mine = found.projects.find((entry) => entry.project === name);
          if (!mine) continue;
          const own = new Map<number, RoundFacts>();
          for (const [number, fact] of facts) {
            const span = times.get(fresh[number - 1]!.runId);
            const commits = span
              ? await (this.deps.commits ?? commitsBetween)(
                  project.folders ?? [project.path],
                  project.area,
                  span.from,
                  // A little longer: the last commit is often pushed as the answer is written.
                  span.to + 60_000,
                )
              : [];
            own.set(number, { ...fact, commits });
          }
          const memory = remember(await store.load(name), mine, own, this.now());
          await store.save(memory, this.goal(name));
          this.unsent(name);
        }
      });
      this.deps.log?.(`memory ${projects.map(([name]) => name).join('+')}: ${texts.length} rounds`);
    }
    const end = last ?? rounds.at(-1);
    this.state.places[threadId] = {
      runId: end?.runId ?? '',
      replies: end ? rounds.find((round) => round.runId === end.runId)!.replies.length : 0,
      at: this.now(),
      updatedAt: more ? 0 : whole.updatedAt,
    };
    await this.save();
    if (last) await this.flush();
    return more;
  }
}

/** Rounds after the last one read, and what was added to that one since. */
export function unread(rounds: Round[], place?: { runId: string; replies: number }) {
  if (!place) return rounds;
  const at = rounds.findIndex((round) => round.runId === place.runId);
  // The place is gone, for example after the conversation was rolled back: take the end only.
  if (at < 0) return rounds.slice(-1);
  const added = rounds[at]!.replies.slice(place.replies);
  return [
    ...(added.some((reply) => reply.trim()) ? [{ ...rounds[at]!, replies: added }] : []),
    ...rounds.slice(at + 1),
  ];
}
