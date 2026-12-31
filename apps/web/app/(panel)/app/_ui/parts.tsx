'use client';

import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Health } from '@trace/bridge';
import { Icon, type IconName } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { useFormat, type Status } from './format';

/** The first letter of a name, whatever stands in front of it. */
const initial = (name: string) => /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? '?';
const hueOf = (name: string) => {
  let hue = 0;
  for (const letter of name) hue = (hue * 31 + letter.codePointAt(0)!) % 360;
  return hue;
};
export const order = (i: number) => ({ '--i': i }) as CSSProperties;
export const quick = { duration: 0.34, ease: [0.22, 0.7, 0.2, 1] } as const;

/** The product's own logo; its first letter when it has none. */
export function Logo({
  project,
  title,
  size = 36,
}: {
  project: string;
  title?: string;
  size?: number;
}) {
  const { icons } = usePanel();
  const src = icons[project];
  const name = title ?? project;
  return (
    <span
      className={`logo ${src ? '' : 'letter'}`}
      style={{ '--s': `${size}px`, '--hue': hueOf(project) } as CSSProperties}
      aria-hidden
    >
      {src ? <img src={src} alt="" /> : initial(name)}
    </span>
  );
}

export function Face({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      className="face"
      style={{ '--hue': hueOf(name), '--s': `${size}px` } as CSSProperties}
      title={name}
    >
      {initial(name)}
    </span>
  );
}

const looks: Record<Status, readonly [string, IconName]> = {
  waiting: ['risk', 'shield'],
  question: ['risk', 'chat'],
  failed: ['bad', 'x'],
  working: ['live', 'agent'],
  shipped: ['ok', 'check'],
  done: ['', 'check'],
};

export function StateTag({ status }: { status: Status }) {
  const { status: names } = useFormat();
  const [tone, icon] = looks[status];
  return (
    <span className={`tag ${tone}`}>
      {status === 'working' ? <span className="spin" /> : <Icon size={14} name={icon} />}
      {names[status]}
    </span>
  );
}

export function useHealthNames() {
  const { t } = useLang();
  return {
    on_track: t('در مسیر', 'On track'),
    at_risk: t('در خطر', 'At risk'),
    stuck: t('گیر کرده', 'Stuck'),
  } satisfies Record<Health['state'], string>;
}

export function HealthTag({ health }: { health: Health | null }) {
  const names = useHealthNames();
  if (!health) return null;
  const tone = { on_track: 'ok', at_risk: 'risk', stuck: 'bad' }[health.state];
  return (
    <span className={`tag ${tone}`}>
      <i className={`pip ${health.state}`} />
      {names[health.state]}
    </span>
  );
}

/** Set once the page has been alive for a moment: what came with it must not start over at zero. */
let awake = false;
if (typeof window !== 'undefined') setTimeout(() => (awake = true), 1_200);

/** Counts up to its value the first time, and moves to a new one later. */
export function Count({ value }: { value: number }) {
  const { n } = useFormat();
  const calm = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  // Before the browser paints, so the final number never flashes up first.
  useLayoutEffect(() => {
    if (calm || !awake) {
      from.current = value;
      return;
    }
    if (ref.current) ref.current.textContent = n(Math.round(from.current));
    const run = animate(from.current, value, {
      duration: 0.9,
      ease: [0.22, 0.7, 0.2, 1],
      onUpdate: (now) => {
        from.current = now;
        if (ref.current) ref.current.textContent = n(Math.round(now));
      },
    });
    return () => run.stop();
  }, [value, n, calm]);
  return <span ref={ref}>{n(value)}</span>;
}

