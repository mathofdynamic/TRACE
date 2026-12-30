import type { Metadata } from 'next';
import { requestLang } from '../../../lib/request-lang';
import { SitePage } from '../_parts/chrome';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestLang();
  return {
    title: t('راهنما', 'Guide'),
    description: t(
      'وصل کردن گروه، فرستادن کار، تأیید و رفع مشکل.',
      'Connect a group, send work, confirm it and fix problems.',
    ),
  };
}

export default async function DocsPage() {
  const { t } = await requestLang();
  const nav = [
    ['connect', t('وصل کردن گروه', 'Connect a group')],
    ['ask', t('فرستادن کار', 'Send work')],
    ['confirm', t('تأیید و انتشار', 'Confirm and ship')],
    ['commands', t('دستورها', 'Commands')],
    ['reports', t('گزارش‌ها', 'Reports')],
    ['projects', t('اضافه کردن پروژه', 'Add a project')],
    ['trouble', t('اگر کار نکرد', 'If something is wrong')],
  ] as const;
  return (
    <SitePage>
      <div className="frame">
        <div className="docs">
          <nav className="docs-nav" aria-label={t('فهرست راهنما', 'Guide contents')}>
            {nav.map(([id, label]) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>
          <article className="docs-body">
            <header style={{ marginBottom: 56 }}>
              <h1 className="h1">{t('راهنمای تریس', 'The Trace guide')}</h1>
              <p className="lead" style={{ marginTop: 16 }}>
                {t(
                  'از گروه خالی تا اولین نتیجه، در چند دقیقه.',
                  'From an empty group to the first result in a few minutes.',
                )}
              </p>
            </header>
            <section id="connect">
              <h2 className="h3">{t('وصل کردن گروه', 'Connect a group')}</h2>
              <ol>
                <li>
                  <span>
                    {t(
                      'در تلگرام یک گروه بسازید و «تاپیک‌ها» را در تنظیماتش روشن کنید.',
                      'Create a Telegram group and turn on Topics in its settings.',
                    )}
                  </span>
                </li>
                <li>
                  <span>
                    {t('ربات ', 'Add ')}
                    <code>@trace_agent_bot</code>
                    {t(
                      ' را اضافه کنید و آن را ادمین کنید، با اجازهٔ «مدیریت تاپیک‌ها».',
                      ' and make it an admin with “Manage topics”.',
                    )}
                  </span>
                </li>
                <li>
                  <span>
                    {t(
                      'در پنل، بخش «گروه‌ها»، پروژه را انتخاب کنید و کد بگیرید. ',
                      'In the panel under Groups, choose a project and get a code. ',
                    )}
                    {t('آن را در گروه بفرستید: ', 'Send it in the group: ')}
                    <code>/pair ABCD2345</code>
                  </span>
                </li>
              </ol>
              <p className="note">
                {t(
                  'هر کسی که در گروه باشد می‌تواند کار بفرستد و ایجنت به سرور شما دسترسی کامل دارد. فقط افراد مورد اعتماد را اضافه کنید.',
                  'Everyone in the group can send work, and the agent has full access to your server. Add only people you trust.',
                )}
              </p>
            </section>
            <section id="ask">
              <h2 className="h3">{t('فرستادن کار', 'Send work')}</h2>
              <p>
                {t(
                  'هر پیام یک کار است. به زبان خودتان بنویسید؛ دستور خاصی لازم نیست.',
                  'Every message is a task. Write it in your own words; no special format.',
                )}
              </p>
              <ul className="dots">
                <li>
                  {t(
                    'پیام در بخش عمومی، تاپیک تازه باز می‌کند.',
                    'A message in General opens a new topic.',
                  )}
                </li>
                <li>
                  {t(
                    'پیام در یک تاپیک، ادامهٔ همان گفت‌وگو است و در نوبت می‌ماند.',
                    'A message in a topic continues it and waits its turn.',
                  )}
                </li>
                <li>
                  {t(
                    'عکس، فایل (تا ۲۰ مگابایت) و پیام صوتی هم می‌توانید بفرستید.',
                    'You can send images, files (up to 20 MB) and voice messages.',
                  )}
                </li>
                <li>
                  {t(
                    'تا وقتی کار شروع نشده، ویرایش پیام حساب می‌شود.',
                    'Editing a message counts until its task has started.',
                  )}
                </li>
              </ul>
            </section>
            <section id="confirm">
              <h2 className="h3">{t('تأیید و انتشار', 'Confirm and ship')}</h2>
              <p>
                {t(
                  'کار عادی خودش منتشر می‌شود. اگر دیتابیس، ورود، پرداخت، تنظیمات سرور یا فایل‌های محرمانه تغییر کرده باشد، دو دکمه در تاپیک می‌آید و هر عضوی می‌تواند جواب بدهد. اولین جواب حساب است.',
                  'Normal work ships by itself. If the database, sign-in, payments, server setup or secret files changed, two buttons appear in the topic and any member can answer. The first answer counts.',
                )}
              </p>
            </section>
            <section id="commands">
              <h2 className="h3">{t('دستورها', 'Commands')}</h2>
              <div className="cmds">
                {(
                  [
                    [
                      '/status',
                      t(
                        'سرور وصل است؟ چه چیزی در حال انجام است؟ چند کار در صف است؟',
                        'Is the server online, what is running and how much is queued?',
                      ),
                    ],
                    [
                      '/cancel',
                      t(
                        'کارهای در صف همین تاپیک را لغو می‌کند.',
                        'Cancels the queued tasks of this topic.',
                      ),
                    ],
                    ['/help', t('راهنمای کوتاه', 'A short reminder')],
                  ] as const
                ).map(([command, text]) => (
                  <div key={command}>
                    <code>{command}</code>
                    <span>{text}</span>
                  </div>
                ))}
              </div>
            </section>
            <section id="reports">
              <h2 className="h3">{t('گزارش‌ها', 'Reports')}</h2>
              <p>
                {t(
                  'هر شب ساعت ۲۱ به وقت تهران، اگر کاری انجام شده باشد، خلاصهٔ روز در بخش عمومی گروه می‌آید. ساعتش را در پنل عوض کنید یا خاموشش کنید. گزارش کامل روز، هفته و ماه در پنل است.',
                  'Every evening at 21:00 Tehran time, if there was any work, a summary appears in the group’s General topic. Change the time or turn it off in the panel. Full daily, weekly and monthly reports are in the panel.',
                )}
              </p>
            </section>
            <section id="projects">
              <h2 className="h3">{t('اضافه کردن پروژه', 'Add a project')}</h2>
              <p>
                {t(
                  'پنل پروژه‌های گیت روی سرور را خودش پیدا می‌کند. در بخش «پروژه‌ها» روشنش کنید و بعد یک گروه به آن وصل کنید.',
                  'The panel finds the Git projects on your server by itself. Turn one on under Projects, then connect a group to it.',
                )}
              </p>
            </section>
            <section id="trouble">
              <h2 className="h3">{t('اگر کار نکرد', 'If something is wrong')}</h2>
              <ul className="dots">
                <li>
                  <strong>{t('ربات جواب نمی‌دهد: ', 'The bot is silent: ')}</strong>
                  {t(
                    'گروه وصل نیست یا ربات ادمین نیست.',
                    'the group isn’t connected or the bot isn’t an admin.',
                  )}
                </li>
                <li>
                  <strong>
                    {t('می‌گوید سرور در دسترس نیست: ', 'It says the server is offline: ')}
                  </strong>
                  {t(
                    'سرور را روشن کنید. کار در صف می‌ماند و خودش شروع می‌شود.',
                    'turn the server on. The task stays queued and starts by itself.',
                  )}
                </li>
                <li>
                  <strong>
                    {t('می‌گوید دوباره امتحان می‌کنم: ', 'It says it will keep trying: ')}
                  </strong>
                  {t('دلیلش را با ', 'see why with ')}
                  <code>/status</code>
                  {t(' ببینید.', '.')}
                </li>
              </ul>
            </section>
          </article>
        </div>
      </div>
    </SitePage>
  );
}
