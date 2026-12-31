import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';

const projectSchema = z.object({
  /** Stays on this machine; the relay only ever learns the project's short name. */
  path: z.string().min(1),
  provider: z.string().min(1),
  model: z.string().min(1),
  options: z.record(z.string(), z.string()).default({}),
  /** Each topic gets its own worktree from this ref. Null runs in the project folder itself. */
  worktreeBase: z.string().min(1).nullable().default('origin/main'),
  /** Extra path patterns (regular expressions) that always need a confirmation. */
  riskyPaths: z.array(z.string()).default([]),
  /**
   * An existing conversation that gets every task, instead of a new one per topic. Set by hand:
   * the team then talks to a conversation that also holds the owner's own earlier messages.
   */
  threadId: z.string().min(1).optional(),
  /** What part of that conversation this is, in a few words for the agent. */
  scope: z.string().max(300).optional(),
  /**
   * The repositories the work really happens in, when that is not the project's own folder. They
   * are what the risk check looks at. Only together with `threadId`.
   */
  folders: z.array(z.string().min(1)).max(10).optional(),
  /** The part of those repositories that is this project, when several projects share one. */
  area: z.string().max(200).optional(),
  /** The product's logo. Without it the usual places in its folders are tried. */
  icon: z.string().min(1).optional(),
  /**
   * This is General: it answers questions about every other project and passes work on to their
   * topics. Its folder is only a place to sit in; the guard keeps it from changing anything.
   */
  desk: z.boolean().optional(),
  /**
   * Belongs to other people than the rest: its conversation is never read into the memory, General
   * cannot look at it, and its agent is told to stay inside its own conversation and project.
   */
  private: z.boolean().optional(),
});
export type ProjectConfig = z.infer<typeof projectSchema>;

export const configSchema = z.object({
  relayUrl: z.url(),
  token: z.string().min(32),
  name: z.string().min(1).max(80),
  /** Folders whose Git projects can be switched on from the panel. */
  roots: z.array(z.string()).default([]),
  /** The agent new projects start with. */
  defaults: z
    .object({
      provider: z.string().min(1),
      model: z.string().min(1),
      options: z.record(z.string(), z.string()).default({}),
    })
    .default({ provider: 'claudeAgent', model: 'claude-opus-5-6', options: { effort: 'high' } }),
  /** For looking at videos and GIFs. Without it the agent is told that it cannot see them. */
  ffmpeg: z.string().min(1).default('ffmpeg'),
  /**
   * The memory of the projects: the connected conversations are read once they are quiet, and
   * what a manager has to know is kept in `folder` and shown in the panel. Off without it.
   */
  memory: z
    .object({
      folder: z.string().min(1),
      model: z.string().min(1).default('claude-sonnet-5-6'),
      quietMinutes: z.number().min(0).max(240).default(5),
    })
    .optional(),
  maxParallel: z.number().int().min(1).max(10).default(3),
  projects: z.record(z.string().regex(/^[\w.-]{1,80}$/), projectSchema),
});
export type RunnerConfig = z.infer<typeof configSchema>;

export const configPath = () =>
  process.env.TRACE_RUNNER_CONFIG ?? join(homedir(), '.config/trace-runner/config.json');
export const statePath = () =>
  process.env.TRACE_RUNNER_STATE ?? join(homedir(), '.local/state/trace-runner');

export async function loadConfig() {
  return configSchema.parse(JSON.parse(await readFile(configPath(), 'utf8')));
}

/** Written next to the target and renamed, so a crash never leaves half a file. */
export async function writePrivate(path: string, content: string) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, content, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, path);
}
