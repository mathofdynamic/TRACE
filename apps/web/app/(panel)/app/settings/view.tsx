'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useLang, LangSwitch, ThemeSwitch } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { useFormat } from '../_ui/format';
import { Dialog, order } from '../_ui/parts';

export type Device = { id: string; label: string; usedAt: number | null };

export function SettingsView({ devices: initial }: { devices: Device[] }) {
  const { t } = useLang();
  const { user, state, say } = usePanel();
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
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('تنظیمات', 'Settings')}</h1>
        </div>
      </div>
      <section className="card rise" style={order(1)}>
        <div className="card-head">{t('حساب', 'Account')}</div>
        <div className="set">
          <div>
            <h3 dir="auto">{user.name}</h3>
            <p className="ltr" style={{ width: 'fit-content' }}>
              {user.email}
            </p>
          </div>
          <form action="/api/auth/sign-out" method="post">
            <button className="btn">{t('خروج', 'Sign out')}</button>
          </form>
        </div>
      </section>
      <section className="card rise" style={order(2)}>
        <div className="card-head">{t('ظاهر', 'Appearance')}</div>
        <div className="set">
          <h3>{t('زبان', 'Language')}</h3>
          <LangSwitch className="btn" />
        </div>
        <div className="set">
          <h3>{t('رنگ', 'Theme')}</h3>
          <ThemeSwitch />
        </div>
      </section>
      <section className="card rise" style={order(3)}>
        <div className="card-head">{t('سرور', 'Server')}</div>
        <div className="set">
          <div>
            <h3>{state?.runner.name ?? t('هنوز وصل نشده', 'Never connected')}</h3>
            <p suppressHydrationWarning>
              {state?.runner.online
                ? t('وصل است و کار می‌گیرد', 'Connected and taking work')
                : state?.runner.seenAt
                  ? t(
                      `آخرین بار ${format.ago(state.runner.seenAt, state.now)}`,
                      `Last seen ${format.ago(state.runner.seenAt, state.now)}`,
                    )
                  : ''}
            </p>
          </div>
          <Link className="btn" href="/app/projects">
            {t('پروژه‌های سرور', 'Projects on it')}
          </Link>
        </div>
      </section>
      <section className="card rise" style={order(4)}>
        <div className="card-head">{t('ترمینال‌های وصل‌شده', 'Connected terminals')}</div>
        {devices.length ? (
          devices.map((device) => (
            <div className="set" key={device.id}>
              <div>
                <h3 dir="auto">{device.label}</h3>
                <p suppressHydrationWarning>
                  {device.usedAt
                    ? t(
                        `آخرین استفاده ${format.ago(device.usedAt, state?.now ?? Date.now())}`,
                        `Last used ${format.ago(device.usedAt, state?.now ?? Date.now())}`,
                      )
                    : t('هنوز استفاده نشده', 'Not used yet')}
                </p>
              </div>
              <button type="button" className="btn" onClick={() => setTarget(device)}>
                {t('قطع دسترسی', 'Remove')}
              </button>
            </div>
          ))
        ) : (
          <div className="set">
            <p>
              {t('ترمینالی با TRACE CLI وصل نیست.', 'No terminal is connected with the TRACE CLI.')}
            </p>
          </div>
        )}
      </section>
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
