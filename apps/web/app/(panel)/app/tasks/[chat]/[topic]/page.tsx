'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Facts, PanelTask, PanelTopic } from '@trace/bridge';
import { Icon, Mark, type IconName } from '../../../../../../ui/icon';
import { useLang } from '../../../../../../ui/preferences';
import { getJson, usePanel } from '../../../_ui/data';
import { statusOfTask, statusOfTopic, useFormat, type Status } from '../../../_ui/format';
import { Count, Empty, Face, Logo, order, Prose, quick, StateTag } from '../../../_ui/parts';
import { projectPath } from '../../../_ui/projects';

const icons: Record<Status, IconName> = {
  waiting: 'shield',
  question: 'chat',
  failed: 'x',
  working: 'agent',
  shipped: 'check',
  done: 'check',
};

export default function TopicPage() {
  const { t } = useLang();
  const { chat, topic: topicId } = useParams<{ chat: string; topic: string }>();
  const { state, version } = usePanel();
  const [topic, setTopic] = useState<PanelTopic | null>(null);
  const [missing, setMissing] = useState(false);
  // The list refreshes every few seconds; the full story is only fetched again when it changed.
  const fresh = useMemo(() => {
    const found = state?.topics.find(
      (item) =>
        String(item.chatId) === decodeURIComponent(chat) && String(item.topicId) === topicId,
    );
    return found
      ? JSON.stringify(found.tasks.map((task) => [task.id, task.state, task.attempts]))
      : '';
  }, [state, chat, topicId]);
  useEffect(() => {
    let current = true;
    getJson<PanelTopic>(`/api/panel/topic?chat=${chat}&topic=${topicId}`)
      .then((value) => current && setTopic(value))
      .catch((error: Error) => current && error.message === 'not-found' && setMissing(true));
    return () => {
      current = false;
    };
  }, [chat, topicId, fresh, version]);

  if (missing)
    return (
      <Empty title={t('این تاپیک پیدا نشد', 'This topic wasn’t found')}>
        <Link className="btn" href="/app/tasks">
          {t('همهٔ کارها', 'All tasks')}
        </Link>
      </Empty>
    );
  if (!topic)
    return (
      <div className="conversation-bones" role="status">
        {[54, 120, 330].map((height, i) => (
          <div key={height}>
            <span className="bone" />
            <span className="bone" style={{ height, maxWidth: i ? undefined : 260 }} />
          </div>
        ))}
      </div>
    );
  return <Story topic={topic} />;
}

function Story({ topic }: { topic: PanelTopic }) {
  const { t } = useLang();
  const { state } = usePanel();
  const known = state?.projects.some((project) => project.project === topic.project);
  const now = state?.now ?? Date.now();
  const { n } = useFormat();
  // People come for the newest answer; what was before it is one press away.
  const [all, setAll] = useState(false);
  const newest = topic.tasks.map((task) => task.kind).lastIndexOf('request');
  const before = all ? 0 : Math.max(newest, 0);
  return (
    <div className="conversation">
      <header className="who small-who rise">
        <Logo project={topic.project} title={topic.title} size={54} />
        <div>
          <h1 dir="auto" className="line-up">
            {topic.title}
          </h1>
          <p className="muted">
            {known ? (
              <Link className="link" href={projectPath(topic.project)}>
                {t('صفحهٔ پروژه', 'Project page')}
              </Link>
            ) : (
              <bdi>{topic.project}</bdi>
            )}
            {' · '}
            <bdi>{topic.group}</bdi>
          </p>
        </div>
        <StateTag status={statusOfTopic(topic)} />
      </header>
      <div className="telling">
        <div>
          {before > 0 && (
            <button type="button" className="btn earlier rise" onClick={() => setAll(true)}>
              <Icon name="clock" size={16} />
              {t(
                `${n(before)} درخواست قبلی`,
                `${before} earlier ${before === 1 ? 'request' : 'requests'}`,
              )}
            </button>
          )}
          <ol className="story">
            <AnimatePresence initial={false}>
              {topic.tasks.slice(before).map((task, i) => (
                <Beats key={task.id} task={task} now={now} i={i} />
              ))}
            </AnimatePresence>
          </ol>
          <Reply topic={topic} />
        </div>
        <Aside topic={topic} />
      </div>
    </div>
  );
}

