'use client';

import { eachTopic } from '@trace/bridge';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { Dialog, Pick } from './parts';

export function NewRequest({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLang();
  const { state, act } = usePanel();
  const router = useRouter();
  const groups = state?.groups ?? [];
  const [chosen, setChosen] = useState('');
  const [place, setPlace] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const chat = groups.some((group) => String(group.chatId) === chosen)
    ? chosen
    : String(groups[0]?.chatId ?? '');
  const group = groups.find((item) => String(item.chatId) === chat);
  // Where every topic has its own project, the request has to say which topic it is for.
  const topics =
    group?.project === eachTopic ? group.topics.filter((topic) => topic.project) : null;
  const topicId = topics
    ? (topics.find((topic) => String(topic.topicId) === place) ?? topics[0])?.topicId
    : null;
  const send = async () => {
    if (topicId === undefined) return;
    setBusy(true);
    const result = await act(
      { type: 'send', chatId: Number(chat), topicId, text },
      topicId === null
        ? t('فرستاده شد. یک تاپیک تازه برایش باز می‌شود.', 'Sent. It gets a topic of its own.')
        : t('فرستاده شد', 'Sent'),
    );
    setBusy(false);
    if (!result.ok) return;
    setText('');
    onClose();
    router.push('/app/tasks');
  };
  return (
    <Dialog open={open} onClose={onClose} title={t('درخواست تازه', 'New request')}>
      <form
        style={{ display: 'grid', gap: 16 }}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {groups.length > 1 && (
          <Pick
            label={t('گروه', 'Group')}
            value={chat}
            onChange={setChosen}
            options={groups.map((group) => [
              String(group.chatId),
              group.project === eachTopic ? group.title : `${group.title} · ${group.project}`,
            ])}
          />
        )}
        {topics &&
          (topics.length ? (
            <Pick
              label={t('تاپیک', 'Topic')}
              value={String(topicId)}
              onChange={setPlace}
              options={topics.map((topic) => [String(topic.topicId), topic.title])}
            />
          ) : (
            <p className="muted">
              {t(
                'هیچ تاپیکی در این گروه به پروژه وصل نیست. اول در «گروه‌ها» وصلش کنید.',
                'No topic in this group has a project yet. Connect one under Groups first.',
              )}
            </p>
          ))}
        <label>
          {t('چه کاری انجام شود؟', 'What should be done?')}
          <textarea
            className="input"
            dir="auto"
            value={text}
            maxLength={8000}
            autoFocus
            required
            placeholder={t('با کلمات خودتان بنویسید', 'Write it in your own words')}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <p className="muted">
          {t(
            'در تلگرام هم با اسم شما دیده می‌شود.',
            'It also appears in Telegram, with your name.',
          )}
        </p>
        <div className="dialog-foot">
          <button
            type="submit"
            className="btn primary"
            disabled={busy || !text.trim() || topicId === undefined}
          >
            {busy ? t('در حال فرستادن…', 'Sending…') : t('بفرست', 'Send')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
