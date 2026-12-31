'use client';

import { useMemo } from 'react';
import type { PanelTask, PanelTopic, ReportItem } from '@trace/bridge';
import { useLang } from '../../../../ui/preferences';

export type Status = ReportItem['status'];

export function statusOfTask(task: PanelTask): Status {
  if (task.state === 'confirm') return 'waiting';
  if (['collecting', 'queued', 'sent', 'running'].includes(task.state)) return 'working';
  if (task.state === 'failed' || task.state === 'expired') return 'failed';
  if (task.outcome === 'question') return 'question';
  return task.shipped ? 'shipped' : 'done';
}

/** A topic is where its newest open task is; otherwise how the last one ended. */
export function statusOfTopic(topic: PanelTopic): Status {
  const live = topic.tasks.filter((task) => task.state !== 'cancelled');
  const confirm = live.find((task) => task.state === 'confirm');
  if (confirm) return 'waiting';
  if (live.some((task) => statusOfTask(task) === 'working')) return 'working';
  const last = live.at(-1);
  if (!last) return 'done';
  const status = statusOfTask(last);
  return status === 'done' && live.some((task) => task.shipped) ? 'shipped' : status;
}

export const lastTime = (topic: PanelTopic) =>
  Math.max(...topic.tasks.map((task) => task.finishedAt ?? task.startedAt ?? task.createdAt));

/** What the agent said last, in its own plain words. */
export const lastMessage = (topic: PanelTopic) =>
  topic.tasks.filter((task) => task.message && task.kind !== 'decline').at(-1)?.message ?? null;

export const topicPath = (topic: { chatId: number; topicId: number }) =>
  `/app/tasks/${topic.chatId}/${topic.topicId}`;

export function useFormat(timeZone = 'Asia/Tehran') {
  const { lang, t } = useLang();
  return useMemo(() => {
    const locale = lang === 'fa' ? 'fa-IR' : 'en-GB';
    const number = new Intl.NumberFormat(locale);
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
    const make = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { timeZone, ...options });
    const clock = make({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const day = make({ weekday: 'long', day: 'numeric', month: 'long' });
    const short = make({ day: 'numeric', month: 'short' });
    const digit = make({ day: 'numeric' });
    const weekday = make({ weekday: 'long' });
    const n = (value: number) => number.format(value);
    return {
      n,
      clock: (time: number) => clock.format(time),
      day: (time: number) => day.format(time),
      short: (time: number) => short.format(time),
      digit: (time: number) => digit.format(time),
      weekday: (time: number) => weekday.format(time),
      ago(time: number, now: number) {
        const minutes = Math.round((time - now) / 60_000);
        if (Math.abs(minutes) < 1) return t('همین الان', 'just now');
        if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
        if (Math.abs(minutes) < 60 * 24) return relative.format(Math.round(minutes / 60), 'hour');
        if (Math.abs(minutes) < 60 * 24 * 7)
          return relative.format(Math.round(minutes / 60 / 24), 'day');
        return short.format(time);
      },
      span(ms: number) {
        const seconds = Math.max(Math.round(ms / 1000), 0);
        if (seconds < 60) return t(`${n(seconds)} ثانیه`, `${n(seconds)}s`);
        const minutes = Math.round(seconds / 60);
        if (minutes < 60) return t(`${n(minutes)} دقیقه`, `${n(minutes)} min`);
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        return t(
          `${n(hours)} ساعت${rest ? ` و ${n(rest)} دقیقه` : ''}`,
          `${n(hours)}h${rest ? ` ${n(rest)}m` : ''}`,
        );
      },
      minutes: (value: number) =>
        `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`.replace(
          /\d/g,
          (digit) => n(Number(digit)),
        ),
      status: {
        waiting: t('منتظر تأیید', 'Waiting for a yes'),
        question: t('منتظر جواب', 'Waiting for an answer'),
        failed: t('انجام نشد', 'Didn’t work'),
        working: t('در حال انجام', 'In progress'),
        shipped: t('منتشر شد', 'Shipped'),
        done: t('انجام شد', 'Done'),
      } satisfies Record<Status, string>,
    };
  }, [lang, t, timeZone]);
}
