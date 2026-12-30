import { describe, expect, it } from 'vitest';
import { chooseLang, splitLangPath } from './lang';

describe('language', () => {
  it('prefers the saved choice, then the browser, then Persian', () => {
    expect(chooseLang('en', 'fa')).toBe('en');
    expect(chooseLang('xx', 'de-DE,en-US;q=0.8,fa;q=0.5')).toBe('en');
    expect(chooseLang(undefined, 'de')).toBe('fa');
    expect(chooseLang(undefined, null)).toBe('fa');
  });

  it('reads the language from the address only when it is a whole part of it', () => {
    expect(splitLangPath('/fa')).toEqual({ lang: 'fa', path: '/' });
    expect(splitLangPath('/en/docs')).toEqual({ lang: 'en', path: '/docs' });
    expect(splitLangPath('/english')).toBeNull();
    expect(splitLangPath('/app')).toBeNull();
  });
});
