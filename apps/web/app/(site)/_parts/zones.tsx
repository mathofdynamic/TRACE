'use client';

import { useState } from 'react';
import { Icon, type IconName } from '../../../ui/icon';
import { useLang } from '../../../ui/preferences';

type Fact = { icon: IconName; name: string; say: string };

export function Zones() {
  const { t } = useLang();
  const zones: Array<{ title: string; icon: IconName; facts: Fact[] }> = [
    {
      title: t('روی سرور شما می‌ماند', 'Stays on your server'),
      icon: 'server',
      facts: [
        {
          icon: 'folder',
          name: t('کد پروژه', 'Project code'),
          say: t(
            'کد به تریس فرستاده نمی‌شود. ایجنت همان‌جا روی سرور شما کار می‌کند.',
            'Code is not sent to Trace. The agent works right there, on your server.',
          ),
        },
        {
          icon: 'agent',
          name: t('گفت‌وگوی کامل ایجنت', 'The full agent conversation'),
          say: t(
            'فقط جواب آخر به تلگرام می‌رسد. جزئیات در T3 شما می‌ماند.',
            'Only the final answer reaches Telegram. The details stay in your T3.',
          ),
        },
        {
          icon: 'shield',
          name: t('رمزها و کلیدها', 'Passwords and keys'),
          say: t(
            'پیش از ارسال جواب، چیزهایی که شبیه رمز یا کلید باشند پاک می‌شوند. این یک لایهٔ کمکی است، نه ضمانت.',
            'Before an answer leaves, anything that looks like a password or key is removed. It’s an extra layer, not a guarantee.',
          ),
        },
      ],
    },
    {
      title: t('از تریس عبور می‌کند', 'Passes through Trace'),
      icon: 'queue',
      facts: [
        {
          icon: 'chat',
          name: t('متن درخواست و جواب', 'Requests and answers'),
          say: t(
            'در کلودفلر نگه داشته می‌شود تا صف، پنل و گزارش‌ها کار کنند.',
            'Kept on Cloudflare so the queue, the panel and the reports work.',
          ),
        },
        {
          icon: 'report',
          name: t('آمار تغییرها', 'Change counts'),
          say: t(
            'تعداد فایل و خط و نام پوشه‌ها. اگر دو کار به هم بخورند، نام همان فایل‌ها هم. محتوای فایل‌ها نه.',
            'Numbers of files and lines, and folder names. If two tasks collide, the names of those files too. Never their contents.',
          ),
        },
        {
          icon: 'home',
          name: t('حافظهٔ پروژه', 'Project memory'),
          say: t(
            'اگر روشن باشد، هوش مصنوعی گفت‌وگوهای کاری را روی سرور شما می‌خواند. خلاصه، تصمیم‌ها و نقل‌قول‌های کوتاه برای پنل در کلودفلر نگه داشته می‌شود، نه خود گفت‌وگو.',
            'If it is on, an AI reads the work conversations on your server. Summaries, decisions and short quotes are kept on Cloudflare for the panel, not the conversation itself.',
          ),
        },
        {
          icon: 'mic',
          name: t('پیام صوتی', 'Voice messages'),
          say: t(
            'در کلودفلر به متن تبدیل می‌شود. تریس خود صدا را نگه نمی‌دارد.',
            'Turned into text on Cloudflare. Trace doesn’t keep the recording.',
          ),
        },
      ],
    },
    {
      title: t('در تلگرام دیده می‌شود', 'Seen in Telegram'),
      icon: 'chat',
      facts: [
        {
          icon: 'group',
          name: t('فقط گروه وصل‌شده', 'Only the connected group'),
          say: t(
            'گروه با یک کد یک‌بارمصرف وصل می‌شود. تریس به گروه‌های دیگر جواب نمی‌دهد.',
            'A group connects with a one-time code. Trace doesn’t answer any other group.',
          ),
        },
        {
          icon: 'check',
          name: t('نتیجه و لینک', 'Results and links'),
          say: t(
            'همهٔ اعضای گروه نتیجه را می‌بینند، مثل هر پیام دیگر.',
            'Everyone in the group sees the result, like any other message.',
          ),
        },
        {
          icon: 'warn',
          name: t('هر عضو می‌تواند کار بدهد', 'Any member can send work'),
          say: t(
            'عضو بودن در گروه یعنی اجازه داشتن. کسی را اضافه کنید که به او اعتماد دارید.',
            'Being in the group is the permission. Add only people you trust.',
          ),
        },
      ],
    },
  ];
  const [active, setActive] = useState('0-0');
  const [z, f] = active.split('-').map(Number) as [number, number];
  return (
    <>
      <div className="zones">
        {zones.map((zone, i) => (
          <div className={`zone ${i === 1 ? 'mid' : ''}`} key={zone.title}>
            <header>
              <Icon name={zone.icon} size={22} />
              {zone.title}
            </header>
            {zone.facts.map((fact, j) => (
              <button
                key={fact.name}
                type="button"
                className={`fact ${active === `${i}-${j}` ? 'on' : ''}`}
                aria-pressed={active === `${i}-${j}`}
                onClick={() => setActive(`${i}-${j}`)}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(`${i}-${j}`)}
              >
                <Icon name={fact.icon} />
                {fact.name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="zone-say" aria-live="polite">
        {zones[z]!.facts[f]!.say}
      </p>
    </>
  );
}
