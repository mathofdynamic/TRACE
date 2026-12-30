'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '../../../ui/icon';
import { useSeen } from '../../../ui/motion';

/** The line fills as you scroll, always reaching the middle of the screen. */
export function LongTrace({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const at = Math.min(Math.max((innerHeight * 0.55 - box.top) / box.height, 0), 1);
      element.style.setProperty('--p', at.toFixed(4));
    };
    const queue = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', queue);
      removeEventListener('resize', queue);
    };
  }, []);
  return (
    <div className="long" ref={ref}>
      <div className="long-line" aria-hidden="true">
        <i />
      </div>
      {children}
    </div>
  );
}

export function Leg({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName;
  title: string;
  body: string;
  children: ReactNode;
}) {
  const { ref, seen } = useSeen<HTMLElement>('0px 0px -38% 0px');
  return (
    <section className={`leg ${seen ? 'in' : ''}`} ref={ref}>
      <span className="leg-node" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <div className="leg-text">
        <h2 className="h3">{title}</h2>
        <p className="lead" style={{ marginTop: 12 }}>
          {body}
        </p>
      </div>
      <div className="leg-art">
        <div className="card">{children}</div>
      </div>
    </section>
  );
}
