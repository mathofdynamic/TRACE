export type Lang = 'fa' | 'en';
export const langs: readonly Lang[] = ['fa', 'en'];
export const langCookie = 'trace_lang';
export const langHeader = 'x-trace-lang';
/** Set by the middleware: the address as it was asked for. */
export const pathHeader = 'x-trace-path';
export const themeCookie = 'trace_theme';
export type Theme = 'system' | 'light' | 'dark';

export const isLang = (value: unknown): value is Lang => value === 'fa' || value === 'en';
export const dirOf = (lang: Lang) => (lang === 'fa' ? 'rtl' : 'ltr');

/** Keeps both languages side by side where they are used: `t('سلام', 'Hello')`. */
export type Translate = <T>(fa: T, en: T) => T;
export const translator =
  (lang: Lang): Translate =>
  (fa, en) =>
    lang === 'fa' ? fa : en;

/** The saved choice, then the browser's first supported language, then Persian. */
export function chooseLang(cookie: string | undefined, accept: string | null): Lang {
  if (isLang(cookie)) return cookie;
  for (const part of (accept ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return 'fa';
}

/** `/fa/docs` → `{ lang: 'fa', path: '/docs' }`; other paths carry no language. */
export function splitLangPath(pathname: string): { lang: Lang; path: string } | null {
  const match = /^\/(fa|en)(\/.*)?$/.exec(pathname);
  return match ? { lang: match[1] as Lang, path: match[2] || '/' } : null;
}
