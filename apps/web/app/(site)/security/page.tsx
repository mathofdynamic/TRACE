import type { Metadata } from 'next';
import { requestLang } from '../../../lib/request-lang';
import { Icon } from '../../../ui/icon';
import { Reveal } from '../../../ui/motion';
import { SitePage } from '../_parts/chrome';
import { Zones } from '../_parts/zones';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestLang();
  return {
    title: t('امنیت', 'Security'),
    description: t(
      'چه چیزی روی سرور شما می‌ماند و چه چیزی از تریس عبور می‌کند.',
      'What stays on your server and what passes through Trace.',
    ),
  };
}

export default async function SecurityPage() {
  const { t } = await requestLang();
  return (
    <SitePage>
      <div className="frame">
        <Reveal className="section-head" as="header">
          <h1 className="h1" style={{ marginTop: 88 }}>
            {t('چه چیزی کجا می‌رود', 'What goes where')}
          </h1>
          <p className="lead">
            {t(
              'روی هر مورد بروید تا دقیقش را بخوانید.',
              'Point at any item to read exactly what happens.',
            )}
          </p>
        </Reveal>
        <Reveal>
          <Zones />
        </Reveal>
        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">{t('محدودیت‌ها را هم می‌گوییم', 'The limits, said plainly')}</h2>
          </Reveal>
          <div className="grid c2">
            {(
              [
                [
                  t('ایجنت دسترسی کامل به سرور دارد', 'Agents have full access to the server'),
                  t(
                    '«پیش از انتشار بایست» دستوری است که ایجنت دنبال می‌کند، نه یک قفل. قفل واقعی را در خود پروژه بگذارید، مثل محافظت از شاخهٔ اصلی در گیت‌هاب.',
                    '“Stop before shipping” is an instruction the agent follows, not a lock. Put real locks in the project, such as branch protection on GitHub.',
                  ),
                ],
                [
                  t('توقف، کار را برنمی‌گرداند', 'Stopping doesn’t undo'),
                  t(
                    'کارِ در حال انجام را می‌شود متوقف کرد و چیزی منتشر نمی‌شود، ولی تغییرهای نیمه‌کاره در پروژه می‌ماند. انتشاری که شروع شده متوقف نمی‌شود.',
                    'Running work can be stopped and nothing is released, but half-finished changes stay in the project. A release that has started is not stopped.',
                  ),
                ],
                [
                  t('تشخیص ریسک کامل نیست', 'Risk detection isn’t perfect'),
                  t(
                    'از روی نام فایل‌ها و نظر ایجنت تصمیم می‌گیرد. اگر تغییرها خوانده نشوند، پرریسک حساب می‌شوند.',
                    'It goes by file names and the agent’s own view. If the changes can’t be read, they count as risky.',
                  ),
                ],
                [
                  t('وصل شدن از داخل است', 'Connections go outwards'),
                  t(
                    'سرور شما به تریس وصل می‌شود، نه برعکس. لازم نیست پورتی باز کنید یا آدرس سرور را به کسی بدهید.',
                    'Your server connects to Trace, not the other way round. No open ports, no address to share.',
                  ),
                ],
              ] as const
            ).map(([title, body], i) => (
              <Reveal key={title} className="cell" delay={(i % 2) * 110}>
                <Icon name={i === 3 ? 'check' : 'warn'} size={24} className="ico" />
                <h3 className="h4">{title}</h3>
                <p className="body">{body}</p>
              </Reveal>
            ))}
          </div>
        </section>
        <div className="section" />
      </div>
    </SitePage>
  );
}
