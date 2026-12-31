'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { addDays, brief, dayOf, type PanelState, type PanelTopic } from '@trace/bridge';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { AtWork } from '../_ui/at-work';
import { getJson, usePanel } from '../_ui/data';
import {
  lastMessage,
  lastTime,
  statusOfTopic,
  topicPath,
  useFormat,
  type Status,
} from '../_ui/format';
import { Bones, Empty, Face, Logo, order, Pick, quick, Seg, StateTag } from '../_ui/parts';

type Filter = 'all' | 'need' | 'finished';
const kinds: Record<Exclude<Filter, 'all'>, Status[]> = {
  need: ['waiting', 'question', 'failed'],
  finished: ['shipped', 'done'],
};
const keyOf = (topic: PanelTopic) => `${topic.chatId}:${topic.topicId}`;

export default function TasksPage() {
  const { t } = useLang();
  const { state, problem, say, ask } = usePanel();
  const format = useFormat(state?.timeZone);
  const [filter, setFilter] = useState<Filter>('all');
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [older, setOlder] = useState<PanelTopic[] | null>(null);
  const [loading, setLoading] = useState(false);
  const topics = useMemo(() => {
    const seen = new Map((older ?? []).map((topic) => [keyOf(topic), topic]));
    for (const topic of state?.topics ?? []) seen.set(keyOf(topic), topic);
    return [...seen.values()].sort((a, b) => lastTime(b) - lastTime(a));
  }, [state, older]);
  if (!state) return problem ? null : <Bones heights={[70, 110, 520]} />;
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
  const working = found.filter((topic) => statusOfTopic(topic) === 'working');
  const ended = found.filter((topic) => statusOfTopic(topic) !== 'working');
  const shown = ended.filter(
    (topic) => filter === 'all' || kinds[filter].includes(statusOfTopic(topic)),
  );
  const count = (key: Exclude<Filter, 'all'>) =>
    ended.filter((topic) => kinds[key].includes(statusOfTopic(topic))).length;
  const names = new Map(topics.map((topic) => [topic.project, topic.title]));
  const today = dayOf(state.now, state.timeZone);
  const days = new Map<string, PanelTopic[]>();
  for (const topic of shown) {
    const day = dayOf(lastTime(topic), state.timeZone);
    days.set(day, [...(days.get(day) ?? []), topic]);
  }
  const loadOlder = async () => {
    setLoading(true);
    try {
      setOlder((await getJson<PanelState>('/api/panel/state?days=92')).topics);
    } catch {
      say(t('کارهای قدیمی‌تر بارگذاری نشد.', 'Older tasks couldn’t be loaded.'));
    }
    setLoading(false);
  };
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('کارها', 'Tasks')}</h1>
          <p>
            {t(
              'هر چیزی که تیم از ایجنت‌ها خواسته، و چیزی که تحویل گرفته است.',
              'Everything the team asked the agents for, and what came back.',
            )}
          </p>
        </div>
      </div>

      <section className="stage rise" style={order(1)} aria-label={t('همین الان', 'Right now')}>
        {working.length ? (
          <div className="working">
            {working.map((topic) => (
              <AtWork key={keyOf(topic)} topic={topic} />
            ))}
          </div>
        ) : (
          <div className="calm">
            <svg className="calm-line" viewBox="0 0 210 46" aria-hidden>
              <path d="M4 23 C 40 23 46 8 74 8 S 108 38 136 38 S 170 23 206 23" />
              <circle cx="74" cy="8" r="4.5" />
              <circle cx="136" cy="38" r="4.5" />
              <circle className="walker" r="4.5" />
            </svg>
            <span>
              <b>{t('همین الان کسی مشغول نیست', 'Nobody is busy right now')}</b>
              <small>
                {t(
                  'درخواست بعدی فوری شروع می‌شود، از تلگرام یا همین‌جا.',
                  'The next request starts at once, from Telegram or from here.',
                )}
              </small>
            </span>
            <button
              type="button"
              className="btn"
              disabled={!state.groups.length}
              onClick={() => ask()}
            >
              {t('یک کار بدهید', 'Give them something')}
            </button>
          </div>
        )}
      </section>

      <div className="bar rise" style={order(2)}>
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
        {names.size > 1 && (
          <Pick
            end
            label={t('پروژه', 'Project')}
            value={project}
            onChange={setProject}
            lead={(name) =>
              name ? (
                <Logo project={name} title={names.get(name)} size={22} />
              ) : (
                <Icon name="folder" size={18} />
              )
            }
            options={[
              ['', t('همهٔ پروژه‌ها', 'All projects')],
              ...[...names].filter(([name]) => name).map(([name, title]) => [name, title] as const),
            ]}
          />
        )}
        <Seg
          label={t('وضعیت', 'Status')}
          value={filter}
          onChange={setFilter}
          options={[
            ['all', t('همه', 'All'), ended.length],
            ['need', t('منتظر شما', 'Waiting for you'), count('need')],
            ['finished', t('تمام‌شده', 'Finished'), count('finished')],
          ]}
        />
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${filter}-${project}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={quick}
        >
          {[...days].map(([day, list], i) => (
            <section key={day} className="rise" style={order(3 + i)}>
              <h2 className="day">
                {day === today
                  ? t('امروز', 'Today')
                  : day === addDays(today, -1)
                    ? t('دیروز', 'Yesterday')
                    : format.day(lastTime(list[0]!))}
              </h2>
              <div className="results-grid">
                {list.map((topic) => (
                  <Result
                    key={keyOf(topic)}
                    topic={topic}
                    tall={list.some((other) => other.tasks.some((task) => task.images.length))}
                  />
                ))}
              </div>
            </section>
          ))}
          {!shown.length && !(working.length && filter === 'all') && (
            <div className="card">
              <Empty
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
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      {!older && (
        <div className="center" style={{ marginTop: 26 }}>
          <button
            type="button"
            className="btn quiet"
            disabled={loading}
            onClick={() => void loadOlder()}
          >
            {loading && <span className="spin" />}
            {t('کارهای قدیمی‌تر از دو هفته', 'Older than two weeks')}
          </button>
        </div>
      )}
    </>
  );
}

