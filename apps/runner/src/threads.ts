import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { writePrivate } from './config.js';

const threadSchema = z.object({
  project: z.string(),
  folder: z.string(),
  /** The latest task of this conversation. */
  taskId: z.number(),
  /** Everything up to here is already released. */
  shippedHead: z.string().optional(),
  at: z.number(),
});
export type ThreadRecord = z.infer<typeof threadSchema>;

const keepMs = 30 * 24 * 60 * 60_000;

/** Conversations outlive single tasks; this is what lets us compare them with each other. */
export class Threads {
  private records = new Map<string, ThreadRecord>();
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly path: string) {}

  async load() {
    try {
      const data = z
        .record(z.string(), threadSchema)
        .parse(JSON.parse(await readFile(this.path, 'utf8')));
      this.records = new Map(Object.entries(data));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  get(threadId: string) {
    return this.records.get(threadId);
  }

  /** Every known conversation with its project. */
  all() {
    return [...this.records].map(([threadId, { project }]) => ({ threadId, project }));
  }

  others(threadId: string, project: string) {
    return [...this.records].flatMap(([id, record]) =>
      id !== threadId && record.project === project ? [record] : [],
    );
  }

  set(threadId: string, change: Partial<ThreadRecord> & Omit<ThreadRecord, 'at' | 'shippedHead'>) {
    const now = Date.now();
    this.records.set(threadId, { ...this.records.get(threadId), ...change, at: now });
    for (const [id, record] of this.records) if (record.at < now - keepMs) this.records.delete(id);
    const run = this.writing.then(() =>
      writePrivate(this.path, JSON.stringify(Object.fromEntries(this.records))),
    );
    this.writing = run.catch(() => undefined);
    return run;
  }
}
