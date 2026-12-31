'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Health, PanelProject } from '@trace/bridge';
import { Icon } from '../../../ui/icon';
import { Reveal } from '../../../ui/motion';
import { useLang } from '../../../ui/preferences';
import { AtWork } from './_ui/at-work';
import { usePanel } from './_ui/data';
import { statusOfTopic, useFormat } from './_ui/format';
import { Inbox, useDesks } from './_ui/inbox';
import { Bones, Empty, Logo, order, Seg } from './_ui/parts';
import { byUrgency, projectPath } from './_ui/projects';
import { River, RiverLegend } from './_ui/river';

type Filter = 'all' | Health['state'];

export default function OverviewPage() {
  const { t } = useLang();
  const { state, problem, history } = usePanel();
  const format = useFormat(state?.timeZone);
  const [filter, setFilter] = useState<Filter>('all');
  const [days, setDays] = useState<'14' | '30'>('30');
  // A phone has room for two weeks of stops.
  useEffect(() => {
    if (matchMedia('(max-width: 800px)').matches) setDays('14');
  }, []);
  const desks = useDesks();
  const projects = useMemo(() => [...(state?.projects ?? [])].sort(byUrgency), [state]);
  if (!state) return problem ? null : <Bones heights={[150, 360, 620]} />;
  if (!state.groups.length && !state.topics.length && !projects.length) return <FirstSteps />;
  const running = state.topics.filter((topic) => statusOfTopic(topic) === 'working');
  const newest = (history?.work ?? [])
    .filter((work) => work.live && work.status === 'done')
    .slice(-3)
    .reverse();
  const titles = new Map(projects.map((project) => [project.project, project.title]));
  const shown = projects.filter(
    (project) => filter === 'all' || (project.health?.state ?? 'on_track') === filter,
  );
  const waiting = desks.reduce((sum, desk) => sum + desk.entries.length, 0);
  return (
    <>
      <header className="hello rise">
        <p className="muted">{format.day(state.now)}</p>
        <Headline projects={projects} filter={filter} onFilter={setFilter} />
      </header>

      {running.length > 0 && (
        <div className="working rise" style={order(1)}>
          {running.map((topic) => (
            <AtWork key={`${topic.chatId}:${topic.topicId}`} topic={topic} />
          ))}
        </div>
      )}

      {desks.length > 0 && (
        <section className="block rise" style={{ ...order(2), marginTop: 34 }}>
          <div className="block-head">
            <h2>{t('منتظر شما', 'Waiting for you')}</h2>
            <span className="muted">
              {t(`${format.n(waiting)} مورد`, `${waiting} ${waiting === 1 ? 'item' : 'items'}`)}
            </span>
          </div>
          <Inbox desks={desks} />
        </section>
      )}

      {projects.length > 0 && (
        <section className="block rise" style={order(4)}>
          <div className="block-head">
            <h2>{t('مسیر پروژه‌ها', 'Where projects have been')}</h2>
            <div className="actions">
              <RiverLegend />
              <Seg
                label={t('بازه', 'Period')}
                value={days}
                onChange={setDays}
                options={[
                  ['14', t('دو هفته', '14 days')],
                  ['30', t('یک ماه', '30 days')],
                ]}
              />
            </div>
          </div>
          {shown.length ? (
            <River projects={shown} days={Number(days)} />
          ) : (
            <div className="card">
              <Empty title={t('هیچ پروژه‌ای در این وضعیت نیست', 'No project is in this state')}>
                <button type="button" className="btn" onClick={() => setFilter('all')}>
                  {t('همهٔ پروژه‌ها', 'All projects')}
                </button>
              </Empty>
            </div>
          )}
        </section>
      )}

      {newest.length > 0 && (
        <section className="block">
          <div className="block-head">
            <h2>{t('تازه‌ترین چیزهایی که مردم می‌بینند', 'Newest things people can see')}</h2>
            <Link className="btn sm quiet" href="/app/reports">
              {t('همهٔ گزارش‌ها', 'All reports')}
              <Icon name="arrow" size={15} className="flip" />
            </Link>
          </div>
          <div className="trio">
            {newest.map((work, i) => (
              <Reveal key={`${work.project}-${work.id}`} delay={i * 90}>
                <Link className="card fresh" href={projectPath(work.project)}>
                  <span>
                    <Logo project={work.project} title={titles.get(work.project)} size={30} />
                    <b className="one" dir="auto">
                      {titles.get(work.project) ?? work.project}
                    </b>
                    <time className="dim small" suppressHydrationWarning>
                      {format.ago(work.at, state.now)}
                    </time>
                  </span>
                  <h3 dir="auto" className="line-up">
                    {work.title}
                  </h3>
                  <p dir="auto" className="line-up clamp" style={{ '--lines': 4 } as CSSProperties}>
                    {work.result}
                  </p>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** How everything stands, in one sentence you can press. */
function Headline({
  projects,
  filter,
  onFilter,
}: {
  projects: PanelProject[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const { t } = useLang();
  const format = useFormat();
  const of = (state: Health['state']) =>
    projects.filter((project) => (project.health?.state ?? 'on_track') === state);
  const [stuck, risk, fine] = [of('stuck'), of('at_risk'), of('on_track')];
  if (!projects.length)
    return <h1>{t('هنوز پروژه‌ای خوانده نشده', 'No project has been read yet')}</h1>;
  if (!stuck.length && !risk.length)
    return <h1>{t('همهٔ پروژه‌ها در مسیرند', 'Every project is on track')}</h1>;
  const names = {
    stuck: t('گیر کرده', 'stuck'),
    at_risk: t('در خطر', 'at risk'),
    on_track: t('در مسیر', 'on track'),
  };
  return (
    <h1 className={filter === 'all' ? '' : 'chosen'}>
      {(
        [
          ['stuck', stuck],
          ['at_risk', risk],
          ['on_track', fine],
        ] as const
      ).map(
        ([state, list]) =>
          list.length > 0 && (
            <button
              key={state}
              type="button"
              className={`word ${state}`}
              aria-pressed={filter === state}
              title={t('فقط همین‌ها را نشان بده', 'Show only these')}
              onClick={() => onFilter(filter === state ? 'all' : state)}
            >
              <span className="num">{format.n(list.length)}</span>
              <em>{names[state]}</em>
              <span className="logos">
                {list.slice(0, 6).map((project) => (
                  <Logo
                    key={project.project}
                    project={project.project}
                    title={project.title}
                    size={36}
                  />
                ))}
                {list.length > 6 && (
                  <span className="rest num">
                    {t(`+${format.n(list.length - 6)}`, `+${list.length - 6}`)}
                  </span>
                )}
              </span>
            </button>
          ),
      )}
    </h1>
  );
}

function FirstSteps() {
  const { t } = useLang();
  const { state } = usePanel();
  const online = Boolean(state?.runner.online);
  const ready = Boolean(state?.runner.projects.length);
  const steps = [
    {
      done: online,
      title: t('سرور وصل باشد', 'The server is connected'),
      text: online
        ? state!.runner.name
        : t('سرور را روشن کنید؛ خودش وصل می‌شود.', 'Turn the server on; it connects by itself.'),
    },
    {
      done: ready,
      title: t('یک پروژه روشن باشد', 'A project is switched on'),
      text: ready
        ? state!.runner.projects.join(t('، ', ', '))
        : t('از فهرست پروژه‌های سرور انتخاب کنید.', 'Choose one from the server’s projects.'),
      link: ['/app/projects', t('پروژه‌ها', 'Projects')],
    },
    {
      done: false,
      title: t('یک گروه تلگرام وصل شود', 'A Telegram group is connected'),
      text: t('کد بگیرید و در گروه بفرستید.', 'Get a code and send it in the group.'),
      link: ['/app/groups?connect=1', t('وصل کردن گروه', 'Connect a group')],
    },
  ];
  const next = steps.findIndex((step) => !step.done);
  return (
    <div className="start">
      <header className="hello rise">
        <h1>{t('سه قدم تا اولین کار', 'Three steps to the first task')}</h1>
        <p className="muted">
          {t(
            'هر قدم که انجام شود، خط همین‌جا جلو می‌رود.',
            'The line moves on by itself as soon as a step is done.',
          )}
        </p>
      </header>
      <ol className="steps">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className={`rise ${step.done ? 'done' : i === next ? 'next' : ''}`}
            style={order(i + 1)}
          >
            <i>{step.done && <Icon name="check" size={16} />}</i>
            <div>
              <h2>{step.title}</h2>
              <p className="muted">{step.text}</p>
              {step.link && !step.done && (
                <Link className={`btn ${i === next ? 'primary' : ''}`} href={step.link[0]!}>
                  <span>{step.link[1]}</span>
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
