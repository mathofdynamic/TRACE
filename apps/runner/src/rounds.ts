import { scrub } from './scrub.js';

export type ThreadMessage = {
  role: string;
  runId: string | null;
  createdBy?: string;
  text: string;
};

/** One request in a conversation and everything the agent said about it. */
export type Round = {
  runId: string;
  request: string;
  /** Set for requests from the team's Telegram group. */
  author: string | null;
  /** Written by another agent, not by a person. */
  agent: boolean;
  replies: string[];
};

/** Our own instructions around a Telegram request say nothing about the project. */
function unwrap(text: string) {
  if (!/^\[trace-(?:task|ship):\d+\]/.test(text)) return { request: text, author: null };
  const inner = /<request>\n([\s\S]*?)\n<\/request>/.exec(text)?.[1] ?? '';
  const author =
    /^Request from (.+?), exactly as written:/m.exec(text)?.[1] ??
    /^(.+?) (?:confirmed shipping this|decided not to ship)/m.exec(text)?.[1] ??
    'Telegram';
  const step = /^\[trace-ship:/.test(text)
    ? text.includes('decided not to ship')
      ? '(A person decided NOT to release this.) '
      : '(Release step.) '
    : '';
  return { request: `${step}${inner}`, author };
}

const result = /```trace-result\s*\n([\s\S]*?)\n\s*```/g;

/** The machine-readable block becomes the sentence people read. */
const readable = (text: string) =>
  text.replace(result, (_, json: string) => {
    try {
      const { status, message } = JSON.parse(json) as { status?: string; message?: string };
      return `Told the team (${status}): ${message}`;
    } catch {
      return '';
    }
  });

/** Messages without a run of their own, such as notes of a background job, belong to the last one. */
export function toRounds(messages: ThreadMessage[]): Round[] {
  const rounds: Round[] = [];
  for (const { role, runId, createdBy, text } of messages) {
    if (role === 'user' && runId) {
      const { request, author } = unwrap(text);
      const last = rounds.at(-1);
      // A message sent while the agent was working joins the same round.
      if (last?.runId === runId) last.request += `\n\n${request}`;
      else rounds.push({ runId, request, author, agent: createdBy === 'agent', replies: [] });
    } else if (role === 'assistant') rounds.at(-1)?.replies.push(readable(text));
  }
  return rounds;
}

const cut = (text: string, max: number) => {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const head = Math.floor(max * 0.7);
  return `${clean.slice(0, head)}\n[…]\n${clean.slice(head - max)}`;
};

/** The end of a round carries the report; the notes on the way there only need a glance. */
export function roundText(round: Round, place: number, when: string) {
  const notes = round.replies.filter((reply) => reply.trim());
  const final = notes.pop();
  const way = cut(notes.map((note) => cut(note, 280)).join('\n- '), 2_400);
  const who = round.agent ? 'another agent' : round.author ? `${round.author} (Telegram)` : 'owner';
  return scrub(
    [
      `<round n="${place}" date="${when}" from="${who.replace(/["<>]/g, '')}">`,
      `REQUEST:\n${cut(round.request, 4_000) || '(files only)'}`,
      way ? `ON THE WAY:\n- ${way}` : '',
      final ? `FINAL ANSWER:\n${cut(final, 5_000)}` : 'FINAL ANSWER: (none)',
      '</round>',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}
