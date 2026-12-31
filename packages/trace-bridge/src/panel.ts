import { z } from 'zod';
import type { Facts, Lang, Outcome, TaskKind } from './index.js';
import type { Goal, Health, Note, ProjectMemory } from './memory.js';

/** Stands in for a project name when every topic of a group has a project of its own. */
export const eachTopic = '*';

/** What the web panel reads from the relay, and what it may ask the relay to do. */
export type TaskState =
  | 'collecting'
  | 'queued'
  | 'sent'
  | 'running'
  | 'confirm'
  | 'done'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type PanelTask = {
  id: number;
  kind: TaskKind;
  author: string;
  text: string;
  lang: Lang;
  state: TaskState;
  /** Set once the agent answered. */
  outcome: Outcome['status'] | null;
  message: string | null;
  links: string[];
  reasons: string[];
  shipped: boolean;
  facts: Facts | null;
  karchin: string | null;
  confirmedBy: string | null;
  attempts: number;
  lastError: string | null;
  files: Array<{ name: string; image: boolean }>;
  /** Captions of the pictures of the result, which may be empty. */
  images: string[];
  /** Videos of the result. The bot may only hand out small ones again; the rest play in Telegram. */
  videos: Array<{ caption: string; seconds: number; playable: boolean }>;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
};

export type PanelTopic = {
  chatId: number;
  topicId: number;
  title: string;
  group: string;
  project: string;
  link: string | null;
  tasks: PanelTask[];
};

export type PanelOverlap = {
  at: number;
  project: string;
  files: string[];
  total: number;
  topics: Array<{ chatId: number; topicId: number; title: string }>;
};

export type PanelGroup = {
  chatId: number;
  title: string;
  project: string;
  pairedAt: number;
  reportOn: boolean;
  /** Minutes after midnight in `timeZone`. */
  reportAt: number;
  /** General (0) and the known topics with their projects, only when `project` is `eachTopic`. */
  topics: Array<{ topicId: number; title: string; project: string | null }>;
};

export type PanelRunner = {
  online: boolean;
  name: string | null;
  seenAt: number | null;
  projects: string[];
  candidates: string[];
};

/** A project the way somebody who steers it looks at it. */
export type PanelProject = {
  project: string;
  /** The name people know it by: its topic, or else its short name. */
  title: string;
  about: string | null;
  health: Health | null;
  goal: Goal | null;
  updatedAt: number;
  lastWorkAt: number | null;
  /** Finished work of the last seven days. */
  week: number;
  open: number;
  risks: number;
  decisions: number;
  /** Unfinished work that cannot go on without a person. */
  waits: Note[];
};

export type PanelProjectPage = PanelProject & {
  memory: ProjectMemory;
  topics: Array<{ chatId: number; topicId: number; title: string; link: string | null }>;
};

/** Everything that happened, over all projects, for charts, reports and search. */
export type PanelHistory = {
  work: Array<
    { project: string } & Pick<
      ProjectMemory['work'][number],
      'id' | 'at' | 'title' | 'result' | 'status' | 'live' | 'telegram' | 'commits'
    >
  >;
  notes: Array<
    { project: string; kind: 'decision' | 'risk' | 'open' } & Pick<
      Note,
      'id' | 'at' | 'text' | 'why' | 'state' | 'person' | 'closedAt'
    >
  >;
  /** Logos by project, as data addresses. */
  icons: Record<string, string>;
};

export type PanelState = {
  now: number;
  timeZone: string;
  runner: PanelRunner;
  groups: PanelGroup[];
  topics: PanelTopic[];
  overlaps: PanelOverlap[];
  projects: PanelProject[];
};

const chat = z.number().int();
const topic = z.number().int().min(0);
const by = z.string().min(1).max(100);
const taskId = z.number().int().positive();

export const panelActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('confirm'), taskId, by }),
  z.object({ type: z.literal('decline'), taskId, by }),
  z.object({ type: z.literal('cancel'), taskId }),
  z.object({ type: z.literal('retry'), taskId }),
  /** Ends the running work of the agent, but never a release. */
  z.object({ type: z.literal('stop'), taskId, by }),
  z.object({
    type: z.literal('send'),
    chatId: chat,
    /** Null opens a new topic. */
    topicId: topic.nullable(),
    text: z.string().trim().min(1).max(8_000),
    by,
    /** Only the answer appears in the topic, not the request. */
    quiet: z.boolean().optional(),
  }),
  z.object({ type: z.literal('pair'), project: z.string().regex(/^(?:\*|[\w.-]{1,80})$/) }),
  /** Gives a topic its project, in a group where every topic has its own. */
  z.object({
    type: z.literal('link'),
    chatId: chat,
    topicId: topic,
    title: z.string().trim().min(1).max(128).optional(),
    project: z
      .string()
      .regex(/^[\w.-]{1,80}$/)
      .nullable(),
  }),
  z.object({ type: z.literal('unpair'), chatId: chat }),
  z.object({
    type: z.literal('report'),
    chatId: chat,
    on: z.boolean(),
    at: z.number().int().min(0).max(1439),
  }),
  z.object({ type: z.literal('enable_project'), name: z.string().regex(/^[\w.-]{1,80}$/) }),
  /** Sets, accepts or changes what a project is heading for. */
  z.object({
    type: z.literal('goal'),
    project: z.string().regex(/^[\w.-]{1,80}$/),
    text: z.string().trim().min(1).max(240),
    results: z
      .array(
        z.object({
          /** Null for a new one. */
          id: z
            .string()
            .regex(/^[\w-]{1,40}$/)
            .nullable(),
          text: z.string().trim().min(1).max(240),
        }),
      )
      .min(1)
      .max(12),
    by,
  }),
  /** A person looked: the result is reached, or it is not. */
  z.object({
    type: z.literal('goal_result'),
    project: z.string().regex(/^[\w.-]{1,80}$/),
    result: z.string().regex(/^[\w-]{1,40}$/),
    reached: z.boolean(),
    by,
  }),
  /** This decision, risk or unfinished work is no longer true. */
  z.object({
    type: z.literal('close_note'),
    project: z.string().regex(/^[\w.-]{1,80}$/),
    note: z.string().regex(/^[a-z]\d{1,6}$/),
    by,
  }),
]);
export type PanelAction = z.infer<typeof panelActionSchema>;
export type PanelActionResult = { ok: true; code?: string } | { ok: false; error: string };
