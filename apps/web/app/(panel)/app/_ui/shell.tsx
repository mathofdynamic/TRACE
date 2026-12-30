'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Icon, Mark, type IconName } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { statusOfTopic, useFormat } from './format';
import { NewRequest } from './new-request';

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useLang();
  const { state, problem, refresh } = usePanel();
  const format = useFormat(state?.timeZone);
  const pathname = usePathname();
  const [asking, setAsking] = useState(false);
  const waiting =
    state?.topics.filter((topic) =>
      ['waiting', 'question', 'failed'].includes(statusOfTopic(topic)),
    ).length ?? 0;
  const items: Array<{ href: string; icon: IconName; label: string; count?: number }> = [
    { href: '/app', icon: 'home', label: t('امروز', 'Today'), count: waiting },
    { href: '/app/tasks', icon: 'queue', label: t('کارها', 'Tasks') },
    { href: '/app/reports', icon: 'report', label: t('گزارش‌ها', 'Reports') },
    { href: '/app/groups', icon: 'group', label: t('گروه‌ها', 'Groups') },
    { href: '/app/projects', icon: 'folder', label: t('پروژه‌ها', 'Projects') },
    { href: '/app/settings', icon: 'settings', label: t('تنظیمات', 'Settings') },
  ];
  const isAt = (href: string) => (href === '/app' ? pathname === href : pathname.startsWith(href));
  const here = items.find((item) => isAt(item.href));
  const deep = here && here.href !== '/app' && pathname !== here.href;
  const online = state?.runner.online;
  return (
    <div className="app">
      <a className="skip" href="#content">
        {t('رفتن به متن', 'Skip to content')}
      </a>
      <aside className="side">
        <Link className="brand" href="/app">
          <Mark size={24} />
          TRACE
        </Link>
        <nav aria-label={t('منوی پنل', 'Panel menu')}>
          {items.map((item) => (
            <Link
              key={item.href}
              className="nav"
              href={item.href}
              aria-current={isAt(item.href) ? 'page' : undefined}
            >
              <Icon name={item.icon} />
              {item.label}
              {item.count ? (
                <span className="count num" title={t('منتظر شما', 'Waiting for you')}>
                  {format.n(item.count)}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          {state && (
            <div className="server">
              <span className={`dot ${online ? 'on' : 'bad'}`} />
              <b>
                {online ? t('سرور وصل است', 'Server online') : t('سرور قطع است', 'Server offline')}
              </b>
              <small suppressHydrationWarning>
                {online
                  ? state.runner.name
                  : state.runner.seenAt
                    ? t(
                        `آخرین بار ${format.ago(state.runner.seenAt, state.now)}`,
                        `Last seen ${format.ago(state.runner.seenAt, state.now)}`,
                      )
                    : t('هنوز وصل نشده', 'Never connected')}
              </small>
            </div>
          )}
        </div>
      </aside>
      <div className="main">
        <header className="top">
          <div className="crumbs">
            {deep ? (
              <>
                <Link href={here.href}>{here.label}</Link>
                <Icon name="chevron" size={14} className="flip" />
                <span id="crumb" dir="auto" />
              </>
            ) : (
              <span>{here?.label ?? 'TRACE'}</span>
            )}
          </div>
          <div className="top-end">
            {state && !online && (
              <span className="state failed phone-only">
                <span className="dot bad" />
                {t('سرور قطع', 'Offline')}
              </span>
            )}
            <button
              type="button"
              className="btn primary"
              disabled={!state?.groups.length}
              onClick={() => setAsking(true)}
            >
              <Icon name="plus" size={16} />
              {t('درخواست تازه', 'New request')}
            </button>
          </div>
        </header>
        <main className="content" id="content">
          {problem && (
            <div className="note" role="alert">
              <Icon name="warn" />
              <span>
                {problem === 'signed-out'
                  ? t('نشست شما تمام شده است.', 'Your session has ended.')
                  : problem === 'not-configured'
                    ? t(
                        'این پنل هنوز به سرویس تریس وصل نشده است.',
                        'This panel isn’t connected to the Trace service yet.',
                      )
                    : state
                      ? t(
                          'اتصال قطع شد. آنچه می‌بینید آخرین وضعیت دریافت‌شده است.',
                          'Connection lost. You are looking at the last known state.',
                        )
                      : t('سرویس تریس جواب نمی‌دهد.', 'The Trace service isn’t answering.')}
              </span>
              <span className="actions">
                {problem === 'signed-out' ? (
                  <a className="btn" href="/sign-in?next=/app">
                    {t('ورود', 'Sign in')}
                  </a>
                ) : (
                  <button type="button" className="btn" onClick={() => void refresh()}>
                    {t('دوباره', 'Retry')}
                  </button>
                )}
              </span>
            </div>
          )}
          {children}
        </main>
      </div>
      <nav className="tabs-bottom" aria-label={t('منوی پنل', 'Panel menu')}>
        {items
          .filter((item) => item.href !== '/app/projects')
          .map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isAt(item.href) ? 'page' : undefined}
            >
              <Icon name={item.icon} size={21} />
              {item.label}
              {item.count ? <span className="count num">{format.n(item.count)}</span> : null}
            </Link>
          ))}
      </nav>
      <NewRequest open={asking} onClose={() => setAsking(false)} />
    </div>
  );
}
