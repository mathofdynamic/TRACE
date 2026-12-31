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
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import type { PanelAction, PanelActionResult, PanelHistory, PanelState } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';

export type Problem = 'not-configured' | 'unreachable' | 'not-found' | 'signed-out' | null;
type User = { name: string; login: string; email: string };
type WithoutBy<T> = T extends unknown ? Omit<T, 'by'> : never;
export type Act = (action: WithoutBy<PanelAction>, done?: string) => Promise<PanelActionResult>;

type Panel = {
  state: PanelState | null;
  /** The work of the last weeks over all projects. Null until it arrived. */
  history: PanelHistory | null;
  /** Logos by project. Here from the first moment. */
  icons: Record<string, string>;
  problem: Problem;
  user: User;
  refresh: () => Promise<void>;
  act: Act;
  say: (text: string) => void;
  /** Opens the window for a new request, for a project and with some words when they are known. */
  ask: (about?: { project?: string; text?: string }) => void;
  request: { id: number; open: boolean; project?: string; text?: string };
  /** Changes after every successful action, so open pages reload what they show. */
  version: number;
};

const Context = createContext<Panel | null>(null);
export function usePanel() {
  const panel = useContext(Context);
  if (!panel) throw new Error('usePanel needs PanelProvider');
  return panel;
}

const persian = /[\u0621-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc]/g;
/**
 * A Persian sentence may begin with an English name. A browser would then read all of it from left
 * to right, so such texts get an invisible mark in front. `act` takes it out again.
 */
function aligned<T>(value: T): T {
  if (typeof value === 'string') {
    if (!/^[^\p{L}]*[a-z]/iu.test(value)) return value;
    const letters = value.match(/\p{L}/gu)?.length ?? 0;
    return (value.match(persian)?.length ?? 0) > letters * 0.35 ? (`\u200f${value}` as T) : value;
  }
  if (Array.isArray(value)) return value.map(aligned) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, aligned(inner)]),
    ) as T;
  return value;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: Problem };
    throw new Error(response.status === 401 ? 'signed-out' : (body.error ?? 'unreachable'));
  }
  return aligned((await response.json()) as T);
}

const everyMs = 5_000;
export const historyDays = 92;

export function PanelProvider({
  initial,
  icons: drawn,
  problem: firstProblem,
  user,
  children,
}: {
  initial: PanelState | null;
  icons: Record<string, string>;
  problem: Problem;
  user: User;
  children: ReactNode;
}) {
  const { t } = useLang();
  const [state, setState] = useState(() => aligned(initial));
  const [problem, setProblem] = useState<Problem>(firstProblem);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [history, setHistory] = useState<PanelHistory | null>(null);
  const news = state?.projects.map((project) => project.updatedAt).join() ?? '';
  useEffect(() => {
    let current = true;
    getJson<PanelHistory>(`/api/panel/history?days=${historyDays}`)
      .then((found) => current && setHistory(found))
      // Without it the pages show what they know; the next change asks again.
      .catch(() => current && setHistory((known) => known ?? { work: [], notes: [], icons: {} }));
    return () => {
      current = false;
    };
  }, [news, version]);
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

  const [request, setRequest] = useState<Panel['request']>({ id: 0, open: false });
  const ask = useCallback<Panel['ask']>(
    (about) =>
      setRequest(({ id }) =>
        about ? { id: id + 1, open: true, ...about } : { id: id + 1, open: true },
      ),
    [],
  );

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
          body: JSON.stringify(action).replaceAll('\u200f', ''),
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

  const icons = history && Object.keys(history.icons).length ? history.icons : drawn;
  const value = useMemo(
    () => ({ state, history, icons, problem, user, refresh, act, say, ask, request, version }),
    [state, history, icons, problem, user, refresh, act, say, ask, request, version],
  );
  return (
    <Context.Provider value={value}>
      <MotionConfig reducedMotion="user">
        {children}
        <div aria-live="polite" className="toast">
          <AnimatePresence mode="popLayout">
            {toast && (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 26, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97, transition: { duration: 0.2 } }}
                transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              >
                <Icon name="check" size={17} />
                {toast.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </MotionConfig>
    </Context.Provider>
  );
}
