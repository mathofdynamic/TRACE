import type { Metadata } from 'next';
import Link from 'next/link';
import { requestLang } from '../../../lib/request-lang';
import { Icon, type IconName } from '../../../ui/icon';
import { Reveal } from '../../../ui/motion';
import { SitePage } from '../_parts/chrome';
import { Leg, LongTrace } from '../_parts/long-trace';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestLang();
  return {
    title: t('چطور کار می‌کند', 'How it works'),
    description: t(
      'مسیر یک درخواست، از پیام تلگرام تا نتیجه.',
      'The path of one request, from a Telegram message to the result.',
    ),
  };
}

const Row = ({ icon, text, end }: { icon: IconName; text: string; end?: string }) => (
  <div className="row">
    <Icon name={icon} size={17} />
    {text}
    {end && <em>{end}</em>}
  </div>
);

export default async function HowItWorksPage() {
  const { lang, t } = await requestLang();
  return (
    <SitePage>
      <div className="frame">
        <Reveal className="section-head" as="header">
          <h1 className="h1" style={{ marginTop: 88 }}>
            {t('مسیر یک درخواست', 'The path of one request')}
          </h1>
          <p className="lead">
            {t(
              'مینا می‌نویسد «این جمله غلط املایی داره» و عکسش را می‌گذارد. این خط را دنبال کنید.',
              'Mina writes “there’s a typo in this sentence” and adds a screenshot. Follow the line.',
            )}
          </p>
        </Reveal>
        <LongTrace>
          <Leg
            icon="chat"
            title={t('پیام به یک کار تبدیل می‌شود', 'A message becomes a task')}
            body={t(
              'اگر در بخش عمومی گروه نوشته شده باشد، تریس برایش یک تاپیک تازه باز می‌کند. در یک تاپیک، ادامهٔ همان گفت‌وگو است.',
              'Written in General, it gets a new topic of its own. Written in a topic, it continues that conversation.',
            )}
          >
            <Row
              icon="chat"
              text={t('این جمله غلط املایی داره', 'There’s a typo in this sentence')}
              end={t('مینا', 'Mina')}
            />
            <Row icon="image" text={t('عکس صفحه', 'Screenshot')} end="1" />
          </Leg>
          <Leg
            icon="queue"
            title={t('در صف همان تاپیک می‌نشیند', 'It joins that topic’s line')}
            body={t(
              'در هر تاپیک یک کار در هر لحظه. تاپیک‌های دیگر منتظر نمی‌مانند.',
              'One task at a time per topic. Other topics don’t have to wait.',
            )}
          >
            <Row
              icon="check"
              text={t('عنوان صفحهٔ اول', 'Homepage title')}
              end={t('تمام شد', 'Done')}
            />
            <Row icon="clock" text={t('غلط املایی', 'The typo')} end={t('نفر بعد', 'Next')} />
          </Leg>
          <Leg
            icon="server"
            title={t('سرور خودتان آن را برمی‌دارد', 'Your own server picks it up')}
            body={t(
              'برنامهٔ کوچکی روی سرور شما به تریس وصل می‌ماند. هیچ دری از بیرون به سرور باز نمی‌شود.',
              'A small program on your server stays connected to Trace. Nothing has to be opened from the outside.',
            )}
          >
            <Row icon="server" text={t('سرور خانه', 'Home server')} end={t('وصل', 'Online')} />
            <Row
              icon="branch"
              text={t('نسخهٔ جدا برای این تاپیک', 'A separate copy for this topic')}
              end={t('آماده', 'Ready')}
            />
          </Leg>
          <Leg
            icon="agent"
            title={t('ایجنت کار می‌کند', 'The agent works')}
            body={t(
              'درخواست را عین نوشتهٔ مینا می‌گیرد و معنایش را عوض نمی‌کند. اگر دو برداشت ممکن باشد، در تاپیک می‌پرسد.',
              'It gets Mina’s exact words and doesn’t change what they mean. If they can be read two ways, it asks in the topic.',
            )}
          >
            <Row icon="image" text={t('خواندن عکس', 'Reading the screenshot')} />
            <Row icon="search" text={t('پیدا کردن جمله', 'Finding the sentence')} />
            <Row icon="agent" text={t('اصلاح و بررسی', 'Fixing and checking')} />
            <div className="meter">
              <i />
            </div>
          </Leg>
          <Leg
            icon="shield"
            title={t('تریس تغییرها را نگاه می‌کند', 'Trace looks at the changes')}
            body={t(
              'ایجنت پیش از انتشار می‌ایستد. اگر پرداخت، ورود، دیتابیس یا سرور تغییر کرده باشد، یکی از اعضای تاپیک باید تأیید کند.',
              'The agent stops before shipping. If payments, sign-in, the database or the server changed, someone in the topic has to confirm.',
            )}
          >
            <Row icon="report" text={t('فایل‌های تغییرکرده', 'Files changed')} end={t('۱', '1')} />
            <Row icon="shield" text={t('بخش حساس', 'Sensitive parts')} end={t('ندارد', 'None')} />
            <Row icon="check" text={t('می‌تواند منتشر شود', 'Free to ship')} />
          </Leg>
          <Leg
            icon="check"
            title={t('نتیجه به همان تاپیک برمی‌گردد', 'The result returns to the topic')}
            body={t(
              'با کلمات ساده، با لینک. و شب، در گزارش روز هم می‌آید.',
              'In plain words, with a link. In the evening it’s in the daily report too.',
            )}
          >
            <Row
              icon="check"
              text={t(
                'اصلاح شد و روی سایت است. همین غلط در دو صفحهٔ دیگر هم بود، آن‌ها هم درست شد.',
                'Fixed and live. The same typo was on two other pages, and those are fixed too.',
              )}
            />
          </Leg>
        </LongTrace>
        <section className="section">
          <Reveal className="section-head">
            <h2 className="h2">
              {t('همین. بقیه‌اش با تیم شماست.', 'That’s it. The rest is up to your team.')}
            </h2>
            <div className="actions">
              <Link className="btn primary" href={`/${lang}/docs`}>
                {t('راهنمای راه‌اندازی', 'Read the setup guide')}
              </Link>
              <Link className="btn plain" href={`/${lang}/security`}>
                {t('چه چیزی کجا می‌رود؟', 'What goes where?')}
              </Link>
            </div>
          </Reveal>
        </section>
      </div>
    </SitePage>
  );
}