function Beat({
  icon,
  tone = '',
  quiet = false,
  i = 0,
  children,
}: {
  icon: ReactNode;
  tone?: string;
  quiet?: boolean;
  i?: number;
  children: ReactNode;
}) {
  return (
    <motion.li
      layout="position"
      className={`beat ${tone} ${quiet ? 'quiet' : ''} rise`}
      style={order(Math.min(i, 5) + 1)}
      initial={false}
      exit={{ opacity: 0 }}
      transition={quick}
    >
      <i>{icon}</i>
      <div>{children}</div>
    </motion.li>
  );
}

function Beats({ task, now, i }: { task: PanelTask; now: number; i: number }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [busy, setBusy] = useState(false);
  const status = statusOfTask(task);
  const run = async (action: Parameters<typeof act>[0], done: string) => {
    setBusy(true);
    await act(action, done);
    setBusy(false);
  };
  const icon = (name: IconName) => <Icon name={name} size={16} />;
  return (
    <>
      {task.kind === 'request' ? (
        <Beat i={i} icon={<Face name={task.author} size={34} />} tone="person">
          <div className="said">
            <header>
              <b dir="auto">{task.author}</b>
              <time className="dim small" suppressHydrationWarning>
                {format.short(task.createdAt)}
                {t('، ', ', ')}
                {format.clock(task.createdAt)}
              </time>
            </header>
            <Long text={task.text || t('(فقط فایل)', '(files only)')} />
            <Pictures
              items={task.files.map((file, index) =>
                file.image
                  ? {
                      src: `/api/panel/file/${task.id}/${index}`,
                      label: t('عکس درخواست', 'Attached image'),
                    }
                  : { file: file.name },
              )}
            />
          </div>
        </Beat>
      ) : (
        <Beat i={i} quiet icon={icon(task.kind === 'ship' ? 'shield' : 'x')}>
          <b dir="auto">{task.author}</b>{' '}
          {task.kind === 'ship'
            ? t('انتشار را تأیید کرد', 'confirmed shipping')
            : t('گفت منتشر نشود', 'chose not to ship')}
          {' · '}
          {format.clock(task.createdAt)}
        </Beat>
      )}

      {task.state === 'cancelled' && (
        <Beat i={i} quiet icon={icon('x')}>
          {task.outcome === 'stopped'
            ? t(
                'متوقف شد. چیزی منتشر نشد، ولی شاید تغییر نیمه‌کاره‌ای مانده باشد',
                'Stopped. Nothing was released, but half-finished changes may remain',
              )
            : t('لغو شد', 'Cancelled')}
        </Beat>
      )}
      {task.state === 'expired' && (
        <Beat i={i} quiet tone="failed" icon={icon('clock')}>
          {t('بعد از یک هفته تلاش بسته شد', 'Closed after a week of trying')}
        </Beat>
      )}
      {status === 'working' && (
        <Beat i={i} tone="live" icon={<Mark size={20} />}>
          <div className={`thinking ${task.state === 'running' ? 'on' : ''}`}>
            <span suppressHydrationWarning>
              <b>
                {task.state === 'running'
                  ? t('ایجنت مشغول است', 'The agent is working')
                  : task.attempts
                    ? t(
                        `ایجنت جواب نداد، ${format.n(task.attempts)} بار امتحان شد`,
                        `The agent didn’t answer, tried ${task.attempts}×`,
                      )
                    : t('در صف', 'Queued')}
              </b>
              {task.state === 'running' && (
                <small className="num">{format.span(now - (task.startedAt ?? now))}</small>
              )}
              {task.lastError && <small dir="auto">{task.lastError.slice(0, 140)}</small>}
            </span>
            <span className="actions">
              {task.state === 'queued' && task.attempts > 0 && (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { type: 'retry', taskId: task.id },
                      t('دوباره امتحان می‌شود', 'Trying again'),
                    )
                  }
                >
                  {t('همین الان امتحان کن', 'Try now')}
                </button>
              )}
              {['sent', 'running'].includes(task.state) && task.kind === 'request' && (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { type: 'stop', taskId: task.id },
                      t('خواسته شد متوقف شود', 'Asked it to stop'),
                    )
                  }
                >
                  {t('توقف', 'Stop')}
                </button>
              )}
              {task.state === 'queued' && task.kind === 'request' && (
                <button
                  type="button"
                  className="btn sm quiet"
                  disabled={busy}
                  onClick={() =>
                    void run({ type: 'cancel', taskId: task.id }, t('لغو شد', 'Cancelled'))
                  }
                >
                  {t('لغو', 'Cancel')}
                </button>
              )}
            </span>
          </div>
        </Beat>
      )}
      {task.message && task.kind !== 'decline' && (
        <Beat i={i + 1} tone={status} icon={icon(icons[status])}>
          <div className="answered">
            <header>
              <b>{t('ایجنت', 'Agent')}</b>
              <StateTag status={task.confirmedBy ? 'done' : status} />
              <time className="dim small" suppressHydrationWarning>
                {task.finishedAt && format.clock(task.finishedAt)}
                {task.startedAt &&
                  task.finishedAt &&
                  t(
                    `، بعد از ${format.span(task.finishedAt - task.startedAt)}`,
                    `, after ${format.span(task.finishedAt - task.startedAt)}`,
                  )}
              </time>
            </header>
            <Films task={task} />
            <Pictures
              items={task.images.map((caption, index) => ({
                src: `/api/panel/file/${task.id}/r${index}`,
                label: caption || t('تصویر نتیجه', 'Picture of the result'),
                caption,
              }))}
            />
            <Long text={task.message} />
            {task.links.length > 0 && (
              <div className="links">
                {task.links.map((link) => (
                  <a key={link} className="btn sm" href={link} target="_blank" rel="noreferrer">
                    <Icon name="link" size={14} />
                    <span className="ltr one">{link.replace(/^https?:\/\//, '')}</span>
                  </a>
                ))}
              </div>
            )}
            {task.reasons.length > 0 && (
              <ul className="why">
                {task.reasons.map((reason) => (
                  <li key={reason} dir="auto" className="line-up">
                    <Icon name="shield" size={15} />
                    {reason}
                  </li>
                ))}
              </ul>
            )}
            {task.state === 'confirm' && (
              <div className="actions">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { type: 'confirm', taskId: task.id },
                      t('تأیید شد، در حال انتشار', 'Confirmed, shipping now'),
                    )
                  }
                >
                  <span>{t('تأیید و انتشار', 'Confirm and ship')}</span>
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { type: 'decline', taskId: task.id },
                      t('منتشر نمی‌شود', 'It won’t ship'),
                    )
                  }
                >
                  {t('منتشر نشود', 'Don’t ship')}
                </button>
              </div>
            )}
          </div>
        </Beat>
      )}
    </>
  );
}

