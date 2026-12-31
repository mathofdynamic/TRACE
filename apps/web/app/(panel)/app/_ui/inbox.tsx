'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  brief,
  type Goal,
  type Note,
  type PanelProject,
  type PanelTask,
  type PanelTopic,
} from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { lastMessage, lastTime, statusOfTopic, topicPath, useFormat } from './format';
import { usePlaces } from './new-request';
import { Fold, HealthTag, Logo, quick, StateTag } from './parts';
import { GoalDialog, projectPath, ReadyResult } from './projects';

type Entry =
  | { kind: 'topic'; key: string; topic: PanelTopic; confirm?: PanelTask }
  | { kind: 'result'; key: string; result: Goal['results'][number] }
  | { kind: 'note'; key: string; note: Note }
  | { kind: 'goal'; key: string; goal: Goal };
type Desk = { name: string; title: string; project?: PanelProject; entries: Entry[] };

const weight = (desk: Desk) =>
  desk.entries.reduce(
    (sum, entry) =>
      sum +
      (entry.kind === 'topic'
        ? statusOfTopic(entry.topic) === 'failed'
          ? 20
          : 1000
        : entry.kind === 'result'
          ? 50
          : entry.kind === 'note'
            ? 10
            : 1),
    desk.project?.health?.state === 'stuck'
      ? 500
      : desk.project?.health?.state === 'at_risk'
        ? 200
        : 0,
  );

/** Everything only a person can move, one project at a time. */
export function useDesks(): Desk[] {
  const { state } = usePanel();
  return useMemo(() => {
    if (!state) return [];
    const desks = new Map<string, Desk>();
    const desk = (name: string, title: string) => {
      const known = desks.get(name);
      if (known) return known;
      const made: Desk = { name, title, entries: [] };
      desks.set(name, made);
      return made;
    };
    for (const project of state.projects) {
      const { entries } = Object.assign(desk(project.project, project.title), { project });
      if (project.goal && !project.goal.suggested)
        for (const result of project.goal.results)
          if (result.state === 'ready')
            entries.push({ kind: 'result', key: `r${result.id}`, result });
      for (const note of project.waits) entries.push({ kind: 'note', key: note.id, note });
      if (project.goal?.suggested) entries.push({ kind: 'goal', key: 'goal', goal: project.goal });
    }
    for (const topic of state.topics) {
      const status = statusOfTopic(topic);
      // A failure somebody already saw stops asking for attention after two days.
      if (
        !['waiting', 'question', 'failed'].includes(status) ||
        (status === 'failed' && lastTime(topic) < state.now - 48 * 3_600_000)
      )
        continue;
      desk(topic.project || topic.title, topic.title).entries.unshift({
        kind: 'topic',
        key: `t${topic.chatId}:${topic.topicId}`,
        topic,
        confirm: topic.tasks.find((task) => task.state === 'confirm'),
      });
    }
    return [...desks.values()]
      .filter((item) => item.entries.length)
      .sort((a, b) => weight(b) - weight(a));
  }, [state]);
}

