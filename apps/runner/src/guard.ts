import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';

/**
 * The limits of General, where everyone in the group can ask anything. The agent there may look at
 * the projects and the web; it has no way to change, run or send something. Instructions alone are
 * not enough for that, so the agent app asks this before every tool call.
 */
export type ToolCall = { tool_name?: unknown; tool_input?: unknown };
export type Limits = { roots: string[]; cwd: string };

const secret =
  /^(\.env(?!\.example$).*|\.dev\.vars.*|\.npmrc|\.netrc|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|jks|keystore)|.*(secret|credential|password).*\.(json|ya?ml|toml|txt|md|env)|service-account.*\.json)$/i;

/** Null when it may be read, otherwise why not. Links are followed first. */
function unreadable(path: string, { roots, cwd }: Limits) {
  const wanted = resolve(cwd, path.replace(/^~(?=\/|$)/, homedir()));
  let real = wanted;
  try {
    real = realpathSync(wanted);
  } catch {
    // Not there: the plain path still has to be inside, and reading it fails by itself.
  }
  const inside = (value: string) =>
    [cwd, ...roots].some((root) => {
      let base = root;
      try {
        base = realpathSync(root);
      } catch {
        return false;
      }
      return value === base || value.startsWith(base + sep);
    });
  if (!inside(real)) return 'Only the folders of the listed projects can be read here.';
  for (const value of [wanted, real])
    if (value.split(sep).some((part) => secret.test(part)) || /\.git\/config$/.test(value))
      return `${basename(value)} may hold secrets, so it cannot be read here.`;
  return null;
}

/** Splits a command into words. Null when it holds anything the shell would treat specially. */
export function plainWords(command: string): string[] | null {
  const words: string[] = [];
  let rest = command.trim();
  while (rest) {
    let word = '';
    let match: RegExpExecArray | null;
    while ((match = /^(?:'([^'\n]*)'|"([^"$`\\\n!]*)"|([\p{L}\p{N}_./:=@%+,^-]+))/u.exec(rest))) {
      word += match[1] ?? match[2] ?? match[3] ?? '';
      rest = rest.slice(match[0].length);
    }
    if (rest && !/^[ \t]/.test(rest)) return null;
    words.push(word);
    rest = rest.trimStart();
  }
  return words;
}

const allowed: Record<string, RegExp> = {
  log: /^(-\d+|-n|-p|--oneline|--stat|--shortstat|--name-only|--name-status|--all|--no-merges|--merges|--reverse|--date=[\w-]+|--(since|until|after|before|grep|max-count|format|pretty)=.*)$/,
  show: /^(--stat|--shortstat|--name-only|--name-status|--oneline|--no-patch|-s|--(format|pretty)=.*)$/,
  diff: /^(--stat|--shortstat|--name-only|--name-status|--cached)$/,
  grep: /^(-[nilwEFIc]+|-e|-m|--max-count=\d+|--heading|--name-only|-[ABC]\d+)$/,
  'ls-files': /^$/,
  status: /^(-s|-sb|--short|--branch)$/,
  branch: /^(--show-current|-a|-r|--list)$/,
};
const how =
  'Allowed commands, one at a time without pipes or redirects: ls, find <folder> -name/-iname/-path/-type/-maxdepth, and git -C <folder> log/show/diff/grep/ls-files/status/branch with simple options. Read files with the Read tool.';

function refuseCommand(command: string, limits: Limits): string | null {
  const words = plainWords(command);
  if (!words?.length) return how;
  const [name, ...args] = words;
  if (name === 'ls') {
    if (args.some((word) => word.startsWith('-') && !/^-[alhtr1RSd]+$/.test(word))) return how;
    return firstProblem(
      args.filter((word) => !word.startsWith('-')),
      limits,
    );
  }
  if (name === 'find') {
    const start = args.findIndex((word) => word.startsWith('-'));
    const folders = start < 0 ? args : args.slice(0, start);
    const tests = start < 0 ? [] : args.slice(start);
    for (let i = 0; i < tests.length; i += 2)
      if (
        !/^-(name|iname|path|ipath|type|maxdepth|mindepth|mtime|size)$/.test(tests[i]!) ||
        tests[i + 1] === undefined
      )
        return how;
    return firstProblem(folders, limits);
  }
  if (name !== 'git' || args[0] !== '-C' || !args[1]) return how;
  const [, folder, verb = '', ...options] = args;
  const rule = Object.hasOwn(allowed, verb) ? allowed[verb]! : undefined;
  if (!rule) return how;
  const plain = options.indexOf('--');
  for (const [i, word] of options.entries()) {
    if (word === '--' || (plain >= 0 && i > plain)) continue;
    if (word.startsWith('-') && !rule.test(word)) return how;
  }
  // Without a verb that only lists, a bare word after `branch` would create one.
  if (verb === 'branch' && options.some((word) => !word.startsWith('-'))) return how;
  // `commit:path` and plain paths must not lead to a file with secrets in the history either.
  for (const word of options)
    if (
      word
        .split(/[:/]/)
        .some((part) => secret.test(part.replace(/[*?[\]]/g, '')) || /^\.env/.test(part))
    )
      return 'This may hold secrets, so it cannot be read here.';
  return unreadable(folder!, limits);
}

const firstProblem = (paths: string[], limits: Limits) =>
  (paths.length ? paths : ['.']).map((path) => unreadable(path, limits)).find(Boolean) ?? null;

/** Addresses of this machine and its private networks are not the web. */
function refuseAddress(value: string) {
  try {
    const { hostname, protocol } = new URL(value);
    const local =
      !/^https?:$/.test(protocol) ||
      !hostname.includes('.') ||
      /^[\d.]+$/.test(hostname) ||
      /\.(local|internal|localhost|ts\.net|home|lan)$/i.test(hostname);
    return local ? 'Only public web addresses can be opened here.' : null;
  } catch {
    return 'This is not a web address.';
  }
}

/** Null when the call may go ahead, otherwise what to tell the agent. */
export function refuse(call: ToolCall, limits: Limits): string | null {
  const input = (call.tool_input ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '');
  switch (call.tool_name) {
    case 'Read':
      return unreadable(text('file_path'), limits);
    case 'Bash':
      if (input.run_in_background || input.dangerouslyDisableSandbox) return how;
      return refuseCommand(text('command'), limits);
    case 'WebFetch':
      return refuseAddress(text('url'));
    case 'WebSearch':
    case 'ToolSearch':
      return null;
    default:
      return 'General only answers and passes work on. Changes belong in the topic of the project: use "handoffs" in your result.';
  }
}

/** The agent app reads this from the folder General works in. */
export const guardSettings = (node: string, script: string) => ({
  permissions: { deny: ['Edit', 'Write', 'NotebookEdit'] },
  hooks: {
    PreToolUse: [
      {
        matcher: '*',
        hooks: [
          {
            type: 'command',
            command: `${quote(node)} ${quote(script)} guard || exit 2`,
            timeout: 20,
          },
        ],
      },
    ],
  },
});
const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

export const guardFile = (folder: string) => join(folder, '.claude/settings.json');
