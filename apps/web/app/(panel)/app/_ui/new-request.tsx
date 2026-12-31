'use client';

import { motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { eachTopic } from '@trace/bridge';
import { useState } from 'react';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { topicPath } from './format';
import { Dialog, Logo } from './parts';

type Place = { chatId: number; topicId: number | null; title: string; project: string };

/** Where work can be sent: every connected topic, or a whole group that has one project. */
export function usePlaces(): Place[] {
  const { state } = usePanel();
  const all = (state?.groups ?? []).flatMap((group): Place[] =>
    group.project === eachTopic
      ? group.topics
          .filter((topic) => topic.project)
          .map(({ topicId, title, project }) => ({
            ...{ chatId: group.chatId, topicId, title },
            project: project!,
          }))
      : [{ chatId: group.chatId, topicId: null, title: group.title, project: group.project }],
  );
  // Projects first, then whole groups, then the assistant.
  const rank = (place: Place) => (place.topicId === null ? 1 : place.topicId === 0 ? 2 : 0);
  return all.sort((a, b) => rank(a) - rank(b));
}

export function NewRequest({
  request,
}: {
  request: { open: boolean; project?: string; text?: string };
}) {
  const { t } = useLang();
  const { act } = usePanel();
  const router = useRouter();
  const places = usePlaces();
  const [open, setOpen] = useState(request.open);
  const [chosen, setChosen] = useState<string | null>(null);
  const [text, setText] = useState(request.text ?? '');
  const [busy, setBusy] = useState(false);
  const key = (place: Place) => `${place.chatId}:${place.topicId}`;
  const place =
    places.find((item) => key(item) === chosen) ??
    places.find((item) => item.project === request.project) ??
    places[0];
  const send = async () => {
    if (!place) return;
    setBusy(true);
    const result = await act(
      { type: 'send', chatId: place.chatId, topicId: place.topicId, text },
      place.topicId === null
        ? t('فرستاده شد. یک تاپیک تازه برایش باز می‌شود.', 'Sent. It gets a topic of its own.')
        : t(`برای ${place.title} فرستاده شد`, `Sent to ${place.title}`),
    );
    setBusy(false);
    if (!result.ok) return;
    setText('');
    setOpen(false);
    router.push(
      place.topicId === null
        ? '/app/tasks'
        : topicPath({ chatId: place.chatId, topicId: place.topicId }),
    );
  };
  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title={t('درخواست تازه', 'New request')}
      wide
    >
      {places.length ? (
        <form
          className="compose"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div
            className="dock"
            role="radiogroup"
            aria-label={t('برای کدام پروژه؟', 'For which project?')}
          >
            {places.map((item) => (
              <button
                key={key(item)}
                type="button"
                role="radio"
                aria-checked={item === place}
                onClick={() => setChosen(key(item))}
              >
                {item === place && (
                  <motion.span
                    className="dock-on"
                    layoutId="compose"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                  />
                )}
                <Logo project={item.project} title={item.title} size={34} />
                <span className="one" dir="auto">
                  {item.title}
                </span>
              </button>
            ))}
          </div>
          <label>
            {t('چه کاری انجام شود؟', 'What should be done?')}
            <textarea
              className="input"
              dir="auto"
              value={text}
              maxLength={8000}
              autoFocus
              required
              placeholder={t(
                'با کلمات خودتان بنویسید. مثلاً: دکمهٔ خرید روی گوشی خیلی کوچک است، بزرگش کن.',
                'In your own words. For example: the buy button is too small on phones, make it bigger.',
              )}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && text.trim())
                  void send();
              }}
            />
          </label>
          <div className="dialog-foot">
            <span className="muted small">
              {t(
                'در تلگرام هم با اسم شما دیده می‌شود.',
                'It also appears in Telegram, with your name.',
              )}
            </span>
            <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
              {busy ? <span className="spin" /> : <Icon name="send" size={16} className="flip" />}
              <span>{t('بفرست', 'Send')}</span>
            </button>
          </div>
        </form>
      ) : (
        <p className="muted">
          {t(
            'هیچ تاپیکی به پروژه وصل نیست. اول در «گروه‌ها» وصلش کنید.',
            'No topic has a project yet. Connect one under Groups first.',
          )}
        </p>
      )}
    </Dialog>
  );
}
