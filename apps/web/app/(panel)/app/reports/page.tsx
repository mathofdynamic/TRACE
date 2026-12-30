'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  buildReport,
  dayOf,
  reportLabels,
  startOfDay,
  type PanelState,
  type Report,
  type ReportItem,
} from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { getJson, usePanel } from '../_ui/data';
import { topicPath, useFormat } from '../_ui/format';
import { Bones, ChartLegend, DayChart, Empty, order, Pick, StateBadge } from '../_ui/parts';

const lengths = { day: 1, week: 7, month: 30 } as const;
type Period = keyof typeof lengths;

export default function ReportsPage() {
  return (
    <Suspense fallback={<Bones />}>
      <Reports />
    </Suspense>
  );
}

function Reports() {
  const { t, lang } = useLang();
  const query = useSearchParams();
  const { state: live, problem, say } = usePanel();
  const [full, setFull] = useState<PanelState | null>(null);
  const asked = query.get('day');
  const [period, setPeriod] = useState<Period>('day');
  const [end, setEnd] = useState(asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? asked : '');
  const [project, setProject] = useState('');
  const format = useFormat(live?.timeZone);
  useEffect(() => {
    getJson<PanelState>('/api/panel/state?days=92')
      .then(setFull)
      .catch(() => undefined);
  }, []);
  const view = useMemo(() => {
    if (!live) return null;
    const { timeZone, now } = live;
    // Newest facts from the live state, older days from the longer one.
    const topics = new Map(
      (full?.topics ?? []).map((topic) => [`${topic.chatId}:${topic.topicId}`, topic]),
    );
    for (const topic of live.topics) {
      const key = `${topic.chatId}:${topic.topicId}`;
      const old = topics.get(key);
      const known = new Set(topic.tasks.map((task) => task.id));
      topics.set(key, {
        ...topic,
        tasks: [...(old?.tasks.filter((task) => !known.has(task.id)) ?? []), ...topic.tasks],
      });
    }
    const all = [...topics.values()];
    const today = dayOf(now, timeZone);
    const last = end && end <= today ? end : today;
    const first = addDays(last, 1 - lengths[period]);
    const make = (from: string, to: string) =>
      buildReport(all, startOfDay(from, timeZone), startOfDay(addDays(to, 1), timeZone), {
        project: project || undefined,
      });
    return {
      today,
      first,
      last,
      report: make(first, last),
      projects: [...new Set(all.map((topic) => topic.project))].filter(Boolean).sort(),
      bars:
        period === 'day'
          ? []
          : Array.from({ length: lengths[period] }, (_, i) => {
              const day = addDays(first, i);
              const { shipped, done } = make(day, day).totals;
              return { key: day, label: format.short(startOfDay(day, timeZone)), shipped, done };
            }),
    };
  }, [live, full, period, end, project, format]);

  if (!live || !view) return problem ? null : <Bones />;
  const { report, first, last, today } = view;
  const at = (day: string) => startOfDay(day, live.timeZone);
  const title =
    period === 'day'
      ? format.day(at(last))
      : `${format.short(at(first))} ${t('تا', '–')} ${format.short(at(last))}`;
  const tooOld = !full && first < addDays(today, -13);
  const open = report.items.filter((item) => !['shipped', 'done'].includes(item.status));
  const finished = report.items.filter((item) => ['shipped', 'done'].includes(item.status));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText(report, title, lang));
      say(t('گزارش کپی شد', 'Report copied'));
    } catch {
      say(t('کپی نشد. از دکمهٔ چاپ استفاده کنید.', 'Couldn’t copy. Use the print button instead.'));
    }
  };
  const move = (steps: number) => setEnd(addDays(last, steps * lengths[period]));
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{title}</h1>
          <p>
            {report.items.length
              ? t(
                  `${format.n(report.items.length)} کار از ${format.n(report.totals.people)} نفر`,
                  `${report.items.length} ${report.items.length === 1 ? 'task' : 'tasks'} from ${report.totals.people} ${report.totals.people === 1 ? 'person' : 'people'}`,
                )
              : t(
                  'گزارش از روی درخواست‌ها و نتیجهٔ واقعی ساخته می‌شود',
                  'Built from real requests and results',
                )}
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn"
            onClick={() => void copy()}
            disabled={!report.items.length}
          >
            <Icon name="copy" size={16} />
            {t('کپی', 'Copy')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => print()}
            disabled={!report.items.length}
          >
            <Icon name="print" size={16} />
            {t('چاپ یا PDF', 'Print or PDF')}
          </button>
        </div>
      </div>
      <div className="bar rise" style={order(1)}>
        <div className="seg" role="group" aria-label={t('بازه', 'Period')}>
          {(
            [
              ['day', t('روز', 'Day')],
              ['week', t('هفت روز', '7 days')],
              ['month', t('سی روز', '30 days')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={period === key ? 'on' : ''}
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn icon"
            aria-label={t('قبلی', 'Earlier')}
            disabled={first <= addDays(today, -91)}
            onClick={() => move(-1)}
          >
            <Icon
              name="chevron"
              size={16}
              style={{ transform: lang === 'fa' ? undefined : 'scaleX(-1)' }}
            />
          </button>
          <button
            type="button"
            className="btn icon"
            aria-label={t('بعدی', 'Later')}
            disabled={last >= today}
            onClick={() => move(1)}
          >
            <Icon name="chevron" size={16} className="flip" />
          </button>
          {last !== today && (
            <button type="button" className="btn quiet" onClick={() => setEnd('')}>
              {t('امروز', 'Today')}
            </button>
          )}
        </div>
        {view.projects.length > 1 && (
          <Pick
            end
            label={t('پروژه', 'Project')}
            value={project}
            onChange={setProject}
            options={[
              ['', t('همهٔ پروژه‌ها', 'All projects')],
              ...view.projects.map((name) => [name, name] as const),
            ]}
          />
        )}
      </div>

      {tooOld ? (
        <Bones />
      ) : !report.items.length ? (
        <section className="card">
          <Empty icon="report" title={t('در این بازه کاری نبود', 'No work in this period')} />
        </section>
      ) : (
        <div key={`${period}-${last}-${project}`}>
          <section className="card metrics rise" style={order(2)}>
            <div>
              <span>{t('منتشر شد', 'Shipped')}</span>
              <b className="num">{format.n(report.totals.shipped)}</b>
            </div>
            <div>
              <span>{t('باز مانده', 'Still open')}</span>
              <b className="num">{format.n(report.totals.open + report.totals.failed)}</b>
            </div>
            <div>
              <span>{t('خط تغییرکرده', 'Lines changed')}</span>
              <b className="num">
                {format.n(report.totals.additions + report.totals.deletions)}{' '}
                <small>
                  {t(`در ${format.n(report.totals.files)} فایل`, `in ${report.totals.files} files`)}
                </small>
              </b>
            </div>
            <div>
              <span>{t('زمان کار ایجنت‌ها', 'Agent working time')}</span>
              <b className="num">{format.span(report.totals.workMs)}</b>
            </div>
          </section>
          {view.bars.length > 0 && (
            <section className="card rise" style={{ ...order(3), marginTop: 16 }}>
              <div className="card-head">
                {t('کارهای تمام‌شده در هر روز', 'Finished work per day')}
                <ChartLegend />
              </div>
              <DayChart
                bars={view.bars}
                onPick={(day) => {
                  setPeriod('day');
                  setEnd(day);
                }}
              />
            </section>
          )}
          <Part title={t('هنوز باز است', 'Still open')} items={open} />
          <Part title={t('انجام شد', 'Finished')} items={finished} />
        </div>
      )}
    </>
  );
}

function Part({ title, items }: { title: string; items: ReportItem[] }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  if (!items.length) return null;
  return (
    <>
      <h2 className="section-title">{title}</h2>
      <section className="card rise" style={order(4)}>
        {items.map((item) => (
          <article className="rep" key={`${item.chatId}:${item.topicId}`}>
            <div className="rep-head">
              <h3>
                <Link href={topicPath(item)} dir="auto">
                  {item.title}
                </Link>
              </h3>
              <StateBadge status={item.status} />
              <span className="dim">{item.project}</span>
            </div>
            <div className="rep-body">
              <div>
                <h4>{t('چه خواسته شد', 'What was asked')}</h4>
                <ul>
                  {item.requests.map((request) => (
                    <li key={request.id} dir="auto">
                      <b>{request.author}:</b> {request.text || t('(فایل)', '(files)')}
                    </li>
                  ))}
                  {!item.requests.length && (
                    <li className="dim">
                      {t('ادامهٔ کار روزهای قبل', 'Continued from an earlier day')}
                    </li>
                  )}
                </ul>
              </div>
              <div>
                <h4>{t('چه شد', 'What happened')}</h4>
                <p dir="auto">{item.result ?? t('هنوز نتیجه‌ای نیست.', 'No result yet.')}</p>
              </div>
            </div>
            <div className="rep-meta">
              {item.facts && (
                <span className="num">
                  {t(
                    `${format.n(item.facts.files)} فایل در ${item.facts.areas.slice(0, 3).join('، ')}`,
                    `${item.facts.files} ${item.facts.files === 1 ? 'file' : 'files'} in ${item.facts.areas.slice(0, 3).join(', ')}`,
                  )}
                </span>
              )}
              {item.workMs > 0 && (
                <span>
                  {t(
                    `${format.span(item.workMs)} کار ایجنت`,
                    `${format.span(item.workMs)} of agent work`,
                  )}
                </span>
              )}
              {item.confirmedBy && (
                <span>{t(`تأیید از ${item.confirmedBy}`, `Confirmed by ${item.confirmedBy}`)}</span>
              )}
              <span>
                {item.karchin
                  ? t('در کارچین ثبت شده', 'Logged in KarChin')
                  : t('در کارچین ثبت نشده', 'Not in KarChin')}
              </span>
              {item.links.slice(0, 3).map((link) => (
                <a key={link} href={link} target="_blank" rel="noreferrer" className="ltr">
                  {link.replace(/^https?:\/\//, '').slice(0, 48)}
                </a>
              ))}
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

/** Plain Markdown, so it can be pasted into a message or a document. */
function asText(report: Report, title: string, lang: 'fa' | 'en') {
  const names = reportLabels[lang];
  const parts = report.items.map((item) =>
    [
      `## ${item.title} (${names[item.status]})`,
      ...item.requests.map((request) => `- ${request.author}: ${request.text}`),
      item.result ? `\n${item.result}` : '',
      item.links.length ? `\n${item.links.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  return [`# ${title}`, ...parts].join('\n\n');
}