/** Videos play here when the bot may hand them out again, otherwise in Telegram. */
function Films({ task }: { task: PanelTask }) {
  const { t } = useLang();
  const { n } = useFormat();
  if (!task.videos?.length) return null;
  return (
    <div className="films">
      {task.videos.map((video, i) => (
        <figure key={i}>
          {video.playable ? (
            <video
              src={`/api/panel/file/${task.id}/v${i}`}
              controls
              playsInline
              preload="metadata"
              aria-label={video.caption || t('ویدیوی نتیجه', 'Video of the result')}
            />
          ) : (
            <span className="film-away">
              <Icon name="play" size={26} />
              {t(
                'این ویدیو بزرگ است و در خود تلگرام پخش می‌شود',
                'This video is large and plays in Telegram itself',
              )}
            </span>
          )}
          <figcaption dir="auto" className="line-up">
            {video.caption}
            {video.seconds > 0 && (
              <span className="dim">
                {video.caption && ' · '}
                {t(`${n(video.seconds)} ثانیه`, `${video.seconds}s`)}
              </span>
            )}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** A long message starts folded, so one answer never hides the rest of the story. */
function Long({ text }: { text: string }) {
  const { t } = useLang();
  const long = text.length > 900 || text.split('\n').length > 16;
  const [open, setOpen] = useState(false);
  return (
    <>
      <motion.div
        className={`long ${long && !open ? 'cut' : ''}`}
        initial={false}
        animate={{ height: long && !open ? 230 : 'auto' }}
        transition={{ duration: 0.45, ease: quick.ease }}
      >
        <Prose text={text} />
      </motion.div>
      {long && (
        <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('جمع کن', 'Show less') : t('ادامهٔ متن', 'Read on')}
          <Icon name="down" size={15} />
        </button>
      )}
    </>
  );
}

function Aside({ topic }: { topic: PanelTopic }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const facts = topic.tasks.filter((task) => task.facts).at(-1)?.facts;
  const karchin = topic.tasks.some((task) => task.karchin);
  const people = [
    ...new Set(topic.tasks.filter((task) => task.kind === 'request').map((task) => task.author)),
  ];
  const time = topic.tasks.reduce(
    (sum, task) => sum + (task.startedAt && task.finishedAt ? task.finishedAt - task.startedAt : 0),
    0,
  );
  return (
    <aside className="facts rise" style={order(3)}>
      {facts && facts.files > 0 && <Changed facts={facts} />}
      <dl>
        <div>
          <dt>{t('چه کسانی خواستند', 'Who asked')}</dt>
          <dd>
            <span className="faces">
              {people.map((name) => (
                <Face key={name} name={name} size={30} />
              ))}
            </span>
            <span>
              {people.map((name, i) => (
                <span key={name}>
                  {i > 0 && t('، ', ', ')}
                  <bdi>{name}</bdi>
                </span>
              ))}
            </span>
          </dd>
        </div>
        {time > 0 && (
          <div>
            <dt>{t('زمان کار ایجنت', 'Agent time')}</dt>
            <dd className="num">{format.span(time)}</dd>
          </div>
        )}
        <div>
          <dt>{t('شروع', 'Started')}</dt>
          <dd>
            {format.day(topic.tasks[0]!.createdAt)}
            {t('، ', ', ')}
            {format.clock(topic.tasks[0]!.createdAt)}
          </dd>
        </div>
        <div>
          <dt>{t('کارچین', 'KarChin')}</dt>
          <dd>{karchin ? t('ثبت شده', 'Logged') : t('ثبت نشده', 'Not logged')}</dd>
        </div>
      </dl>
      {topic.link && (
        <a className="btn" href={topic.link} target="_blank" rel="noreferrer">
          <Icon name="link" size={15} />
          {t('گفت‌وگوی کامل در T3', 'Full conversation in T3')}
        </a>
      )}
    </aside>
  );
}

function Changed({ facts }: { facts: Facts }) {
  const { t } = useLang();
  const { n } = useFormat();
  const lines = facts.additions + facts.deletions || 1;
  return (
    <div className="changed">
      <b className="num">
        <Count value={facts.files} />
      </b>
      <span>{t('فایل تغییر کرد', facts.files === 1 ? 'file changed' : 'files changed')}</span>
      <div className="share" aria-hidden>
        <motion.i
          initial={{ flexGrow: 0 }}
          animate={{ flexGrow: facts.additions / lines }}
          transition={{ duration: 0.9, ease: quick.ease, delay: 0.3 }}
        />
        <motion.i
          initial={{ flexGrow: 0 }}
          animate={{ flexGrow: facts.deletions / lines }}
          transition={{ duration: 0.9, ease: quick.ease, delay: 0.3 }}
        />
      </div>
      <small className="num">
        <span className="plus">
          {t(`${n(facts.additions)} خط تازه`, `${n(facts.additions)} new`)}
        </span>
        <span className="minus">
          {t(`${n(facts.deletions)} خط حذف`, `${n(facts.deletions)} removed`)}
        </span>
      </small>
      {facts.areas.length > 0 && (
        <ul>
          {facts.areas.slice(0, 5).map((area) => (
            <li key={area} className="one ltr">
              {area === '/' ? t('ریشهٔ پروژه', 'project root') : area}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Item = { src: string; label: string; caption?: string } | { file: string };

function Pictures({ items }: { items: Item[] }) {
  const { t } = useLang();
  const [open, setOpen] = useState<{ src: string; label: string } | null>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  if (!items.length) return null;
  const shown = items.filter((item): item is Exclude<Item, { file: string }> => 'src' in item);
  return (
    <>
      {shown.length > 0 && (
        <div
          className="shots"
          style={{ '--n': shown.length === 4 ? 2 : Math.min(shown.length, 3) } as CSSProperties}
        >
          {shown.map((item, index) => (
            <figure key={index}>
              <button
                type="button"
                aria-label={`${t('بزرگ دیدن', 'Enlarge')}: ${item.label}`}
                onClick={() => {
                  setOpen(item);
                  viewer.current?.showModal();
                }}
              >
                <img src={item.src} alt={item.label} loading="lazy" />
              </button>
              {item.caption && (
                <figcaption dir="auto" className="line-up">
                  {item.caption}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      <div className="links">
        {items.map(
          (item, index) =>
            'file' in item && (
              <span className="tag" key={index}>
                <Icon name="report" size={15} />
                <span dir="auto">{item.file}</span>
              </span>
            ),
        )}
      </div>
      <dialog
        className="photo"
        ref={viewer}
        onClick={() => viewer.current?.close()}
        aria-label={open?.label ?? t('عکس', 'Image')}
      >
        {open && <img src={open.src} alt={open.label} />}
      </dialog>
    </>
  );
}

function Reply({ topic }: { topic: PanelTopic }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!state?.groups.some((group) => group.chatId === topic.chatId))
    return (
      <p className="muted" style={{ marginTop: 20 }}>
        {t('گروه این تاپیک دیگر وصل نیست.', 'This topic’s group is no longer connected.')}
      </p>
    );
  const asked = statusOfTopic(topic) === 'question';
  const send = async () => {
    setBusy(true);
    const { ok } = await act(
      { type: 'send', chatId: topic.chatId, topicId: topic.topicId, text },
      t('فرستاده شد', 'Sent'),
    );
    setBusy(false);
    if (ok) setText('');
  };
  return (
    <div className="composer-place">
      <form
        className={`composer rise ${asked ? 'asked' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          dir="auto"
          rows={1}
          value={text}
          maxLength={8000}
          aria-label={t('ادامهٔ گفت‌وگو', 'Continue the conversation')}
          placeholder={
            asked
              ? t('جواب ایجنت را بنویسید', 'Answer the agent')
              : t('ادامه بدهید یا چیزی را اصلاح کنید', 'Continue, or correct something')
          }
          title={t('در همین تاپیک تلگرام هم دیده می‌شود', 'Also appears in this Telegram topic')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && text.trim())
              void send();
          }}
        />
        <button
          type="submit"
          className="btn primary icon"
          disabled={busy || !text.trim()}
          aria-label={t('بفرست', 'Send')}
        >
          {busy ? <span className="spin" /> : <Icon name="send" size={17} className="flip" />}
        </button>
      </form>
    </div>
  );
}
