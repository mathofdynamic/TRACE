import { requestLang } from '../../../../lib/request-lang';
import { Focus } from '../../_parts/focus';

export const metadata = { title: 'TRACE', robots: { index: false, follow: false } };

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; setup?: string }>;
}) {
  const { t } = await requestLang();
  const query = await searchParams;
  const reason = query.reason ?? query.setup ?? 'github-oauth';
  const app = reason.startsWith('github-app');
  return (
    <Focus>
      <h1 className="h2">
        {app
          ? t('گیت‌هاب وصل نشد', 'GitHub didn’t connect')
          : t('ورود کامل نشد', 'Sign-in didn’t finish')}
      </h1>
      <p className="lead">
        {app
          ? t(
              'هنوز وارد حساب هستید و چیزی نیمه‌کاره ذخیره نشد. دوباره امتحان کنید.',
              'You’re still signed in and nothing was half saved. Please try again.',
            )
          : t(
              'گیت‌هاب ورود را تأیید نکرد، یا این حساب هنوز اجازهٔ دیدن پنل را ندارد.',
              'GitHub didn’t confirm the sign-in, or this account isn’t approved for the panel yet.',
            )}
      </p>
      <a className="btn primary" href={app ? '/app/settings' : '/sign-in'}>
        {t('دوباره امتحان کن', 'Try again')}
      </a>
      <a className="btn plain" href="/">
        {t('صفحهٔ اول', 'Home')}
      </a>
      <details className="more">
        <summary>{t('جزئیات فنی', 'Technical details')}</summary>
        <code>{reason.slice(0, 80)}</code>
      </details>
    </Focus>
  );
}
