'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { brief, type PanelTopic } from '@trace/bridge';
import { Mark } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { topicPath, useFormat } from './format';
import { Logo } from './parts';

/** An agent that is busy right now. The mark thinks while it works. */
export function AtWork({ topic }: { topic: PanelTopic }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const task = topic.tasks.find((item) =>
    ['running', 'sent', 'queued', 'collecting'].includes(item.state),
  );
  if (!task) return null;
  const running = task.state === 'running';
  return (
    <motion.div layout>
      <Link className={`card agent ${running ? 'on' : ''}`} href={topicPath(topic)}>
        <Logo project={topic.project} title={topic.title} size={42} />
        <span>
          <b className="one line-up" dir="auto">
            {topic.title}
          </b>
          <small className="one line-up" dir="auto">
            {brief(task.text, 110)}
          </small>
        </span>
        <span className="agent-state" suppressHydrationWarning>
          <Mark size={22} />
          {running
            ? format.span(state!.now - (task.startedAt ?? state!.now))
            : t('در صف', 'Queued')}
        </span>
      </Link>
    </motion.div>
  );
}
