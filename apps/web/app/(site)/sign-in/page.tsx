import type { Metadata } from 'next';
import { getAuthRuntimeStatus, safeAuthNext } from '@trace/auth';
import { accessKey } from '../../../lib/access-key';
import { requestLang } from '../../../lib/request-lang';
import { Icon } from '../../../ui/icon';
import { Focus } from '../_parts/focus';
import { KeySignIn } from '../_parts/key-sign-in';

// Which ways in exist depends on the server's settings, not on the build.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestLang();
  return { title: t('ورود', 'Sign in'), robots: { index: false, follow: false } };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { t } = await requestLang();
  const query = await searchParams;
  const requested = Array.isArray(query.next) ? query.next[0] : query.next;
  const next = requested ? safeAuthNext(requested) : '/app';
  const github = getAuthRuntimeStatus() === 'configured';
  const key = accessKey() !== null;
  return (
    <Focus>
      <h1 className="h2">{t('ورود به پنل', 'Open your panel')}</h1>
      <p className="lead">
        {key
          ? t('با لینک خصوصی یا کلیدی که دارید وارد شوید.', 'Use your private link or key.')
          : t(
              'با حساب گیت‌هابتان وارد شوید. فقط نام و ایمیل شما خوانده می‌شود.',
              'Sign in with your GitHub account. Only your name and email are read.',
            )}
      </p>
      {key && <KeySignIn next={next} />}
      {(github || !key) && (
        <a
          className={`btn ${key ? 'plain' : 'primary'}`}
          href={`/api/auth/github?next=${encodeURIComponent(next)}`}
        >
          <Icon name="github" />
          {t('ادامه با گیت‌هاب', 'Continue with GitHub')}
        </a>
      )}
      <details className="more">
        <summary>{t('چه کسی می‌تواند وارد شود؟', 'Who can sign in?')}</summary>
        <p>
          {t(
            'تریس فعلاً خصوصی است و فقط حساب‌های تأییدشده پنل را می‌بینند. اعضای گروه تلگرام برای فرستادن کار به حساب نیاز ندارند.',
            'Trace is private for now, and only approved accounts can see the panel. People in the Telegram group don’t need an account to send work.',
          )}
        </p>
      </details>
    </Focus>
  );
}
