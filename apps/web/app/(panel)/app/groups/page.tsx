'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { brief, eachTopic, type PanelGroup, type PanelTopic } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { lastMessage, lastTime, statusOfTopic, topicPath, useFormat } from '../_ui/format';
import { Bones, Dialog, directionOf, Empty, Face, Logo, order, Pick } from '../_ui/parts';

export default function GroupsPage() {
  return (
    <Suspense fallback={<Bones heights={[80, 520]} />}>
      <Groups />
    </Suspense>
  );
}

function Groups() {
  const { t } = useLang();
  const { state, problem } = usePanel();
  const [open, setOpen] = useState(useSearchParams().get('connect') === '1');
  if (!state) return problem ? null : <Bones heights={[80, 520]} />;
  const groups = [...state.groups].sort((a, b) => b.topics.length - a.topics.length);
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('گروه‌های تلگرام', 'Telegram groups')}</h1>
          <p>
            {t(
              'هر تاپیک با یک سیم به پروژه‌اش وصل است. هر چه آنجا بنویسند، به ایجنت همان پروژه می‌رسد.',
              'Each topic is wired to its project. Whatever people write there reaches that project’s agent.',
            )}
          </p>
        </div>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <Icon name="plus" size={16} />
          {t('وصل کردن گروه', 'Connect a group')}
        </button>
      </div>
      {groups.length ? (
        groups.map((group, i) => <Board key={group.chatId} group={group} i={i + 1} />)
      ) : (
        <div className="card rise" style={order(1)}>
          <Empty title={t('هنوز گروهی وصل نیست', 'No group is connected yet')}>
            <p>
              {t(
                'یک کد می‌گیرید و در گروه می‌فرستید. کمتر از یک دقیقه.',
                'You get a code and send it in the group. Less than a minute.',
              )}
            </p>
            <button type="button" className="btn primary" onClick={() => setOpen(true)}>
              <span>{t('وصل کردن گروه', 'Connect a group')}</span>
            </button>
          </Empty>
        </div>
      )}
      <Connect open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const half = Array.from({ length: 48 }, (_, i) => i * 30);

function Board({ group, i }: { group: PanelGroup; i: number }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [asking, setAsking] = useState(false);
  const each = group.project === eachTopic;
  // A project is called what its topic is called, also before its memory exists.
  const names = new Map([
    ...group.topics.flatMap(
      ({ topicId, project, title }): Array<[string, string]> =>
        topicId && project ? [[project, title]] : [],
    ),
    ...state!.projects.map((project): [string, string] => [project.project, project.title]),
  ]);
  const times = half.includes(group.reportAt)
    ? half
    : [...half, group.reportAt].sort((a, b) => a - b);
  const report = (on: boolean, at: number) =>
    act(
      { type: 'report', chatId: group.chatId, on, at },
      on
        ? t(`گزارش هر روز ساعت ${format.minutes(at)}`, `Daily report at ${format.minutes(at)}`)
        : t('گزارش خاموش شد', 'Report turned off'),
    );
  const wired = group.topics.filter((topic) => topic.project).length;
  const heard = new Map(
    state!.topics
      .filter((topic) => topic.chatId === group.chatId)
      .map((topic) => [topic.topicId, topic]),
  );
  // What needs a wire comes first, then the places where something happened last.
  const rows = [...group.topics].sort(
    (a, b) =>
      Number(Boolean(a.project)) - Number(Boolean(b.project)) ||
      (heard.has(b.topicId) ? lastTime(heard.get(b.topicId)!) : 0) -
        (heard.has(a.topicId) ? lastTime(heard.get(a.topicId)!) : 0),
  );
  return (
    <section className="board card rise" style={order(i)}>
      <header>
        <span className="plane">
          <Icon name="send" size={24} className="flip" />
        </span>
        <div>
          <h2 dir="auto" className="line-up">
            {group.title || t('گروه بی‌نام', 'Unnamed group')}
          </h2>
          <p className="muted">
            {each
              ? t(
                  `${format.n(wired)} تاپیک از ${format.n(group.topics.length)} تا وصل است`,
                  `${wired} of ${group.topics.length} topics are wired`,
                )
              : t('همهٔ گروه روی یک پروژه', 'The whole group is on one project')}
          </p>
        </div>
        <div className="report-set">
          <span>
            <b>{t('گزارش روزانه', 'Daily report')}</b>
            <small>
              {group.reportOn
                ? t('جمعه‌ها خلاصهٔ هفته هم می‌آید', 'On Fridays the week comes too')
                : t('خاموش است', 'It is off')}
            </small>
          </span>
          {group.reportOn && (
            <Pick
              end
              small
              label={t('ساعت گزارش', 'Report time')}
              value={String(group.reportAt)}
              options={times.map((at) => [String(at), format.minutes(at)])}
              onChange={(at) => void report(true, Number(at))}
            />
          )}
          <button
            type="button"
            className="switch"
            role="switch"
            aria-checked={group.reportOn}
            aria-label={t('گزارش روزانه', 'Daily report')}
            onClick={() => void report(!group.reportOn, group.reportAt)}
          />
        </div>
        <button type="button" className="btn sm quiet" onClick={() => setAsking(true)}>
          {t('قطع اتصال', 'Disconnect')}
        </button>
      </header>
      {each ? (
        <ul className="wires">
          {rows.map((topic, k) => (
            <Wire
              key={topic.topicId}
              group={group}
              topic={topic}
              heard={heard.get(topic.topicId)}
              names={names}
              i={k}
            />
          ))}
          {group.topics.length < 2 && (
            <li className="hint muted">
              {t(
                'در هر تاپیک یک پیام بنویسید تا سیمش اینجا پیدا شود.',
                'Write a message in each topic, and its wire shows up here.',
              )}
            </li>
          )}
        </ul>
      ) : (
        <ul className="wires single">
          <li>
            <span className="talk">
              <Icon name="chat" size={18} />
              <span>
                <b>{t('همهٔ تاپیک‌ها', 'Every topic')}</b>
                <small>
                  {t(
                    `${format.n(heard.size)} گفت‌وگو در دو هفته`,
                    `${heard.size} ${heard.size === 1 ? 'conversation' : 'conversations'} in two weeks`,
                  )}
                </small>
              </span>
            </span>
            <i className={`wire ${heard.size ? 'warm' : ''}`}>
              <span />
            </i>
            <span className="btn sm end">
              <Logo project={group.project} title={names.get(group.project)} size={24} />
              {group.project}
            </span>
          </li>
        </ul>
      )}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('گروه قطع شود؟', 'Disconnect this group?')}
      >
        <p>
          {t(
            'پیام‌های گروه دیگر کار حساب نمی‌شوند و کارهای در صف لغو می‌شوند. سابقه می‌ماند و هر وقت بخواهید دوباره وصل می‌شود.',
            'Its messages will no longer count as work, and queued tasks are cancelled. The history stays, and you can connect it again any time.',
          )}
        </p>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={() => setAsking(false)}>
            {t('نه', 'Keep it')}
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={async () => {
              await act(
                { type: 'unpair', chatId: group.chatId },
                t('گروه قطع شد', 'Group disconnected'),
              );
              setAsking(false);
            }}
          >
            {t('قطع کن', 'Disconnect')}
          </button>
        </div>
      </Dialog>
    </section>
  );
}

