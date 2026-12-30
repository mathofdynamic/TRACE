'use client';

import { Icon } from '../../../ui/icon';
import { useLang } from '../../../ui/preferences';

export default function PanelError({ reset }: { reset: () => void }) {
  const { t } = useLang();
  return (
    <section className="card empty" role="alert">
      <Icon name="warn" size={28} />
      <b>{t('این صفحه باز نشد', 'This page couldn’t open')}</b>
      <p>{t('کارها و صف‌ها سر جای خودشان هستند.', 'Your tasks and queues are safe.')}</p>
      <button type="button" className="btn" onClick={reset}>
        {t('دوباره', 'Try again')}
      </button>
    </section>
  );
}
