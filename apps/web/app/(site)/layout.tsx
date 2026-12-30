import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../../ui/fonts.css';
import './site.css';
import { dirOf } from '../../lib/lang';
import { requestLang, requestTheme } from '../../lib/request-lang';
import { LangProvider, themeScript } from '../../ui/preferences';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestLang();
  const title = t(
    'تریس: تیم در تلگرام می‌نویسد، ایجنت‌ها انجام می‌دهند',
    'TRACE: your team writes, your agents ship',
  );
  const description = t(
    'هر تاپیک تلگرام را به یک گفت‌وگوی ایجنت روی سرور خودتان وصل کنید. درخواست بنویسید، نتیجه را همان‌جا بگیرید.',
    'Connect every Telegram topic to an agent thread on your own server. Write a request, get the result in the same place.',
  );
  return {
    title: { default: title, template: '%s · TRACE' },
    description,
    metadataBase: new URL(process.env.TRACE_PUBLIC_URL ?? 'http://localhost:3000'),
    openGraph: { title, description, type: 'website', siteName: 'TRACE' },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#08090b' },
  ],
};

export default async function SiteLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { lang } = await requestLang();
  const theme = await requestTheme();
  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      data-theme={theme === 'system' ? 'light' : theme}
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
