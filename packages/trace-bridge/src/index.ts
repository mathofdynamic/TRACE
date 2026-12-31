import { z } from 'zod';
import { directionSchema } from './memory.js';

export * from './memory.js';
export * from './panel.js';
export * from './report.js';
export * from './week.js';

/** The contract between the relay (Cloudflare) and the runner (the user's own server). */
export const bridgeProtocolVersion = 1;

export const projectNameSchema = z.string().regex(/^[\w.-]{1,80}$/);

export const taskFileSchema = z.object({
  index: z.number().int().min(0),
  name: z.string().min(1).max(200),
  mime: z.string().max(120).optional(),
  size: z.number().int().min(0).optional(),
  /** Part of the conversation rather than material for the work. */
  kind: z.enum(['sticker', 'gif']).optional(),
  /** Belongs to the older message this one answers. */
  quoted: z.boolean().optional(),
});
export type TaskFile = z.infer<typeof taskFileSchema>;

export const taskKindSchema = z.enum(['request', 'ship', 'decline']);
export type TaskKind = z.infer<typeof taskKindSchema>;

export const langSchema = z.enum(['fa', 'en']);
export type Lang = z.infer<typeof langSchema>;

/** The older message somebody answers with a new one. */
export const quotedSchema = z.object({
  author: z.string().max(200),
  text: z.string().max(4_000),
});
export type Quoted = z.infer<typeof quotedSchema>;

/** What General is told about a topic of its group. */
export const boardTopicSchema = z.object({
  topicId: z.number().int().positive(),
  title: z.string().max(128),
  project: z.string().max(80),
  running: z.string().max(200).nullable(),
  queued: z.number().int().min(0),
  /** The request that waits for somebody to confirm its release. */
  waiting: z.string().max(200).nullable(),
  recent: z
    .array(
      z.object({
        text: z.string().max(200),
        status: z.string().max(20),
        message: z.string().max(400),
        at: z.number().int(),
      }),
    )
    .max(3),
});
export type BoardTopic = z.infer<typeof boardTopicSchema>;

export const bridgeTaskSchema = z.object({
  id: z.number().int().positive(),
  kind: taskKindSchema,
  project: z.string().min(1).max(80),
  /** One Telegram topic is one agent thread. Null means the thread does not exist yet. */
  threadId: z.string().min(1).nullable(),
  title: z.string().min(1).max(128),
  text: z.string().max(20_000),
  author: z.string().max(200),
  lang: langSchema,
  files: z.array(taskFileSchema).max(20),
  reply: quotedSchema.optional(),
  /** Only for a message in General of a group whose topics have their own projects. */
  board: z.array(boardTopicSchema).max(200).optional(),
  attempt: z.number().int().min(0),
});
export type BridgeTask = z.infer<typeof bridgeTaskSchema>;

/** What the work changed. Folder names and counts only: no file contents. */
export const factsSchema = z.object({
  files: z.number().int().min(0),
  additions: z.number().int().min(0),
  deletions: z.number().int().min(0),
  commits: z.number().int().min(0),
  areas: z.array(z.string().max(120)).max(12),
  branch: z.string().max(200).optional(),
});
export type Facts = z.infer<typeof factsSchema>;

export const maxPictures = 6;
export const maxVideos = 3;
/** What Telegram takes from a bot, with a little room for the form around it. */
export const maxVideoBytes = 49 * 1024 * 1024;

export const outcomeSchema = z.object({
  /** `stopped`: somebody asked for it while the agent was working. */
  status: z.enum(['done', 'question', 'confirm', 'failed', 'stopped']),
  message: z.string().max(12_000),
  links: z.array(z.url()).max(10).default([]),
  /** Why a person has to confirm. Only for `confirm`. */
  reasons: z.array(z.string().max(300)).max(20).default([]),
  /** A short name for the whole conversation, for the topic and reports. */
  title: z.string().max(80).optional(),
  /** The release step ran and succeeded. */
  shipped: z.boolean().default(false),
  facts: factsSchema.optional(),
  /** Id of the task in KarChin, when the agent logged one. */
  karchin: z.string().max(80).optional(),
  /** Pictures of the result, uploaded before this message under their place in this list. */
  images: z
    .array(z.object({ caption: z.string().max(200).optional() }))
    .max(maxPictures)
    .optional(),
  /** Work that General passes on to the topics it belongs to. */
  handoffs: z
    .array(z.object({ topicId: z.number().int().positive(), text: z.string().min(1).max(8_000) }))
    .max(5)
    .optional(),
});
export type Outcome = z.infer<typeof outcomeSchema>;

export const relayMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('task'), task: bridgeTaskSchema }),
  /** The relay stored the result, so the runner may forget the task. */
  z.object({ type: z.literal('ack'), taskId: z.number().int().positive() }),
  z.object({ type: z.literal('enable_project'), name: projectNameSchema }),
  z.object({ type: z.literal('stop'), taskId: z.number().int().positive() }),
  /** Everything people decided about the projects, whenever something changed. */
  z.object({ type: z.literal('direction'), direction: directionSchema }),
]);
export type RelayMessage = z.infer<typeof relayMessageSchema>;

export const runnerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocol: z.literal(bridgeProtocolVersion),
    name: z.string().min(1).max(80),
    projects: z.array(z.string().min(1).max(80)).max(200),
    /** Git folders on the server that could be switched on. */
    candidates: z.array(z.string().min(1).max(80)).max(500).default([]),
  }),
  z.object({
    type: z.literal('projects'),
    projects: z.array(z.string().min(1).max(80)).max(200),
    candidates: z.array(z.string().min(1).max(80)).max(500),
  }),
  /** Two unfinished conversations changed the same files. */
  z.object({
    type: z.literal('overlap'),
    taskId: z.number().int().positive(),
    otherTaskId: z.number().int().positive(),
    files: z.array(z.string().max(300)).min(1).max(8),
    total: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('started'),
    taskId: z.number().int().positive(),
    threadId: z.string().min(1).max(300),
    link: z.url().optional(),
  }),
  z.object({
    type: z.literal('result'),
    taskId: z.number().int().positive(),
    outcome: outcomeSchema,
  }),
  /** The task goes on: a release must not break off halfway, or the agent did not let go. */
  z.object({
    type: z.literal('stop_refused'),
    taskId: z.number().int().positive(),
    reason: z.enum(['shipping', 'failed']),
  }),
  /** The agent could not be reached or stopped for a temporary reason; nothing was decided. */
  z.object({
    type: z.literal('retry'),
    taskId: z.number().int().positive(),
    reason: z.string().max(500),
  }),
]);
export type RunnerMessage = z.infer<typeof runnerMessageSchema>;

const minute = 60_000;
export const taskLifetimeMs = 7 * 24 * 60 * minute;

/** Every minute for the first ten failures, then every fifteen minutes. */
export function retryDelayMs(failures: number) {
  return failures <= 10 ? minute : 15 * minute;
}
