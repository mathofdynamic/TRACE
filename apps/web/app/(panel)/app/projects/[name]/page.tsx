'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  active,
  addDays,
  dayOf,
  goalProgress,
  type Note,
  type PanelProjectPage,
  type Work,
} from '@trace/bridge';
import { Icon } from '../../../../../ui/icon';
import { useLang } from '../../../../../ui/preferences';
import { getJson, usePanel } from '../../_ui/data';
import { topicPath, useFormat } from '../../_ui/format';
import { Bones, Empty, Fold, HealthTag, Logo, order, quick, Seg } from '../../_ui/parts';
import { GoalDialog, ReadyResult } from '../../_ui/projects';

type Tab = 'work' | 'open' | 'decision' | 'risk';

export default function ProjectPage() {
  return (
    <Suspense fallback={<Bones heights={[96, 250, 400]} />}>
      <Loader />
    </Suspense>
  );
}

function Loader() {
  const { t } = useLang();
  const name = decodeURIComponent(useParams<{ name: string }>().name);
  const { state, version } = usePanel();
  const [page, setPage] = useState<PanelProjectPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Loaded again when the machine that reads the conversations has news.
  const updatedAt = state?.projects.find((project) => project.project === name)?.updatedAt;
  useEffect(() => {
    let left = false;
    getJson<PanelProjectPage>(`/api/panel/project?name=${encodeURIComponent(name)}`)
      .then((found) => {
        if (left) return;
        setPage(found);
        setProblem(null);
      })
      .catch((error: Error) => !left && setProblem(error.message));
    return () => {
      left = true;
    };
  }, [name, version, updatedAt]);
  if (page) return <Project page={page} />;
  if (!problem) return <Bones heights={[96, 250, 400]} />;
  return (
    <Empty
      title={
        problem === 'not-found'
          ? t('از این پروژه هنوز چیزی ثبت نشده', 'Nothing is recorded about this project yet')
          : t('پروژه باز نشد', 'The project didn’t open')
      }
    >
      <p>
        {t(
          'بعد از اولین گفت‌وگوی کاری، اینجا پر می‌شود.',
          'It fills up after the first conversation about work.',
        )}
      </p>
      <Link className="btn" href="/app/projects">
        {t('همهٔ پروژه‌ها', 'All projects')}
      </Link>
    </Empty>
  );
}

function Project({ page }: { page: PanelProjectPage }) {
  const { t } = useLang();
  const { state, ask } = usePanel();
  const { ago } = useFormat(state?.timeZone);
  const query = useSearchParams();
  const wanted = query.get('show');
  const [tab, setTab] = useState<Tab>(
    wanted === 'decision' || wanted === 'risk' || wanted === 'open' ? wanted : 'work',
  );
  const { memory, health, project } = page;
  const open = active(memory.open);
  const decisions = active(memory.decisions);
  const risks = active(memory.risks);
  const topic = page.topics[0];
  return (
    <>
      <header className="who rise">
        <Logo project={project} title={page.title} size={76} />
        <div>
          <h1 dir="auto" className="line-up">
            {page.title}
          </h1>
          {page.about && (
            <p dir="auto" className="line-up muted">
              {page.about}
            </p>
          )}
        </div>
        <div className="actions">
          {topic && (
            <Link className="btn" href={topicPath(topic)}>
              <Icon name="chat" size={16} />
              {t('گفت‌وگوی تلگرام', 'Telegram conversation')}
            </Link>
          )}
          {topic && (
            <button type="button" className="btn" onClick={() => ask({ project })}>
              <Icon name="plus" size={16} />
              {t('کار برای این پروژه', 'Work for this project')}
            </button>
          )}
        </div>
      </header>
      {health && (
        <div className={`standing ${health.state} rise`} style={order(1)}>
          <HealthTag health={health} />
          <p dir="auto" className="line-up">
            {health.why}
          </p>
          <time className="dim small" suppressHydrationWarning>
            {ago(health.at, state?.now ?? health.at)}
          </time>
        </div>
      )}
      <Road page={page} />
      <section className="block rise" style={order(4)}>
        <div className="block-head">
          <Seg
            label={t('بخش‌ها', 'Parts')}
            value={tab}
            onChange={setTab}
            options={[
              ['work', t('چه شد', 'What happened'), memory.work.length],
              ['open', t('چه مانده', 'What is left'), open.length],
              ['decision', t('چه تصمیمی گرفتیم', 'What we decided'), decisions.length],
              ['risk', t('چه خطری هست', 'What could go wrong'), risks.length],
            ]}
          />
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.14 } }}
            transition={quick}
          >
            {tab === 'work' && <Diary work={memory.work} />}
            {tab === 'open' && <Left page={page} notes={open} ended={ended(memory.open)} />}
            {tab === 'decision' && (
              <Decisions project={project} notes={decisions} ended={ended(memory.decisions)} />
            )}
            {tab === 'risk' && <Risks page={page} notes={risks} ended={ended(memory.risks)} />}
          </motion.div>
        </AnimatePresence>
      </section>
      <p className="source muted small">
        {t(
          'این صفحه از گفت‌وگوهای کاری همین پروژه نوشته می‌شود. خلاصه‌ها کار هوش مصنوعی است، پس هر جا شک کردید نقل‌قولش را ببینید.',
          'This page is written from the project’s own work conversations. An AI writes the summaries, so look at the quote whenever you doubt one.',
        )}
      </p>
    </>
  );
}

