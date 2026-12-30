'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { PanelTopic } from '@trace/bridge';
import { Icon, type IconName } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { lastMessage, lastTime, statusOfTopic, topicPath, useFormat, type Status } from './format';

export const order = (i: number) => ({ '--i': i }) as CSSProperties;

export function StateBadge({ status }: { status: Status }) {
  const { status: names } = useFormat();
  return (
    <span className={`state ${status}`}>
      {status === 'working' ? (
        <span className="spin" />
      ) : (
        <Icon
          size={14}
          name={
            status === 'waiting'
              ? 'shield'
              : status === 'question'
                ? 'chat'
                : status === 'failed'
                  ? 'x'
                  : 'check'
          }
        />
      )}
      {names[status]}
    </span>
  );
}

export function Face({ name }: { name: string }) {
  let hue = 0;
  for (const letter of name) hue = (hue * 31 + letter.codePointAt(0)!) % 360;
  return (
    <span className="face" style={{ '--hue': hue } as CSSProperties} title={name}>
      {[...name.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  );
}

export function TopicRow({ topic }: { topic: PanelTopic }) {
  const { state } = usePanel();
  const { t } = useLang();
  const format = useFormat(state?.timeZone);
  const people = [...new Set(topic.tasks.map((task) => task.author))];
  const queued = topic.tasks.filter((task) => task.state === 'queued').length;
  return (
    <Link className="row" href={topicPath(topic)}>
      <h3 dir="auto">{topic.title}</h3>
      <p dir="auto">{lastMessage(topic) ?? topic.tasks.at(-1)?.text}</p>
      <div className="row-end">
        {queued > 1 && (
          <span className="hide">
            {t(`${format.n(queued)} در صف`, `${format.n(queued)} queued`)}
          </span>
        )}
        <span className="people">
          {people.slice(0, 3).map((name) => (
            <Face key={name} name={name} />
          ))}
        </span>
        <time className="hide num" suppressHydrationWarning>
          {format.ago(lastTime(topic), state?.now ?? Date.now())}
        </time>
        <StateBadge status={statusOfTopic(topic)} />
      </div>
    </Link>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name={icon} size={28} />
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Bones({ count = 4 }: { count?: number }) {
  const { t } = useLang();
  return (
    <div className="bones" role="status" aria-label={t('در حال بارگذاری', 'Loading')}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} />
      ))}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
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

/** A menu that follows our look, with the keyboard behaviour of a native one. */
export function Pick<T extends string>({
  value,
  options,
  onChange,
  label,
  end = false,
}: {
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  label: string;
  end?: boolean;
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
        className="btn"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${at}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {options.find(([key]) => key === value)?.[1] ?? label}
        <Icon name="down" size={15} />
      </button>
      {open && (
        <ul role="listbox" id={`${id}-list`} aria-label={label}>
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
              {text}
              {key === value && <Icon name="check" size={15} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type Bar = { key: string; label: string; shipped: number; done: number };

/** Finished work per day. Every column can be read on its own and pressed. */
export function DayChart({
  bars,
  active,
  onPick,
}: {
  bars: Bar[];
  active?: string;
  onPick?: (key: string) => void;
}) {
  const { t } = useLang();
  const { n } = useFormat();
  const top = Math.max(...bars.map((bar) => bar.shipped + bar.done), 1);
  const mid = bars[Math.floor((bars.length - 1) / 2)];
  return (
    <div className="chart">
      <div className="cols">
        {bars.map((bar, i) => {
          const text = `${bar.label}: ${t(`${n(bar.shipped)} منتشر، ${n(bar.done)} انجام`, `${n(bar.shipped)} shipped, ${n(bar.done)} done`)}`;
          return (
            <button
              key={bar.key}
              type="button"
              className={`col ${bar.key === active ? 'on' : ''}`}
              title={text}
              aria-label={text}
              onClick={() => onPick?.(bar.key)}
              style={order(i)}
            >
              {bar.done > 0 && (
                <i
                  className="d"
                  style={{ '--h': (bar.done / top) * 94, '--min': '4px' } as CSSProperties}
                />
              )}
              {bar.shipped > 0 && (
                <i style={{ '--h': (bar.shipped / top) * 94, '--min': '4px' } as CSSProperties} />
              )}
              {!bar.done && !bar.shipped && <i className="z" />}
            </button>
          );
        })}
      </div>
      <div className="axis">
        <span>{bars[0]?.label}</span>
        {bars.length > 6 && <span>{mid?.label}</span>}
        <span>{bars.at(-1)?.label}</span>
      </div>
    </div>
  );
}

export function ChartLegend() {
  const { t } = useLang();
  return (
    <div className="legend">
      <span>
        <i />
        {t('منتشر شد', 'Shipped')}
      </span>
      <span>
        <i className="d" />
        {t('انجام شد، انتشار لازم نبود', 'Done, nothing to ship')}
      </span>
    </div>
  );
}
