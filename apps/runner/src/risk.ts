import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Facts } from '@trace/bridge';

const run = promisify(execFile);

const rules: Array<{ pattern: RegExp; fa: string; en: string }> = [
  {
    pattern: /(^|\/)(migrations?|drizzle[^/]*|prisma)\/|\.sql$|(^|\/)schema\.[cm]?[jt]s$/i,
    fa: 'ساختار دیتابیس تغییر کرده',
    en: 'Changes the database structure',
  },
  {
    pattern:
      /(^|[/._-])(auth|oauth|login|signin|sign-in|session|permissions?|rbac|middleware)([/._-]|$)/i,
    fa: 'بخش ورود یا دسترسی‌ها تغییر کرده',
    en: 'Changes sign-in or permissions',
  },
  {
    pattern: /(^|[/._-])(payments?|billing|checkout|invoices?|wallet|subscriptions?)([/._-]|$)/i,
    fa: 'بخش پرداخت تغییر کرده',
    en: 'Changes payments',
  },
  {
    pattern:
      /(^|\/)(\.github|deploy|infra|ops|terraform|k8s)\/|(^|\/)(wrangler[^/]*|vercel\.(json|ts)|dockerfile[^/]*|docker-compose[^/]*|nginx[^/]*)$|\.service$/i,
    fa: 'تنظیمات انتشار یا سرور تغییر کرده',
    en: 'Changes deployment or server setup',
  },
  {
    pattern: /(^|\/)\.env|(^|[/._-])(secrets?|credentials?)([/._-]|$)|\.(pem|key)$/i,
    fa: 'فایل‌های محرمانه تغییر کرده',
    en: 'Touches secret files',
  },
];

export type Change = { status: string; path: string };
export type Work = { changes: Change[]; facts: Facts; head: string };

/** Checks what really changed, so the decision does not rest on the agent's own word. */
export function riskReasons(changes: Change[], lang: 'fa' | 'en', extra: string[] = []) {
  const reasons = rules
    .filter((rule) => changes.some((change) => rule.pattern.test(change.path)))
    .map((rule) => rule[lang]);
  if (extra.some((source) => changes.some((change) => new RegExp(source, 'i').test(change.path))))
    reasons.push(
      lang === 'fa'
        ? 'بخشی که در تنظیمات پروژه حساس است تغییر کرده'
        : 'Changes a path marked as sensitive',
    );
  const deleted = changes.filter((change) => change.status.startsWith('D')).length;
  if (deleted >= 10)
    reasons.push(lang === 'fa' ? `${deleted} فایل حذف شده` : `Deletes ${deleted} files`);
  if (changes.length > 60)
    reasons.push(
      lang === 'fa'
        ? `تغییر بزرگ است (${changes.length} فایل)`
        : `Large change (${changes.length} files)`,
    );
  return reasons;
}

const generated = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?)$/;

/** Files both conversations changed; lockfiles collide all the time and say nothing. */
export function sharedFiles(mine: Change[], theirs: Change[]) {
  const other = new Set(theirs.map((change) => change.path));
  return mine
    .map((change) => change.path)
    .filter((path) => other.has(path) && !generated.test(path))
    .sort();
}

export function areasOf(changes: Change[]) {
  const counts = new Map<string, number>();
  for (const { path } of changes) {
    const parts = path.split('/');
    const area =
      parts.length > 2 ? parts.slice(0, 2).join('/') : parts.length > 1 ? parts[0]! : '/';
    counts.set(area, (counts.get(area) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([area]) => area.slice(0, 120));
}

export type Snapshot = { commit: string; untracked: Record<string, string> };

const git =
  (folder: string) =>
  async (...args: string[]) =>
    (await run('git', ['-C', folder, ...args], { maxBuffer: 16 * 1024 * 1024 })).stdout;

async function untrackedIn(folder: string) {
  const found: Record<string, string> = {};
  const list = await git(folder)('ls-files', '--others', '--exclude-standard', '-z');
  for (const path of list.split('\0'))
    if (path) {
      const file = await stat(join(folder, path)).catch(() => null);
      found[path] = file ? `${file.size}:${file.mtimeMs}` : '';
    }
  return found;
}

/** How a folder looks now, unfinished edits included. Changes nothing in it. */
export async function snapshot(folder: string): Promise<Snapshot | undefined> {
  try {
    const name = ['-c', 'user.name=TRACE', '-c', 'user.email=trace@localhost'];
    // `stash create` only writes the state as a loose commit; the folder and the stash list stay.
    const edits = (await git(folder)(...name, 'stash', 'create')).trim();
    const commit = edits || (await git(folder)('rev-parse', 'HEAD')).trim();
    return { commit, untracked: await untrackedIn(folder) };
  } catch {
    return undefined;
  }
}

/**
 * Everything this conversation changed and has not released yet.
 * Null when it cannot be read, which has to count as risky.
 */
export async function readWork(
  folder: string,
  base: string,
  options: { shippedHead?: string; fetch?: boolean; since?: Snapshot } = {},
): Promise<Work | null> {
  try {
    const call = git(folder);
    if (options.fetch && !options.since)
      await call('fetch', '--quiet', 'origin').catch(() => undefined);
    const head = (await call('rev-parse', 'HEAD')).trim();
    let from = options.since?.commit ?? (await call('merge-base', 'HEAD', base)).trim();
    // After a squash merge the old commits stay outside the base although they are released.
    if (options.shippedHead && !options.since)
      from = await call('merge-base', '--is-ancestor', options.shippedHead, 'HEAD')
        .then(() => call('merge-base', '--is-ancestor', from, options.shippedHead!))
        .then(() => options.shippedHead!)
        .catch(() => from);
    // Against the working tree, so uncommitted edits count too.
    const tracked = (await call('diff', '--name-status', '--no-renames', '-z', from)).split('\0');
    const changes: Change[] = [];
    for (let i = 0; i + 1 < tracked.length; i += 2)
      changes.push({ status: tracked[i]!, path: tracked[i + 1]! });
    for (const [path, stamp] of Object.entries(await untrackedIn(folder)))
      if (options.since?.untracked[path] !== stamp) changes.push({ status: 'A', path });
    let additions = 0;
    let deletions = 0;
    for (const line of (await call('diff', '--numstat', '--no-renames', from)).split('\n')) {
      const [added, removed] = line.split('\t');
      additions += Number(added) || 0; // Binary files show "-".
      deletions += Number(removed) || 0;
    }
    const commits = Number((await call('rev-list', '--count', `${from}..HEAD`)).trim()) || 0;
    const branch = (await call('branch', '--show-current')).trim().slice(0, 200) || undefined;
    return {
      changes,
      head,
      facts: {
        files: changes.length,
        additions,
        deletions,
        commits,
        areas: areasOf(changes),
        branch,
      },
    };
  } catch {
    return null;
  }
}
