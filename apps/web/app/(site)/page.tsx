import Link from 'next/link';
import { requestLang } from '../../lib/request-lang';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { SitePage } from './_parts/chrome';
import { Finale } from './_parts/finale';
import { Journey } from './_parts/journey';
import { ClashArt, Gates, Outage, PanelArt, QueueLab, ReportArt, VoiceArt } from './_parts/labs';

export default async function HomePage() {
  const { lang, t } = await requestLang();
  return (
    <SitePage>
      <div className="panel-wrap">
        <section className="panel hero">
          <h1 className="h1">
            {t(
              'تیم در تلگرام می‌نویسد، ایجنت‌ها انجام می‌دهند',
              'Your team writes in Telegram. Your agents ship it.',
            )}
          </h1>
          <p className="lead">
            {t(
              'هر تاپیک گروه به یک گفت‌وگوی ایجنت روی سرور خودتان وصل می‌شود. نتیجه به همان تاپیک برمی‌گردد.',
              'Every topic in your group connects to an agent thread on your own server. The result comes back to the same topic.',
            )}
          </p>
          <div className="actions">
            <Link className="btn white" href={`/${lang}/how-it-works`}>
              {t('ببینید چطور کار می‌کند', 'See how it works')}
            </Link>
            <a className="btn ghost" href="/app">
              {t('ورود به پنل', 'Open the panel')}
            </a>
          </div>
          <Journey />
        </section>
      </div>

      <div className="frame">
        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">
              {t('لازم نیست کسی برنامه‌نویس باشد', 'Nobody has to be a developer')}
            </h2>
            <p className="lead">
              {t(
                'طراح، پشتیبان و مدیر همان‌جایی که همیشه حرف می‌زنند درخواست می‌دهند. با کلمات خودشان.',
                'Designers, support and managers ask where they already talk, in their own words.',
              )}
            </p>
          </Reveal>
          <div className="grid">
            {(
              [
                [
                  'chat',
                  t('بنویسید', 'Write it'),
                  t(
                    'یک جمله کافی است. عکس یا پیام صوتی هم می‌شود فرستاد.',
                    'One sentence is enough. Add a screenshot or send a voice message.',
                  ),
                ],
                [
                  'agent',
                  t('ایجنت انجام می‌دهد', 'An agent does it'),
                  t(
                    'در نسخهٔ جدای همان پروژه، با قواعد خودتان. اگر چیزی روشن نباشد می‌پرسد.',
                    'On its own copy of the project, by your rules. If something is unclear, it asks.',
                  ),
                ],
                [
                  'check',
                  t('همان‌جا نتیجه بگیرید', 'Get the result there'),
                  t(
                    'به زبان ساده: چه چیزی عوض شد، چطور بررسی شد و لینکش کجاست.',
                    'In plain words: what changed, how it was checked and where to see it.',
                  ),
                ],
              ] as const
            ).map(([icon, title, body], i) => (
              <Reveal key={title} className="cell" delay={i * 110}>
                <Icon name={icon} size={24} className="ico" />
                <h3 className="h4">{title}</h3>
                <p className="body">{body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">
              {t('هر تاپیک حافظهٔ خودش را دارد', 'Every topic has its own memory')}
            </h2>
            <p className="lead">
              {t(
                'درخواست‌ها قاطی نمی‌شوند، حتی وقتی همه با هم می‌نویسند.',
                'Requests don’t get mixed up, even when everyone writes at once.',
              )}
            </p>
          </Reveal>
          <Reveal>
            <QueueLab />
          </Reveal>
        </section>

        <section className="section">
          <Reveal>
            <Gates />
          </Reveal>
        </section>

        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">{t('هیچ درخواستی گم نمی‌شود', 'No request gets lost')}</h2>
            <p className="lead">
              {t(
                'اگر سرور خاموش باشد، کار منتظر می‌ماند و با روشن شدنش شروع می‌شود. اگر ایجنت جواب ندهد، تریس دوباره امتحان می‌کند. دستگیره را بکشید.',
                'If the server is off, the task waits and starts when it’s back. If the agent doesn’t answer, Trace tries again. Drag the handle.',
              )}
            </p>
          </Reveal>
          <Reveal>
            <Outage />
          </Reveal>
        </section>

        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">
              {t('و مدیر همه را یک‌جا می‌بیند', 'And managers see it all in one place')}
            </h2>
          </Reveal>
          <div className="bento">
            <Reveal className="tile two">
              <h3 className="h3">
                {t(
                  'پنلی که اول می‌گوید چه چیزی منتظر شماست',
                  'A panel that starts with what needs you',
                )}
              </h3>
              <p className="body">
                {t(
                  'تأییدها، پرسش‌ها و کارهای در حال انجام، در همهٔ گروه‌ها.',
                  'Confirmations, questions and running work, across all your groups.',
                )}
              </p>
              <PanelArt />
            </Reveal>
            <Reveal className="tile" delay={110}>
              <h3 className="h3">{t('پیام صوتی هم کار است', 'Voice messages count too')}</h3>
              <p className="body">
                {t(
                  'اول متنش را نشان می‌دهد تا اشتباه نشود.',
                  'It shows the text first, so mistakes are easy to catch.',
                )}
              </p>
              <VoiceArt />
            </Reveal>
            <Reveal className="tile">
              <h3 className="h3">{t('وقتی دو کار به هم می‌خورند', 'When two tasks collide')}</h3>
              <p className="body">
                {t(
                  'اگر دو تاپیک یک فایل را تغییر دهند، هر دو خبردار می‌شوند.',
                  'If two topics change the same file, both are told.',
                )}
              </p>
              <ClashArt />
            </Reveal>
            <Reveal className="tile two" delay={110}>
              <h3 className="h3">
                {t('گزارش روز، از روی کارهای واقعی', 'A daily report, from real work')}
              </h3>
              <p className="body">
                {t(
                  'چه کسی چه خواست، چه انجام شد و چه مانده. روزهای بی‌کار گزارشی ندارند.',
                  'Who asked for what, what got done and what is left. Quiet days get no report.',
                )}
              </p>
              <ReportArt />
            </Reveal>
          </div>
        </section>
        <div className="section" />
      </div>

      <div className="panel-wrap">
        <section className="panel closing">
          <h2 className="h1">{t('هر درخواست، یک رد', 'Every request leaves a trace')}</h2>
          <p className="lead">
            {t(
              'از پیام اول تا نتیجه، همیشه معلوم است چه شد و چرا.',
              'From the first message to the result, you can always see what happened and why.',
            )}
          </p>
          <div className="actions">
            <Link className="btn white" href={`/${lang}/docs`}>
              {t('راهنمای راه‌اندازی', 'Read the setup guide')}
            </Link>
          </div>
          <Finale />
        </section>
      </div>
    </SitePage>
  );
}
