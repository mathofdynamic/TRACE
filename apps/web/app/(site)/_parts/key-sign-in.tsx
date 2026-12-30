'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLang } from '../../../ui/preferences';

/**
 * A private link carries the key after `#`. Browsers never send that part to a server, so it
 * cannot end up in access logs.
 */
export function KeySignIn({ next }: { next: string }) {
  const { t } = useLang();
  const [key, setKey] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'wrong' | 'failed'>('idle');
  const open = useCallback(
    async (value: string) => {
      setState('busy');
      try {
        const response = await fetch('/api/auth/key', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ key: value.trim(), next }),
        });
        if (!response.ok) return setState(response.status === 401 ? 'wrong' : 'failed');
        const body = (await response.json()) as { next: string };
        location.replace(body.next);
      } catch {
        setState('failed');
      }
    },
    [next],
  );
  useEffect(() => {
    const given = new URLSearchParams(location.hash.slice(1)).get('key');
    if (!given) return;
    history.replaceState(null, '', location.pathname + location.search);
    void open(given);
  }, [open]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void open(key);
      }}
    >
      <label className="field">
        {t('کلید ورود', 'Access key')}
        <input
          type="password"
          name="key"
          dir="ltr"
          autoComplete="current-password"
          required
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
      </label>
      {(state === 'wrong' || state === 'failed') && (
        <p className="alert" role="alert">
          {state === 'wrong'
            ? t('این کلید درست نیست.', 'That key is not right.')
            : t(
                'ورود انجام نشد. کمی بعد دوباره امتحان کنید.',
                'That didn’t work. Try again in a moment.',
              )}
        </p>
      )}
      <button className="btn primary" type="submit" disabled={state === 'busy'}>
        {state === 'busy' ? t('در حال ورود…', 'Signing in…') : t('ورود', 'Sign in')}
      </button>
    </form>
  );
}
