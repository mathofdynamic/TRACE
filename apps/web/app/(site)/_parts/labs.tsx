'use client';

import { retryDelayMs, taskLifetimeMs } from '@trace/bridge';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../ui/icon';
import { useBeats, useCalm, useSeen } from '../../../ui/motion';
import { useLang } from '../../../ui/preferences';

/* ---- one topic, one conversation, one task at a time ---- */

type Job = { id: number; text: string; state: 'wait' | 'run' | 'done' };

export function QueueLab() {
  const { t } = useLang();
  const extra = [
    t('رنگ منو روشن‌تر', 'Lighter menu colour'),
    t('آیکن سبد بزرگ‌تر', 'Bigger cart icon'),
    t('حذف بنر قدیمی', 'Remove the old banner'),
    t('ترتیب محصولات', 'Reorder the products'),
  ];
  const [jobs, setJobs] = useState<Job[]>([
    { id: 1, text: t('لوگو را بزرگ‌تر کن', 'Make the logo bigger'), state: 'done' },
    { id: 2, text: t('فونت عنوان‌ها عوض شود', 'Change the heading font'), state: 'run' },
    { id: 3, text: t('شمارهٔ تماس در پایین صفحه', 'Phone number in the footer'), state: 'wait' },
  ]);
  const next = useRef(4);
  const { ref, visible } = useSeen<HTMLDivElement>();
  const calm = useCalm();
  const add = () =>
    setJobs((list) => {
      if (list.filter((job) => job.state !== 'done').length >= 4) return list;
      const id = next.current++;
      const text = extra[id % extra.length]!;
      const state = list.some((job) => job.state === 'run') ? 'wait' : 'run';
      return [...list, { id, text, state } as Job].slice(-5);
    });
  useEffect(() => {
    if (!visible || calm) return;
    const timer = setInterval(() => {
      setJobs((list) => {
        const running = list.findIndex((job) => job.state === 'run');
        const waiting = list.findIndex((job) => job.state === 'wait');
        const moved = list.map((job, i) =>
          i === running
            ? { ...job, state: 'done' as const }
            : i === waiting
              ? { ...job, state: 'run' as const }
              : job,
        );
        if (moved.filter((job) => job.state === 'wait').length < 1) {
          const id = next.current++;
          const text = extra[id % extra.length]!;
          const state = moved.some((job) => job.state === 'run') ? 'wait' : 'run';
          moved.push({ id, text, state });
        }
        return moved.slice(-5);
      });
    }, 2600);
    return () => clearInterval(timer);
    // `extra` only changes with the language, which reloads the page.
  }, [visible, calm]);
  const full = jobs.filter((job) => job.state !== 'done').length >= 4;
  const waiting = jobs.filter((job) => job.state === 'wait').length;
  return (
    <div className="lab" ref={ref}>
      <div className="lab-stage">
        <div className="lanes">
          <div className="lane">
            <header>
              <Icon name="chat" />
              {t('تاپیک «ظاهر سایت»', 'Topic “Site look”')}
            </header>
            <ul aria-live="off">
              {jobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  n={jobs.filter((j) => j.state === 'wait').indexOf(job) + 1}
                />
              ))}
            </ul>
          </div>
          <div className="lane">
            <header>
              <Icon name="chat" />
              {t('تاپیک «پشتیبانی»', 'Topic “Support”')}
            </header>
            <ul>
              <JobRow
                n={0}
                job={{
                  id: 1,
                  text: t('چرا ایمیل‌ها دیر می‌رسند؟', 'Why are emails late?'),
                  state: 'done',
                }}
              />
              <JobRow n={0} job={{ id: 2, text: t('درستش کن', 'Fix it'), state: 'run' }} />
            </ul>
          </div>
        </div>
        <div className="lab-foot">
          <button type="button" className="btn primary sm" onClick={add} disabled={full}>
            <Icon name="plus" size={16} />
            {t('یک درخواست بفرست', 'Send a request')}
          </button>
          <span className="small">
            {full
              ? t('صف پر است، کمی صبر کنید.', 'The line is long, give it a second.')
              : t(`${waiting.toLocaleString('fa-IR')} کار در نوبت`, `${waiting} waiting`)}
          </span>
        </div>
      </div>
      <div className="lab-side">
        <div className="step on">
          <h3 className="h4">{t('یک تاپیک، یک گفت‌وگو', 'One topic, one conversation')}</h3>
          <p className="body">
            {t(
              'ایجنت حرف‌های قبلی همان تاپیک را یادش است.',
              'The agent remembers everything said in that topic.',
            )}
          </p>
        </div>
        <div className="step">
          <h3 className="h4">{t('به نوبت', 'One after another')}</h3>
          <p className="body">
            {t(
              'پیام تازه صبر می‌کند تا کار قبلی تمام شود.',
              'A new message waits until the last task is over.',
            )}
          </p>
        </div>
        <div className="step">
          <h3 className="h4">{t('تاپیک‌ها هم‌زمان', 'Topics side by side')}</h3>
          <p className="body">
            {t(
              'هر تاپیک نسخهٔ جدای خودش از پروژه را دارد.',
              'Each topic works on its own copy of the project.',
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function JobRow({ job, n }: { job: Job; n: number }) {
  const { lang } = useLang();
  return (
    <li className={`job ${job.state}`}>
      {job.state === 'done' ? (
        <Icon name="check" size={16} />
      ) : job.state === 'run' ? (
        <span className="spin" />
      ) : (
        <span className="n">{n.toLocaleString(lang === 'fa' ? 'fa-IR' : 'en')}</span>
      )}
      {job.text}
    </li>
  );
}

/* ---- normal work passes, risky work stops at the gate ---- */

const roadBeats = [700, 1900, 1600] as const;
export function Gates() {
  const { t } = useLang();
  const { ref, visible } = useSeen<HTMLDivElement>();
  const normal = [
    t('متن دکمه عوض شد', 'Button text changed'),
    t('عکس تازهٔ محصول', 'New product photo'),
    t('فاصلهٔ کارت‌ها', 'Card spacing'),
  ];
  const { beat, round } = useBeats(roadBeats, visible, 1);
  const [gate, setGate] = useState<'coming' | 'waiting' | 'passing' | 'refused'>('coming');
  useEffect(() => {
    if (!visible) return;
    const wait = { coming: 1500, waiting: 9000, passing: 3400, refused: 3400 }[gate];
    const timer = setTimeout(
      () => setGate(gate === 'coming' ? 'waiting' : gate === 'waiting' ? 'passing' : 'coming'),
      wait,
    );
    return () => clearTimeout(timer);
  }, [gate, visible]);
  return (
    <div className="gates" ref={ref}>
      <div className="gate">
        <h3 className="h3">{t('کار عادی، خودش منتشر می‌شود', 'Normal work ships by itself')}</h3>
        <p className="body">
          {t(
            'متن، ظاهر و اصلاح‌های کوچک. ایجنت انجام می‌دهد، بررسی می‌کند و منتشر می‌کند.',
            'Copy, looks and small fixes. The agent does it, checks it and ships it.',
          )}
        </p>
        <div className="why">
          {[
            t('متن', 'Copy'),
            t('ظاهر', 'Looks'),
            t('عکس‌ها', 'Images'),
            t('اصلاح کوچک', 'Small fixes'),
          ].map((item) => (
            <span className="chip" key={item}>
              {item}
            </span>
          ))}
        </div>
        <div className="road" aria-hidden="true">
          <div className="road-line" />
          <div
            className={`car ok ${beat === 0 ? 'off' : ''}`}
            style={{ '--x': beat === 0 ? '0%' : beat === 1 ? '24%' : '30%' } as React.CSSProperties}
          >
            <Icon name="check" />
            {normal[round % normal.length]}
          </div>
          <div className="road-end">
            <Icon name="check" />
          </div>
        </div>
        <div className="actions">
          <span className="small">{t('بدون انتظار برای کسی', 'Nobody has to wait')}</span>
        </div>
      </div>
      <div className="gate risky">
        <h3 className="h3">{t('کار پرریسک، یک «بله» می‌خواهد', 'Risky work needs one “yes”')}</h3>
        <p className="body">
          {t(
            'تریس فایل‌های تغییرکرده را خودش نگاه می‌کند و فقط به حرف ایجنت تکیه نمی‌کند.',
            'Trace looks at the changed files itself. It doesn’t just take the agent’s word.',
          )}
        </p>
        <div className="why">
          {[
            t('پرداخت', 'Payments'),
            t('ورود و دسترسی', 'Sign-in and access'),
            t('دیتابیس', 'Database'),
            t('تنظیمات سرور', 'Server setup'),
          ].map((item) => (
            <span className="chip" key={item}>
              {item}
            </span>
          ))}
        </div>
        <div className="road" aria-hidden="true">
          <div className="road-line" />
          <div className={`bar ${gate === 'passing' ? 'open' : ''}`} />
          <div
            className={`car ${gate === 'refused' ? 'off' : ''} ${gate === 'passing' ? 'ok' : ''}`}
            style={
              {
                '--x': gate === 'coming' ? '0%' : gate === 'passing' ? '34%' : '4%',
              } as React.CSSProperties
            }
          >
            <Icon name={gate === 'passing' ? 'check' : 'shield'} />
            {t('تغییر قیمت اشتراک', 'New plan price')}
          </div>
          <div className="road-end">
            <Icon name="check" />
          </div>
        </div>
        <div className="actions" aria-live="polite">
          {gate === 'waiting' ? (
            <>
              <button type="button" className="btn white sm" onClick={() => setGate('passing')}>
                {t('تأیید و انتشار', 'Confirm and ship')}
              </button>
              <button type="button" className="btn ghost sm" onClick={() => setGate('refused')}>
                {t('منتشر نشود', 'Don’t ship')}
              </button>
            </>
          ) : (
            <span>
              {gate === 'passing'
                ? t('تأیید شد و منتشر شد.', 'Confirmed and shipped.')
                : gate === 'refused'
                  ? t('منتشر نشد. کار از بین نمی‌رود.', 'Not shipped. The work is kept.')
                  : t('در حال بررسی فایل‌ها…', 'Checking the files…')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---- what happens when the agent app does not answer; uses the real retry rule ---- */

const minute = 60_000;
const hour = 60 * minute;
const steps = [
  ...Array.from({ length: 11 }, (_, i) => i * minute),
  ...[30, 45, 60, 90].map((m) => m * minute),
  ...[2, 3, 4, 6, 8, 12, 18, 24, 36, 48, 60, 72, 96, 120, 144, 160].map((h) => h * hour),
  taskLifetimeMs,
];

function tries(outage: number) {
  let time = 0;
  let count = 0;
  while (time < Math.min(outage, taskLifetimeMs)) {
    count += 1;
    time += retryDelayMs(count);
  }
  return { count, delay: time - outage };
}

export function Outage() {
  const { lang, t } = useLang();
  const [value, setValue] = useState(6);
  const outage = steps[value]!;
  const n = (x: number) => x.toLocaleString(lang === 'fa' ? 'fa-IR' : 'en');
  const { count } = tries(outage);
  const over = outage >= taskLifetimeMs;
  const label =
    outage < hour
      ? t(`${n(outage / minute)} دقیقه`, `${n(outage / minute)} min`)
      : outage < 48 * hour
        ? t(`${n(outage / hour)} ساعت`, `${n(outage / hour)} hours`)
        : t(
            `${n(Math.round((outage / hour / 24) * 10) / 10)} روز`,
            `${n(Math.round((outage / hour / 24) * 10) / 10)} days`,
          );
  return (
    <div className="outage">
      <div className="outage-top">
        <div>
          <p className="small">{t('ایجنت جواب نمی‌دهد، به مدت', 'The agent doesn’t answer for')}</p>
          <div className="outage-value">{label}</div>
        </div>
        <div>
          <p className="small">{t('تلاش‌های تریس', 'Tries by Trace')}</p>
          <div className="outage-value">{n(count)}</div>
        </div>
      </div>
      <div className="ticks" aria-hidden="true">
        {steps.map((step, i) => (
          <i
            key={step}
            className={`${i <= 10 ? 'first' : ''} ${i <= value ? 'on' : ''} ${i === value ? 'now' : ''} ${over && i === steps.length - 1 ? 'end' : ''}`}
          />
        ))}
      </div>
      <input
        className="range"
        type="range"
        min={0}
        max={steps.length - 1}
        value={value}
        onChange={(event) => setValue(Number(event.target.value))}
        aria-label={t('مدت قطعی', 'Length of the outage')}
        aria-valuetext={label}
      />
      <p className="outage-say" aria-live="polite">
        {over
          ? t(
              'بعد از یک هفته کار بسته می‌شود و همان تاپیک خبردار می‌شود. هیچ‌کس بی‌خبر نمی‌ماند.',
              'After a week the task is closed and the topic is told. Nobody is left guessing.',
            )
          : outage === 0
            ? t(
                'ایجنت آماده است، کار همین الان شروع می‌شود.',
                'The agent is ready, so the task starts right now.',
              )
            : outage <= 10 * minute
              ? t('ده بار اول، هر یک دقیقه یک تلاش.', 'For the first ten tries, once every minute.')
              : t(
                  'بعد از ده تلاش، هر پانزده دقیقه یک بار. با برگشتن ایجنت، کار خودش شروع می‌شود.',
                  'After ten tries, once every fifteen minutes. When the agent is back, the task starts by itself.',
                )}
      </p>
    </div>
  );
}

/* ---- small scenes for the grid ---- */

const reportBeats = [500, 700, 700, 700, 700, 4200] as const;
export function ReportArt() {
  const { t } = useLang();
  const { ref, visible } = useSeen<HTMLDivElement>();
  const { beat, round } = useBeats(reportBeats, visible, 5);
  const rows = [
    [t('دکمهٔ خرید در موبایل', 'Buy button on phones'), t('منتشر شد', 'Shipped'), ''],
    [t('غلط املایی صفحهٔ اول', 'Typo on the homepage'), t('منتشر شد', 'Shipped'), ''],
    [t('ساعت کاری جمعه', 'Friday opening hours'), t('منتشر شد', 'Shipped'), ''],
    [t('قیمت اشتراک ماهانه', 'Monthly plan price'), t('منتظر تأیید', 'Waiting for a yes'), 'w'],
  ] as const;
  return (
    <div className="tile-art" ref={ref} aria-hidden="true">
      <ul className="sheet" key={round}>
        <h4>
          {t('گزارش امروز', 'Today’s report')}
          <span>{t('ساعت ۲۱:۰۰', '21:00')}</span>
        </h4>
        {rows.map(
          ([title, state, kind], i) =>
            beat > i && (
              <li key={title} className="fly">
                <i className={kind} />
                {title}
                <em>{state}</em>
              </li>
            ),
        )}
      </ul>
    </div>
  );
}

const voiceBeats = [2600, 3600] as const;
export function VoiceArt() {
  const { t } = useLang();
  const { ref, visible } = useSeen<HTMLDivElement>();
  const { beat } = useBeats(voiceBeats, visible, 1);
  const heights = [30, 55, 80, 45, 95, 60, 35, 75, 100, 50, 70, 40, 85, 55, 30, 65, 45, 25];
  return (
    <div className="tile-art" ref={ref} aria-hidden="true">
      <div className="wave">
        <div className="bars">
          {heights.map((h, i) => (
            <i key={i} style={{ '--h': h, '--i': i } as React.CSSProperties} />
          ))}
        </div>
        <div className="heard">
          {beat === 0
            ? t('در حال شنیدن…', 'Listening…')
            : t(
                '«ساعت کاری جمعه‌ها رو هم به صفحهٔ تماس اضافه کن»',
                '“Add Friday opening hours to the contact page”',
              )}
        </div>
      </div>
    </div>
  );
}

export function ClashArt() {
  const { t } = useLang();
  return (
    <div className="tile-art" aria-hidden="true">
      <div className="clash">
        <svg viewBox="0 0 300 220" preserveAspectRatio="none">
          <path d="M40 24 C40 110 90 110 150 110" vectorEffect="non-scaling-stroke" />
          <path d="M260 196 C260 110 210 110 150 110" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="who ltr" style={{ left: 0, top: 0 }}>
          {t('ظاهر سایت', 'Site look')}
        </span>
        <span className="who ltr" style={{ right: 0, bottom: 0 }}>
          {t('پشتیبانی', 'Support')}
        </span>
        <span className="file">header.tsx</span>
      </div>
    </div>
  );
}

export function PanelArt() {
  const { t } = useLang();
  return (
    <div className="tile-art" aria-hidden="true">
      <div className="mini">
        <nav>
          {(
            [
              ['home', t('امروز', 'Today')],
              ['queue', t('کارها', 'Tasks')],
              ['report', t('گزارش‌ها', 'Reports')],
              ['group', t('گروه‌ها', 'Groups')],
            ] as const
          ).map(([icon, label], i) => (
            <span key={icon} className={i === 0 ? 'on' : ''}>
              <Icon name={icon} size={15} />
              {label}
            </span>
          ))}
        </nav>
        <div className="mini-body">
          <div className="mini-row">
            <span className="dot w" />
            {t('قیمت اشتراک ماهانه', 'Monthly plan price')}
            <em>{t('منتظر شما', 'Waiting for you')}</em>
          </div>
          <div className="mini-row">
            <span className="dot b" />
            {t('فونت عنوان‌ها', 'Heading font')}
            <em>{t('در حال انجام', 'In progress')}</em>
          </div>
          <div className="mini-row">
            <span className="dot" />
            {t('دکمهٔ خرید در موبایل', 'Buy button on phones')}
            <em>{t('منتشر شد', 'Shipped')}</em>
          </div>
          <div className="mini-row">
            <span className="dot" />
            {t('ساعت کاری جمعه', 'Friday opening hours')}
            <em>{t('منتشر شد', 'Shipped')}</em>
          </div>
        </div>
      </div>
    </div>
  );
}
