import { z } from 'zod';

/**
 * What TRACE remembers of a project: why things were done, what was decided and what is still
 * open. Read from the project's own conversations, kept on the owner's machine, and shown to the
 * people who steer the project. It describes work, never the people who did it.
 */
export const memoryVersion = 1;

const id = z.string().regex(/^[a-z]\d{1,6}$/);
const time = z.number().int().min(0);

/** The exact words an entry rests on. `found` is checked by the program, not claimed by the AI. */
const proofSchema = z.object({ quote: z.string().max(400), found: z.boolean() });

export const workSchema = z.object({
  id,
  at: time,
  title: z.string().max(160),
  request: z.string().max(600),
  why: z.string().max(600).nullable(),
  result: z.string().max(900),
  status: z.enum(['done', 'partly', 'failed', 'answered']),
  /** The conversation says it runs for real users, not only on a branch or a laptop. */
  live: z.boolean(),
  /** How the result was checked, in a few words. Null when nothing says so. */
  checked: z.string().max(400).nullable(),
  telegram: z.boolean(),
  /** Commits made in the project's folders while this was worked on. */
  commits: z.number().int().min(0).nullable(),
});
export type Work = z.infer<typeof workSchema>;

export const noteSchema = z.object({
  id,
  at: time,
  text: z.string().max(400),
  why: z.string().max(600).nullable(),
  proof: proofSchema.nullable(),
  /** `replaced` is for decisions, `closed` for risks and unfinished work. */
  state: z.enum(['active', 'closed', 'replaced']),
  closedAt: time.nullable(),
  /** What ended it: the words of the conversation, or the name of who closed it in the panel. */
  closedBy: z.string().max(400).nullable(),
  /** Only for unfinished work: it cannot go on without a person. */
  person: z.boolean(),
});
export type Note = z.infer<typeof noteSchema>;

export const healthSchema = z.object({
  state: z.enum(['on_track', 'at_risk', 'stuck']),
  why: z.string().max(400),
  at: time,
});
export type Health = z.infer<typeof healthSchema>;

export const goalResultSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  text: z.string().trim().min(1).max(240),
  /** `ready`: the conversations say it is reached, and a person has to look. Only `done` counts. */
  state: z.enum(['open', 'ready', 'done']),
  proof: z.string().max(400).nullable(),
  by: z.string().max(100).nullable(),
  at: time.nullable(),
});
export type GoalResult = z.infer<typeof goalResultSchema>;

export const goalSchema = z.object({
  text: z.string().trim().min(1).max(240),
  results: z.array(goalResultSchema).max(12),
  /** Proposed from the conversations; it counts for nothing until a person accepts it. */
  suggested: z.boolean(),
  by: z.string().max(100).nullable(),
  at: time,
});
export type Goal = z.infer<typeof goalSchema>;

export const memorySchema = z.object({
  version: z.literal(memoryVersion),
  project: z.string().regex(/^[\w.-]{1,80}$/),
  updatedAt: time,
  about: z.string().max(400).nullable(),
  /** The product's own logo, small enough to travel with its memory. */
  icon: z
    .string()
    .regex(/^data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]+$/)
    .max(60_000)
    .optional(),
  health: healthSchema.nullable(),
  work: z.array(workSchema).max(400),
  decisions: z.array(noteSchema).max(300),
  risks: z.array(noteSchema).max(300),
  open: z.array(noteSchema).max(300),
  suggestion: goalSchema.nullable(),
  /** Results of the accepted goal that the conversations say are reached. */
  reached: z.array(z.object({ id: z.string().max(40), proof: z.string().max(400), at: time })),
});
export type ProjectMemory = z.infer<typeof memorySchema>;

/** What people decided in the panel, sent to the machine that keeps the memory. */
export const directionSchema = z.object({
  goals: z.record(z.string(), goalSchema),
  closed: z.array(z.object({ project: z.string().max(80), id, by: z.string().max(100), at: time })),
});
export type Direction = z.infer<typeof directionSchema>;

export const active = (notes: Note[]) => notes.filter((note) => note.state === 'active');

export function goalProgress(goal: Goal | null) {
  if (!goal || goal.suggested || !goal.results.length) return null;
  const done = goal.results.filter((result) => result.state === 'done').length;
  return { done, total: goal.results.length };
}
