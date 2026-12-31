import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { PanelState } from '@trace/bridge';
import { loadIcons, loadState, panelAccess, RelayError } from '../../../lib/relay';
import { pathHeader } from '../../../lib/lang';
import { requestLang } from '../../../lib/request-lang';
import { Icon } from '../../../ui/icon';
import { PanelProvider, type Problem } from './_ui/data';
import { Shell } from './_ui/shell';

export default async function PanelLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { t } = await requestLang();
  const head = await headers();
  const access = await panelAccess(head);
  if (access.kind === 'signed-out') {
    const path = head.get(pathHeader);
    redirect(`/sign-in?next=${path?.startsWith('/app') ? encodeURIComponent(path) : '/app'}`);
  }
  if (access.kind === 'refused')
    return (
      <main className="gate">
        <div className="card empty">
          <Icon name="shield" size={30} />
          <b>{t('این حساب به پنل دسترسی ندارد', 'This account can’t open the panel')}</b>
          <p>
            {t('با حساب ', 'You are signed in as ')}
            <span className="ltr">{access.session.user.githubLogin}</span>
            {t(
              ' وارد شده‌اید. از صاحب تریس بخواهید شما را اضافه کند.',
              '. Ask the owner of this Trace to add you.',
            )}
          </p>
          <form action="/api/auth/sign-out" method="post">
            <button className="btn">{t('ورود با حساب دیگر', 'Use another account')}</button>
          </form>
        </div>
      </main>
    );
  let state: PanelState | null = null;
  let problem: Problem = null;
  // Logos come with the page: letters that turn into logos a moment later would flicker.
  let icons: Record<string, string> = {};
  try {
    const drawn = loadIcons();
    state = await loadState(14);
    icons = await drawn;
  } catch (error) {
    problem = error instanceof RelayError ? error.reason : 'unreachable';
  }
  const { name, githubLogin, email } = access.session.user;
  return (
    <PanelProvider
      initial={state}
      icons={icons}
      problem={problem}
      user={{ name: name || githubLogin, login: githubLogin, email }}
    >
      <Shell>{children}</Shell>
    </PanelProvider>
  );
}
