import type { Lang } from './index.js';
import { goalProgress } from './memory.js';
import type { PanelProjectPage } from './panel.js';
import { brief } from './report.js';

const words = {
  fa: {
    title: (from: string, to: string) => `گزارش هفتگی پروژه‌ها\n${from} تا ${to}`,
    on_track: 'در مسیر',
    at_risk: 'در خطر',
    stuck: 'گیر کرده',
    goal: (done: string, total: string) => `هدف ${done} از ${total}`,
    noGoal: (count: string) => `هدف ${count} پروژه هنوز در پنل تأیید نشده است.`,
    done: (count: string, last: string) => `این هفته ${count} کار. آخرین: ${last}`,
    waits: (count: string, first: string) => `${count} مورد منتظر یک نفر. قدیمی‌ترین: ${first}`,
    quiet: 'بدون کار تازه در این هفته',
    comma: '، ',
  },
  en: {
    title: (from: string, to: string) => `Weekly report of the projects\n${from} to ${to}`,
    on_track: 'on track',
    at_risk: 'at risk',
    stuck: 'stuck',
    goal: (done: string, total: string) => `goal ${done} of ${total}`,
    noGoal: (count: string) => `Projects without an accepted goal in the panel: ${count}`,
    done: (count: string, last: string) => `Done this week: ${count}. Latest: ${last}`,
    waits: (count: string, first: string) => `Waiting for a person: ${count}. Oldest: ${first}`,
    quiet: 'Nothing new this week',
    comma: ', ',
  },
};
const order = { stuck: 0, at_risk: 1, on_track: 2 };

/** One look at every project, the ones in trouble first. */
export function weekText(
  pages: PanelProjectPage[],
  from: number,
  to: number,
  lang: Lang,
  timeZone: string,
) {
  const text = words[lang];
  const locale = lang === 'fa' ? 'fa-IR' : 'en-GB';
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const date = (time: number) =>
    new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'long' }).format(time);
  // Projects with the very same problem share one entry, so it is read once.
  const groups = new Map<string, PanelProjectPage[]>();
  const quiet: string[] = [];
  const work = (page: PanelProjectPage) =>
    page.memory.work.filter(
      (entry) => entry.at >= from && entry.at < to && ['done', 'partly'].includes(entry.status),
    );
  const stateOf = (page: PanelProjectPage) => page.health?.state ?? 'on_track';
  for (const page of [...pages].sort((a, b) => order[stateOf(a)] - order[stateOf(b)])) {
    const state = stateOf(page);
    if (state === 'on_track' && !work(page).length && !page.waits.length) {
      quiet.push(page.title);
      continue;
    }
    const key = state === 'on_track' ? page.project : `${state} ${page.health?.why}`;
    groups.set(key, [...(groups.get(key) ?? []), page]);
  }
  const blocks = [...groups.values()].map((group) => {
    const state = stateOf(group[0]!);
    const names = group.map((page) => {
      const progress = goalProgress(page.goal);
      return `${page.title}${progress ? ` (${text.goal(n(progress.done), n(progress.total))})` : ''}`;
    });
    const done = group.flatMap(work).sort((a, b) => b.at - a.at);
    const waits = group.flatMap((page) => page.waits);
    const oldest = [...waits].sort((a, b) => a.at - b.at)[0];
    return [
      `${names.join(text.comma)}: ${text[state]}`,
      state === 'on_track' ? '' : brief(group[0]!.health?.why ?? '', 180),
      done.length ? text.done(n(done.length), brief(done[0]!.title, 70)) : '',
      oldest ? text.waits(n(waits.length), brief(oldest.text, 100)) : '',
    ]
      .filter(Boolean)
      .join('\n');
  });
  const unaimed = pages.filter((page) => !goalProgress(page.goal)).length;
  return [
    text.title(date(from), date(to)),
    ...blocks,
    quiet.length ? `${text.quiet}: ${quiet.join(text.comma)}` : '',
    unaimed ? text.noGoal(n(unaimed)) : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
