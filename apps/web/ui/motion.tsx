'use client';

import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react';

export function useCalm() {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setCalm(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return calm;
}

export function useSeen<T extends Element>(margin = '0px') {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry!.isIntersecting);
        if (entry!.isIntersecting) setSeen(true);
      },
      { rootMargin: margin, threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [margin]);
  return { ref, seen, visible };
}

/** Appears once, the first time it is on screen. Without JavaScript it is simply visible. */
export function Reveal({
  as: Tag = 'div',
  delay = 0,
  className = '',
  children,
}: {
  as?: ElementType;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const { ref, seen } = useSeen<HTMLElement>('0px 0px -8% 0px');
  return (
    <Tag
      ref={ref}
      className={`reveal ${seen ? 'in' : ''} ${className}`}
      style={{ '--delay': `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}

/**
 * Plays a list of beats (milliseconds each) in a loop while `active`.
 * With reduced motion it rests on `rest`, a frame that explains itself.
 */
export function useBeats(beats: readonly number[], active: boolean, rest: number) {
  const calm = useCalm();
  const [beat, setBeat] = useState(0);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (calm || !active) return;
    const timer = setTimeout(() => {
      if (beat + 1 < beats.length) setBeat(beat + 1);
      else {
        setBeat(0);
        setRound((value) => value + 1);
      }
    }, beats[beat]);
    return () => clearTimeout(timer);
  }, [beat, beats, active, calm, round]);
  return { beat: calm ? rest : beat, round, calm, go: setBeat };
}
