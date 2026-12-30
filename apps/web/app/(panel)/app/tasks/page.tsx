'use client';

import { useMemo, useState } from 'react';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { getJson, usePanel } from '../_ui/data';
import { lastTime, statusOfTopic, useFormat, type Status } from '../_ui/format';
import { Bones, Empty, order, Pick, TopicRow } from '../_ui/parts';
import type { PanelState, PanelTopic } from '@trace/bridge';

type Filter = 'all' | 'need' | 'working' | 'finished';
const kinds: Record<Exclude<Filter, 'all'>, Status[]> = {
  need: ['waiting', 'question', 'failed'],
  working: ['working'],
  finished: ['shipped', 'done'],
};

export default function TasksPage() {
  const { t } = useLang();
  const { state, problem, say } = usePanel();
  const { n } = useFormat();
  const [filter, setFilter] = useState<Filter>('all');
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [older, setOlder] = useState<PanelTopic[] | null>(null);
  const [loading, setLoading] = useState(false);
  const topics = useMemo(() => {
    const seen = new Map((older ?? []).map((topic) => [`${topic.chatId}:${topic.topicId}`, topic]));
    for (const topic of state?.topics ?? []) seen.set(`${topic.chatId}:${topic.topicId}`, topic);
    return [...seen.values()].sort((a, b) => lastTime(b) - lastTime(a));
  }, [state, older]);
  if (!state) return problem ? null : <Bones />;
  const words = query.trim().toLocaleLowerCase();
  const found = topics.filter(
    (topic) =>
      (!project || topic.project === project) &&
      (!words ||
        [
          topic.title,
          ...topic.tasks.flatMap((task) => [task.text, task.author, task.message ?? '']),
        ]
          .join('\n')
          .toLocaleLowerCase()
          .includes(words)),
  );
  const shown = found.filter(
    (topic) => filter === 'all' || kinds[filter].includes(statusOfTopic(topic)),
  );
  const count = (key: Filter) =>
    key === 'all'
      ? found.length
      : found.filter((topic) => kinds[key].includes(statusOfTopic(topic))).length;
  const projects = [...new Set(topics.map((topic) => topic.project))].filter(Boolean).sort();
  const loadOlder = async () => {
    setLoading(true);
    try {
      setOlder((await getJson<PanelState>('/api/panel/state?days=92')).topics);
    } catch {
      say(t('کارهای قدیمی‌تر بارگذاری نشد.', 'Older tasks couldn’t be loaded.'));
    }
    setLoading(false);
  };
  const filters: ReadonlyArray<readonly [Filter, string]> = [
    ['all', t('همه', 'All')],
    ['need', t('منتظر شما', 'Waiting for you')],
    ['working', t('در حال انجام', 'In progress')],
    ['finished', t('تمام‌شده', 'Finished')],
  ];
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('کارها', 'Tasks')}</h1>
          <p>
            {t(
              'هر ردیف یک تاپیک است، با همهٔ درخواست‌هایش.',
              'Each row is one topic with all of its requests.',
            )}
          </p>
        </div>
      </div>
      <div className="bar rise" style={order(1)}>
        <label className="search">
          <Icon name="search" size={16} />
          <input
            type="search"
            value={query}
            dir="auto"
            placeholder={t('جست‌وجو در درخواست‌ها و جواب‌ها', 'Search requests and answers')}
            aria-label={t('جست‌وجو', 'Search')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {projects.length > 1 && (
          <Pick
            end
            label={t('پروژه', 'Project')}
            value={project}
            onChange={setProject}
            options={[
              ['', t('همهٔ پروژه‌ها', 'All projects')],
              ...projects.map((name) => [name, name] as const),
            ]}
          />
        )}
        <div className="seg" role="group" aria-label={t('وضعیت', 'Status')}>
          {filters.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={filter === key ? 'on' : ''}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
              <small className="num">{n(count(key))}</small>
            </button>
          ))}
        </div>
      </div>
      <section className="card rise" style={order(2)} key={`${filter}-${project}`}>
        {shown.length ? (
          shown.map((topic) => <TopicRow key={`${topic.chatId}:${topic.topicId}`} topic={topic} />)
        ) : (
          <Empty
            icon="queue"
            title={
              topics.length
                ? t('چیزی پیدا نشد', 'Nothing found')
                : t('هنوز کاری نیست', 'No tasks yet')
            }
          >
            <p>
              {topics.length
                ? t('جست‌وجو یا فیلتر را عوض کنید.', 'Try another search or filter.')
                : t(
                    'اولین پیام گروه تلگرام اینجا دیده می‌شود.',
                    'The first message in your Telegram group shows up here.',
                  )}
            </p>
          </Empty>
        )}
      </section>
      {!older && (
        <div style={{ display: 'grid', justifyItems: 'center', marginTop: 18 }}>
          <button
            type="button"
            className="btn quiet"
            disabled={loading}
            onClick={() => void loadOlder()}
          >
            {loading
              ? t('در حال بارگذاری…', 'Loading…')
              : t('کارهای قدیمی‌تر از دو هفته', 'Older than two weeks')}
          </button>
        </div>
      )}
    </>
  );
}
