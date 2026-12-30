import { describe, expect, it } from 'vitest';
import {
  addDays,
  brief,
  buildReport,
  dayOf,
  reportText,
  startOfDay,
  type PanelTask,
  type PanelTopic,
} from './index.js';

const from = Date.parse('2026-12-30T00:00:00Z');
const to = from + 86_400_000;
const task = (extra: Partial<PanelTask>): PanelTask => ({
  id: 1,
  kind: 'request',
  author: 'Sara',
  text: 'Make it bigger',
  lang: 'en',
  state: 'done',
  outcome: 'done',
  message: 'It is bigger.',
  links: [],
  reasons: [],
  shipped: false,
  facts: null,
  karchin: null,
  confirmedBy: null,
  attempts: 0,
  lastError: null,
  files: [],
  createdAt: from + 1_000,
  startedAt: from + 2_000,
  finishedAt: from + 62_000,
  ...extra,
});
const topic = (topicId: number, tasks: PanelTask[], project = 'trace'): PanelTopic => ({
  chatId: -1,
  topicId,
  title: `Topic ${topicId}`,
  group: 'Team',
  project,
  link: null,
  tasks,
});

describe('days', () => {
  it('knows where a day starts, also when clocks change', () => {
    expect(new Date(startOfDay('2026-12-30', 'Asia/Tehran')).toISOString()).toBe(
      '2026-12-29T20:30:00.000Z',
    );
    expect(new Date(startOfDay('2026-03-29', 'Europe/Berlin')).toISOString()).toBe(
      '2026-03-28T23:00:00.000Z',
    );
    expect(new Date(startOfDay('2026-03-30', 'Europe/Berlin')).toISOString()).toBe(
      '2026-03-29T22:00:00.000Z',
    );
    expect(dayOf(Date.parse('2026-12-29T21:00:00Z'), 'Asia/Tehran')).toBe('2026-12-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('report', () => {
  const facts = { files: 2, additions: 10, deletions: 3, commits: 1, areas: ['apps/web'] };

  it('tells the story of a topic from the request to who confirmed the release', () => {
    const report = buildReport(
      [
        topic(1, [
          task({ id: 1, outcome: 'confirm', confirmedBy: 'Ali', facts }),
          task({ id: 2, kind: 'ship', author: 'Ali', shipped: true, message: 'Live now.' }),
        ]),
      ],
      from,
      to,
    );
    expect(report.items[0]).toMatchObject({
      status: 'shipped',
      result: 'Live now.',
      confirmedBy: 'Ali',
      people: ['Sara'],
      workMs: 120_000,
      facts,
    });
    expect(report.totals).toMatchObject({ requests: 1, shipped: 1, files: 2, medianMs: 61_000 });
  });

  it('puts what needs someone first and leaves out other days and cancelled work', () => {
    const report = buildReport(
      [
        topic(1, [task({})]),
        topic(2, [task({ id: 2, state: 'confirm', outcome: 'confirm' })]),
        topic(3, [task({ id: 3, outcome: 'question' })]),
        topic(4, [task({ id: 4, state: 'cancelled' })]),
        topic(5, [task({ id: 5, createdAt: from - 9_000, finishedAt: from - 1 })]),
        topic(6, [task({ id: 6 })], 'shop'),
      ],
      from,
      to,
      { project: 'trace' },
    );
    expect(report.items.map((item) => item.status)).toEqual(['waiting', 'question', 'done']);
    expect(report.totals).toMatchObject({ open: 2, done: 1, failed: 0 });
  });

  it('writes a readable message in both languages', () => {
    const report = buildReport([topic(1, [task({ shipped: true })])], from, to);
    expect(reportText(report, 'trace', 'en', 'UTC')).toContain('Topic 1 (Shipped)');
    expect(reportText(report, 'trace', 'fa', 'Asia/Tehran')).toContain('منتشر شد');
  });

  it('shortens text at a sentence and never inside a word', () => {
    expect(brief('First sentence here. Second one is long.', 30)).toBe('First sentence here.');
    expect(brief('alpha beta gamma delta', 13)).toBe('alpha beta…');
  });
});
