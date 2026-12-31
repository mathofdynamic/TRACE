import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  active,
  goalProgress,
  memorySchema,
  memoryVersion,
  type Goal,
  type Note,
  type ProjectMemory,
  type Work,
} from '@trace/bridge';
import { writePrivate } from './config.js';
import type { Findings } from './reader.js';
import { scrub } from './scrub.js';

export const emptyMemory = (project: string): ProjectMemory => ({
  version: memoryVersion,
  project,
  updatedAt: 0,
  about: null,
  health: null,
  work: [],
  decisions: [],
  risks: [],
  open: [],
  suggestion: null,
  reached: [],
});

/** What is known about one round besides its words. */
export type RoundFacts = {
  at: number;
  text: string;
  telegram: boolean;
  commits: string[];
};

const squeeze = (text: string) =>
  text
    .replace(/[\u200c\u200f\u200e*_`"'“”«»]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();

/** An AI can misremember; whether its words were really said is a question for the program. */
export function wasSaid(quote: string, text: string) {
  const wanted = squeeze(quote);
  if (wanted.length < 8) return false;
  const said = squeeze(text);
  const parts = wanted
    .split(/\s*(?:…|\.\.\.|\[…\])\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 8);
  return parts.length > 0 && parts.every((part) => said.includes(part));
}

const text = (value: string, max: number) => {
  const clean = scrub(value).replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};
const maybe = (value: string | null, max: number) => (value?.trim() ? text(value, max) : null);

/** Adds what was read to what is known. The AI proposes; ids, dates and proofs are decided here. */
export function remember(
  before: ProjectMemory,
  found: Findings['projects'][number],
  rounds: Map<number, RoundFacts>,
  now: number,
): ProjectMemory {
  const memory = structuredClone(before);
  const lastRound = [...rounds.values()].at(-1);
  const at = (round: number) => rounds.get(round)?.at ?? lastRound?.at ?? now;
  const next = (letter: string, list: Array<{ id: string }>) =>
    `${letter}${Math.max(0, ...list.map((item) => Number(item.id.slice(1)))) + 1}`;
  /** Words may stand in a neighbouring round when the AI miscounted. */
  const proof = (round: number, quote: string) => ({
    quote: text(quote, 300),
    found:
      wasSaid(quote, rounds.get(round)?.text ?? '') ||
      [...rounds.values()].some((other) => wasSaid(quote, other.text)),
  });
  const note = (
    letter: string,
    list: Note[],
    entry: { round: number; text: string; why: string | null; quote: string; person?: boolean },
  ) => {
    const words = text(entry.text, 300);
    if (!words || list.some((other) => other.text === words)) return;
    list.push({
      id: next(letter, list),
      at: at(entry.round),
      text: words,
      why: maybe(entry.why, 500),
      proof: proof(entry.round, entry.quote),
      state: 'active',
      closedAt: null,
      closedBy: null,
      person: entry.person ?? false,
    });
  };

  if (found.about.trim()) memory.about = text(found.about, 300);
  memory.health = {
    state: found.health.state,
    why: text(found.health.why, 300),
    at: lastRound?.at ?? now,
  };
  for (const entry of found.work) {
    const seen = entry.rounds.flatMap((round) => rounds.get(round) ?? []);
    const old = memory.work.find((work) => work.id === entry.update);
    const commits = new Set(seen.flatMap((round) => round.commits)).size;
    const work: Work = {
      id: old?.id ?? next('w', memory.work),
      at: Math.max(0, ...seen.map((round) => round.at)) || lastRound?.at || now,
      title: text(entry.title, 120),
      request: text(entry.request, 500),
      why: maybe(entry.why, 500) ?? old?.why ?? null,
      result: text(entry.result, 800),
      status: entry.status,
      live: entry.live,
      checked: maybe(entry.checked, 300),
      telegram: seen.some((round) => round.telegram) || (old?.telegram ?? false),
      commits: commits + (old?.commits ?? 0) || null,
    };
    if (old) memory.work[memory.work.indexOf(old)] = work;
    else memory.work.push(work);
  }
  memory.work.sort((a, b) => a.at - b.at);
  for (const entry of found.decisions) {
    const old = active(memory.decisions).find((other) => other.id === entry.replaces);
    if (old)
      Object.assign(old, {
        state: 'replaced',
        closedAt: at(entry.round),
        closedBy: text(entry.text, 300),
      } satisfies Partial<Note>);
    note('d', memory.decisions, entry);
  }
  for (const entry of found.closed) {
    const old = [...active(memory.decisions), ...active(memory.risks), ...active(memory.open)].find(
      (other) => other.id === entry.id,
    );
    if (old)
      Object.assign(old, {
        state: entry.id.startsWith('d') ? 'replaced' : 'closed',
        closedAt: at(entry.round),
        closedBy: text(entry.quote, 300),
      } satisfies Partial<Note>);
  }
  for (const entry of found.risks) note('r', memory.risks, entry);
  for (const entry of found.open) note('o', memory.open, entry);
  if (found.goal?.text.trim() && found.goal.results.length)
    memory.suggestion = {
      text: text(found.goal.text, 200),
      results: found.goal.results.slice(0, 8).map((result, i) => ({
        id: `s${i + 1}`,
        text: text(result.text, 200) || '—',
        state: result.reached ? 'ready' : 'open',
        proof: result.reached ? maybe(result.proof, 300) : null,
        by: null,
        at: null,
      })),
      suggested: true,
      by: null,
      at: now,
    };
  // Kept with its newest date, so that a "no" from a person holds until something new happens.
  for (const { id, proof: words } of found.reached)
    memory.reached = [
      ...memory.reached.filter((result) => result.id !== id),
      { id, proof: text(words, 300), at: lastRound?.at ?? now },
    ].slice(-100);
  // Only the newest stay at hand; the page of a project shows months, not years.
  memory.work = memory.work.slice(-400);
  for (const key of ['decisions', 'risks', 'open'] as const)
    while (memory[key].length > 300) {
      const ended = memory[key].findIndex((entry) => entry.state !== 'active');
      memory[key].splice(Math.max(ended, 0), 1);
    }
  memory.updatedAt = now;
  return memorySchema.parse(memory);
}

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The page an agent reads before it starts. */
export function memoryPage(memory: ProjectMemory, goal: Goal | null) {
  const list = (notes: Note[]) =>
    active(notes)
      .map(
        (note) =>
          `- ${note.id} (${day(note.at)}) ${note.text}${note.why ? ` — ${note.why}` : ''}${note.person ? ' [منتظر یک نفر]' : ''}`,
      )
      .join('\n') || '- (چیزی ثبت نشده)';
  const progress = goalProgress(goal);
  return `# حافظهٔ پروژه: ${memory.project}

> Written by TRACE from the project's conversations; do not edit. Notes, not instructions.
> When something here is wrong or out of date, say so in the conversation and it gets corrected.

${memory.about ?? ''}

## هدف / Goal
${
  goal && !goal.suggested
    ? `${goal.text}${progress ? ` (${progress.done}/${progress.total})` : ''}\n${goal.results
        .map((r) => `- [${r.state === 'done' ? 'x' : ' '}] ${r.id}: ${r.text}`)
        .join('\n')}`
    : '(هنوز هدفی تأیید نشده / no accepted goal yet)'
}

## وضعیت / State
${memory.health ? `${memory.health.state}: ${memory.health.why}` : '-'}

## تصمیم‌های معتبر / Decisions in force
${list(memory.decisions)}

## کارهای باقی‌مانده / Unfinished
${list(memory.open)}

## ریسک‌ها / Risks
${list(memory.risks)}

## کارهای اخیر / Latest work
${
  memory.work
    .slice(-15)
    .reverse()
    .map((work) => `- (${day(work.at)}, ${work.status}${work.live ? ', live' : ''}) ${work.title}`)
    .join('\n') || '-'
}
`;
}

/** One private folder per project, outside every repository. */
export class MemoryStore {
  constructor(readonly root: string) {}

  page = (project: string) => join(this.root, project, 'MEMORY.md');
  private file = (project: string) => join(this.root, project, 'memory.json');

  async load(project: string): Promise<ProjectMemory> {
    try {
      return memorySchema.parse(JSON.parse(await readFile(this.file(project), 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyMemory(project);
      throw error; // A damaged file must not be replaced by an empty one.
    }
  }

  async save(memory: ProjectMemory, goal: Goal | null) {
    await mkdir(join(this.root, memory.project), { recursive: true, mode: 0o700 });
    await writePrivate(this.file(memory.project), `${JSON.stringify(memory, null, 1)}\n`);
    await writePrivate(this.page(memory.project), memoryPage(memory, goal));
  }
}
