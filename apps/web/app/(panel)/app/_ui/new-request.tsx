'use client';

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
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const chat = groups.some((group) => String(group.chatId) === chosen)
    ? chosen
    : String(groups[0]?.chatId ?? '');
  const send = async () => {
    setBusy(true);
    const result = await act(
      { type: 'send', chatId: Number(chat), topicId: null, text },
      t('فرستاده شد. یک تاپیک تازه برایش باز می‌شود.', 'Sent. It gets a topic of its own.'),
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
              `${group.title} · ${group.project}`,
            ])}
          />
        )}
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
          <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
            {busy ? t('در حال فرستادن…', 'Sending…') : t('بفرست', 'Send')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
