'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  brief,
  buildReport,
  dayOf,
  startOfDay,
  type PanelState,
  type ReportItem,
} from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { getJson, historyDays, usePanel } from '../_ui/data';
import { topicPath, useFormat } from '../_ui/format';
import { Bones, Count, Empty, Face, Logo, order, Pick, quick, Seg, StateTag } from '../_ui/parts';
import { projectPath } from '../_ui/projects';
import { Rhythm, type Beat } from '../_ui/rhythm';

const lengths = { day: 1, week: 7, month: 30 } as const;
type Period = keyof typeof lengths;
type Piece = {
  key: string;
  project: string;
  name: string;
  at: number;
  title: string;
  result: string;
  live: boolean;
  open: boolean;
  href: string;
};

export default function ReportsPage() {
  return (
    <Suspense fallback={<Shape />}>
      <Reports />
    </Suspense>
  );
}

/** The page before its numbers are here. */
function Shape() {
  return (
    <div className="shape">
      <Bones heights={[44, 38]} />
      <div>
        <Bones heights={[76]} />
        <Bones heights={[76]} />
        <Bones heights={[76]} />
        <Bones heights={[76]} />
      </div>
      <Bones heights={[360]} />
      <div className="half">
        <Bones heights={[420]} />
        <Bones heights={[420]} />
      </div>
    </div>
  );
}

