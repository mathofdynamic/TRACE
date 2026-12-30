import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../../ui/fonts.css';
import './panel.css';
import { dirOf } from '../../lib/lang';
import { requestLang, requestTheme } from '../../lib/request-lang';
import { LangProvider, themeScript } from '../../ui/preferences';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'TRACE', template: '%s · TRACE' },
  robots: { index: false, follow: false },
};

export default async function PanelRootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { lang } = await requestLang();
  const theme = await requestTheme();
  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      data-theme={theme === 'system' ? 'dark' : theme}
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
