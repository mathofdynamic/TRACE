'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { langCookie, themeCookie, translator, type Lang, type Theme } from '../lib/lang';
import { Icon } from './icon';

// One function per language, so effects and memos can depend on it.
const translators = { fa: translator('fa'), en: translator('en') };

const LangContext = createContext<Lang>('fa');
export const LangProvider = ({ lang, children }: { lang: Lang; children: ReactNode }) => (
  <LangContext.Provider value={lang}>{children}</LangContext.Provider>
);
export function useLang() {
  const lang = useContext(LangContext);
  return { lang, t: translators[lang] };
}

const year = 60 * 60 * 24 * 365;
const save = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/; max-age=${year}; samesite=lax`;
};

/** Runs before the first paint so a saved or system theme never flashes. */
export const themeScript = `(function(){var e=document.documentElement,m=/(?:^|; )${themeCookie}=(light|dark)/.exec(document.cookie);e.dataset.theme=m?m[1]:matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'})()`;

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const next =
    theme === 'system'
      ? matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : theme;
  const change = () => {
    root.dataset.theme = next;
  };
  save(themeCookie, theme);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!calm && 'startViewTransition' in document) document.startViewTransition(change);
  else change();
}

export function ThemeSwitch({ className = 'theme' }: { className?: string }) {
  const { t } = useLang();
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    const saved = /(?:^|; )trace_theme=(light|dark|system)/.exec(document.cookie)?.[1];
    setTheme((saved as Theme | undefined) ?? 'system');
  }, []);
  const options = [
    ['light', 'sun', t('روشن', 'Light')],
    ['dark', 'moon', t('تیره', 'Dark')],
    ['system', 'screen', t('مثل دستگاه', 'Match device')],
  ] as const;
  return (
    <div className={className} role="radiogroup" aria-label={t('ظاهر', 'Appearance')}>
      {options.map(([value, icon, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          aria-label={label}
          title={label}
          className={theme === value ? 'on' : ''}
          onClick={() => {
            setTheme(value);
            applyTheme(value);
          }}
        >
          <Icon name={icon} size={16} />
        </button>
      ))}
    </div>
  );
}

/** Marketing pages have one address per language; the panel only remembers the choice. */
export function LangSwitch({
  byPath = false,
  className = '',
}: {
  byPath?: boolean;
  className?: string;
}) {
  const { lang } = useLang();
  const other: Lang = lang === 'fa' ? 'en' : 'fa';
  return (
    <button
      type="button"
      className={className}
      lang={other}
      onClick={() => {
        save(langCookie, other);
        if (byPath) {
          const path = location.pathname.replace(/^\/(fa|en)(?=\/|$)/, '');
          location.assign(`/${other}${path === '/' ? '' : path}${location.hash}`);
        } else location.reload();
      }}
    >
      <Icon name="language" size={16} />
      {other === 'fa' ? 'فارسی' : 'English'}
    </button>
  );
}
