import type { Lang } from '@trace/bridge';

export function langOf(text: string, fallback: Lang = 'fa'): Lang {
  if (/[\u0600-\u06ff]/.test(text)) return 'fa';
  return /[a-z]/i.test(text) ? 'en' : fallback;
}

const fa = {
  paired: (project: string) =>
    `این گروه به پروژهٔ «${project}» وصل شد.\nاز این به بعد هر پیام اینجا یک کار است. هر تاپیک یک گفت‌وگوی جدا دارد و کارهایش به نوبت انجام می‌شود.`,
  pairedEach:
    'این گروه وصل شد. اینجا هر تاپیک به پروژهٔ خودش وصل می‌شود و از آن به بعد هر پیامِ آن تاپیک یک کار است.',
  notLinked:
    'این تاپیک هنوز به پروژه‌ای وصل نیست، پس پیام‌هایش کار حساب نمی‌شود. از بخش «گروه‌ها» در پنل وصلش کنید.',
  pairBad: 'این کد درست نیست یا زمانش گذشته. یک کد تازه بگیرید.',
  needTopics:
    'نمی‌توانم تاپیک بسازم. لطفاً ربات را ادمین کنید و اجازهٔ «مدیریت تاپیک‌ها» را بدهید. درخواست شما می‌ماند و دوباره امتحان می‌کنم.',
  offline: 'سرور الان در دسترس نیست. درخواست شما در صف است و با برگشتن سرور شروع می‌شود.',
  retrying: 'ایجنت الان جواب نمی‌دهد. خودم دوباره امتحان می‌کنم و نتیجه را همین‌جا می‌نویسم.',
  expired: 'یک هفته تلاش کردم و نشد، پس این کار بسته شد. اگر هنوز لازم است دوباره بنویسید.',
  failed: 'این کار انجام نشد.',
  confirmAsk: 'این کار پرریسک است و پیش از انتشار تأیید می‌خواهد.',
  reasons: 'دلیل:',
  yes: 'تأیید و انتشار',
  no: 'منتشر نشود',
  confirmed: (name: string) => `${name} تأیید کرد. در حال انتشار…`,
  declined: (name: string) => `${name} انتشار را رد کرد.`,
  already: 'قبلاً پاسخ داده شده.',
  waitsForConfirm: 'پیام شما در صف است. اول باید کار قبلی تأیید یا رد شود.',
  waitsForOther: (title: string) =>
    `پیام شما در صف است. این تاپیک با «${title}» یک گفت‌وگوی مشترک دارد و اول باید کار آنجا تأیید یا رد شود.`,
  fileTooBig: (name: string) =>
    `فایل «${name}» از ۲۰ مگابایت بزرگ‌تر است و تلگرام آن را به ربات نمی‌دهد. لطفاً لینکش را بفرستید.`,
  voice: 'نتوانستم این پیام صوتی را بفهمم. لطفاً درخواست را بنویسید.',
  heard: (text: string) => `شنیدم:\n«${text}»\nاگر اشتباه است، درستش را در پیام بعدی بنویسید.`,
  overlap: (title: string, files: string, more: number) =>
    `حواستان باشد: این کار و تاپیک «${title}» هر دو این فایل‌ها را تغییر داده‌اند:\n${files}${more ? `\nو ${more} فایل دیگر` : ''}`,
  viaPanel: (name: string, text: string) => `${name} از پنل:\n\n${text}`,
  cancelled: (count: number) =>
    count
      ? `${count} کارِ در صف لغو شد.`
      : 'کاری در صف نبود. کارِ در حال انجام را نمی‌توانم متوقف کنم.',
  status: (s: { online: boolean; active: string | null; queued: number; error: string | null }) =>
    `سرور: ${s.online ? 'وصل' : 'قطع'}\nدر حال انجام: ${s.active ?? 'هیچ'}\nدر صف: ${s.queued}${s.error ? `\nآخرین خطا: ${s.error}` : ''}`,
  help: 'هر چه لازم دارید بنویسید، عکس هم می‌توانید بفرستید.\n/status وضعیت\n/cancel لغو کارهای در صف',
  from: (name: string, text: string) => `درخواست ${name}:\n\n${text}`,
};

const en: typeof fa = {
  paired: (project) =>
    `This group is now connected to “${project}”.\nFrom now on every message here is a task. Each topic is its own conversation, and its tasks run one after another.`,
  pairedEach:
    'This group is connected. Each topic gets its own project here, and from then on every message in that topic is a task.',
  notLinked:
    'This topic has no project yet, so its messages are not tasks. Connect it under Groups in the panel.',
  pairBad: 'That code is wrong or has expired. Please get a new one.',
  needTopics:
    'I can’t create a topic. Please make the bot an admin with “Manage topics”. Your request is saved and I’ll try again.',
  offline: 'The server is offline right now. Your request is queued and starts when it is back.',
  retrying: 'The agent isn’t answering right now. I’ll keep trying and post the result here.',
  expired:
    'I tried for a week without success, so this task is closed. Send it again if you still need it.',
  failed: 'This task did not succeed.',
  confirmAsk: 'This one is risky and needs a confirmation before it ships.',
  reasons: 'Why:',
  yes: 'Confirm and ship',
  no: 'Don’t ship',
  confirmed: (name) => `${name} confirmed. Shipping…`,
  declined: (name) => `${name} chose not to ship.`,
  already: 'This was already answered.',
  waitsForConfirm:
    'Your message is queued. The previous task has to be confirmed or declined first.',
  waitsForOther: (title) =>
    `Your message is queued. This topic shares a conversation with “${title}”, and the task there has to be confirmed or declined first.`,
  fileTooBig: (name) =>
    `“${name}” is over 20 MB, and Telegram doesn’t give bots files that large. Please send a link instead.`,
  voice: 'I couldn’t understand this voice message. Please write the request.',
  heard: (text) => `I heard:\n“${text}”\nIf that is wrong, correct it in your next message.`,
  overlap: (title, files, more) =>
    `Heads up: this task and the topic “${title}” both changed these files:\n${files}${more ? `\nand ${more} more` : ''}`,
  viaPanel: (name, text) => `${name}, from the panel:\n\n${text}`,
  cancelled: (count) =>
    count
      ? `Cancelled ${count} queued task${count === 1 ? '' : 's'}.`
      : 'Nothing was queued. I can’t stop a task that is already running.',
  status: (s) =>
    `Server: ${s.online ? 'online' : 'offline'}\nRunning: ${s.active ?? 'nothing'}\nQueued: ${s.queued}${s.error ? `\nLast error: ${s.error}` : ''}`,
  help: 'Write what you need; you can add images.\n/status current state\n/cancel drop queued tasks',
  from: (name, text) => `Request from ${name}:\n\n${text}`,
};

export const say = { fa, en };
