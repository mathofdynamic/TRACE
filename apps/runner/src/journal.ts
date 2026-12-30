import { readFile } from 'node:fs/promises';
import { outcomeSchema } from '@trace/bridge';
import { z } from 'zod';
import { writePrivate } from './config.js';

const snapshotSchema = z.object({
  commit: z.string(),
  untracked: z.record(z.string(), z.string()),
});

const entrySchema = z.object({
  threadId: z.string().optional(),
  link: z.string().optional(),
  /** The run being waited for. */
  runId: z.string().optional(),
  /** Set just before handing a message to the agent, cleared when its run is known. */
  sending: z.boolean().optional(),
  /** The agent has already been told to ship. */
  shipping: z.boolean().optional(),
  /** How a shared folder looked before this task, to tell its changes from older ones. */
  since: snapshotSchema.optional(),
  /** The same for projects that work in several repositories, by folder. */
  sinceEach: z.record(z.string(), snapshotSchema).optional(),
  /** Somebody asked to stop it, and the agent has let go. */
  stopped: z.boolean().optional(),
  /** A previous attempt stopped midway. */
  interrupted: z.boolean().optional(),
  outcome: outcomeSchema.optional(),
});
export type JournalEntry = z.infer<typeof entrySchema>;

/** What this machine knows about open tasks, so a restart continues instead of repeating work. */
export class Journal {
  private entries = new Map<number, JournalEntry>();
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly path: string) {}

  async load() {
    try {
      const data = z
        .record(z.string(), entrySchema)
        .parse(JSON.parse(await readFile(this.path, 'utf8')));
      this.entries = new Map(Object.entries(data).map(([id, entry]) => [Number(id), entry]));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  get(id: number) {
    return this.entries.get(id);
  }

  finished() {
    return [...this.entries].flatMap(([id, entry]) =>
      entry.outcome ? [{ id, outcome: entry.outcome }] : [],
    );
  }

  set(id: number, entry: JournalEntry) {
    this.entries.set(id, entry);
    return this.save();
  }

  delete(id: number) {
    this.entries.delete(id);
    return this.save();
  }

  private save() {
    const run = this.writing.then(() =>
      writePrivate(this.path, JSON.stringify(Object.fromEntries(this.entries))),
    );
    this.writing = run.catch(() => undefined);
    return run;
  }
}
