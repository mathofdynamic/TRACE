'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { langCookie, type Lang, type Theme } from '../../../../lib/lang';
import { Icon } from '../../../../ui/icon';
import { applyTheme, useLang } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { useFormat } from '../_ui/format';
import { Count, Dialog, Face, order } from '../_ui/parts';

const heartbeat =
  'M1 20h52l6-3 5 3h6l5-15 9 29 6-20 4 6h42l6-3 5 3h6l5-15 9 29 6-20 4 6h42l6-3 5 3h6l5-15 9 29 6-20 4 6h51';

export type Device = { id: string; label: string; usedAt: number | null };

export function SettingsView({ devices: initial }: { devices: Device[] }) {
  const { t } = useLang();
  const { user, state, history, say } = usePanel();
  const format = useFormat(state?.timeZone);
  const [devices, setDevices] = useState(initial);
  const [target, setTarget] = useState<Device | null>(null);
  const [busy, setBusy] = useState(false);
  const revoke = async () => {
    if (!target) return;
    setBusy(true);
    const ok = await fetch(`/api/cli/connections/${target.id}`, { method: 'DELETE' }).then(
      (response) => response.ok,
      () => false,
    );
    setBusy(false);
    if (ok) setDevices((list) => list.filter((device) => device.id !== target.id));
    say(
      ok
        ? t('دسترسی این دستگاه قطع شد', 'This device no longer has access')
        : t('انجام نشد، دوباره امتحان کنید', 'That didn’t work, please try again'),
    );
    setTarget(null);
  };
  const runner = state?.runner;
  const read = state?.projects ?? [];
  const latest = Math.max(0, ...read.map((project) => project.updatedAt));
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('تنظیمات', 'Settings')}</h1>
        </div>
      </div>
      <div className="settings">
        <section className="card me rise" style={order(1)}>
          <Face name={user.name} size={72} />
          <div>
            <h2 dir="auto" className="line-up">
              {user.name}
            </h2>
            <p className="ltr muted">{user.email}</p>
          </div>
          <form action="/api/auth/sign-out" method="post">
            <button className="btn">
              <Icon name="logout" size={16} className="flip" />
              {t('خروج', 'Sign out')}
            </button>
          </form>
        </section>

        <section className="card setting rise" style={order(2)}>
          <h2>{t('ظاهر', 'Appearance')}</h2>
          <p className="muted">
            {t(
              'همان لحظه عوض می‌شود، فقط برای این دستگاه.',
              'Changes at once, for this device only.',
            )}
          </p>
          <Looks />
        </section>

        <section className="card setting rise" style={order(3)}>
          <h2>{t('زبان', 'Language')}</h2>
          <p className="muted">
            {t(
              'متن‌های پنل عوض می‌شود. نوشته‌های پروژه‌ها فارسی می‌ماند.',
              'Changes the words of the panel. What is written about projects stays Persian.',
            )}
          </p>
          <Tongues />
        </section>

        <section className="card setting rise" style={order(4)}>
          <h2>{t('سرور', 'Server')}</h2>
          <p className="muted">
            {t(
              'ایجنت‌ها روی این دستگاه کار می‌کنند. خاموش که باشد، کارها منتظر می‌مانند.',
              'The agents work on this machine. While it is off, work waits.',
            )}
          </p>
          <div className={`heart ${runner?.online ? '' : 'off'}`}>
            <svg
              className={`pulse ${runner?.online ? '' : 'off'}`}
              viewBox="0 0 330 40"
              aria-hidden
            >
              <path d={runner?.online ? heartbeat : 'M1 20h328'} pathLength={100} />
              <path className="live" d={heartbeat} pathLength={100} />
            </svg>
            <b className="ltr">{runner?.name ?? '—'}</b>
            <span className={`tag ${runner?.online ? 'ok' : 'bad'}`} suppressHydrationWarning>
              {runner?.online
                ? t('وصل است', 'Online')
                : runner?.seenAt
                  ? t(
                      `آخرین بار ${format.ago(runner.seenAt, state!.now)}`,
                      `Last seen ${format.ago(runner.seenAt, state!.now)}`,
                    )
                  : t('هنوز وصل نشده', 'Never connected')}
            </span>
          </div>
          <Link className="btn" href="/app/projects">
            {t('پروژه‌های این سرور', 'Projects on this server')}
          </Link>
        </section>

        <section className="card setting rise" style={order(5)}>
          <h2>{t('حافظهٔ پروژه‌ها', 'Memory of the projects')}</h2>
          <p className="muted">
            {t(
              'بعد از هر کار، گفت‌وگوی پروژه خوانده می‌شود و فقط خلاصه و نقل‌قول‌های کوتاهش نگه داشته می‌شود.',
              'After each piece of work the project’s conversation is read, and only summaries and short quotes are kept.',
            )}
          </p>
          <dl className="kept">
            <div>
              <dd className="num">
                <Count value={read.length} />
              </dd>
              <dt>{t('پروژه', 'projects')}</dt>
            </div>
            <div>
              <dd className="num">
                <Count value={history?.work.length ?? 0} />
              </dd>
              <dt>{t('کار', 'pieces of work')}</dt>
            </div>
            <div>
              <dd className="num">
                <Count
                  value={
                    history?.notes.filter(
                      (note) => note.kind === 'decision' && note.state === 'active',
                    ).length ?? 0
                  }
                />
              </dd>
              <dt>{t('تصمیم', 'decisions')}</dt>
            </div>
          </dl>
          {latest > 0 && (
            <p className="dim small" suppressHydrationWarning>
              {t(
                `آخرین به‌روزرسانی ${format.ago(latest, state!.now)}`,
                `Last updated ${format.ago(latest, state!.now)}`,
              )}
            </p>
          )}
        </section>

        {devices.length > 0 && (
          <section className="card setting rise" style={order(6)}>
            <h2>{t('ترمینال‌های وصل‌شده', 'Connected terminals')}</h2>
            {devices.map((device) => (
              <div className="device" key={device.id}>
                <span>
                  <b dir="auto">{device.label}</b>
                  <small className="muted">
                    {device.usedAt
                      ? t(
                          `آخرین استفاده ${format.short(device.usedAt)}`,
                          `Last used ${format.short(device.usedAt)}`,
                        )
                      : t('هنوز استفاده نشده', 'Not used yet')}
                  </small>
                </span>
                <button type="button" className="btn sm" onClick={() => setTarget(device)}>
                  {t('قطع دسترسی', 'Revoke')}
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={t('دسترسی قطع شود؟', 'Remove access?')}
      >
        <p>
          {t(
            `«${target?.label ?? ''}» باید دوباره وارد شود.`,
            `“${target?.label ?? ''}” will have to sign in again.`,
          )}
        </p>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={() => setTarget(null)}>
            {t('نه', 'Keep it')}
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => void revoke()}
          >
            {t('قطع کن', 'Remove')}
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** Each choice is a small panel in that light. */
function Looks() {
  const { t } = useLang();
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    const saved = /(?:^|; )trace_theme=(light|dark|system)/.exec(document.cookie)?.[1];
    setTheme((saved as Theme | undefined) ?? 'system');
  }, []);
  const options = [
    ['light', t('روشن', 'Light')],
    ['dark', t('تیره', 'Dark')],
    ['system', t('مثل دستگاه', 'Match device')],
  ] as const;
  return (
    <div className="looks" role="radiogroup" aria-label={t('ظاهر', 'Appearance')}>
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => {
            setTheme(value);
            applyTheme(value);
          }}
        >
          <span className={`mini ${value}`} aria-hidden>
            <i />
            <i />
            <i />
            <b />
          </span>
          {theme === value && (
            <motion.span
              className="chosen-frame"
              layoutId="look"
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            />
          )}
          {label}
        </button>
      ))}
    </div>
  );
}

function Tongues() {
  const { lang, t } = useLang();
  const choose = (value: Lang) => {
    if (value === lang) return;
    document.cookie = `${langCookie}=${value}; path=/; max-age=31536000; samesite=lax`;
    location.reload();
  };
  return (
    <div className="tongues" role="radiogroup" aria-label={t('زبان', 'Language')}>
      {(
        [
          ['fa', 'فارسی', 'هر درخواست، ردی می‌گذارد.'],
          ['en', 'English', 'Every request leaves a trace.'],
        ] as const
      ).map(([value, name, sample]) => (
        <button
          key={value}
          type="button"
          role="radio"
          lang={value}
          dir={value === 'fa' ? 'rtl' : 'ltr'}
          aria-checked={lang === value}
          onClick={() => choose(value)}
        >
          <b>{name}</b>
          <small>{sample}</small>
          {lang === value && <Icon name="check" size={17} />}
        </button>
      ))}
    </div>
  );
}
