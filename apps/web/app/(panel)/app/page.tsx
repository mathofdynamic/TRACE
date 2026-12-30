'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { addDays, brief, buildReport, dayOf, startOfDay, type PanelTopic } from '@trace/bridge';
import { Icon } from '../../../ui/icon';
import { useLang } from '../../../ui/preferences';
import { usePanel } from './_ui/data';
import { lastMessage, lastTime, statusOfTopic, topicPath, useFormat } from './_ui/format';
import { Bones, ChartLegend, DayChart, Empty, order, StateBadge, TopicRow } from './_ui/parts';

const urgency = { waiting: 0, question: 1, failed: 2, working: 3, shipped: 4, done: 5 };

export default function TodayPage() {
  const { t } = useLang();
  const router = useRouter();
  const { state, problem } = usePanel();
  const format = useFormat(state?.timeZone);
  const view = useMemo(() => {
    if (!state) return null;
    const { now, timeZone, topics } = state;
    const today = dayOf(now, timeZone);
    const report = (day: string) =>
      buildReport(topics, startOfDay(day, timeZone), startOfDay(addDays(day, 1), timeZone));
    const by = (...wanted: string[]) =>
      topics
        .filter((topic) => wanted.includes(statusOfTopic(topic)))
        .sort((a, b) => lastTime(b) - lastTime(a));
    return {
      need: by('waiting', 'question', 'failed')
        .filter(
          // A failure someone already saw stops asking for attention after two days.
          (topic) => statusOfTopic(topic) !== 'failed' || lastTime(topic) > now - 48 * 3_600_000,
        )
        .sort((a, b) => urgency[statusOfTopic(a)] - urgency[statusOfTopic(b)]),
      working: by('working'),
      finished: by('shipped', 'done').filter((topic) => dayOf(lastTime(topic), timeZone) === today),
      totals: report(today).totals,
      bars: Array.from({ length: 14 }, (_, i) => {
        const day = addDays(today, i - 13);
        const { shipped, done } = report(day).totals;
        return { key: day, label: format.short(startOfDay(day, timeZone)), shipped, done };
      }),
    };
  }, [state, format]);

  if (!state || !view) return problem ? null : <Bones />;
  if (!state.groups.length && !state.topics.length) return <FirstSteps />;
  const { totals } = view;
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{format.day(state.now)}</h1>
          <p>
            {view.need.length
              ? t(
                  `${format.n(view.need.length)} مورد منتظر شماست`,
                  `${view.need.length} ${view.need.length === 1 ? 'thing needs' : 'things need'} you`,
                )
              : view.working.length
                ? t(
                    'چیزی منتظر شما نیست، ایجنت‌ها مشغول کارند',
                    'Nothing needs you; the agents are working',
                  )
                : t('همه‌چیز مرتب است', 'All clear')}
          </p>
        </div>
      </div>

      {view.need.length > 0 && (
        <section
          className="card rise"
          style={order(1)}
          aria-label={t('منتظر شما', 'Waiting for you')}
        >
          {view.need.map((topic) => (
            <Ask key={`${topic.chatId}:${topic.topicId}`} topic={topic} />
          ))}
        </section>
      )}

      {state.overlaps
        .filter((overlap) => overlap.at > state.now - 24 * 3_600_000 && overlap.topics.length === 2)
        .slice(0, 2)
        .map((overlap) => (
          <div
            className="note rise"
            style={{ ...order(2), marginTop: 16, marginBottom: 0 }}
            key={overlap.at}
          >
            <Icon name="branch" />
            <span>
              {t('دو کار یک فایل را تغییر داده‌اند: ', 'Two tasks changed the same file: ')}
              {overlap.topics.map((topic, i) => (
                <span key={topic.topicId}>
                  {i > 0 && t(' و ', ' and ')}
                  <Link
                    href={topicPath(topic)}
                    style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}
                  >
                    {topic.title}
                  </Link>
                </span>
              ))}
              {' · '}
              <span className="ltr dim">{overlap.files[0]}</span>
            </span>
          </div>
        ))}

      <section
        className="card metrics rise"
        style={{ ...order(2), marginTop: 16 }}
        aria-label={t('آمار امروز', 'Today in numbers')}
      >
        <div>
          <span>{t('درخواست', 'Requests')}</span>
          <b className="num">{format.n(totals.requests)}</b>
        </div>
        <div>
          <span>{t('منتشرشده', 'Shipped')}</span>
          <b className="num">{format.n(totals.shipped)}</b>
        </div>
        <div>
          <span>{t('فایل تغییرکرده', 'Files changed')}</span>
          <b className="num">{format.n(totals.files)}</b>
        </div>
        <div>
          <span>{t('زمان معمول تا جواب', 'Usual time to an answer')}</span>
          <b className="num">{totals.medianMs === null ? '—' : format.span(totals.medianMs)}</b>
        </div>
      </section>

      <div className="two">
        <div className="stack">
          {view.working.length > 0 && (
            <section className="card rise" style={order(3)}>
              <div className="card-head">{t('در حال انجام', 'In progress')}</div>
              {view.working.map((topic) => (
                <TopicRow key={`${topic.chatId}:${topic.topicId}`} topic={topic} />
              ))}
            </section>
          )}
          <section className="card rise" style={order(4)}>
            <div className="card-head">
              {t('تمام‌شده‌های امروز', 'Finished today')}
              <Link className="muted" href="/app/tasks">
                {t('همهٔ کارها', 'All tasks')}
              </Link>
            </div>
            {view.finished.length ? (
              view.finished.map((topic) => (
                <TopicRow key={`${topic.chatId}:${topic.topicId}`} topic={topic} />
              ))
            ) : (
              <Empty
                icon="check"
                title={t('امروز هنوز کاری تمام نشده', 'Nothing finished yet today')}
              />
            )}
          </section>
        </div>
        <section className="card rise" style={order(5)}>
          <div className="card-head">{t('دو هفتهٔ اخیر', 'Last two weeks')}</div>
          <DayChart bars={view.bars} onPick={(day) => router.push(`/app/reports?day=${day}`)} />
          <div style={{ padding: '0 18px 16px' }}>
            <ChartLegend />
          </div>
        </section>
      </div>
    </>
  );
}