const ended = (notes: Note[]) => notes.filter((note) => note.state !== 'active').reverse();

/** The road to the goal: every result is a station, and only a person can say it was reached. */
function Road({ page }: { page: PanelProjectPage }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const { n, short } = useFormat(state?.timeZone);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { goal, project } = page;
  const progress = goalProgress(goal);
  const rank = { done: 0, ready: 1, open: 2 };
  const stations = [...(goal?.results ?? [])].sort((a, b) => rank[a.state] - rank[b.state]);
  const reached = stations.filter((station) => station.state === 'done').length;
  const dialog = (
    <GoalDialog project={project} goal={goal} open={editing} onClose={() => setEditing(false)} />
  );
  if (!goal)
    return (
      <section className="road card none rise" style={order(2)}>
        <Empty title={t('این پروژه به کجا می‌رود؟', 'Where is this project going?')}>
          <p>
            {t(
              'یک هدف و چند نتیجه بنویسید تا معلوم شود چقدر راه آمده‌اید.',
              'Write a goal and a few results, and you will see how far you have come.',
            )}
          </p>
          <button type="button" className="btn primary" onClick={() => setEditing(true)}>
            <span>{t('تعیین هدف', 'Set a goal')}</span>
          </button>
        </Empty>
        {dialog}
      </section>
    );
  return (
    <section
      className={`road card rise ${goal.suggested ? 'draft' : ''}`}
      style={{ ...order(2), '--stations': stations.length } as CSSProperties}
    >
      <header>
        <div>
          <small>
            {goal.suggested
              ? t('هدف پیشنهادی، از روی گفت‌وگوها', 'Suggested goal, from the conversations')
              : t('هدف', 'Goal')}
          </small>
          <h2 dir="auto" className="line-up">
            {goal.text}
          </h2>
        </div>
        <div className="actions">
          {progress && (
            <b className="far num">
              {t(
                `${n(progress.done)} از ${n(progress.total)}`,
                `${progress.done} of ${progress.total}`,
              )}
            </b>
          )}
          {goal.suggested && (
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await act(
                  {
                    type: 'goal',
                    project,
                    text: goal.text,
                    results: goal.results.map(({ id, text }) => ({ id, text })),
                  },
                  t('هدف تأیید شد', 'Goal accepted'),
                );
                setBusy(false);
              }}
            >
              <Icon name="check" size={16} />
              <span>{t('تأیید هدف', 'Accept goal')}</span>
            </button>
          )}
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            {goal.suggested ? t('عوض کنم', 'Change it') : t('ویرایش', 'Edit')}
          </button>
        </div>
      </header>
      <ol
        className="stations"
        role={progress ? 'img' : undefined}
        aria-label={
          progress
            ? t(
                `${n(progress.done)} از ${n(progress.total)} نتیجه تأیید شده`,
                `${progress.done} of ${progress.total} results confirmed`,
              )
            : undefined
        }
      >
        <motion.i
          className="paved"
          aria-hidden
          initial={false}
          animate={{ '--p': reached / Math.max(stations.length, 1) } as never}
          transition={{ duration: 0.9, ease: quick.ease }}
        />
        {stations.map((station, i) => (
          <motion.li
            key={station.id}
            layout="position"
            transition={{ duration: 0.6, ease: quick.ease }}
            className={station.state}
            style={{ '--i': i } as CSSProperties}
          >
            <i>{station.state === 'done' && <Icon name="check" size={15} />}</i>
            <p dir="auto" className="line-up">
              {station.text}
            </p>
            {station.state === 'ready' && station.proof && (
              <small dir="auto" className="line-up" title={station.proof}>
                {station.proof}
              </small>
            )}
            {station.state === 'done' && station.by && (
              <small className="line-up">
                {t('تأیید ', 'Confirmed by ')}
                <bdi>{station.by}</bdi>
                {t('، ', ', ')}
                {short(station.at!)}
              </small>
            )}
            {station.state === 'ready' && !goal.suggested && (
              <ReadyResult project={project} result={station} />
            )}
          </motion.li>
        ))}
      </ol>
      {dialog}
    </section>
  );
}

