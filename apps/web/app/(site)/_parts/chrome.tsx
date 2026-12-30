'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, Mark } from '../../../ui/icon';
import { LangSwitch, ThemeSwitch, useLang } from '../../../ui/preferences';

function useLinks() {
  const { lang, t } = useLang();
  const to = (path: string) => `/${lang}${path}`;
  return {
    home: to(''),
    items: [
      { href: to('/how-it-works'), label: t('چطور کار می‌کند', 'How it works') },
      { href: to('/security'), label: t('امنیت', 'Security') },
      { href: to('/docs'), label: t('راهنما', 'Guide') },
    ],
  };
}

export function Logo({ href }: { href: string }) {
  return (
    <Link className="logo ltr" href={href} aria-label="TRACE">
      <Mark size={30} />
      TRACE
    </Link>
  );
}

export function Header() {
  const { t } = useLang();
  const { home, items } = useLinks();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.body.style.overflow = 'hidden';
    addEventListener('keydown', close);
    return () => {
      document.body.style.overflow = '';
      removeEventListener('keydown', close);
    };
  }, [open]);
  const current = (href: string) =>
    pathname.replace(/^\/(fa|en)/, '') === href.replace(/^\/(fa|en)/, '') ? 'page' : undefined;
  return (
    <>
      <a className="skip" href="#main">
        {t('رفتن به متن', 'Skip to content')}
      </a>
      <header className="header">
        <Logo href={home} />
        <nav className="nav" aria-label={t('منوی اصلی', 'Main menu')}>
          {items.map((item) => (
            <Link key={item.href} href={item.href} aria-current={current(item.href)}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="header-end">
          <LangSwitch byPath className="btn plain sm" />
          <a className="btn primary sm" href="/app">
            {t('ورود به پنل', 'Open the panel')}
          </a>
          <button
            type="button"
            className="menu-btn"
            aria-label={t('منو', 'Menu')}
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" size={20} />
          </button>
        </div>
      </header>
      <div className={`menu ${open ? 'open' : ''}`} hidden={false} inert={!open}>
        <button
          type="button"
          className="menu-btn"
          aria-label={t('بستن', 'Close')}
          onClick={() => setOpen(false)}
        >
          <Icon name="x" size={20} />
        </button>
        {items.map((item) => (
          <Link key={item.href} href={item.href} onClick={() => setOpen(false)}>
            {item.label}
          </Link>
        ))}
        <div className="menu-foot">
          <LangSwitch byPath className="btn plain sm menu-lang" />
          <ThemeSwitch />
        </div>
      </div>
    </>
  );
}

export function Footer() {
  const { t } = useLang();
  const { home, items } = useLinks();
  return (
    <footer className="footer">
      <div className="footer-in">
        <div className="footer-top">
          <div>
            <Logo href={home} />
            <p className="small" style={{ marginTop: 16, maxWidth: 320 }}>
              {t(
                'تیم در تلگرام می‌نویسد، ایجنت‌ها روی سرور خودتان انجام می‌دهند.',
                'Your team writes in Telegram. Agents do the work on your own server.',
              )}
            </p>
          </div>
          <div>
            <h5>{t('محصول', 'Product')}</h5>
            <ul>
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h5>{t('حساب', 'Account')}</h5>
            <ul>
              <li>
                <a href="/app">{t('پنل', 'Panel')}</a>
              </li>
              <li>
                <a href="/sign-in">{t('ورود', 'Sign in')}</a>
              </li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>{t('© ۲۰۲۶ تریس', '© 2026 TRACE')}</span>
          <ThemeSwitch />
        </div>
      </div>
    </footer>
  );
}

export function SitePage({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <main id="main" className="page">
        {children}
      </main>
      <Footer />
    </>
  );
}
