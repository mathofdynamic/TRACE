'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { eachTopic, type PanelGroup } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { useFormat } from '../_ui/format';
import { Bones, Dialog, Empty, order, Pick } from '../_ui/parts';

export default function GroupsPage() {
  return (
    <Suspense fallback={<Bones />}>
      <Groups />
    </Suspense>
  );
}

function Groups() {
  const { t } = useLang();
  const { state, problem } = usePanel();
  const [open, setOpen] = useState(useSearchParams().get('connect') === '1');
  if (!state) return problem ? null : <Bones />;
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('گروه‌های تلگرام', 'Telegram groups')}</h1>
          <p>
            {t(
              'گروه به یک پروژه وصل است، یا هر تاپیکش به پروژهٔ خودش. هر عضو گروه می‌تواند کار بفرستد.',
              'A group belongs to one project, or each of its topics to its own. Every member can send work.',
            )}
          </p>
        </div>
        <button type="button" className="btn primary" onClick={() => setOpen(true)}>
          <Icon name="plus" size={16} />
          {t('وصل کردن گروه', 'Connect a group')}
        </button>
      </div>
      {state.groups.length ? (
        <div className="grid">
          {state.groups.map((group, i) => (
            <GroupCard key={group.chatId} group={group} i={i + 1} />
          ))}
        </div>
      ) : (
        <section className="card rise" style={order(1)}>
          <Empty icon="group" title={t('هنوز گروهی وصل نیست', 'No group is connected yet')}>
            <p>
              {t(
                'یک کد می‌گیرید و در گروه می‌فرستید. کمتر از یک دقیقه.',
                'You get a code and send it in the group. Less than a minute.',
              )}
            </p>
            <button type="button" className="btn primary" onClick={() => setOpen(true)}>
              {t('وصل کردن گروه', 'Connect a group')}
            </button>
          </Empty>
        </section>
      )}
      <Connect open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const half = Array.from({ length: 48 }, (_, i) => i * 30);

function GroupCard({ group, i }: { group: PanelGroup; i: number }) {
  const { t } = useLang();
  const { act, state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [asking, setAsking] = useState(false);
  const count = state!.topics.filter((topic) => topic.chatId === group.chatId).length;
  const each = group.project === eachTopic;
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
  return (
    <section className="card group rise" style={order(i)}>
      <div className="card-head">
        <span dir="auto">{group.title || t('گروه بی‌نام', 'Unnamed group')}</span>
        <span className="muted">
          {each ? t('هر تاپیک، پروژهٔ خودش', 'One project per topic') : group.project}
        </span>
      </div>
      {each && group.topics.length < 2 && (
        <div className="set">
          <p>
            {t(
              'در هر تاپیک یک پیام بنویسید تا اینجا دیده شود.',
              'Write a message in each topic and it shows up here.',
            )}
          </p>
        </div>
      )}
      {group.topics.map((topic) => (
        <div className="set" key={topic.topicId}>
          {topic.topicId ? (
            <h3 dir="auto">{topic.title}</h3>
          ) : (
            <div>
              <h3 dir="auto">{topic.title}</h3>
              <p>
                {t(
                  'با پروژهٔ general، دستیار جواب می‌دهد و کارها را به تاپیک‌ها می‌سپارد',
                  'With the project “general”, an assistant answers and passes work on to the topics',
                )}
              </p>
            </div>
          )}
          <Pick
            end
            label={t(`پروژهٔ ${topic.title}`, `Project of ${topic.title}`)}
            value={topic.project ?? ''}
            options={[
              ['', t('وصل نیست', 'Not connected')],
              ...[
                ...new Set([...state!.runner.projects, ...(topic.project ? [topic.project] : [])]),
              ].map((name): [string, string] => [name, name]),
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
        </div>
      ))}
      <div className="set">
        <div>
          <h3>{t('گزارش روزانه در گروه', 'Daily report in the group')}</h3>
          <p>{t('روزهای بدون کار، پیامی نمی‌آید', 'Quiet days get no message')}</p>
        </div>
        <div className="actions">
          {group.reportOn && (
            <Pick
              end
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
      </div>
      <div className="set">
        <p>
          {t(
            `${format.n(count)} تاپیک در دو هفتهٔ اخیر`,
            `${count} ${count === 1 ? 'topic' : 'topics'} in the last two weeks`,
          )}
        </p>
        <button type="button" className="btn quiet" onClick={() => setAsking(true)}>
          {t('قطع اتصال', 'Disconnect')}
        </button>
      </div>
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
              {t('کد بگیر', 'Get a code')}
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
              {joined ? t('تمام', 'Done') : t('بعداً', 'Later')}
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
