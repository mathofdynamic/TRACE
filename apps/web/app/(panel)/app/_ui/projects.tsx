'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useState, type CSSProperties } from 'react';
import { goalProgress, type Goal, type PanelProject } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { useFormat } from './format';
import { Dialog, quick } from './parts';

export const projectPath = (name: string) => `/app/projects/${name}`;

const urgency = { stuck: 0, at_risk: 1, on_track: 2 };
/** Trouble first, then whatever moved last. */
export const byUrgency = (a: PanelProject, b: PanelProject) =>
  urgency[a.health?.state ?? 'on_track'] - urgency[b.health?.state ?? 'on_track'] ||
  (b.lastWorkAt ?? 0) - (a.lastWorkAt ?? 0);

/** How far the accepted goal is. Dashed while there is only a suggestion. */
export function Ring({ goal, size = 34 }: { goal: Goal | null; size?: number }) {
  const { t } = useLang();
  const { n } = useFormat();
  const progress = goalProgress(goal);
  const label = progress
    ? t(
        `${n(progress.done)} از ${n(progress.total)} نتیجه تأیید شده`,
        `${progress.done} of ${progress.total} results confirmed`,
      )
    : goal
      ? t('هدف پیشنهادی', 'Suggested goal')
      : t('بدون هدف', 'No goal');
  return (
    <span
      className={`ring ${progress ? '' : 'none'}`}
      role="img"
      aria-label={label}
      title={label}
      style={{ '--s': `${size}px` } as CSSProperties}
    >
      <svg viewBox="0 0 36 36" aria-hidden>
        <circle cx="18" cy="18" r="15.5" />
        {progress && progress.done > 0 && (
          <motion.circle
            className="filled"
            cx="18"
            cy="18"
            r="15.5"
            pathLength={1}
            initial={{ strokeDasharray: '0 1' }}
            animate={{ strokeDasharray: `${progress.done / progress.total} 1` }}
            transition={{ duration: 1, ease: quick.ease, delay: 0.2 }}
          />
        )}
      </svg>
      <b className="num" aria-hidden>
        {progress ? n(progress.done) : goal ? t('؟', '?') : '–'}
      </b>
    </span>
  );
}

type Line = { id: string | null; text: string; key: number };

export function GoalDialog({
  project,
  goal,
  open,
  onClose,
}: {
  project: string;
  goal: Goal | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLang();
  return (
    <Dialog wide open={open} onClose={onClose} title={t('هدف پروژه', 'Goal of the project')}>
      {/* A fresh form every time, so an abandoned edit never comes back. */}
      {open && <GoalForm project={project} goal={goal} onDone={onClose} />}
    </Dialog>
  );
}

function GoalForm({
  project,
  goal,
  onDone,
}: {
  project: string;
  goal: Goal | null;
  onDone: () => void;
}) {
  const { t } = useLang();
  const { act } = usePanel();
  const [text, setText] = useState(goal?.text ?? '');
  const [lines, setLines] = useState<Line[]>(
    goal?.results.length
      ? goal.results.map((result, key) => ({ id: result.id, text: result.text, key }))
      : [{ id: null, text: '', key: 0 }],
  );
  const [busy, setBusy] = useState(false);
  const filled = lines.filter((line) => line.text.trim());
  const change = (key: number, value: string) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, text: value } : line)));
  return (
    <form
      className="goal-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const { ok } = await act(
          {
            type: 'goal',
            project,
            text: text.trim(),
            results: filled.map((line) => ({ id: line.id, text: line.text.trim() })),
          },
          t('هدف ثبت شد', 'Goal saved'),
        );
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <label>
        {t('این پروژه به کجا می‌رسد؟', 'Where is this project going?')}
        <textarea
          className="input"
          dir="auto"
          required
          maxLength={240}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <fieldset>
        <legend>{t('از کجا می‌فهمیم رسیده؟', 'How will we know it got there?')}</legend>
        <p className="muted small">
          {t(
            'هر خط یک نتیجه که بشود دید، مثل «مشتری می‌تواند آنلاین پرداخت کند».',
            'One result per line that anybody can see, such as “a customer can pay online”.',
          )}
        </p>
        <AnimatePresence initial={false}>
          {lines.map((line, i) => (
            <motion.div
              key={line.key}
              layout
              className="goal-line"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }}
              transition={quick}
            >
              <i />
              <textarea
                className="input"
                dir="auto"
                rows={1}
                maxLength={240}
                value={line.text}
                aria-label={t(`نتیجهٔ ${i + 1}`, `Result ${i + 1}`)}
                onChange={(event) => change(line.key, event.target.value.replace(/\n/g, ' '))}
              />
              <button
                type="button"
                className="btn quiet icon"
                aria-label={t(`حذف نتیجهٔ ${i + 1}`, `Remove result ${i + 1}`)}
                disabled={lines.length === 1}
                onClick={() => setLines(lines.filter((other) => other.key !== line.key))}
              >
                <Icon name="x" size={16} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        {lines.length < 12 && (
          <button
            type="button"
            className="btn quiet"
            onClick={() =>
              setLines([
                ...lines,
                { id: null, text: '', key: Math.max(...lines.map((line) => line.key)) + 1 },
              ])
            }
          >
            <Icon name="plus" size={16} />
            {t('نتیجهٔ دیگر', 'Another result')}
          </button>
        )}
      </fieldset>
      <div className="dialog-foot">
        <button className="btn primary" disabled={busy || !text.trim() || !filled.length}>
          <span>{goal?.suggested ? t('تأیید هدف', 'Accept goal') : t('ذخیره', 'Save')}</span>
        </button>
      </div>
    </form>
  );
}

/** One result that is said to be reached; a person has to look. */
export function ReadyResult({
  project,
  result,
}: {
  project: string;
  result: Goal['results'][number];
}) {
  const { t } = useLang();
  const { act } = usePanel();
  const [busy, setBusy] = useState(false);
  const answer = async (reached: boolean) => {
    setBusy(true);
    await act(
      { type: 'goal_result', project, result: result.id, reached },
      reached ? t('تأیید شد', 'Confirmed') : t('باز می‌ماند', 'It stays open'),
    );
    setBusy(false);
  };
  return (
    <div className="actions">
      <button type="button" className="btn sm" disabled={busy} onClick={() => void answer(true)}>
        <Icon name="check" size={16} />
        {t('رسیده‌ایم', 'Reached')}
      </button>
      <button
        type="button"
        className="btn sm quiet"
        disabled={busy}
        onClick={() => void answer(false)}
      >
        {t('هنوز نه', 'Not yet')}
      </button>
    </div>
  );
}
