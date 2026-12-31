'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { addDays, dayOf, startOfDay, type PanelHistory, type PanelProject } from '@trace/bridge';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { statusOfTopic, useFormat } from './format';
import { HealthTag, Logo, quick } from './parts';
import { projectPath, Ring } from './projects';

type Work = PanelHistory['work'][number];
type Stop = { day: number; at: number; work: Work[] };

/**
 * Every project is a line through the last days. A stop is a day with finished work and grows
 * with it; the line runs on to today, and fades where nothing happened since.
 */
export function River({ projects, days }: { projects: PanelProject[]; days: number }) {
  const { t } = useLang();
  const { state, history } = usePanel();
  const format = useFormat(state?.timeZone);
  const { now, timeZone } = state!;
  const view = useMemo(() => {
    const today = dayOf(now, timeZone);
    const first = startOfDay(addDays(today, 1 - days), timeZone);
    const place = (at: number) => Math.floor((at - first + 3_600_000) / 86_400_000);
    const stops = new Map<string, Stop[]>();
    for (const work of history?.work ?? []) {
      const day = place(work.at);
      if (day < 0 || day >= days) continue;
      const list = stops.get(work.project) ?? [];
      const known = list.find((stop) => stop.day === day);
      if (known) known.work.push(work);
      else list.push({ day, at: first + day * 86_400_000, work: [work] });
      stops.set(work.project, list);
    }
    const step = days > 20 ? 5 : 3;
    const marks = Array.from({ length: days }, (_, i) => i).filter(
      (i) => (days - 1 - i) % step === 0,
    );
    return { first, stops, marks };
    // Only the day matters here, not every second of `now`.
  }, [history, days, timeZone, dayOf(now, timeZone)]);
  const x = (day: number) => `${((day + 0.5) / days) * 100}%`;
  const busy = new Set(
    state!.topics
      .filter((topic) => statusOfTopic(topic) === 'working')
      .map((topic) => topic.project),
  );
  return (
    <div className="river card">
      <div className="river-axis" aria-hidden>
        <span />
        <div>
          {view.marks.map((day) => (
            <span key={day} style={{ insetInlineStart: x(day) }}>
              {day === days - 1 ? t('امروز', 'Today') : format.short(view.first + day * 86_400_000)}
            </span>
          ))}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {projects.map((project, i) => (
          <motion.div
            key={project.project}
            layout="position"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            transition={quick}
            className="stream rise"
            style={{ '--i': Math.min(i, 9) } as CSSProperties}
          >
            <Link href={projectPath(project.project)} className="stream-name">
              <Logo project={project.project} title={project.title} size={38} />
              <span>
                <b className="one line-up" dir="auto">
                  {project.title}
                </b>
                <small className="one line-up" dir="auto">
                  {project.health?.why ?? project.about}
                </small>
              </span>
            </Link>
            <Lane
              key={days}
              stops={view.stops.get(project.project) ?? []}
              days={days}
              x={x}
              state={project.health?.state ?? 'on_track'}
              busy={busy.has(project.project)}
              name={project.title}
              path={projectPath(project.project)}
            />
            <div className="stream-end">
              <HealthTag health={project.health} />
              <Ring goal={project.goal} />
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function Lane({
  stops,
  days,
  x,
  state,
  busy,
  name,
  path,
}: {
  stops: Stop[];
  days: number;
  x: (day: number) => string;
  state: string;
  busy: boolean;
  name: string;
  path: string;
}) {
  const { t } = useLang();
  const { state: panel } = usePanel();
  const format = useFormat(panel?.timeZone);
  const [open, setOpen] = useState<number | null>(null);
  const first = stops[0]?.day ?? days - 1;
  const last = stops.at(-1)?.day ?? first;
  const span = (from: number, to: number) => ({
    insetInlineStart: x(from),
    inlineSize: `${((to - from) / days) * 100}%`,
  });
  return (
    <div className="lane" onPointerLeave={() => setOpen(null)}>
      {stops.length > 0 && <i className="flow" style={span(first, last)} />}
      {last < days - 1 && <i className="flow idle" style={span(last, days - 1)} />}
      {(busy || last >= days - 2) && stops.length > 0 && (
        <i className="comet" style={span(first, days - 1)}>
          <span />
        </i>
      )}
      {stops.map((stop, i) => {
        const live = stop.work.some((work) => work.live);
        const label = `${name}، ${format.short(stop.at)}: ${stop.work.map((work) => work.title).join('، ')}`;
        return (
          <Link
            key={stop.day}
            href={`${path}?day=${stop.day - days + 1}`}
            className={`stop ${live ? 'live' : ''} ${busy && stop.day === days - 1 ? 'busy' : ''}`}
            style={
              {
                insetInlineStart: x(stop.day),
                // Never wider than its day, so that neighbours stay apart.
                '--d': `min(${Math.min(13 + Math.sqrt(stop.work.length - 1) * 6.5, 30)}px, calc(100cqi / ${days} + 1px))`,
                '--i': i,
              } as CSSProperties
            }
            aria-label={label}
            onPointerEnter={() => setOpen(stop.day)}
            onFocus={() => setOpen(stop.day)}
            onBlur={() => setOpen(null)}
          >
            {stop.work.length > 1 && <b className="num">{format.n(stop.work.length)}</b>}
          </Link>
        );
      })}
      {last < days - 1 || !stops.length ? (
        <i
          className={`now ${state} ${busy ? 'busy' : ''}`}
          style={{ insetInlineStart: x(days - 1) }}
        />
      ) : null}
      <AnimatePresence>
        {stops
          .filter((stop) => stop.day === open)
          .map((stop) => (
            <motion.div
              key={stop.day}
              className={`tip ${stop.day > days * 0.6 ? 'late' : stop.day < days * 0.4 ? 'early' : ''}`}
              style={{ insetInlineStart: x(stop.day) }}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, transition: { duration: 0.14 } }}
              transition={{ duration: 0.26, ease: quick.ease }}
            >
              <small>{format.day(stop.at)}</small>
              {stop.work.slice(-5).map((work) => (
                <span key={work.id} dir="auto" className="line-up">
                  <i className={work.live ? 'live' : ''} />
                  {work.title}
                </span>
              ))}
              {stop.work.length > 5 && (
                <small>
                  {t(
                    `و ${format.n(stop.work.length - 5)} کار دیگر`,
                    `and ${stop.work.length - 5} more`,
                  )}
                </small>
              )}
            </motion.div>
          ))}
      </AnimatePresence>
    </div>
  );
}

export function RiverLegend() {
  const { t } = useLang();
  return (
    <div className="legend">
      <span>
        <i className="stop live" />
        {t('منتشر شد', 'Went live')}
      </span>
      <span>
        <i className="stop" />
        {t('انجام شد', 'Done')}
      </span>
      <span>
        <i className="flow idle" />
        {t('بی‌حرکت', 'Quiet since')}
      </span>
    </div>
  );
}