/** The trace at rest: nothing to do, still alive. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <svg className="calm-line" viewBox="0 0 210 46" aria-hidden>
        <path d="M4 23 C 40 23 46 8 74 8 S 108 38 136 38 S 170 23 206 23" />
        <circle cx="74" cy="8" r="4.5" />
        <circle cx="136" cy="38" r="4.5" />
        <circle className="walker" r="4.5" />
      </svg>
      <b>{title}</b>
      {children}
    </div>
  );
}

/** Shaped like what is coming, so nothing jumps when it arrives. */
export function Bones({ heights = [84, 230, 420] }: { heights?: number[] }) {
  const { t } = useLang();
  return (
    <div className="bones" role="status" aria-label={t('در حال بارگذاری', 'Loading')}>
      {heights.map((height, i) => (
        <div className="bone" key={i} style={{ height }} />
      ))}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-labelledby={id}
      onClose={onClose}
      onPointerDown={(event) => event.target === ref.current && ref.current?.close()}
    >
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="btn quiet icon"
          aria-label={t('بستن', 'Close')}
          onClick={() => ref.current?.close()}
        >
          <Icon name="x" />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** One of a few. The marker travels to the new choice. */
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [value: T, name: string, count?: number]>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  const { n } = useFormat();
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([key, name, count]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
          {key === value && (
            <motion.span
              className="seg-on"
              layoutId={id}
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            />
          )}
          <span>{name}</span>
          {count !== undefined && <small className="num">{n(count)}</small>}
        </button>
      ))}
    </div>
  );
}

/** A menu in our look, with the keyboard behaviour of a native one. */
export function Pick<T extends string>({
  value,
  options,
  onChange,
  label,
  end = false,
  small = false,
  lead,
}: {
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  label: string;
  end?: boolean;
  small?: boolean;
  /** Drawn in front of an option, such as its logo. */
  lead?: (value: T) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const show = () => {
    setAt(
      Math.max(
        options.findIndex(([key]) => key === value),
        0,
      ),
    );
    setOpen(true);
  };
  const choose = (index: number) => {
    onChange(options[index]![0]);
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) =>
      !root.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, at, id]);
  const keys = (event: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Tab') setOpen(false);
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(at);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setAt((at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (event.key === 'Home') setAt(0);
    else if (event.key === 'End') setAt(options.length - 1);
  };
  return (
    <div className={`pick ${end ? 'end' : ''}`} ref={root} onKeyDown={keys}>
      <button
        type="button"
        className={`btn ${small ? 'sm' : ''}`}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${at}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {lead?.(value)}
        <span className="pick-text" dir="auto">
          {options.find(([key]) => key === value)?.[1] ?? label}
        </span>
        <Icon name="down" size={15} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            className="menu"
            role="listbox"
            id={`${id}-list`}
            aria-label={label}
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: 0.26, ease: quick.ease },
            }}
            exit={{ opacity: 0, y: -5, scale: 0.98, transition: { duration: 0.14 } }}
          >
            {options.map(([key, text], i) => (
              <li
                key={key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={key === value}
                className={i === at ? 'at' : ''}
                onPointerEnter={() => setAt(i)}
                onClick={() => choose(i)}
              >
                {lead?.(key)}
                {text}
                {key === value && <Icon name="check" size={16} />}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Opens and closes at the height of what is inside. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0, transition: { duration: 0.24, ease: quick.ease } }}
          transition={{ duration: 0.42, ease: quick.ease }}
          style={{ overflow: 'clip' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The direction a text is read in, for what stands around it. */
export const directionOf = (text: string) =>
  (text.match(/[\u0600-\u06ff]/g)?.length ?? 0) > text.length * 0.25 ? 'rtl' : 'ltr';

const address = /(https?:\/\/[^\s<>«»"”)]+)/;

/** An agent's plain text with its paragraphs, lists and addresses kept. */
export function Prose({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="prose">
      {lines.map((line, i) => {
        const point = /^\s*(?:[•\-–*]|[0-9۰-۹]{1,2}[.)])\s+/.exec(line);
        const parts = line.slice(point?.[0].length ?? 0).split(address);
        const inside = parts.map((part, j) =>
          address.test(part) ? (
            <a key={j} className="link ltr" href={part} target="_blank" rel="noreferrer">
              {part.replace(/^https?:\/\//, '')}
            </a>
          ) : (
            part
          ),
        );
        if (!line.trim()) return <br key={i} />;
        return point ? (
          <p key={i} className="point">
            <i>{/\d|[۰-۹]/.test(point[0]) ? point[0].trim() : '•'}</i>
            <span dir="auto" className="line-up">
              {inside}
            </span>
          </p>
        ) : (
          <p key={i} dir="auto" className="line-up">
            {inside}
          </p>
        );
      })}
    </div>
  );
}