function Ask({ topic }: { topic: PanelTopic }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [busy, setBusy] = useState(false);
  const status = statusOfTopic(topic);
  const waiting = topic.tasks.find((task) => task.state === 'confirm');
  const answer = async (type: 'confirm' | 'decline', done: string) => {
    if (!waiting) return;
    setBusy(true);
    await act({ type, taskId: waiting.id }, done);
    setBusy(false);
  };
  return (
    <article className="ask">
      <h3>
        <Link href={topicPath(topic)} dir="auto">
          {topic.title}
        </Link>
        <StateBadge status={status} />
        <small className="dim" suppressHydrationWarning style={{ fontWeight: 400 }}>
          <bdi>{topic.project}</bdi> · {format.ago(lastTime(topic), state!.now)}
        </small>
      </h3>
      <div>
        <p dir="auto">{brief(lastMessage(topic) ?? topic.tasks.at(-1)!.text, 260)}</p>
        {waiting && waiting.reasons.length > 0 && (
          <div className="why">
            {waiting.reasons.slice(0, 4).map((reason) => (
              <span key={reason} dir="auto">
                {brief(reason, 90)}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="actions">
        {waiting ? (
          <>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() =>
                void answer('confirm', t('تأیید شد، در حال انتشار', 'Confirmed, shipping now'))
              }
            >
              {t('تأیید و انتشار', 'Confirm and ship')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void answer('decline', t('منتشر نمی‌شود', 'It won’t ship'))}
            >
              {t('منتشر نشود', 'Don’t ship')}
            </button>
          </>
        ) : (
          <Link className="btn" href={topicPath(topic)}>
            {status === 'question'
              ? t('جواب بدهید', 'Answer')
              : t('ببینید چه شد', 'See what happened')}
          </Link>
        )}
      </div>
    </article>
  );
}

function FirstSteps() {
  const { t } = useLang();
  const { state } = usePanel();
  const online = Boolean(state?.runner.online);
  const ready = Boolean(state?.runner.projects.length);
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('سه قدم تا اولین کار', 'Three steps to the first task')}</h1>
          <p>
            {t(
              'هر قدم که انجام شود، همین‌جا تیک می‌خورد.',
              'Each step is ticked here as soon as it’s done.',
            )}
          </p>
        </div>
      </div>
      <section className="card steps rise" style={order(1)}>
        <div className={online ? 'ok' : ''}>
          <div>
            <h3>{t('سرور وصل باشد', 'The server is connected')}</h3>
            <p>
              {online
                ? state!.runner.name
                : t(
                    'سرور را روشن کنید؛ خودش وصل می‌شود.',
                    'Turn the server on; it connects by itself.',
                  )}
            </p>
          </div>
        </div>
        <div className={ready ? 'ok' : ''}>
          <div>
            <h3>{t('یک پروژه روشن باشد', 'A project is switched on')}</h3>
            <p>
              {ready
                ? state!.runner.projects.join(t('، ', ', '))
                : t(
                    'از فهرست پروژه‌های سرور انتخاب کنید.',
                    'Choose one from the server’s projects.',
                  )}
            </p>
          </div>
          <Link className="btn" href="/app/projects">
            {t('پروژه‌ها', 'Projects')}
          </Link>
        </div>
        <div>
          <div>
            <h3>{t('یک گروه تلگرام وصل شود', 'A Telegram group is connected')}</h3>
            <p>{t('کد بگیرید و در گروه بفرستید.', 'Get a code and send it in the group.')}</p>
          </div>
          <Link className="btn primary" href="/app/groups?connect=1">
            {t('وصل کردن گروه', 'Connect a group')}
          </Link>
        </div>
      </section>
      <h2 className="section-title rise" style={order(2)}>
        {t('بعد، در گروه این‌طور بنویسید', 'Then write in the group like this')}
      </h2>
      <div className="samples rise" style={order(3)}>
        {(
          [
            [
              t('یک تغییر', 'A change'),
              t(
                'دکمهٔ خرید روی موبایل خیلی کوچیکه، بزرگش کن',
                'The buy button is tiny on phones, make it bigger',
              ),
              t('انجام می‌شود، بررسی می‌شود و منتشر می‌شود.', 'It gets done, checked and shipped.'),
            ],
            [
              t('یک عکس', 'A screenshot'),
              t('این قسمت رو ببین، نوشته‌ها روی هم افتاده', 'Look at this part, the text overlaps'),
              t(
                'ایجنت عکس را می‌بیند و جایش را پیدا می‌کند.',
                'The agent looks at it and finds the place.',
              ),
            ],
            [
              t('یک سؤال', 'A question'),
              t('چرا ایمیل سفارش‌ها دیر می‌رسه؟', 'Why do order emails arrive late?'),
              t(
                'جواب می‌گیرید، بدون این‌که چیزی عوض شود.',
                'You get an answer, and nothing is changed.',
              ),
            ],
          ] as const
        ).map(([title, ask, then]) => (
          <div className="card" key={title}>
            <b>{title}</b>
            <q>{ask}</q>
            <p>
              <Icon name="check" size={16} />
              {then}
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
