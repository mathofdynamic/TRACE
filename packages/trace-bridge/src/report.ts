import type { Facts, Lang } from './index.js';
import type { PanelTask, PanelTopic } from './panel.js';

export type ReportItem = {
  chatId: number;
  topicId: number;
  title: string;
  project: string;
  group: string;
  people: string[];
  requests: Array<{ id: number; author: string; text: string; at: number }>;
  /** The latest answer in the period, in the agent's plain words. */
  result: string | null;
  status: 'shipped' | 'done' | 'waiting' | 'question' | 'failed' | 'working';
  links: string[];
  reasons: string[];
  confirmedBy: string | null;
  facts: Facts | null;
  karchin: string | null;
  workMs: number;
};

export type Report = {
  from: number;
  to: number;
  totals: {
    requests: number;
    shipped: number;
    done: number;
    open: number;
    failed: number;
    files: number;
    additions: number;
    deletions: number;
    commits: number;
    people: number;
    workMs: number;
    /** Median time from a request to its answer. */
    medianMs: number | null;
  };
  items: ReportItem[];
  projects: Array<{ name: string; items: number; shipped: number }>;
};

const zoneParts = (time: number, timeZone: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(time)
      .map((part) => [part.type, part.value]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;

/** The calendar day in a time zone, as `2026-12-30`. */
export function dayOf(time: number, timeZone: string) {
  const { year, month, day } = zoneParts(time, timeZone);
  return `${year}-${month}-${day}`;
}

export function minuteOfDay(time: number, timeZone: string) {
  const { hour, minute } = zoneParts(time, timeZone);
  return Number(hour) * 60 + Number(minute);
}

/** The moment a calendar day begins in a time zone, also across clock changes. */
export function startOfDay(day: string, timeZone: string) {
  const wanted = Date.parse(`${day}T00:00:00Z`);
  let guess = wanted;
  for (let i = 0; i < 3; i += 1) {
    const p = zoneParts(guess, timeZone);
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    if (shown === wanted) break;
    guess += wanted - shown;
  }
  return guess;
}

export function addDays(day: string, count: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

const answered = (task: PanelTask) => task.finishedAt ?? null;

function statusOf(tasks: PanelTask[]): ReportItem['status'] {
  const last = tasks.at(-1)!;
  if (last.state === 'confirm') return 'waiting';
  if (['collecting', 'queued', 'sent', 'running'].includes(last.state)) return 'working';
  if (last.state === 'failed' || last.state === 'expired') return 'failed';
  if (last.outcome === 'question') return 'question';
  return tasks.some((task) => task.shipped) ? 'shipped' : 'done';
}

export function buildReport(
  topics: PanelTopic[],
  from: number,
  to: number,
  filter: { project?: string } = {},
): Report {
  const inside = (time: number | null) => time !== null && time >= from && time < to;
  const items: ReportItem[] = [];
  const waits: number[] = [];
  for (const topic of topics) {
    if (filter.project && topic.project !== filter.project) continue;
    const tasks = topic.tasks.filter(
      (task) => task.state !== 'cancelled' && (inside(task.createdAt) || inside(answered(task))),
    );
    if (!tasks.length) continue;
    const requests = tasks.filter((task) => task.kind === 'request');
    const spoken = tasks.filter((task) => task.message && task.kind !== 'decline').at(-1);
    const facts = tasks.filter((task) => task.facts).at(-1)?.facts ?? null;
    for (const task of requests)
      if (task.finishedAt && inside(task.finishedAt)) waits.push(task.finishedAt - task.createdAt);
    items.push({
      chatId: topic.chatId,
      topicId: topic.topicId,
      title: topic.title,
      project: topic.project,
      group: topic.group,
      people: [...new Set(requests.map((task) => task.author))],
      requests: requests.map(({ id, author, text, createdAt }) => ({
        id,
        author,
        text,
        at: createdAt,
      })),
      result: spoken?.message ?? null,
      status: statusOf(tasks),
      links: [...new Set(tasks.flatMap((task) => task.links))],
      reasons: tasks.at(-1)!.reasons,
      confirmedBy:
        tasks
          .map((task) => task.confirmedBy)
          .filter(Boolean)
          .at(-1) ?? null,
      facts,
      karchin:
        tasks
          .map((task) => task.karchin)
          .filter(Boolean)
          .at(-1) ?? null,
      workMs: tasks.reduce(
        (sum, task) =>
          sum + (task.startedAt && task.finishedAt ? task.finishedAt - task.startedAt : 0),
        0,
      ),
    });
  }
  const order = { waiting: 0, question: 1, failed: 2, working: 3, shipped: 4, done: 5 };
  items.sort((a, b) => order[a.status] - order[b.status] || b.workMs - a.workMs);
  waits.sort((a, b) => a - b);
  const count = (...states: ReportItem['status'][]) =>
    items.filter((item) => states.includes(item.status)).length;
  const sum = (key: 'files' | 'additions' | 'deletions' | 'commits') =>
    items.reduce((total, item) => total + (item.facts?.[key] ?? 0), 0);
  const names = [...new Set(items.map((item) => item.project))].sort();
  return {
    from,
    to,
    totals: {
      requests: items.reduce((total, item) => total + item.requests.length, 0),
      shipped: count('shipped'),
      done: count('done'),
      open: count('waiting', 'question', 'working'),
      failed: count('failed'),
      files: sum('files'),
      additions: sum('additions'),
      deletions: sum('deletions'),
      commits: sum('commits'),
      people: new Set(items.flatMap((item) => item.people)).size,
      workMs: items.reduce((total, item) => total + item.workMs, 0),
      medianMs: waits.length ? waits[Math.floor((waits.length - 1) / 2)]! : null,
    },
    items,
    projects: names.map((name) => {
      const own = items.filter((item) => item.project === name);
      return {
        name,
        items: own.length,
        shipped: own.filter((item) => item.status === 'shipped').length,
      };
    }),
  };
}

/** The first sentences, for lists and chat, never cut inside a word. */
export function brief(text: string, limit = 220) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('؟ '), cut.lastIndexOf('! '));
  if (end > limit / 3) return cut.slice(0, end + 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), limit / 2)).trimEnd()}…`;
}

const labels = {
  fa: {
    shipped: 'منتشر شد',
    done: 'انجام شد',
    waiting: 'منتظر تأیید',
    question: 'منتظر جواب',
    failed: 'انجام نشد',
    working: 'در حال انجام',
    title: (project: string, date: string) => `گزارش امروز «${project}» · ${date}`,
    finished: 'انجام‌شده',
    left: 'باقی‌مانده',
    asked: 'درخواست از',
  },
  en: {
    shipped: 'Shipped',
    done: 'Done',
    waiting: 'Waiting for confirmation',
    question: 'Waiting for an answer',
    failed: 'Did not succeed',
    working: 'In progress',
    title: (project: string, date: string) => `Today in “${project}” · ${date}`,
    finished: 'Finished',
    left: 'Still open',
    asked: 'Asked by',
  },
};
export const reportLabels = labels;

/** The daily message for a group: what happened first, then what still needs someone. */
export function reportText(report: Report, project: string, lang: Lang, timeZone: string) {
  const text = labels[lang];
  const date = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR' : 'en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(report.from);
  const line = (item: ReportItem) =>
    `• ${item.title} (${text[item.status]})\n${item.result ? `  ${brief(item.result)}\n` : ''}  ${text.asked} ${item.people.join(lang === 'fa' ? '، ' : ', ')}`;
  const finished = report.items.filter((item) => ['shipped', 'done'].includes(item.status));
  const left = report.items.filter((item) => !['shipped', 'done'].includes(item.status));
  return [
    text.title(project, date),
    finished.length ? `${text.finished}:\n${finished.map(line).join('\n\n')}` : '',
    left.length ? `${text.left}:\n${left.map(line).join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