/** One topic: what was said there last, and the agent it reaches. */
function Wire({
  group,
  topic,
  heard,
  names,
  i,
}: {
  group: PanelGroup;
  topic: PanelGroup['topics'][number];
  heard: PanelTopic | undefined;
  names: Map<string, string>;
  i: number;
}) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const last = heard?.tasks.filter((task) => task.kind === 'request').at(-1);
  const busy = heard && statusOfTopic(heard) === 'working';
  // The answer says more about a topic than the question; greetings say nothing.
  const answer =
    heard && lastMessage(heard)?.replace(/^\s*(?:سلام|hi|hello)[^\n.!]*[\n.!]\s*/i, '');
  const words = (working: boolean | undefined) =>
    brief((working ? last?.text : answer || last?.text) || t('(فایل)', '(files)'), 90);
  // Light only runs where something really happened.
  const warm = busy || (heard && lastTime(heard) > state!.now - 24 * 3_600_000);
  const said = last && (
    <small className="one line-up" dir={directionOf(words(busy))}>
      {busy && t('ایجنت مشغول است: ', 'The agent is on it: ')}
      {words(busy)}
    </small>
  );
  const inside = (
    <>
      {last ? <Face name={last.author} size={34} /> : <Icon name="chat" size={18} />}
      <span>
        <b className="one line-up" dir="auto">
          {topic.title}
        </b>
        {said ?? (
          <small className="one line-up">
            {topic.project
              ? t('هنوز چیزی گفته نشده', 'Nothing was said yet')
              : t('پیام‌هایش به هیچ ایجنتی نمی‌رسد', 'Its messages reach no agent')}
          </small>
        )}
      </span>
    </>
  );
  const options = [
    ...new Set([...state!.runner.projects, ...(topic.project ? [topic.project] : [])]),
  ];
  return (
    <li className={`${topic.project ? '' : 'loose'} rise`} style={order(Math.min(i, 10))}>
      {heard ? (
        <Link className="talk" href={topicPath(heard)}>
          {inside}
        </Link>
      ) : (
        <span className="talk">{inside}</span>
      )}
      <i
        className={`wire ${warm ? 'warm' : ''} ${busy ? 'busy' : ''}`}
        style={{ '--i': i } as CSSProperties}
      >
        <span />
      </i>
      <Pick
        end
        small
        label={t(`پروژهٔ ${topic.title}`, `Project of ${topic.title}`)}
        value={topic.project ?? ''}
        lead={(name) =>
          name ? (
            <Logo project={name} title={names.get(name)} size={24} />
          ) : (
            <span className="no-logo">
              <Icon name="plus" size={14} />
            </span>
          )
        }
        options={[
          ['', topic.project ? t('وصل نباشد', 'Not connected') : t('وصل کنید', 'Connect it')],
          ...options.map((name): [string, string] => [
            name,
            name === 'general' ? t('دستیار', 'Assistant') : (names.get(name) ?? name),
          ]),
        ]}
        onChange={(name) =>
          void act(
            {
              type: 'link',
              chatId: group.chatId,
              topicId: topic.topicId,
              project: name || null,
            },
            name
              ? t(`«${topic.title}» وصل شد`, `“${topic.title}” is connected`)
              : t(`«${topic.title}» قطع شد`, `“${topic.title}” is disconnected`),
          )
        }
      />
    </li>
  );
}