export function Inbox({ desks }: { desks: Desk[] }) {
  const { t } = useLang();
  const { n } = useFormat();
  const [chosen, setChosen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const at = Math.max(
    desks.findIndex((desk) => desk.name === chosen),
    0,
  );
  const desk = desks[at];
  if (!desk) return null;
  const go = (step: number) => setChosen(desks[(at + step + desks.length) % desks.length]!.name);
  return (
    <section className="inbox card" aria-label={t('منتظر شما', 'Waiting for you')}>
      <div className="dock" role="tablist" aria-label={t('پروژه‌ها', 'Projects')}>
        {desks.map((item) => (
          <button
            key={item.name}
            type="button"
            role="tab"
            aria-selected={item === desk}
            aria-label={`${item.title}: ${n(item.entries.length)}`}
            title={item.title}
            onClick={() => {
              setChosen(item.name);
              setAll(false);
            }}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
              if (step) go(document.documentElement.dir === 'rtl' ? -step : step);
            }}
          >
            {item === desk && (
              <motion.span
                className="dock-on"
                layoutId="inbox"
                transition={{ type: 'spring', stiffness: 420, damping: 36 }}
              />
            )}
            <Logo project={item.name} title={item.title} size={40} />
            <b className="num">{n(item.entries.length)}</b>
          </button>
        ))}
      </div>
      <motion.div layout="size" className="inbox-body" transition={quick}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={desk.name}
            className="case"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10, transition: { duration: 0.16 } }}
            transition={quick}
          >
            <header>
              <Logo project={desk.name} title={desk.title} size={60} />
              <h3 dir="auto" className="line-up">
                {desk.project ? (
                  <Link href={projectPath(desk.name)}>{desk.title}</Link>
                ) : (
                  desk.title
                )}
              </h3>
              <HealthTag health={desk.project?.health ?? null} />
              {desk.project?.health && (
                <p dir="auto" className="line-up">
                  {desk.project.health.why}
                </p>
              )}
              {desk.project && (
                <Link className="btn sm quiet" href={projectPath(desk.name)}>
                  {t('صفحهٔ پروژه', 'Project page')}
                  <Icon name="arrow" size={15} className="flip" />
                </Link>
              )}
            </header>
            <ul>
              <AnimatePresence initial={false}>
                {desk.entries.slice(0, all ? undefined : 3).map((entry, i) => (
                  <motion.li
                    key={entry.key}
                    layout="position"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0, transition: { ...quick, delay: 0.05 * i } }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.24 } }}
                  >
                    <Item entry={entry} desk={desk} />
                  </motion.li>
                ))}
              </AnimatePresence>
              {desk.entries.length > 3 && !all && (
                <li>
                  <button type="button" className="more" onClick={() => setAll(true)}>
                    {t(
                      `${n(desk.entries.length - 3)} مورد دیگر`,
                      `${desk.entries.length - 3} more`,
                    )}
                    <Icon name="down" size={15} />
                  </button>
                </li>
              )}
            </ul>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </section>
  );
}

function Item({ entry, desk }: { entry: Entry; desk: Desk }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const run = async (action: Parameters<typeof act>[0], done: string) => {
    setBusy(true);
    await act(action, done);
    setBusy(false);
  };
  if (entry.kind === 'goal') {
    const { goal } = entry;
    return (
      <Row
        kicker={t('هدف پیشنهادی', 'Suggested goal')}
        text={goal.text}
        note={t(
          `با ${format.n(goal.results.length)} نتیجه که می‌شود دید`,
          `With ${goal.results.length} results anybody can check`,
        )}
        actions={
          <>
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() =>
                void run(
                  {
                    type: 'goal',
                    project: desk.name,
                    text: goal.text,
                    results: goal.results.map(({ id, text }) => ({ id, text })),
                  },
                  t('هدف تأیید شد', 'Goal accepted'),
                )
              }
            >
              <Icon name="check" size={16} />
              {t('همین است', 'That’s it')}
            </button>
            <button type="button" className="btn sm quiet" onClick={() => setEditing(true)}>
              {t('ببینم و عوض کنم', 'Review and change')}
            </button>
          </>
        }
      >
        <GoalDialog
          project={desk.name}
          goal={goal}
          open={editing}
          onClose={() => setEditing(false)}
        />
      </Row>
    );
  }
  if (entry.kind === 'result')
    return (
      <Row
        kicker={t('به این نتیجه رسیده‌ایم؟', 'Did we reach this?')}
        text={entry.result.text}
        note={entry.result.proof}
        actions={<ReadyResult project={desk.name} result={entry.result} />}
      />
    );
  if (entry.kind === 'note') {
    const days = Math.floor((state!.now - entry.note.at) / 86_400_000);
    return (
      <Row
        kicker={
          days > 0
            ? t(`${format.n(days)} روز منتظر`, `Waiting ${days}d`)
            : t('از امروز منتظر', 'Waiting since today')
        }
        late={days >= 7}
        text={entry.note.text}
        note={entry.note.why}
        reply={{ about: entry.note.text, project: desk.name }}
        actions={
          <button
            type="button"
            className="btn sm quiet"
            disabled={busy}
            onClick={() =>
              void run(
                { type: 'close_note', project: desk.name, note: entry.note.id },
                t('ثبت شد', 'Saved'),
              )
            }
          >
            <Icon name="check" size={16} />
            {t('انجام شده', 'Already done')}
          </button>
        }
      />
    );
  }
  const { topic, confirm } = entry;
  return (
    <Row
      kicker={<StateTag status={statusOfTopic(topic)} />}
      text={brief(lastMessage(topic) ?? topic.tasks.at(-1)!.text, 260)}
      note={confirm?.reasons.map((reason) => brief(reason, 90)).join('، ')}
      actions={
        confirm ? (
          <>
            <button
              type="button"
              className="btn sm primary"
              disabled={busy}
              onClick={() =>
                void run(
                  { type: 'confirm', taskId: confirm.id },
                  t('تأیید شد، در حال انتشار', 'Confirmed, shipping now'),
                )
              }
            >
              <span>{t('تأیید و انتشار', 'Confirm and ship')}</span>
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() =>
                void run(
                  { type: 'decline', taskId: confirm.id },
                  t('منتشر نمی‌شود', 'It won’t ship'),
                )
              }
            >
              {t('منتشر نشود', 'Don’t ship')}
            </button>
          </>
        ) : (
          <Link className="btn sm" href={topicPath(topic)}>
            {statusOfTopic(topic) === 'question'
              ? t('جواب بدهید', 'Answer')
              : t('ببینید چه شد', 'See what happened')}
          </Link>
        )
      }
    />
  );
}

