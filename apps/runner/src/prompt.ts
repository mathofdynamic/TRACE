import type { BridgeTask } from '@trace/bridge';
import { z } from 'zod';

export const taskMarker = (id: number) => `[trace-task:${id}]`;
export const shipMarker = (id: number) => `[trace-ship:${id}]`;

const language = (task: BridgeTask) => (task.lang === 'fa' ? 'Persian (Farsi)' : 'English');

const resultRules = (task: BridgeTask) => `End your final reply with exactly one block in this form:

\`\`\`trace-result
{"status":"done","title":"…","message":"…","links":[],"risk":"normal","riskReasons":[],"karchin":null}
\`\`\`

- "message" is posted to the team's Telegram topic. Write it in ${language(task)}, in plain words for people who are not developers: what changed for them, how you checked it, and anything they should know. No Markdown, no file paths unless they asked. Keep it under 1200 characters.
- "title" names this whole conversation in ${language(task)}, in at most 8 words a manager understands without context. Keep it the same unless the subject changed.
- "links" holds full URLs worth opening, such as the pull request or a preview.
- "karchin" is the KarChin task id if the owner's instructions had you log this work there, otherwise null. Use one KarChin task for the whole conversation, not one per message.
- Never put passwords, tokens, keys, private addresses or customer data in the block.`;

const statuses = `"status" is one of:
- "done": finished, and nothing needs to be merged or deployed (a question answered, an investigation, or already shipped).
- "ship_ready": the work is finished, checked and committed on this branch, and the next step is merging or deploying it.
- "question": you cannot continue without an answer. Ask it in "message", all at once, with your recommended choice. Do not use a question tool: nobody is watching this screen.
- "failed": it could not be done. Say why in "message".`;

export function requestPrompt(
  task: BridgeTask,
  files: string[],
  options: { first: boolean; interrupted: boolean },
) {
  return `${taskMarker(task.id)}
${options.interrupted ? 'An earlier attempt at this same task stopped midway. Check what is already done and continue from there; do not repeat finished work.\n' : ''}${
    options.first
      ? 'You are working for a team that sends requests from a Telegram topic. This thread belongs to that topic, and later messages continue it.\n'
      : ''
  }
Request from ${task.author}, exactly as written:
<request>
${task.text || '(no text; see the attached files)'}
</request>
${files.length ? `\nAttached files, open every one before you start:\n${files.map((file) => `- ${file}`).join('\n')}\n` : ''}
How to work:
1. Turn the request into a precise task for yourself. Keep its meaning: do not add, drop or reinterpret anything. If it can be read in ways that lead to different results, ask.
2. Do the work on this branch and check it for real, following the project's own rules.
3. Do not merge, deploy, publish, run production migrations or change live data in this step, even if the request says to. Commit your work and report "ship_ready"; the shipping step comes separately.

${statuses}

"risk" says how the shipping step should be treated. Use "risky" when it touches sign-in, permissions, payments, personal data, stored data or its structure, secrets, infrastructure, deployment setup, or deletes something, or when it would be hard to undo. If unsure, use "risky", and give short reasons in ${language(task)} in "riskReasons".

${resultRules(task)}`;
}

export function shipPrompt(task: BridgeTask, taskId: number, confirmedBy?: string) {
  return `${shipMarker(taskId)}
${confirmedBy ? `${confirmedBy} confirmed shipping this.` : 'This change was checked as normal risk and may ship.'} Ship exactly the work you reported as ready, using this project's own release process. Do not include anything new. Afterwards check that the live result works.

Use "done" when it is live and checked, "failed" if it did not work (undo it if you can, and say what state things are in), or "question" if something blocks you.

${resultRules(task)}`;
}

export function declinePrompt(task: BridgeTask, taskId: number) {
  return `${shipMarker(taskId)}
${task.author} decided not to ship this change. Do not merge or deploy it, and do not delete the branch. Change nothing now; the next message will say what to do. Confirm this in one short sentence with status "done".

${resultRules(task)}`;
}

const resultSchema = z.object({
  status: z.enum(['done', 'ship_ready', 'question', 'failed']),
  message: z.string().min(1),
  links: z.array(z.string()).default([]),
  risk: z.enum(['normal', 'risky']).default('risky'),
  riskReasons: z.array(z.string()).default([]),
  title: z.string().trim().max(200).nullish(),
  karchin: z.string().trim().max(80).nullish(),
});
export type AgentResult = z.infer<typeof resultSchema>;

const isWebLink = (value: string) => /^https?:\/\//.test(value) && URL.canParse(value);

/** Null when the agent did not follow the format; the caller must not assume it is safe to ship. */
export function parseResult(reply: string): AgentResult | null {
  const block = [...reply.matchAll(/```trace-result\s*\n([\s\S]*?)\n\s*```/g)].at(-1)?.[1];
  if (!block) return null;
  try {
    const result = resultSchema.parse(JSON.parse(block));
    return { ...result, links: result.links.filter(isWebLink).slice(0, 10) };
  } catch {
    return null;
  }
}
