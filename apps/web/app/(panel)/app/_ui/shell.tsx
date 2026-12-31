'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, Mark, type IconName } from '../../../../ui/icon';
import { LangSwitch, ThemeSwitch, useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { statusOfTopic, useFormat } from './format';
import { NewRequest } from './new-request';
import { Palette } from './palette';
import { Dialog, Logo } from './parts';
import { byUrgency, projectPath } from './projects';

const glide = { type: 'spring', stiffness: 420, damping: 38 } as const;

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useLang();
  const { state, problem, refresh, request, ask } = usePanel();
  const { n, ago } = useFormat(state?.timeZone);
  const pathname = usePathname();
  const [finding, setFinding] = useState(false);
  const [more, setMore] = useState(false);
  const waiting =
    state?.topics.filter((topic) => ['waiting', 'question'].includes(statusOfTopic(topic)))
      .length ?? 0;
  const working = state?.topics.filter((topic) => statusOfTopic(topic) === 'working').length ?? 0;
  const items: Array<{ href: string; icon: IconName; label: string; count?: number }> = [
    { href: '/app', icon: 'home', label: t('نمای کلی', 'Overview'), count: waiting },
    { href: '/app/tasks', icon: 'queue', label: t('کارها', 'Tasks') },
    { href: '/app/projects', icon: 'folder', label: t('پروژه‌ها', 'Projects') },
    { href: '/app/reports', icon: 'report', label: t('گزارش‌ها', 'Reports') },
    { href: '/app/groups', icon: 'group', label: t('گروه‌ها', 'Groups') },
    { href: '/app/settings', icon: 'settings', label: t('تنظیمات', 'Settings') },
  ];
  const isAt = (href: string) => (href === '/app' ? pathname === href : pathname.startsWith(href));
  const here = items.find((item) => isAt(item.href));
  const parent = here && here.href !== '/app' && pathname !== here.href ? here : null;
  const online = Boolean(state?.runner.online);
  const projects = [...(state?.projects ?? [])].sort(byUrgency);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setFinding((open) => !open);
      }
    };
    // The light on the main button follows the pointer.
    const light = (event: PointerEvent) => {
      const button = (event.target as Element).closest?.<HTMLElement>('.btn.primary');
      if (button)
        button.style.setProperty(
          '--mx',
          `${event.clientX - button.getBoundingClientRect().left}px`,
        );
    };
    addEventListener('keydown', keys);
    addEventListener('pointermove', light, { passive: true });
    return () => {
      removeEventListener('keydown', keys);
      removeEventListener('pointermove', light);
    };
  }, []);
  // A page opened from the sheet closes it.
  useEffect(() => setMore(false), [pathname]);

  return (
    <div className="app">
      <a className="skip" href="#content">
        {t('رفتن به متن', 'Skip to content')}
      </a>
      <aside className="side">
        <Link className="brand" href="/app">
          <Mark size={25} />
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
              {isAt(item.href) && (
                <motion.span className="nav-on" layoutId="nav" transition={glide} />
              )}
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.count ? (
                <span className="count num" title={t('منتظر شما', 'Waiting for you')}>
                  {n(item.count)}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
        {projects.length > 0 ? (
          <>
            <div className="side-title">{t('پروژه‌ها', 'Projects')}</div>
            <nav className="side-list" aria-label={t('پروژه‌ها', 'Projects')}>
              {projects.map((project) => {
                const on = pathname === projectPath(project.project);
                return (
                  <Link
                    key={project.project}
                    className="nav"
                    href={projectPath(project.project)}
                    aria-current={on ? 'page' : undefined}
                  >
                    {on && (
                      <motion.span className="nav-on" layoutId="nav-project" transition={glide} />
                    )}
                    <Logo project={project.project} title={project.title} size={22} />
                    <b className="one" dir="auto">
                      {project.title}
                    </b>
                    <i className={`pip ${project.health?.state ?? ''}`} />
                  </Link>
                );
              })}
            </nav>
          </>
        ) : (
          <div style={{ flex: 1 }} />
        )}
        {state && (
          <div className="machine">
            <b className="one">
              {!online
                ? t('سرور خاموش است', 'Server is off')
                : working
                  ? t(`${n(working)} ایجنت مشغول`, `${working} at work`)
                  : t('ایجنت‌ها آماده‌اند', 'Agents are ready')}
            </b>
            <small className="one" suppressHydrationWarning>
              {online
                ? state.runner.name
                : state.runner.seenAt
                  ? ago(state.runner.seenAt, state.now)
                  : t('هنوز وصل نشده', 'Never connected')}
            </small>
            <svg className={`pulse ${online ? '' : 'off'}`} viewBox="0 0 66 26" aria-hidden>
              <path d={online ? 'M1 13h17l4-8 6 17 5-12 3 3h29' : 'M1 13h64'} pathLength={100} />
              <path className="live" d="M1 13h17l4-8 6 17 5-12 3 3h29" pathLength={100} />
            </svg>
          </div>
        )}
      </aside>
      <div className="main">
        <header className="top">
          {parent ? (
            <Link className="back" href={parent.href}>
              <Icon name="chevron" size={16} style={{ rotate: '180deg' }} className="flip" />
              {parent.label}
            </Link>
          ) : (
            <span className="phone brand" style={{ margin: 0, padding: 0 }}>
              <Mark size={24} />
              TRACE
            </span>
          )}
          <button type="button" className="find" onClick={() => setFinding(true)}>
            <Icon name="search" size={16} />
            <span className="desk">{t('جست‌وجو و رفتن به…', 'Search or go to…')}</span>
            <kbd className="desk">⌘K</kbd>
          </button>
          <div className="top-end">
            <button
              type="button"
              className="btn primary"
              disabled={!state?.groups.length}
              onClick={() => ask()}
            >
              <Icon name="plus" size={16} />
              <span>{t('درخواست تازه', 'New request')}</span>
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
              {problem === 'signed-out' ? (
                <a className="btn sm" href="/sign-in?next=/app">
                  {t('ورود', 'Sign in')}
                </a>
              ) : (
                <button type="button" className="btn sm" onClick={() => void refresh()}>
                  {t('دوباره', 'Retry')}
                </button>
              )}
            </div>
          )}
          {/* A new page arrives as a whole; inside it the parts follow in order. */}
          <div key={pathname}>{children}</div>
        </main>
      </div>
      <nav className="tabs-bottom" aria-label={t('منوی پنل', 'Panel menu')}>
        {items.slice(0, 4).map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isAt(item.href) ? 'page' : undefined}
          >
            {isAt(item.href) && (
              <motion.span className="tab-on" layoutId="tab" transition={glide} />
            )}
            <Icon name={item.icon} size={22} />
            <span>{item.label}</span>
            {item.count ? <span className="count num">{n(item.count)}</span> : null}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={more}
          aria-current={['/app/groups', '/app/settings'].some(isAt) ? 'page' : undefined}
          onClick={() => setMore(true)}
        >
          {['/app/groups', '/app/settings'].some(isAt) && (
            <motion.span className="tab-on" layoutId="tab" transition={glide} />
          )}
          <Icon name="menu" size={22} />
          <span>{t('بیشتر', 'More')}</span>
        </button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title={t('بیشتر', 'More')}>
        <div className="more-list">
          {items.slice(4).map((item) => (
            <Link key={item.href} href={item.href} className="card">
              <Icon name={item.icon} size={22} />
              {item.label}
            </Link>
          ))}
        </div>
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <LangSwitch className="btn" />
          <ThemeSwitch />
        </div>
      </Dialog>
      <NewRequest key={request.id} request={request} />
      <Palette open={finding} onClose={() => setFinding(false)} />
    </div>
  );
}
