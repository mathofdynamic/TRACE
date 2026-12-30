'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PanelTask, PanelTopic } from '@trace/bridge';
import { Icon, type IconName } from '../../../../../../ui/icon';
import { useLang } from '../../../../../../ui/preferences';
import { getJson, usePanel } from '../../../_ui/data';
import { statusOfTask, statusOfTopic, useFormat, type Status } from '../../../_ui/format';
import { Bones, Empty, Face, order, StateBadge } from '../../../_ui/parts';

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
  const format = useFormat(state?.timeZone);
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
  useEffect(() => {
    const crumb = document.getElementById('crumb');
    if (crumb) crumb.textContent = topic?.title ?? '';
  }, [topic]);

  if (missing)
    return (
      <section className="card">
        <Empty icon="search" title={t('این تاپیک پیدا نشد', 'This topic wasn’t found')}>
          <Link className="btn" href="/app/tasks">
            {t('همهٔ کارها', 'All tasks')}
          </Link>
        </Empty>
      </section>
    );
  if (!topic) return <Bones />;
  const facts = topic.tasks.filter((task) => task.facts).at(-1)?.facts;
  const karchin = topic.tasks
    .map((task) => task.karchin)
    .filter(Boolean)
    .at(-1);
  const people = [
    ...new Set(topic.tasks.filter((task) => task.kind === 'request').map((task) => task.author)),
  ];
  return (
    <>
      <div className="head rise">
        <div>
          <h1 dir="auto">{topic.title}</h1>
          <p>
            <bdi>{topic.project}</bdi> · <bdi>{topic.group}</bdi>
          </p>
        </div>
        <StateBadge status={statusOfTopic(topic)} />
      </div>
      <div className="two" style={{ marginTop: 0 }}>
        <div>
          <div className="story">
            {topic.tasks.map((task) => (
              <TaskBeats key={task.id} task={task} now={state?.now ?? Date.now()} />
            ))}
          </div>
          <Reply topic={topic} />
        </div>
        <aside className="card rise" style={order(3)}>
          <div className="card-head">{t('در یک نگاه', 'At a glance')}</div>
          <dl className="kv">
            <div>
              <dt>{t('درخواست از', 'Asked by')}</dt>
              <dd>{people.join(t('، ', ', '))}</dd>
            </div>
            <div>
              <dt>{t('شروع', 'Started')}</dt>
              <dd>
                {format.short(topic.tasks[0]!.createdAt)}
                {t('، ', ', ')}
                {format.clock(topic.tasks[0]!.createdAt)}
              </dd>
            </div>
            {facts && (
              <>
                <div>
                  <dt>{t('فایل‌ها', 'Files')}</dt>
                  <dd className="num">{format.n(facts.files)}</dd>
                </div>
                <div>
                  <dt>{t('خط‌ها', 'Lines')}</dt>
                  <dd className="num ltr">
                    +{format.n(facts.additions)} −{format.n(facts.deletions)}
                  </dd>
                </div>
                {facts.branch && (
                  <div>
                    <dt>{t('شاخه', 'Branch')}</dt>
                    <dd className="ltr" style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}>
                      {facts.branch}
                    </dd>
                  </div>
                )}
              </>
            )}
            <div>
              <dt>{t('کارچین', 'KarChin')}</dt>
              <dd className={karchin ? '' : 'dim'}>
                {karchin ? t('ثبت شده', 'Logged') : t('ثبت نشده', 'Not logged')}
              </dd>
            </div>
            {topic.link && (
              <div>
                <dt>{t('گفت‌وگوی کامل', 'Full conversation')}</dt>
                <dd>
                  <a href={topic.link} target="_blank" rel="noreferrer">
                    {t('باز کردن در T3', 'Open in T3')}
                  </a>
                </dd>
              </div>
            )}
          </dl>
          {facts && facts.areas.length > 0 && (
            <div className="areas" aria-label={t('بخش‌های تغییرکرده', 'Changed parts')}>
              {facts.areas.map((area) => (
                <code key={area}>{area === '/' ? t('ریشهٔ پروژه', 'project root') : area}</code>
              ))}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function TaskBeats({ task, now }: { task: PanelTask; now: number }) {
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
  return (
    <>
      {task.kind === 'request' ? (
        <div className="beat rise">
          <i>
            <Icon name="chat" size={16} />
          </i>
          <div className="card bubble">
            <header>
              <Face name={task.author} />
              <b dir="auto">{task.author}</b>
              <time suppressHydrationWarning>
                {format.short(task.createdAt)} · {format.clock(task.createdAt)}
              </time>
            </header>
            <p className="text" dir="auto">
              {task.text || t('(فقط فایل)', '(files only)')}
            </p>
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
        </div>
      ) : (
        <div className="beat quiet rise">
          <i>
            <Icon name={task.kind === 'ship' ? 'shield' : 'x'} size={16} />
          </i>
          <span>
            <b dir="auto">{task.author}</b>{' '}
            {task.kind === 'ship'
              ? t('انتشار را تأیید کرد', 'confirmed shipping')
              : t('گفت منتشر نشود', 'chose not to ship')}
            {' · '}
            {format.clock(task.createdAt)}
          </span>
        </div>
      )}

      {task.state === 'cancelled' && (
        <div className="beat quiet rise">
          <i>
            <Icon name="x" size={16} />
          </i>
          {task.outcome === 'stopped'
            ? t(
                'متوقف شد. چیزی منتشر نشد، ولی شاید تغییر نیمه‌کاره‌ای مانده باشد',
                'Stopped. Nothing was released, but half-finished changes may remain',
              )
            : t('لغو شد', 'Cancelled')}
        </div>
      )}
      {task.state === 'expired' && (
        <div className="beat quiet failed rise">
          <i>
            <Icon name="clock" size={16} />
          </i>
          {t('بعد از یک هفته تلاش بسته شد', 'Closed after a week of trying')}
        </div>
      )}
      {status === 'working' && (
        <div className="beat quiet rise">
          <i>
            {task.state === 'running' ? <span className="spin" /> : <Icon name="clock" size={16} />}
          </i>
          <div className="actions" style={{ alignItems: 'center' }}>
            <span suppressHydrationWarning>
              {task.state === 'running'
                ? t(
                    `ایجنت مشغول است، ${format.span(now - (task.startedAt ?? now))}`,
                    `The agent is working, ${format.span(now - (task.startedAt ?? now))}`,
                  )
                : task.attempts
                  ? t(
                      `ایجنت جواب نداد، ${format.n(task.attempts)} بار امتحان شد`,
                      `The agent didn’t answer, tried ${task.attempts}×`,
                    )
                  : t('در صف', 'Queued')}
              {task.lastError && <span className="dim"> · {task.lastError.slice(0, 140)}</span>}
            </span>
            {task.state === 'queued' && task.attempts > 0 && (
              <button
                type="button"
                className="btn"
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
                className="btn quiet"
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
                className="btn quiet"
                disabled={busy}
                onClick={() =>
                  void run({ type: 'cancel', taskId: task.id }, t('لغو شد', 'Cancelled'))
                }
              >
                {t('لغو', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      )}
      {task.message && task.kind !== 'decline' && (
        <div className={`beat ${status} rise`}>
          <i>
            <Icon name={icons[status]} size={16} />
          </i>
          <div className="card bubble">
            <header>
              <b>Trace Agent</b>
              <StateBadge status={task.confirmedBy ? 'done' : status} />
              <time suppressHydrationWarning>
                {task.startedAt &&
                  task.finishedAt &&
                  `${format.span(task.finishedAt - task.startedAt)} · `}
                {task.finishedAt && format.clock(task.finishedAt)}
              </time>
            </header>
            <p className="text" dir="auto">
              {task.message}
            </p>
            <Pictures
              items={task.images.map((caption, index) => ({
                src: `/api/panel/file/${task.id}/r${index}`,
                label: caption || t('تصویر نتیجه', 'Picture of the result'),
                caption,
              }))}
            />
            {task.reasons.length > 0 && (
              <div className="ask" style={{ padding: 0, display: 'block' }}>
                <div className="why" style={{ marginTop: 10 }}>
                  {task.reasons.map((reason) => (
                    <span key={reason} dir="auto">
                      {reason}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {task.links.length > 0 && (
              <div className="links">
                {task.links.map((link) => (
                  <a key={link} href={link} target="_blank" rel="noreferrer">
                    <Icon name="link" size={14} />
                    <span className="ltr">{link.replace(/^https?:\/\//, '')}</span>
                  </a>
                ))}
              </div>
            )}
            {task.state === 'confirm' && (
              <div className="actions" style={{ marginTop: 14 }}>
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
                  {t('تأیید و انتشار', 'Confirm and ship')}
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
        </div>
      )}
    </>
  );
}

type Item = { src: string; label: string; caption?: string } | { file: string };

function Pictures({ items }: { items: Item[] }) {
  const { t } = useLang();
  const [open, setOpen] = useState<{ src: string; label: string } | null>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  if (!items.length) return null;
  return (
    <>
      <div className="shots">
        {items.map((item, index) =>
          'src' in item ? (
            <figure key={index}>
              <button
                type="button"
                aria-label={`${t('بزرگ دیدن', 'Enlarge')}: ${item.label}`}
                onClick={() => {
                  setOpen(item);
                  viewer.current?.showModal();
                }}
              >
                {}
                <img src={item.src} alt={item.label} loading="lazy" />
              </button>
              {item.caption && <figcaption dir="auto">{item.caption}</figcaption>}
            </figure>
          ) : (
            <span className="file" key={index}>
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
        {}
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
    <form
      className="card reply rise"
      style={{ ...order(4), marginTop: 20 }}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        className="input"
        style={{ minHeight: 84 }}
        dir="auto"
        value={text}
        maxLength={8000}
        aria-label={t('ادامهٔ گفت‌وگو', 'Continue the conversation')}
        placeholder={
          asked
            ? t('جواب ایجنت را بنویسید', 'Answer the agent')
            : t('ادامه بدهید یا چیزی را اصلاح کنید', 'Continue, or correct something')
        }
        onChange={(event) => setText(event.target.value)}
      />
      <div className="actions">
        <span className="dim">
          {t('در همین تاپیک تلگرام هم دیده می‌شود', 'Also appears in this Telegram topic')}
        </span>
        <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
          <Icon name="send" size={15} className="flip" />
          {t('بفرست', 'Send')}
        </button>
      </div>
    </form>
  );
}