/** What was asked, what came back and how it looks. */
function Result({ topic, tall }: { topic: PanelTopic; tall: boolean }) {
  const { t } = useLang();
  const { state } = usePanel();
  const format = useFormat(state?.timeZone);
  const request = topic.tasks.filter((task) => task.kind === 'request').at(-1);
  const pictured = topic.tasks.filter((task) => task.images.length).at(-1);
  const answer = lastMessage(topic);
  const [portrait, setPortrait] = useState(false);
  const cover = pictured && `/api/panel/file/${pictured.id}/r0`;
  return (
    <Link className={`card result ${pictured ? 'pictured' : ''}`} href={topicPath(topic)}>
      {pictured && (
        <span className={`cover ${portrait ? 'portrait-shot' : ''}`}>
          <img
            src={cover}
            // A phone screen is shown whole, in front of its own colours.
            ref={(img) => {
              if (img?.naturalWidth) setPortrait(img.naturalHeight > img.naturalWidth);
            }}
            onLoad={({ currentTarget: img }) => setPortrait(img.naturalHeight > img.naturalWidth)}
            alt={pictured.images[0] || t('تصویر نتیجه', 'Picture of the result')}
            loading="lazy"
          />
          {pictured.images.length > 1 && (
            <b className="num">
              <Icon name="image" size={14} />
              {format.n(pictured.images.length)}
            </b>
          )}
        </span>
      )}
      <span className="result-body">
        <span className="result-head">
          <Logo project={topic.project} title={topic.title} size={34} />
          <h3 className="one line-up" dir="auto">
            {topic.title}
          </h3>
          <StateTag status={statusOfTopic(topic)} />
        </span>
        {request && request.text !== topic.title && (
          <span className="asked">
            <Face name={request.author} size={24} />
            <span dir="auto" className="line-up clamp" style={{ '--lines': 2 } as CSSProperties}>
              {brief(request.text || t('(فقط فایل)', '(files only)'), 180)}
            </span>
          </span>
        )}
        {answer && (
          <p
            dir="auto"
            className="line-up clamp"
            style={{ '--lines': pictured ? 3 : tall ? 10 : 5 } as CSSProperties}
          >
            {brief(answer, 700)}
          </p>
        )}
        <small className="dim" suppressHydrationWarning>
          {format.clock(lastTime(topic))}
          {topic.tasks.length > 1 &&
            ` · ${t(`${format.n(topic.tasks.length)} پیام`, `${topic.tasks.length} messages`)}`}
        </small>
      </span>
    </Link>
  );
}
