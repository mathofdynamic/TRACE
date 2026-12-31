'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../../../ui/icon';
import { useLang } from '../../../../ui/preferences';
import { usePanel } from './data';
import { topicPath, useFormat } from './format';
import { usePlaces } from './new-request';
import { Logo } from './parts';
import { projectPath } from './projects';

type Hit = { key: string; lead: ReactNode; title: string; note?: string; go: () => void };

const plain = (text: string) =>
  text
    .replace(/[\u200c\u200f]/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .toLocaleLowerCase();

/** One place to reach everything: pages, projects, decisions, work, or General for an answer. */
export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLang();
  const { state, history, act } = usePanel();
  const { short } = useFormat(state?.timeZone);
  const router = useRouter();
  const places = usePlaces();
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) {
      setQuery('');
      setAt(0);
      dialog?.showModal();
    }
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  const groups = useMemo(() => {
    const visit = (path: string) => () => router.push(path);
    const icon = (name: IconName) => (
      <span className="find-icon">
        <Icon name={name} size={17} />
      </span>
    );
    const words = plain(query).split(/\s+/).filter(Boolean);
    const fits = (...texts: Array<string | null>) => {
      const all = plain(texts.join(' '));
      return words.every((word) => all.includes(word));
    };
    const titles = new Map(state?.projects.map((project) => [project.project, project.title]));
    const pages = (
      [
        ['/app', 'home', t('نمای کلی', 'Overview')],
        ['/app/tasks', 'queue', t('کارها', 'Tasks')],
        ['/app/projects', 'folder', t('پروژه‌ها', 'Projects')],
        ['/app/reports', 'report', t('گزارش‌ها', 'Reports')],
        ['/app/groups', 'group', t('گروه‌ها', 'Groups')],
        ['/app/settings', 'settings', t('تنظیمات', 'Settings')],
      ] as const
    )
      .filter(([, , name]) => fits(name))
      .map(([path, name, title]): Hit => ({ key: path, lead: icon(name), title, go: visit(path) }));
    const projects = (state?.projects ?? [])
      .filter((project) => fits(project.title, project.project, project.about))
      .map(
        (project): Hit => ({
          key: `p-${project.project}`,
          lead: <Logo project={project.project} title={project.title} size={30} />,
          title: project.title,
          note: project.about ?? undefined,
          go: visit(projectPath(project.project)),
        }),
      );
    const notes = words.length
      ? (history?.notes ?? [])
          .filter((note) => note.state === 'active' && fits(note.text, note.why))
          .slice(-6)
          .map(
            (note): Hit => ({
              key: `n-${note.project}-${note.id}`,
              lead: <Logo project={note.project} title={titles.get(note.project)} size={30} />,
              title: note.text,
              note: `${{ decision: t('تصمیم', 'Decision'), risk: t('ریسک', 'Risk'), open: t('باقی‌مانده', 'Unfinished') }[note.kind]} · ${short(note.at)}`,
              go: visit(`${projectPath(note.project)}?show=${note.kind}`),
            }),
          )
      : [];
    const work = words.length
      ? (history?.work ?? [])
          .filter((item) => fits(item.title, item.result))
          .slice(-6)
          .reverse()
          .map(
            (item): Hit => ({
              key: `w-${item.project}-${item.id}`,
              lead: <Logo project={item.project} title={titles.get(item.project)} size={30} />,
              title: item.title,
              note: `${titles.get(item.project) ?? item.project} · ${short(item.at)}`,
              go: visit(projectPath(item.project)),
            }),
          )
      : [];
    const general = places.find((place) => place.topicId === 0);
    const asking: Hit[] =
      words.length && general
        ? [
            {
              key: 'ask',
              lead: icon('chat'),
              title: t(`از دستیار بپرس: «${query.trim()}»`, `Ask the assistant: “${query.trim()}”`),
              note: t('جواب در General و همین‌جا می‌آید', 'The answer appears in General and here'),
              go: () =>
                void act(
                  { type: 'send', chatId: general.chatId, topicId: 0, text: query.trim() },
                  t('از دستیار پرسیده شد', 'The assistant is thinking'),
                ).then(
                  (result) =>
                    result.ok && router.push(topicPath({ chatId: general.chatId, topicId: 0 })),
                ),
            },
          ]
        : [];
    return [
      [t('پروژه‌ها', 'Projects'), projects.slice(0, words.length ? 5 : 6)],
      [t('تصمیم‌ها و مانده‌ها', 'Decisions and open points'), notes],
      [t('کارها', 'Work'), work],
      [t('صفحه‌ها', 'Pages'), pages],
      [t('دستیار', 'Assistant'), asking],
    ] as const;
  }, [query, state, history, places, router, act, short, t]);

  const hits = groups.flatMap(([, items]) => items);
  const current = Math.min(at, hits.length - 1);
  useEffect(() => {
    ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    ref.current?.close();
    hit.go();
  };
  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label={t('جست‌وجو', 'Search')}
      onClose={onClose}
      onPointerDown={(event) => event.target === ref.current && ref.current?.close()}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setAt((current + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          go(hits[current]);
        }
      }}
    >
      <label className="palette-head">
        <Icon name="search" size={20} />
        <input
          type="text"
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-label={t('جست‌وجو در همه‌چیز', 'Search everything')}
          dir="auto"
          autoFocus
          value={query}
          placeholder={t(
            'پروژه، تصمیم، کار، یا یک سؤال…',
            'A project, a decision, some work, or a question…',
          )}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
        />
        <kbd>Esc</kbd>
      </label>
      <div className="palette-list" id="palette-list" role="listbox">
        <AnimatePresence initial={false} mode="popLayout">
          {groups.map(
            ([name, items]) =>
              items.length > 0 && (
                <motion.section
                  key={name}
                  layout="position"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.28 }}
                >
                  <h3>{name}</h3>
                  {items.map((hit) => (
                    <button
                      key={hit.key}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={hits[current] === hit}
                      onPointerMove={() => setAt(hits.indexOf(hit))}
                      onClick={() => go(hit)}
                    >
                      {hit.lead}
                      <span>
                        <b className="one line-up" dir="auto">
                          {hit.title}
                        </b>
                        {hit.note && (
                          <small className="one line-up" dir="auto">
                            {hit.note}
                          </small>
                        )}
                      </span>
                      <Icon name="arrow" size={16} className="flip" />
                    </button>
                  ))}
                </motion.section>
              ),
          )}
        </AnimatePresence>
        {!hits.length && <p className="muted nothing">{t('چیزی پیدا نشد', 'Nothing found')}</p>}
      </div>
    </dialog>
  );
}
