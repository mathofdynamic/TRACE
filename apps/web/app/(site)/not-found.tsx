import { requestLang } from '../../lib/request-lang';
import { Focus } from './_parts/focus';

export default async function NotFound() {
  const { t } = await requestLang();
  return (
    <Focus>
      <h1 className="h2">{t('این رد به جایی نمی‌رسد', 'This trace goes nowhere')}</h1>
      <p className="lead">
        {t(
          'صفحه‌ای با این آدرس نیست. شاید جابه‌جا شده باشد.',
          'There’s no page at this address. It may have moved.',
        )}
      </p>
      <a className="btn primary" href="/">
        {t('صفحهٔ اول', 'Go home')}
      </a>
      <a className="btn plain" href="/app">
        {t('پنل', 'Open the panel')}
      </a>
    </Focus>
  );
}
