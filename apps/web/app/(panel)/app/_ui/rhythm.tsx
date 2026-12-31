'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { useFormat } from './format';
import { Logo, quick } from './parts';

export type Block = {
  key: string;
  project: string;
  name: string;
  title: string;
  live: boolean;
  href: string;
};
export type Beat = { day: string; at: number; blocks: Block[] };

/** One block is one finished piece of work, under the logo of its product. */
export function Rhythm({
  beats,
  project,
  onDay,
}: {
  beats: Beat[];
  project: string;
  onDay: (day: string) => void;
}) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const [open, setOpen] = useState<{ day: string; block: Block } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const wide = beats.length <= 7;
  // Where a month does not fit, it scrolls, and the newest days are in view.
  useEffect(() => {
    const element = box.current;
    if (element)
      element.scrollLeft = (getComputedStyle(element).direction === 'rtl' ? -1 : 1) * 9_999;
  }, [beats.length]);
  const most = Math.max(...beats.map((beat) => beat.blocks.length), 1);
  const across = wide ? 4 : 2;
  const size = Math.max(Math.min(wide ? 30 : 17, 320 / Math.ceil(most / across) - 4), 9);
  return (
    <div
      ref={box}
      className={`rhythm card ${wide ? 'wide' : ''}`}
      style={{ '--days': beats.length, '--b': `${size}px` } as CSSProperties}
      onPointerLeave={() => setOpen(null)}
    >
      {beats.map((beat, i) => (
        <div key={beat.day} className="beat-day">
          <span className="much num" style={{ '--i': i } as CSSProperties}>
            {beat.blocks.length > 0 && format.n(beat.blocks.length)}
          </span>
          <div className="blocks">
            {beat.blocks.map((block, j) => (
              <Link
                key={block.key}
                href={block.href}
                className={`${block.live ? '' : 'inside'} ${project && project !== block.project ? 'away' : ''}`}
                style={{ '--i': i * (wide ? 3 : 1) + j } as CSSProperties}
                aria-label={`${block.name}: ${block.title}`}
                onPointerEnter={() => setOpen({ day: beat.day, block })}
                onFocus={() => setOpen({ day: beat.day, block })}
                onBlur={() => setOpen(null)}
              >
                <Logo project={block.project} title={block.name} size={size} />
              </Link>
            ))}
            {!beat.blocks.length && <i />}
          </div>
          <button type="button" aria-label={format.day(beat.at)} onClick={() => onDay(beat.day)}>
            {wide ? format.weekday(beat.at) : format.digit(beat.at)}
            {wide && <small>{format.short(beat.at)}</small>}
          </button>
          <AnimatePresence>
            {open?.day === beat.day && (
              <motion.div
                className={`tip ${i > beats.length * 0.6 ? 'late' : i < beats.length * 0.4 ? 'early' : ''}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={quick}
              >
                <small>
                  {open.block.name} ·{' '}
                  {open.block.live ? t('منتشر شد', 'Live') : t('انجام شد', 'Done')}
                </small>
                <span dir="auto" className="line-up">
                  {open.block.title}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}
