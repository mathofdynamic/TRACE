'use client';

import { useState } from 'react';
import { Icon } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from '../_ui/data';
import { useFormat } from '../_ui/format';
import { Bones, Empty, order } from '../_ui/parts';

export default function ProjectsPage() {
  const { t } = useLang();
  const { state, problem, act } = usePanel();
  const { n } = useFormat();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  if (!state) return problem ? null : <Bones />;
  const { runner, groups, topics } = state;
  const found = runner.candidates.filter((name) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const enable = async (name: string) => {
    setBusy(name);
    const { ok } = await act(
      { type: 'enable_project', name },
      t(`${name} روشن می‌شود`, `Switching on ${name}`),
    );
    // The server answers a moment later through its own connection.
    setTimeout(() => setBusy((current) => (current === name ? null : current)), ok ? 6_000 : 0);
  };
  return (
    <>
      <div className="head rise">
        <div>
          <h1>{t('پروژه‌ها', 'Projects')}</h1>
          <p>
            {t(
              'ایجنت‌ها فقط روی پروژه‌های روشن کار می‌گیرند.',
              'Agents only take work for projects that are switched on.',
            )}
          </p>
        </div>
      </div>
      <section className="card rise" style={order(1)}>
        <div className="card-head">
          {t('روشن', 'Switched on')}
          <span className="muted num">{n(runner.projects.length)}</span>
        </div>
        {runner.projects.length ? (
          runner.projects.map((name) => {
            const own = groups.filter(
              (group) =>
                group.project === name || group.topics.some((topic) => topic.project === name),
            );
            const count = topics.filter((topic) => topic.project === name).length;
            return (
              <div className="set" key={name}>
                <div>
                  <h3 className="ltr" style={{ width: 'fit-content' }}>
                    {name}
                  </h3>
                  <p dir="auto">
                    {own.length
                      ? own.map((group) => group.title).join(t('، ', ', '))
                      : t('هنوز گروهی ندارد', 'No group yet')}
                  </p>
                </div>
                <span className="muted num">
                  {t(
                    `${n(count)} تاپیک در دو هفته`,
                    `${count} ${count === 1 ? 'topic' : 'topics'} in two weeks`,
                  )}
                </span>
              </div>
            );
          })
        ) : (
          <Empty icon="folder" title={t('هنوز پروژه‌ای روشن نیست', 'No project is switched on')} />
        )}
      </section>
      <section className="card rise" style={order(2)}>
        <div className="card-head">
          {t('روی سرور پیدا شد', 'Found on the server')}
          <span className="muted num">{n(runner.candidates.length)}</span>
        </div>
        {runner.candidates.length > 6 && (
          <div style={{ padding: '14px 18px 6px' }}>
            <label className="search">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={query}
                placeholder={t('نام پروژه', 'Project name')}
                aria-label={t('جست‌وجوی پروژه', 'Search projects')}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
        )}
        {found.length ? (
          found.map((name) => (
            <div className="set" key={name}>
              <h3 className="ltr">{name}</h3>
              <button
                type="button"
                className="btn"
                disabled={!runner.online || busy !== null}
                onClick={() => void enable(name)}
              >
                {busy === name ? <span className="spin" /> : null}
                {t('روشن کن', 'Switch on')}
              </button>
            </div>
          ))
        ) : (
          <Empty
            icon="folder"
            title={
              query
                ? t('چیزی پیدا نشد', 'Nothing found')
                : t('پروژهٔ دیگری روی سرور نیست', 'No other projects on the server')
            }
          />
        )}
      </section>
    </>
  );
}