/** Work by day, along the trace. */
function Diary({ work }: { work: Work[] }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const asked = useSearchParams().get('day');
  const router = useRouter();
  const timeZone = state?.timeZone ?? 'Asia/Tehran';
  const target = asked
    ? addDays(dayOf(state?.now ?? 0, timeZone), Math.min(Number(asked) || 0, 0))
    : null;
  const days = useMemo(() => {
    const found = new Map<string, Work[]>();
    for (const item of [...work].reverse()) {
      const day = dayOf(item.at, timeZone);
      found.set(day, [...(found.get(day) ?? []), item]);
    }
    return [...found];
  }, [work, timeZone]);
  const at = target ? days.findIndex(([day]) => day === target) : -1;
  const [count, setCount] = useState(Math.max(4, at + 2));
  const mark = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Asked for from a chart: show that day, and forget it so a reload starts at the top.
    if (at < 0) return;
    mark.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    router.replace(location.pathname, { scroll: false });
  }, []);
  if (!work.length)
    return (
      <div className="card">
        <Empty title={t('هنوز کاری ثبت نشده', 'No work is recorded yet')} />
      </div>
    );
  return (
    <>
      <ol className="diary">
        {days.slice(0, count).map(([day, items], i) => (
          <li key={day} ref={i === at ? mark : undefined} className={i === at ? 'found' : ''}>
            <time>
              <b className="num">{format.digit(items[0]!.at)}</b>
              <span>
                {format.weekday(items[0]!.at)}
                <small>{format.short(items[0]!.at).replace(/[\d۰-۹]+\s*/, '')}</small>
              </span>
            </time>
            <div>
              {items.map((item) => (
                <Entry key={item.id} item={item} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      {days.length > count && (
        <div className="center">
          <button type="button" className="btn" onClick={() => setCount(count + 6)}>
            {t(
              `${format.n(days.length - count)} روز دیگر`,
              `${days.length - count} earlier ${days.length - count === 1 ? 'day' : 'days'}`,
            )}
            <Icon name="down" size={15} />
          </button>
        </div>
      )}
    </>
  );
}

function Entry({ item }: { item: Work }) {
  const { t } = useLang();
  const { n } = useFormat();
  const [open, setOpen] = useState(false);
  const [tone, name] = {
    done: ['', t('انجام شد', 'Done')] as const,
    partly: ['risk', t('ناتمام', 'Partly done')] as const,
    failed: ['bad', t('انجام نشد', 'Didn’t work')] as const,
    answered: ['', t('پاسخ داده شد', 'Answered')] as const,
  }[item.status];
  const live = item.live && item.status === 'done';
  const more = [
    [t('چه خواسته شد', 'What was asked'), item.request],
    [t('چرا', 'Why'), item.why],
    [t('چطور بررسی شد', 'How it was checked'), item.checked],
    [
      t('کامیت‌ها', 'Commits'),
      item.commits
        ? t(`${n(item.commits)} در همین زمان`, `${n(item.commits)} during that time`)
        : null,
    ],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  return (
    <article className={`entry ${open ? 'open' : ''}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <h3 dir="auto" className="line-up">
          {item.title}
        </h3>
        <span className={`tag ${live ? 'ok' : tone}`}>{live ? t('منتشر شد', 'Live') : name}</span>
        <Icon name="down" size={16} />
      </button>
      <p dir="auto" className="line-up muted">
        {item.result}
      </p>
      <Fold open={open}>
        <dl>
          {more.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd dir="auto" className="line-up">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </Fold>
    </article>
  );
}

function useClose(project: string) {
  const { t } = useLang();
  const { act } = usePanel();
  return (note: Note) =>
    void act({ type: 'close_note', project, note: note.id }, t('ثبت شد', 'Saved'));
}

function Quote({ note }: { note: Note }) {
  const { t } = useLang();
  if (!note.proof) return null;
  return (
    <blockquote dir="auto">
      {note.proof.quote}
      {!note.proof.found && (
        <small>
          {t(
            'این جمله عیناً در گفت‌وگو پیدا نشد؛ با احتیاط بخوانید.',
            'These exact words were not found in the conversation; read with care.',
          )}
        </small>
      )}
    </blockquote>
  );
}

/** Hands an open point to the project's agent, ready to be sent. */
function Delegate({ page, note, words }: { page: PanelProjectPage; note: Note; words: string }) {
  const { t } = useLang();
  const { ask } = usePanel();
  if (!page.topics.length) return null;
  return (
    <button
      type="button"
      className="btn sm"
      onClick={() => ask({ project: page.project, text: `${words}\n\n${note.text}` })}
    >
      <Icon name="agent" size={16} />
      {t('بسپار به ایجنت', 'Give it to the agent')}
    </button>
  );
}

function Left({
  page,
  notes,
  ended: past,
}: {
  page: PanelProjectPage;
  notes: Note[];
  ended: Note[];
}) {
  const { t } = useLang();
  const columns = [
    [t('منتظر یک نفر', 'Waiting for a person'), notes.filter((note) => note.person)],
    [t('ایجنت می‌تواند ادامه دهد', 'The agent can go on'), notes.filter((note) => !note.person)],
  ] as const;
  if (!notes.length)
    return (
      <>
        <div className="card">
          <Empty title={t('کار نیمه‌تمامی ثبت نشده', 'Nothing unfinished is recorded')} />
        </div>
        <Past notes={past} />
      </>
    );
  return (
    <>
      <div className="pair">
        {columns.map(([title, list]) => (
          <section className="card" key={title}>
            <h3>{title}</h3>
            {!list.length && <p className="muted nothing">{t('چیزی نیست', 'Nothing here')}</p>}
            <NoteList page={page} notes={list} close={t('تمام شد', 'It’s done')} />
          </section>
        ))}
      </div>
      <Past notes={past} />
    </>
  );
}

function NoteList({
  page,
  notes,
  close,
}: {
  page: PanelProjectPage;
  notes: Note[];
  close: string;
}) {
  const { t } = useLang();
  const { state } = usePanel();
  const { short } = useFormat(state?.timeZone);
  const end = useClose(page.project);
  return (
    <AnimatePresence initial={false}>
      {[...notes].reverse().map((note) => (
        <motion.article
          key={note.id}
          layout="position"
          className="point-note"
          exit={{ opacity: 0, height: 0, transition: { duration: 0.28 } }}
        >
          <p dir="auto" className="line-up">
            {note.text}
          </p>
          {note.why && (
            <p dir="auto" className="line-up muted small">
              {note.why}
            </p>
          )}
          <Quote note={note} />
          <footer>
            <time className="dim small">{short(note.at)}</time>
            <Delegate
              page={page}
              note={note}
              words={t(
                'لطفاً این کار باقی‌مانده را ادامه بده:',
                'Please go on with this open point:',
              )}
            />
            <button type="button" className="btn sm quiet" onClick={() => end(note)}>
              <Icon name="check" size={15} />
              {close}
            </button>
          </footer>
        </motion.article>
      ))}
    </AnimatePresence>
  );
}

function Decisions({
  project,
  notes,
  ended: past,
}: {
  project: string;
  notes: Note[];
  ended: Note[];
}) {
  const { t } = useLang();
  const { state } = usePanel();
  const { day } = useFormat(state?.timeZone);
  const end = useClose(project);
  const [open, setOpen] = useState<string | null>(null);
  if (!notes.length)
    return (
      <div className="card">
        <Empty title={t('تصمیم مهمی ثبت نشده', 'No important decision is recorded')} />
      </div>
    );
  return (
    <>
      <div className="laws">
        {[...notes].reverse().map((note) => (
          <motion.article
            key={note.id}
            layout="position"
            className={`card ${open === note.id ? 'open' : ''}`}
          >
            <button
              type="button"
              aria-expanded={open === note.id}
              onClick={() => setOpen(open === note.id ? null : note.id)}
            >
              <h3 dir="auto" className="line-up">
                {note.text}
              </h3>
              <time className="dim small">{day(note.at)}</time>
              <Icon name="down" size={16} />
            </button>
            <Fold open={open === note.id}>
              <div>
                {note.why && (
                  <p dir="auto" className="line-up muted">
                    {note.why}
                  </p>
                )}
                <Quote note={note} />
                <button type="button" className="btn sm quiet" onClick={() => end(note)}>
                  {t('دیگر معتبر نیست', 'No longer valid')}
                </button>
              </div>
            </Fold>
          </motion.article>
        ))}
      </div>
      <Past notes={past} />
    </>
  );
}

function Risks({
  page,
  notes,
  ended: past,
}: {
  page: PanelProjectPage;
  notes: Note[];
  ended: Note[];
}) {
  const { t } = useLang();
  const { state } = usePanel();
  const { short } = useFormat(state?.timeZone);
  const end = useClose(page.project);
  return (
    <>
      {notes.length ? (
        <div className="risks">
          {[...notes].reverse().map((note) => (
            <motion.article key={note.id} layout="position" className="card">
              <Icon name="warn" size={22} />
              <h3 dir="auto" className="line-up">
                {note.text}
              </h3>
              {note.why && (
                <p dir="auto" className="line-up muted">
                  {note.why}
                </p>
              )}
              <Quote note={note} />
              <footer>
                <time className="dim small">{short(note.at)}</time>
                <Delegate
                  page={page}
                  note={note}
                  words={t(
                    'لطفاً این ریسک را بررسی کن و بگو چطور برطرفش کنیم:',
                    'Please look into this risk and say how we can solve it:',
                  )}
                />
                <button type="button" className="btn sm quiet" onClick={() => end(note)}>
                  <Icon name="check" size={15} />
                  {t('برطرف شد', 'It’s solved')}
                </button>
              </footer>
            </motion.article>
          ))}
        </div>
      ) : (
        <div className="card">
          <Empty title={t('ریسکی ثبت نشده', 'No risk is recorded')} />
        </div>
      )}
      <Past notes={past} />
    </>
  );
}

function Past({ notes }: { notes: Note[] }) {
  const { t } = useLang();
  const { n } = useFormat();
  const [open, setOpen] = useState(false);
  if (!notes.length) return null;
  return (
    <div className="past">
      <button
        type="button"
        className="btn quiet"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="clock" size={16} />
        {t(`${n(notes.length)} مورد قبلی`, `${notes.length} from before`)}
      </button>
      <Fold open={open}>
        <ul>
          {notes.map((note) => (
            <li key={note.id} className="line-up">
              <s dir="auto">{note.text}</s>
              {note.closedBy && <small dir="auto">{note.closedBy}</small>}
            </li>
          ))}
        </ul>
      </Fold>
    </div>
  );
}
