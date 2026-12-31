'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import type { PanelProject } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { useFormat } from '../_ui/format';
import { Bones, Empty, HealthTag, Logo, order, quick } from '../_ui/parts';
import { byUrgency, projectPath } from '../_ui/projects';

export default function ProjectsPage() {
  const { t } = useLang();
  const { state, problem, act } = usePanel();
  const { n } = useFormat();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  if (!state) return problem ? null : <Bones heights={[80, 260, 260]} />;
  const { runner, projects } = state;
  const known = [...projects].sort(byUrgency);
  const fresh = runner.projects.filter(
    (name) => !projects.some((project) => project.project === name),
  );
  const found = runner.candidates.filter((name) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const enable = async (name: string) => {
    setBusy(name);
    const { ok } = await act(
      { type: 'enable_project', name },
      t(`${name} روشن می‌شود`, `Switching on ${name}`),
    );
    // The server answers a moment later through its own connection.
    setTimeout(() => setBusy((current) => (current === name ? null : current)), ok ? 6_000 : 0);
  };
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('پروژه‌ها', 'Projects')}</h1>
          <p>
            {t(
              `${n(known.length || runner.projects.length)} محصولی که ایجنت‌ها رویشان کار می‌کنند.`,
              `${known.length || runner.projects.length} products the agents work on.`,
            )}
          </p>
        </div>
      </div>
      {known.length > 0 && (
        <div className="gallery">
          {known.map((project, i) => (
            <Portrait key={project.project} project={project} i={i} />
          ))}
        </div>
      )}
      {!runner.projects.length && (
        <div className="card">
          <Empty title={t('هنوز پروژه‌ای روشن نیست', 'No project is switched on')} />
        </div>
      )}
      {fresh.length > 0 && (
        <section className="block">
          <div className="block-head">
            <h2>{t('روشن، بدون گفت‌وگوی خوانده‌شده', 'Switched on, no conversation read yet')}</h2>
          </div>
          <ul className="shelf">
            {fresh.map((name) => (
              <li key={name} className="card">
                <Logo project={name} size={30} />
                <span className="one">
                  {name === 'general' ? t('دستیار General', 'Assistant in General') : name}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="block">
        <div className="block-head">
          <h2>{t('روی سرور پیدا شد', 'Found on the server')}</h2>
          {runner.candidates.length > 6 && (
            <label className="search" style={{ flex: '0 1 300px' }}>
              <Icon name="search" size={16} />
              <input
                type="search"
                value={query}
                placeholder={t('نام پروژه', 'Project name')}
                aria-label={t('جست‌وجوی پروژه', 'Search projects')}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
        </div>
        {found.length ? (
          <ul className="shelf">
            <AnimatePresence initial={false} mode="popLayout">
              {found.map((name) => (
                <motion.li
                  key={name}
                  layout
                  className="card"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
                  transition={quick}
                >
                  <Icon name="folder" size={18} />
                  <span className="one ltr">{name}</span>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={!runner.online || busy !== null}
                    onClick={() => void enable(name)}
                  >
                    {busy === name && <span className="spin" />}
                    {t('روشن کن', 'Switch on')}
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        ) : (
          <p className="muted">
            {query
              ? t('چیزی پیدا نشد', 'Nothing found')
              : t('پروژهٔ دیگری روی سرور نیست', 'No other projects on the server')}
          </p>
        )}
      </section>
    </>
  );
}

/** A product with its face, its state and how far it is. */
function Portrait({ project, i }: { project: PanelProject; i: number }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const { goal } = project;
  const rank = { done: 0, ready: 1, open: 2 };
  const stations = [...(goal?.results ?? [])].sort((a, b) => rank[a.state] - rank[b.state]);
  const done = stations.filter((station) => station.state === 'done').length;
  return (
    <Link
      className="card portrait rise"
      style={order(Math.min(i, 9))}
      href={projectPath(project.project)}
    >
      <Logo project={project.project} title={project.title} size={54} />
      <HealthTag health={project.health} />
      <h2 dir="auto" className="one line-up">
        {project.title}
      </h2>
      <p dir="auto" className="line-up muted clamp" style={{ '--lines': 3 } as CSSProperties}>
        {project.about}
      </p>
      <span className={`path ${goal?.suggested ? 'draft' : ''}`} aria-hidden>
        {stations.map((station) => (
          <i key={station.id} className={station.state} />
        ))}
      </span>
      <small className="muted">
        {goal && !goal.suggested
          ? t(
              `${format.n(done)} از ${format.n(stations.length)} قدم تا هدف`,
              `${done} of ${stations.length} steps to the goal`,
            )
          : goal
            ? t('هدفش منتظر تأیید شماست', 'Its goal waits for your yes')
            : t('هنوز هدفی ندارد', 'No goal yet')}
        <span suppressHydrationWarning>
          {project.lastWorkAt ? format.ago(project.lastWorkAt, state!.now) : ''}
        </span>
      </small>
    </Link>
  );
}
