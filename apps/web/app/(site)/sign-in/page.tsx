import type { Metadata } from 'next';
import { safeAuthNext } from '@trace/auth';
import { requestLang } from '../../../lib/request-lang';
import { Icon } from '../../../ui/icon';
import { Focus } from '../_parts/focus';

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
  return (
    <Focus>
      <h1 className="h2">{t('ورود به پنل', 'Open your panel')}</h1>
      <p className="lead">
        {t(
          'با حساب گیت‌هابتان وارد شوید. فقط نام و ایمیل شما خوانده می‌شود.',
          'Sign in with your GitHub account. Only your name and email are read.',
        )}
      </p>
      <a className="btn primary" href={`/api/auth/github?next=${encodeURIComponent(next)}`}>
        <Icon name="github" />
        {t('ادامه با گیت‌هاب', 'Continue with GitHub')}
      </a>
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
