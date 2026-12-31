'use client';

import { useLang } from '../../../ui/preferences';
import { Empty } from './_ui/parts';

export default function PanelError({ reset }: { reset: () => void }) {
  const { t } = useLang();
  return (
    <section role="alert">
      <Empty title={t('این صفحه باز نشد', 'This page couldn’t open')}>
        <p>{t('کارها و صف‌ها سر جای خودشان هستند.', 'Your tasks and queues are safe.')}</p>
        <button type="button" className="btn" onClick={reset}>
          {t('دوباره', 'Try again')}
        </button>
      </Empty>
    </section>
  );
}
