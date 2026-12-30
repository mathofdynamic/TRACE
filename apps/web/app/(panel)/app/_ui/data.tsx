'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { PanelAction, PanelActionResult, PanelState } from '@trace/bridge';
import { useLang } from '../../../../ui/preferences';

export type Problem = 'not-configured' | 'unreachable' | 'not-found' | 'signed-out' | null;
type User = { name: string; login: string; email: string };
type WithoutBy<T> = T extends unknown ? Omit<T, 'by'> : never;
export type Act = (action: WithoutBy<PanelAction>, done?: string) => Promise<PanelActionResult>;

type Panel = {
  state: PanelState | null;
  problem: Problem;
  user: User;
  refresh: () => Promise<void>;
  act: Act;
  say: (text: string) => void;
  /** Changes after every successful action, so open pages reload what they show. */
  version: number;
};

const Context = createContext<Panel | null>(null);
export function usePanel() {
  const panel = useContext(Context);
  if (!panel) throw new Error('usePanel needs PanelProvider');
  return panel;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: Problem };
    throw new Error(response.status === 401 ? 'signed-out' : (body.error ?? 'unreachable'));
  }
  return (await response.json()) as T;
}

const everyMs = 5_000;

export function PanelProvider({
  initial,
  problem: firstProblem,
  user,
  children,
}: {
  initial: PanelState | null;
  problem: Problem;
  user: User;
  children: ReactNode;
}) {
  const { t } = useLang();
  const [state, setState] = useState(initial);
  const [problem, setProblem] = useState<Problem>(firstProblem);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = useCallback(async () => {
    try {
      setState(await getJson<PanelState>('/api/panel/state?days=14'));
      setProblem(null);
    } catch (error) {
      // Keep showing the last known state; the note above says it is old.
      setProblem((error as Error).message as Problem);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      if (document.visibilityState === 'visible') await refresh();
      if (!stopped) timer = setTimeout(loop, everyMs);
    };
    timer = setTimeout(loop, everyMs);
    const back = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [refresh]);

  const say = useCallback((text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text });
    toastTimer.current = setTimeout(() => setToast(null), 3_600);
  }, []);

  const act = useCallback<Act>(
    async (action, done) => {
      let result: PanelActionResult;
      try {
        const response = await fetch('/api/panel/action', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(action),
        });
        const body = (await response.json()) as PanelActionResult;
        result = response.ok ? body : { ok: false, error: 'unreachable' };
      } catch {
        result = { ok: false, error: 'unreachable' };
      }
      if (result.ok) {
        if (done) say(done);
        setVersion((value) => value + 1);
      } else
        say(
          result.error === 'changed'
            ? t('وضعیت این مورد همین الان عوض شده بود.', 'This had just changed. Nothing was done.')
            : result.error === 'offline'
              ? t(
                  'سرور خاموش است. وقتی روشن شد دوباره امتحان کنید.',
                  'The server is offline. Try again when it is back.',
                )
              : result.error === 'shipping'
                ? t(
                    'در حال انتشار است و وسط انتشار متوقف نمی‌شود.',
                    'It is being released, and a release is not stopped halfway.',
                  )
                : t(
                    'انجام نشد. اتصال را بررسی کنید و دوباره امتحان کنید.',
                    'That didn’t work. Check the connection and try again.',
                  ),
        );
      await refresh();
      return result;
    },
    [refresh, say, t],
  );

  const value = useMemo(
    () => ({ state, problem, user, refresh, act, say, version }),
    [state, problem, user, refresh, act, say, version],
  );
  return (
    <Context.Provider value={value}>
      {children}
      <div aria-live="polite">
        {toast && (
          <div className="toast" key={toast.id}>
            {toast.text}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