function Reports() {
  const { t, lang } = useLang();
  const query = useSearchParams();
  const { state: live, history, problem, say } = usePanel();
  const [full, setFull] = useState<PanelState | null>(null);
  const asked = query.get('day');
  const valid = asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? asked : '';
  const [period, setPeriod] = useState<Period>(valid ? 'day' : 'week');
  const [end, setEnd] = useState(valid);
  const [project, setProject] = useState('');
  const format = useFormat(live?.timeZone);
  useEffect(() => {
    getJson<PanelState>(`/api/panel/state?days=${historyDays}`)
      .then(setFull)
      .catch(() => undefined);
  }, []);
  const view = useMemo(() => {
    if (!live || !history) return null;
    const { timeZone, now } = live;
    // Newest facts from the live state, older days from the longer one.
    const topics = new Map(
      (full?.topics ?? []).map((topic) => [`${topic.chatId}:${topic.topicId}`, topic]),
    );
    for (const topic of live.topics) {
      const key = `${topic.chatId}:${topic.topicId}`;
      const known = new Set(topic.tasks.map((task) => task.id));
      const old = topics.get(key)?.tasks.filter((task) => !known.has(task.id)) ?? [];
      topics.set(key, { ...topic, tasks: [...old, ...topic.tasks] });
    }
    const names = new Map(live.projects.map((item) => [item.project, item.title]));
    const pieces = history.work
      .filter((work) => work.status !== 'answered')
      .map(
        (work): Piece => ({
          key: `${work.project}-${work.id}`,
          project: work.project,
          name: names.get(work.project) ?? work.project,
          ...{ at: work.at, title: work.title, result: work.result },
          live: work.live && work.status === 'done',
          open: work.status !== 'done',
          href: projectPath(work.project),
        }),
      );
    // Projects nobody reads the conversations of are known only by their tasks.
    for (const topic of topics.values()) {
      if (names.has(topic.project)) continue;
      for (const task of topic.tasks)
        if (task.finishedAt && task.message && task.state === 'done' && task.kind !== 'decline')
          pieces.push({
            key: `t${task.id}`,
            project: topic.project,
            name: topic.title,
            at: task.finishedAt,
            title: topic.title,
            result: brief(task.message, 300),
            live: task.shipped,
            open: task.outcome !== 'done',
            href: topicPath(topic),
          });
    }
    const today = dayOf(now, timeZone);
    const last = end && end <= today ? end : today;
    const first = addDays(last, 1 - lengths[period]);
    const [from, to] = [startOfDay(first, timeZone), startOfDay(addDays(last, 1), timeZone)];
    const inside = (at: number | null) => at !== null && at >= from && at < to;
    const mine = (name: string) => !project || name === project;
    const work = pieces.filter((piece) => inside(piece.at));
    const known = pieces.length
      ? dayOf(Math.min(...pieces.map((piece) => piece.at)), timeZone)
      : first;
    const notes = history.notes.filter((note) => mine(note.project));
    return {
      today,
      first,
      last,
      work: work.filter((piece) => mine(piece.project)).sort((a, b) => b.at - a.at),
      beats: Array.from({ length: lengths[period] }, (_, i) => addDays(first, i))
        // Nothing is known from before the first record, so there is nothing to draw either.
        .filter((day) => period !== 'month' || day >= known)
        .map(
          (day): Beat => ({
            day,
            at: startOfDay(day, timeZone),
            blocks: work
              .filter((piece) => !piece.open && dayOf(piece.at, timeZone) === day)
              .sort((a, b) => a.project.localeCompare(b.project)),
          }),
        ),
      decided: notes.filter((note) => note.kind === 'decision' && inside(note.at)),
      solved: notes.filter((note) => note.kind !== 'decision' && inside(note.closedAt)),
      asked: buildReport([...topics.values()], from, to, { project: project || undefined }).items,
      names: new Map(
        [...pieces].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.project, p.name]),
      ),
    };
  }, [live, history, full, period, end, project]);

  if (!live || !view) return problem ? null : <Shape />;
  const { first, last, today, work, decided, solved } = view;
  const at = (day: string) => startOfDay(day, live.timeZone);
  const title =
    period === 'day'
      ? format.day(at(last))
      : `${format.short(at(first))} ${t('تا', '–')} ${format.short(at(last))}`;
  const groups = new Map<string, Piece[]>();
  for (const piece of work)
    groups.set(piece.project, [...(groups.get(piece.project) ?? []), piece]);
  const byProject = [...groups].sort((a, b) => b[1].length - a[1].length);
  const finished = work.filter((piece) => !piece.open);
  const reached = finished.filter((piece) => piece.live);
  const empty = !work.length && !view.asked.length && !decided.length;
  const copy = async () => {
    const text = [
      `# ${title}`,
      ...byProject.map(([name, items]) =>
        [
          `## ${view.names.get(name) ?? name}`,
          ...items.map((piece) => `- ${piece.title}: ${piece.result}`),
          ...decided
            .filter((note) => note.project === name)
            .map((note) => `- ${t('تصمیم', 'Decision')}: ${note.text}`),
        ].join('\n'),
      ),
    ].join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      say(t('گزارش کپی شد', 'Report copied'));
    } catch {
      say(t('کپی نشد. از دکمهٔ چاپ استفاده کنید.', 'Couldn’t copy. Use the print button instead.'));
    }
  };
  const move = (steps: number) => setEnd(addDays(last, steps * lengths[period]));
  const sums = [
    [finished.length, t('کار تمام شد', 'pieces of work finished')],
    [reached.length, t('تا به دست مردم رسید', 'reached real people')],
    [decided.length, t('تصمیم گرفته شد', 'decisions made')],
    [solved.length, t('گره باز شد', 'open points settled')],
  ] as const;
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{title}</h1>
          <p>
            {t(
              'چیزی که واقعاً انجام شده، از روی خود گفت‌وگوهای کاری.',
              'What really happened, from the work conversations themselves.',
            )}
          </p>
        </div>
        <div className="actions no-print">
          <button type="button" className="btn" onClick={() => void copy()} disabled={empty}>
            <Icon name="copy" size={16} />
            {t('کپی', 'Copy')}
          </button>
          <button type="button" className="btn" onClick={() => print()} disabled={empty}>
            <Icon name="print" size={16} />
            {t('چاپ یا PDF', 'Print or PDF')}
          </button>
        </div>
      </div>
      <div className="bar rise no-print" style={order(1)}>
        <Seg
          label={t('بازه', 'Period')}
          value={period}
          onChange={setPeriod}
          options={[
            ['day', t('روز', 'Day')],
            ['week', t('هفت روز', '7 days')],
            ['month', t('سی روز', '30 days')],
          ]}
        />
        <div className="actions">
          <button
            type="button"
            className="btn icon"
            aria-label={t('قبلی', 'Earlier')}
            disabled={first <= addDays(today, 1 - historyDays)}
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
        {view.names.size > 1 && (
          <div style={{ marginInlineStart: 'auto' }}>
            <Pick
              end
              label={t('پروژه', 'Project')}
              value={project}
              onChange={setProject}
              lead={(name) =>
                name ? (
                  <Logo project={name} title={view.names.get(name)} size={22} />
                ) : (
                  <Icon name="folder" size={18} />
                )
              }
              options={[['', t('همهٔ پروژه‌ها', 'All projects')], ...view.names]}
            />
          </div>
        )}
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${period}-${last}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={quick}
        >
          {empty ? (
            <div className="card">
              <Empty title={t('در این بازه کاری نبود', 'No work in this period')}>
                <button type="button" className="btn" onClick={() => setPeriod('month')}>
                  {t('سی روز را ببینید', 'Look at 30 days')}
                </button>
              </Empty>
            </div>
          ) : (
            <>
              <dl className="sums">
                {sums.map(([value, name]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd className="num">
                      <Count value={value} />
                    </dd>
                  </div>
                ))}
              </dl>
              {period !== 'day' && (
                <>
                  <Rhythm
                    beats={view.beats}
                    project={project}
                    onDay={(day) => {
                      setPeriod('day');
                      setEnd(day);
                    }}
                  />
                  <p className="muted small caption">
                    {t(
                      'هر خانه یک کار تمام‌شده است. پررنگ‌ها به دست مردم رسیده‌اند، کم‌رنگ‌ها هنوز داخلی‌اند. روی هر روز بزنید تا همان روز را ببینید.',
                      'One block is one finished piece of work. Full ones reached real people, faded ones are still internal. Press a day to open it.',
                    )}
                  </p>
                </>
              )}
              {byProject.length > 0 && (
                <div className="paper">
                  {byProject.map(([name, items]) => (
                    <Chapter
                      key={name}
                      project={name}
                      name={view.names.get(name) ?? name}
                      pieces={items}
                      decisions={decided.filter((note) => note.project === name)}
                    />
                  ))}
                </div>
              )}
              <Requests items={view.asked} />
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function Chapter({
  project,
  name,
  pieces,
  decisions,
}: {
  project: string;
  name: string;
  pieces: Piece[];
  decisions: Array<{ id: string; text: string }>;
}) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [all, setAll] = useState(false);
  const shown = all ? pieces : pieces.slice(0, 5);
  const finished = pieces.filter((piece) => !piece.open).length;
  return (
    <motion.article layout="position" className="card chapter" transition={quick}>
      <header>
        <Logo project={project} title={name} size={38} />
        <h2 className="one line-up" dir="auto">
          <Link href={pieces[0]!.href}>{name}</Link>
        </h2>
        <span className="muted small num">
          {finished > 0 && t(`${format.n(finished)} کار`, `${finished} done`)}
        </span>
      </header>
      <ul>
        {shown.map((piece) => (
          <li key={piece.key} className={piece.live ? 'live' : piece.open ? 'open' : ''}>
            <b dir="auto" className="line-up">
              {piece.title}
            </b>
            {piece.open && <span className="tag risk">{t('ناتمام', 'Not finished')}</span>}
            <p dir="auto" className="line-up muted">
              {brief(piece.result, 190)}
            </p>
          </li>
        ))}
      </ul>
      {pieces.length > 5 && !all && (
        <button type="button" className="more no-print" onClick={() => setAll(true)}>
          {t(`${format.n(pieces.length - 5)} کار دیگر`, `${pieces.length - 5} more`)}
          <Icon name="down" size={15} />
        </button>
      )}
      {decisions.length > 0 && (
        <footer>
          <small>{t('تصمیم‌ها', 'Decisions')}</small>
          {decisions.slice(0, 4).map((note) => (
            <p key={note.id} dir="auto" className="line-up">
              {note.text}
            </p>
          ))}
        </footer>
      )}
    </motion.article>
  );
}

/** What people asked for in Telegram, and who said yes. */
function Requests({ items }: { items: ReportItem[] }) {
  const { t } = useLang();
  if (!items.length) return null;
  return (
    <section className="block">
      <div className="block-head">
        <h2>{t('از تلگرام خواسته شد', 'Asked in Telegram')}</h2>
      </div>
      <div className="card requests">
        {items.map((item) => (
          <div key={`${item.chatId}:${item.topicId}`}>
            <Logo project={item.project} title={item.title} size={34} />
            <div>
              <Link href={topicPath(item)} dir="auto" className="one line-up">
                {item.title}
              </Link>
              <p dir="auto" className="one line-up muted small">
                {brief(
                  item.requests.at(-1)?.text ||
                    t('ادامهٔ کار روزهای قبل', 'Continued from an earlier day'),
                  160,
                )}
              </p>
            </div>
            <span className="faces">
              {item.people.slice(0, 4).map((name) => (
                <Face key={name} name={name} />
              ))}
            </span>
            <span className="muted small">
              {item.confirmedBy &&
                t(`تأیید از ${item.confirmedBy}`, `Confirmed by ${item.confirmedBy}`)}
            </span>
            <StateTag status={item.status} />
          </div>
        ))}
      </div>
    </section>
  );
}
