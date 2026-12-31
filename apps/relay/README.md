# TRACE Telegram bridge

Turns Telegram topics into agent threads. One topic is one T3 thread; every message is a task.

```text
Telegram group → Relay (Cloudflare Worker + Durable Object) ⇄ Runner (your server) → T3 → agent
```

- **Relay** (`apps/relay`) keeps groups, topics, the queue, retries, confirmations and reports. It sees requests, answers, change counts and folder names. It never sees source code; file names only when two tasks collide. With the project memory on, it also keeps summaries and short quotes from the work conversations.
- **Runner** (`apps/runner`) connects outwards to the relay, so the server needs no open port. It hands tasks to T3, waits, checks risk, compares open work and reports.
- **Panel** (`apps/web`) reads the relay with its own key and can answer, send, retry and connect groups.
- **Contract** (`packages/trace-bridge`) is the message format between them, plus the report builder.

## Rules

- A group belongs to one project, or (`/pair` with a code for `*`) each of its topics to its own. In such a group topics without a project never create work.
- **General** in such a group can have an assistant: a project with `"desk": true` in the runner's `config.json`, connected to General in the panel. It answers every message, knows the state of all topics, and passes work on to them (`handoffs`); that work then follows the topic's own queue and confirmations. It never releases anything, does not wait for a free place and is left out of the daily report. The runner writes a guard into the assistant's folder (`.claude/settings.json`) that the agent app asks before every tool call: only reading inside the configured projects, a short list of looking commands and the public web are allowed, and files that usually hold secrets are refused. The folder must be outside every project, known to T3 (`t3 project add`), and use the provider `claudeAgent`, because only that one asks the guard. Until General is connected it stays silent.
- A project can point to an existing conversation with `threadId` in the runner's own `config.json`. Every topic of that project then continues it. This is set by hand on the server and never from outside, because the conversation also holds the owner's earlier messages. Its tasks take turns, a message never answers a question meant for the owner, and a release whose changes cannot be seen needs a confirmation.
- A project with `"private": true` is kept apart: its conversation is never read into the memory, General cannot see it, and its agent is told to stay inside its own conversation and files. That last part is an instruction, not a lock.
- Only paired groups are heard. The bot must be an admin, otherwise Telegram hides ordinary messages from it. Everyone in a paired group may send work; there are no roles.
- In a group with one project, a message in General opens a new topic. A message in a topic waits until the previous task there is over.
- Voice messages are turned into text on Cloudflare and shown before the work starts.
- The agent sees images and stickers, and of videos and GIFs a few still pictures without sound (needs `ffmpeg` and `ffprobe` on the server; set `ffmpeg` in `config.json` when it is not on the path). A sticker or GIF without words is chat: it starts, approves and ships nothing.
- The agent can add up to six pictures of the result. The runner draws each one anew as a small JPEG (needs `ffmpeg`), gives it to the relay, and they are posted right before the answer. The panel shows Telegram's copies. A picture that cannot be shown never holds back the answer.
- The agent can add up to three finished videos (`videos`). The runner repacks each one as an MP4 that plays anywhere, unchanged up to 49 MB and compressed to fit above that, and streams it through the relay straight into the topic before the answer. The relay keeps only Telegram's name of it. When a video does not get through, the answer says so. The panel plays videos up to 20 MB, because a bot cannot fetch larger ones again.
- `/stop` or the button in the panel ends the running task of a topic. A release that has started is never stopped. Work that could not be stopped in time does not release itself. Half-finished changes stay in the project. T3 has no command for this, so the runner uses T3's local connection with a key that lives for that one request; a T3 update can break it, and the topic is then told that stopping failed.
- When a connected conversation works in other repositories than its own folder, list them as `folders` in the project's settings. Otherwise the risk check sees no changes and every release needs a confirmation.
- A message that answers an older one carries that message along, with its pictures.
- The agent always stops before merging or deploying. The runner then reads the changed files itself:
  normal work ships by itself, risky work waits for anyone in the topic to press confirm. If the
  changes or the agent's answer cannot be read, nothing ships by itself.
- When two unfinished topics change the same file, both are told once. The work is not blocked.
- When T3 does not answer: every minute ten times, then every 15 minutes, for one week.
- Every evening (21:00 `TIME_ZONE`, changeable per group) a group with work that day gets a report.

## Project memory

Off unless the runner's `config.json` has `"memory": { "folder": "/absolute/private/folder" }` (`model` and `quietMinutes` are optional).

- The runner reads the connected conversations (`threadId`) and those that topics started, once they have been quiet for `quietMinutes`. The `claude` command does the reading, without tools, settings or project files, so text in a conversation can only end up as a note. Projects that share a conversation are told apart by `scope`; `area` is their folder in a shared repository.
- The AI proposes work, decisions, risks, unfinished work, a state and a goal. The program gives ids and dates, counts commits, removes what looks like a secret and checks that every quote was really said; the panel marks those that were not found.
- The memory lives in the private folder, one `memory.json` and one readable `MEMORY.md` per project, outside of every repository. The relay gets a copy for the panel (`PUT /memory/<project>`).
- Goals and closed entries are decided in the panel, kept by the relay and sent to the runner (`direction`). A suggested goal counts for nothing until somebody accepts it, and a result only when somebody confirms it.
- Agents learn about it in three ways: the page is named in every request from Telegram, General reads it to answer why and how things stand, and `CLAUDE.local.md` in the project's folder names it for everybody else. That file is added to `.git/info/exclude`; a project that has it in Git is left alone.
- Friday evening every group whose report is on gets one summary of its projects, at the time of its daily report.
- It describes projects and never compares people.

**Limits to know about:** T3 threads run with full access to the server. "Stop before deploying" is an
instruction the agent follows, not a lock. Real locks belong in the project, such as branch protection.

## Set up

1. Secrets on the Worker: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `RUNNER_TOKEN`, `PANEL_TOKEN`.
2. `wrangler deploy` in `apps/relay`, then point the bot's webhook at `https://<worker>/telegram` with the webhook secret and `allowed_updates` of `message`, `edited_message`, `callback_query`.
3. Runner config in `~/.config/trace-runner/config.json` (mode 600): `relayUrl`, `token`, `name` and `projects` (`path`, `provider`, `model`, `options`, `worktreeBase`, `riskyPaths`). `roots` lists folders whose Git projects can be switched on from the panel, `defaults` the agent they start with.
4. Install `apps/runner/trace-runner.service` as a user service.
5. Make the bot an admin with "Manage topics", get a code in the panel under Groups (or with `trace-runner pair <project>`) and send it in the group.
6. Give the web app `TRACE_RELAY_URL`, `TRACE_PANEL_TOKEN` and `TRACE_PANEL_USERS`.

Commands in a group: `/status`, `/stop` (the running task), `/cancel` (queued tasks only), `/help`.
