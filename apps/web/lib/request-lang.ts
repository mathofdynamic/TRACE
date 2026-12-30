import { cookies, headers } from 'next/headers';
import {
  chooseLang,
  isLang,
  langCookie,
  langHeader,
  themeCookie,
  translator,
  type Theme,
} from './lang';

export async function requestLang() {
  const [head, jar] = [await headers(), await cookies()];
  const fromPath = head.get(langHeader);
  const lang = isLang(fromPath)
    ? fromPath
    : chooseLang(jar.get(langCookie)?.value, head.get('accept-language'));
  return { lang, t: translator(lang) };
}

export async function requestTheme(): Promise<Theme> {
  const value = (await cookies()).get(themeCookie)?.value;
  return value === 'light' || value === 'dark' ? value : 'system';
}
