'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '../../../ui/icon';
import { useBeats, useSeen } from '../../../ui/motion';
import { useLang } from '../../../ui/preferences';

type Story = {
  tab: string;
  topic: string;
  who: string;
  ask: string;
  steps: [string, string, string];
  answer: string;
  risky?: boolean;
  art: 'phone' | 'price' | 'typo';
};

/* typing · sent · to Trace · to the server · three steps of work · checked · (confirm) · live */
const beats = [2100, 900, 1000, 1100, 1300, 1500, 1500, 1300, 3400, 4200] as const;

export function Journey() {
  const { t } = useLang();
  const stories = useMemo<Story[]>(
    () => [
      {
        tab: t('یک کار ساده', 'A simple change'),
        topic: t('سایت فروشگاه', 'Shop website'),
        who: t('سارا', 'Sara'),
        ask: t(
          'دکمهٔ خرید روی موبایل خیلی کوچیکه، بزرگش کن',
          'The buy button is tiny on phones, make it bigger',
        ),
        steps: [
          t('پیدا کردن دکمه', 'Finding the button'),
          t('بزرگ کردن در موبایل', 'Making it bigger on phones'),
          t('بررسی در سه اندازه', 'Checking three screen sizes'),
        ],
        answer: t(
          'دکمهٔ خرید در موبایل تمام‌عرض شد و الان روی سایت است.',
          'The buy button now fills the width on phones. It’s live.',
        ),
        art: 'phone',
      },
      {
        tab: t('یک کار پرریسک', 'A risky change'),
        topic: t('قیمت‌ها', 'Pricing'),
        who: t('علی', 'Ali'),
        ask: t('قیمت اشتراک ماهانه رو بکن ۲۹۰ هزار تومن', 'Change the monthly plan to $29'),
        steps: [
          t('پیدا کردن قیمت در پرداخت', 'Finding the price in checkout'),
          t('تغییر قیمت', 'Changing the price'),
          t('خرید آزمایشی', 'Running a test purchase'),
        ],
        answer: t(
          'قیمت تازه روی سایت و صفحهٔ پرداخت است.',
          'The new price is live on the site and at checkout.',
        ),
        risky: true,
        art: 'price',
      },
      {
        tab: t('یک عکس کافی است', 'Just a screenshot'),
        topic: t('متن‌ها', 'Copy fixes'),
        who: t('مینا', 'Mina'),
        ask: t(
          'این جمله غلط املایی داره، عکسش رو گذاشتم',
          'There’s a typo in this sentence, screenshot attached',
        ),
        steps: [
          t('خواندن عکس', 'Reading the screenshot'),
          t('اصلاح جمله', 'Fixing the sentence'),
          t('جست‌وجوی همین غلط در بقیهٔ صفحه‌ها', 'Looking for the same typo elsewhere'),
        ],
        answer: t(
          'اصلاح شد. همین غلط در دو صفحهٔ دیگر هم بود، آن‌ها را هم درست کردم.',
          'Fixed. The same typo was on two other pages, so I fixed those too.',
        ),
        art: 'typo',
      },
    ],
    [t],
  );
  const [index, setIndex] = useState(0);
  const { ref, visible } = useSeen<HTMLDivElement>();
  const { beat, round, go } = useBeats(beats, visible, 9);
  const story = stories[index]!;
  // Only the risky story has something to wait for.
  useEffect(() => {
    if (beat === 8 && !story.risky) go(9);
  }, [beat, story.risky, go]);
  useEffect(() => {
    if (round) setIndex((value) => (value + 1) % stories.length);
  }, [round, stories.length]);

  const waiting = beat === 8 && Boolean(story.risky);
  const live = beat === 9;
  const at = beat < 2 ? 0 : beat === 2 ? 0.34 : beat === 3 ? 0.67 : 1;
  const stops: Array<[IconName, string, boolean, boolean]> = [
    ['chat', t('تلگرام', 'Telegram'), beat >= 1, beat === 1 || live],
    ['queue', t('صف تریس', 'Trace queue'), beat >= 2, beat === 2],
    ['server', t('سرور شما', 'Your server'), beat >= 3, beat === 3],
    ['agent', t('ایجنت', 'Agent'), beat >= 4, beat >= 4 && !live],
  ];

  return (
    <div className="journey" ref={ref}>
      <div className="board" role="img" aria-label={`${story.who}: ${story.ask} ← ${story.answer}`}>
        <div className="pane">
          <div className="window">
            <div className="window-head">
              <Icon name="chat" />
              {story.topic}
              <small>{t('تاپیک تلگرام', 'Telegram topic')}</small>
            </div>
            <div className="chat" key={`${index}-${round}`}>
              {beat >= 1 && (
                <div className="msg">
                  <b>{story.who}</b>
                  {story.ask}
                  {beat >= 2 && (
                    <div>
                      <span className="seen">
                        <Icon name="check" size={13} />
                        {beat >= 3 ? t('در حال انجام', 'Working on it') : t('رسید', 'Received')}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {(waiting || (live && story.risky)) && (
                <div className="msg bot">
                  <b>Trace Agent</b>
                  {t(
                    'آماده است. چون به پرداخت مربوط است، منتشرش کنم؟',
                    'It’s ready. This touches payments, so should I ship it?',
                  )}
                  {waiting && (
                    <div className="confirm">
                      <button type="button" className="yes" onClick={() => go(9)}>
                        {t('تأیید و انتشار', 'Confirm and ship')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {live && (
                <div className="msg bot">
                  <b>Trace Agent</b>
                  {story.answer}
                </div>
              )}
            </div>
            <div className="compose">
              {beat === 0 ? (
                <Typed text={story.ask} key={`${index}-${round}`} />
              ) : (
                t('پیام…', 'Message…')
              )}
              <Icon name="send" className="flip" />
            </div>
          </div>
        </div>

        <div className="trace">
          <div className="trace-fill" style={{ '--at': at } as React.CSSProperties} />
          {stops.map(([icon, label, on, now]) => (
            <div
              key={icon}
              className={`stop ${on ? 'on' : ''} ${now ? 'now' : ''} ${waiting && icon === 'agent' ? 'hold' : ''}`}
            >
              <i>
                <Icon name={icon} size={15} />
              </i>
              <b>{label}</b>
            </div>
          ))}
        </div>

        <div className="pane">
          <div className="window">
            <div className="window-head">
              <Icon name="agent" />
              {t('گفت‌وگوی ایجنت', 'Agent thread')}
              <small>T3</small>
            </div>
            <div className="work">
              <ul className="log" key={`${index}-${round}`}>
                {story.steps.map(
                  (step, i) =>
                    beat >= 4 + i && (
                      <li key={step} className={beat === 4 + i ? 'doing' : ''}>
                        {beat === 4 + i ? (
                          <span className="spin" />
                        ) : (
                          <Icon name="check" size={15} />
                        )}
                        {step}
                      </li>
                    ),
                )}
              </ul>
              <div className="stage">
                {beat < 4 ? (
                  <div className="idle">
                    <Icon name="agent" size={26} />
                    {t('منتظر کار بعدی', 'Waiting for the next task')}
                  </div>
                ) : (
                  <Art kind={story.art} done={beat >= 6} />
                )}
                {waiting && (
                  <span className="tag wait">{t('منتظر تأیید', 'Waiting for a yes')}</span>
                )}
                {live && <span className="tag live">{t('روی سایت', 'Live')}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="stories">
        {stories.map((item, i) => (
          <button
            key={item.tab}
            type="button"
            className={i === index ? 'on' : ''}
            aria-pressed={i === index}
            onClick={() => {
              setIndex(i);
              go(0);
            }}
          >
            {item.tab}
          </button>
        ))}
      </div>
    </div>
  );
}

function Typed({ text }: { text: string }) {
  const [length, setLength] = useState(0);
  useEffect(() => {
    const step = Math.max(1700 / text.length, 16);
    const timer = setInterval(() => setLength((value) => Math.min(value + 1, text.length)), step);
    return () => clearInterval(timer);
  }, [text]);
  return (
    <span className="typed">
      {text.slice(0, length)}
      <span className="caret" />
    </span>
  );
}

function Art({ kind, done }: { kind: Story['art']; done: boolean }) {
  const { t } = useLang();
  if (kind === 'phone')
    return (
      <div className={`phone ${done ? 'big' : ''}`}>
        <span />
        <span />
        <span style={{ height: 34 }} />
        <em>{t('خرید', 'Buy')}</em>
      </div>
    );
  if (kind === 'price')
    return (
      <div className="price">
        <s>{t('۲۵۰ هزار تومان', '$25')}</s>
        {done ? t('۲۹۰ هزار تومان', '$29') : '…'}
        <small>{t('اشتراک ماهانه', 'Monthly plan')}</small>
      </div>
    );
  return (
    <div className={`photo ${done ? 'fixed' : ''}`}>
      <span />
      <span />
      <span />
    </div>
  );
}
