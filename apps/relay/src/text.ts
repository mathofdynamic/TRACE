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
  viaGeneral: (name: string, text: string) => `${name} از General:\n\n${text}`,
  handed: (titles: string[]) =>
    `به ${titles.map((title) => `«${title}»`).join('، ')} سپرده شد. ادامه و نتیجه همان‌جا می‌آید.`,
  notHanded:
    'نتوانستم این کار را به تاپیکش بسپارم. لطفاً آن را مستقیم در تاپیک همان پروژه بنویسید.',
  stopped: (name: string | null, queued: number) =>
    `${name ? `${name} این کار را متوقف کرد.` : 'این کار متوقف شد.'} چیزی منتشر نشد، ولی شاید تغییر نیمه‌کاره‌ای در پروژه مانده باشد. اگر ادامه یا برگشتش را می‌خواهید بنویسید.${queued ? `\n${queued} کار بعدی در صف است و شروع می‌شود. برای لغوشان /cancel را بفرستید.` : ''}`,
  stopNothing: 'الان کاری در حال انجام نیست.',
  stopShipping:
    'این کار در حال انتشار است و وسط انتشار متوقف نمی‌شود، چون ممکن است سایت نیمه‌کاره بماند.',
  stopFailed: 'نتوانستم متوقفش کنم. شاید همین الان تمام شده باشد. خودش چیزی را منتشر نمی‌کند.',
  stopOffline: 'سرور الان در دسترس نیست، پس نمی‌توانم کار را متوقف کنم.',
  cancelled: (count: number) =>
    count
      ? `${count} کارِ در صف لغو شد.`
      : 'کاری در صف نبود. برای توقف کارِ در حال انجام /stop را بفرستید.',
  status: (s: { online: boolean; active: string | null; queued: number; error: string | null }) =>
    `سرور: ${s.online ? 'وصل' : 'قطع'}\nدر حال انجام: ${s.active ?? 'هیچ'}\nدر صف: ${s.queued}${s.error ? `\nآخرین خطا: ${s.error}` : ''}`,
  help: 'هر چه لازم دارید بنویسید. عکس، ویدیو، فایل و پیام صوتی هم می‌توانید بفرستید.\n/status وضعیت\n/stop توقف کار در حال انجام\n/cancel لغو کارهای در صف',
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
  viaGeneral: (name, text) => `${name}, from General:\n\n${text}`,
  handed: (titles) =>
    `Passed on to ${titles.map((title) => `“${title}”`).join(', ')}. Progress and the result appear there.`,
  notHanded:
    'I couldn’t pass this on to its topic. Please write it directly in that project’s topic.',
  stopped: (name, queued) =>
    `${name ? `${name} stopped this task.` : 'This task was stopped.'} Nothing was released, but half-finished changes may remain in the project. Write if you want them continued or undone.${queued ? `\n${queued} more in the queue will start now. Send /cancel to drop them.` : ''}`,
  stopNothing: 'Nothing is running right now.',
  stopShipping:
    'This is being released, and a release is not stopped halfway because that could leave the site broken.',
  stopFailed:
    'I couldn’t stop it. Maybe it has just finished. It will not release anything by itself.',
  stopOffline: 'The server is offline right now, so I can’t stop the task.',
  cancelled: (count) =>
    count
      ? `Cancelled ${count} queued task${count === 1 ? '' : 's'}.`
      : 'Nothing was queued. Send /stop to stop the task that is running.',
  status: (s) =>
    `Server: ${s.online ? 'online' : 'offline'}\nRunning: ${s.active ?? 'nothing'}\nQueued: ${s.queued}${s.error ? `\nLast error: ${s.error}` : ''}`,
  help: 'Write what you need. Images, videos, files and voice messages work too.\n/status current state\n/stop stop the running task\n/cancel drop queued tasks',
  from: (name, text) => `Request from ${name}:\n\n${text}`,
};

export const say = { fa, en };