function Connect({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLang();
  const { state, act, say, refresh } = usePanel();
  const projects = state?.runner.projects ?? [];
  const [chosen, setChosen] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const before = useRef(new Map<number, string>());
  const project = chosen === eachTopic || projects.includes(chosen) ? chosen : (projects[0] ?? '');
  // A group is new when it was not there, or belonged to another project, when the code was made.
  const joined = code
    ? state?.groups.find((group) => before.current.get(group.chatId) !== group.project)
    : undefined;
  useEffect(() => {
    if (!open || !code || joined) return;
    const timer = setInterval(() => void refresh(), 2_000);
    return () => clearInterval(timer);
  }, [open, code, joined, refresh]);
  const get = async () => {
    setBusy(true);
    before.current = new Map(state?.groups.map((group) => [group.chatId, group.project]));
    const result = await act({ type: 'pair', project });
    setBusy(false);
    if (result.ok && result.code) setCode(result.code);
  };
  const close = () => {
    setCode(null);
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} title={t('وصل کردن گروه', 'Connect a group')}>
      {!projects.length ? (
        <p>
          {t(
            'اول در بخش «پروژه‌ها» یک پروژه را روشن کنید.',
            'First switch on a project under Projects.',
          )}
        </p>
      ) : !code ? (
        <>
          <p className="muted">
            {t('در گروه، تاپیک‌ها را روشن کنید و ', 'In the group, turn on Topics and add ')}
            <span className="ltr">@trace_agent_bot</span>
            {t(
              ' را ادمین کنید، با اجازهٔ «مدیریت تاپیک‌ها».',
              ' as an admin with “Manage topics”.',
            )}
          </p>
          <div>
            <p style={{ marginBottom: 6, fontWeight: 520 }}>
              {t('این گروه روی کدام پروژه کار کند؟', 'Which project is this group for?')}
            </p>
            <Pick
              label={t('پروژه', 'Project')}
              value={project}
              onChange={setChosen}
              lead={(name) =>
                name === eachTopic ? (
                  <Icon name="branch" size={18} />
                ) : (
                  <Logo project={name} size={22} />
                )
              }
              options={[
                ...projects.map((name): [string, string] => [name, name]),
                [eachTopic, t('چند پروژه، هر تاپیک یکی', 'Several, one per topic')],
              ]}
            />
          </div>
          <div className="dialog-foot">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void get()}
            >
              <span>{t('کد بگیر', 'Get a code')}</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{t('این پیام را در گروه بفرستید:', 'Send this message in the group:')}</p>
          <div className="code">
            /pair {code}
            <button
              type="button"
              className="btn icon"
              aria-label={t('کپی', 'Copy')}
              onClick={async () => {
                await navigator.clipboard.writeText(`/pair ${code}`).then(
                  () => say(t('کپی شد', 'Copied')),
                  () => say(t('کپی نشد، دستی بنویسید', 'Couldn’t copy, please type it')),
                );
              }}
            >
              <Icon name="copy" size={16} />
            </button>
          </div>
          <div className={`wait ${joined ? 'ok' : ''}`} role="status">
            {joined ? <Icon name="check" /> : <span className="spin" />}
            {joined
              ? t(`«${joined.title}» وصل شد`, `“${joined.title}” is connected`)
              : t('منتظر پیام شما در گروه…', 'Waiting for your message in the group…')}
          </div>
          <div className="dialog-foot">
            <button type="button" className={`btn ${joined ? 'primary' : ''}`} onClick={close}>
              <span>{joined ? t('تمام', 'Done') : t('بعداً', 'Later')}</span>
            </button>
          </div>
          {!joined && (
            <p className="dim">
              {t('کد یک بار و تا ۲۴ ساعت کار می‌کند.', 'The code works once, for 24 hours.')}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