function Row({
  kicker,
  text,
  note,
  actions,
  reply,
  late = false,
  children,
}: {
  kicker: ReactNode;
  text: string;
  note?: string | null;
  actions: ReactNode;
  reply?: { about: string; project: string };
  late?: boolean;
  children?: ReactNode;
}) {
  const { t } = useLang();
  const [answering, setAnswering] = useState(false);
  const place = usePlaces().find((item) => item.project === reply?.project && item.topicId !== 0);
  return (
    <article className="todo">
      <small className={late ? 'late' : ''}>{kicker}</small>
      <p dir="auto" className="line-up">
        {text}
      </p>
      {note && (
        <p dir="auto" className="line-up muted small">
          {note}
        </p>
      )}
      <div className="actions">
        {reply && place && (
          <button
            type="button"
            className="btn sm"
            aria-expanded={answering}
            onClick={() => setAnswering(!answering)}
          >
            <Icon name="chat" size={16} />
            {t('جواب می‌دهم', 'Answer')}
          </button>
        )}
        {actions}
      </div>
      {reply && place && (
        <Fold open={answering}>
          <Answer place={place} about={reply.about} onDone={() => setAnswering(false)} />
        </Fold>
      )}
      {children}
    </article>
  );
}

/** Goes to the project's own agent as a request, with what it is about. */
export function Answer({
  place,
  about,
  onDone,
}: {
  place: ReturnType<typeof usePlaces>[number];
  about: string;
  onDone: () => void;
}) {
  const { t } = useLang();
  const { act } = usePanel();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="answer"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const { ok } = await act(
          {
            type: 'send',
            chatId: place.chatId,
            topicId: place.topicId,
            text: `${t('دربارهٔ', 'About')} «${about}»:\n\n${text.trim()}`,
          },
          t(`برای ایجنت ${place.title} فرستاده شد`, `Sent to the agent of ${place.title}`),
        );
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <textarea
        className="input"
        dir="auto"
        autoFocus
        rows={2}
        maxLength={6000}
        value={text}
        aria-label={t('جواب شما', 'Your answer')}
        placeholder={t(
          'تصمیم یا جواب شما. ایجنت همین پروژه آن را می‌گیرد و ادامه می‌دهد.',
          'Your decision or answer. This project’s agent gets it and goes on.',
        )}
        onChange={(event) => setText(event.target.value)}
      />
      <button className="btn sm primary" disabled={busy || !text.trim()}>
        {busy ? <span className="spin" /> : <Icon name="send" size={15} className="flip" />}
        <span>{t('بفرست', 'Send')}</span>
      </button>
    </form>
  );
}
