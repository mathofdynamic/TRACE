import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { configPath, writePrivate, type ProjectConfig, type RunnerConfig } from './config.js';

const run = promisify(execFile);

/** Folder names can contain spaces; the short name used everywhere else cannot. */
export const shortName = (folder: string) =>
  basename(folder)
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+|-+$/g, '')
    .slice(0, 80);

/** Git folders directly inside the configured roots that are not switched on yet. */
export async function findCandidates(config: RunnerConfig) {
  const found = new Map<string, string>();
  const used = new Set(Object.values(config.projects).map((project) => project.path));
  for (const root of config.roots) {
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const path = join(root, entry.name);
      const name = shortName(path);
      if (!entry.isDirectory() || !name || used.has(path) || config.projects[name]) continue;
      if (found.has(name)) continue;
      if (await stat(join(path, '.git')).catch(() => null)) found.set(name, path);
    }
  }
  return found;
}

async function baseOf(path: string) {
  const git = async (...args: string[]) =>
    (await run('git', ['-C', path, ...args], { timeout: 20_000 })).stdout.trim();
  const remote = await git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').catch(() => '');
  if (remote) return remote;
  for (const ref of ['origin/main', 'origin/master'])
    if (await git('rev-parse', '--verify', '--quiet', ref).catch(() => '')) return ref;
  return (await git('branch', '--show-current').catch(() => '')) || null;
}

/** Only folders this machine found by itself can be switched on, never a path from outside. */
export async function enableProject(config: RunnerConfig, name: string) {
  const path = (await findCandidates(config)).get(name);
  if (!path) return false;
  // T3 refuses a folder it does not know. Adding one it already has is an error we can ignore.
  await run(process.env.TRACE_T3_BIN ?? 't3', ['project', 'add', path], { timeout: 60_000 }).catch(
    () => undefined,
  );
  const project: ProjectConfig = {
    path,
    ...config.defaults,
    worktreeBase: await baseOf(path),
    riskyPaths: [],
  };
  config.projects[name] = project;
  await writePrivate(configPath(), `${JSON.stringify(config, null, 2)}\n`);
  return true;
}
