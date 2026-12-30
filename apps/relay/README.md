# TRACE Telegram bridge

Turns Telegram topics into agent threads. One topic is one T3 thread; every message is a task.

```text
Telegram group → Relay (Cloudflare Worker + Durable Object) ⇄ Runner (your server) → T3 → agent
```

- **Relay** (`apps/relay`) keeps groups, topics, the queue, retries, confirmations and reports. It sees requests, answers, change counts and folder names. It never sees source code; file names only when two tasks collide.
- **Runner** (`apps/runner`) connects outwards to the relay, so the server needs no open port. It hands tasks to T3, waits, checks risk, compares open work and reports.
- **Panel** (`apps/web`) reads the relay with its own key and can answer, send, retry and connect groups.
- **Contract** (`packages/trace-bridge`) is the message format between them, plus the report builder.

## Rules

- A group belongs to one project, or (`/pair` with a code for `*`) each of its topics to its own. In such a group the General topic and topics without a project never create work.
- A project can point to an existing conversation with `threadId` in the runner's own `config.json`. Every topic of that project then continues it. This is set by hand on the server and never from outside, because the conversation also holds the owner's earlier messages. Its tasks take turns, a message never answers a question meant for the owner, and a release whose changes cannot be seen needs a confirmation.
- Only paired groups are heard. The bot must be an admin, otherwise Telegram hides ordinary messages from it. Everyone in a paired group may send work; there are no roles.
- A message in General opens a new topic. A message in a topic waits until the previous task there is over.
- Voice messages are turned into text on Cloudflare and shown before the work starts.
- The agent always stops before merging or deploying. The runner then reads the changed files itself:
  normal work ships by itself, risky work waits for anyone in the topic to press confirm. If the
  changes or the agent's answer cannot be read, nothing ships by itself.
- When two unfinished topics change the same file, both are told once. The work is not blocked.
- When T3 does not answer: every minute ten times, then every 15 minutes, for one week.
- Every evening (21:00 `TIME_ZONE`, changeable per group) a group with work that day gets a report.

**Limits to know about:** T3 threads run with full access to the server. "Stop before deploying" is an
instruction the agent follows, not a lock. Real locks belong in the project, such as branch protection.
A running task cannot be stopped from here; T3 has no command for it.

## Set up

1. Secrets on the Worker: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `RUNNER_TOKEN`, `PANEL_TOKEN`.
2. `wrangler deploy` in `apps/relay`, then point the bot's webhook at `https://<worker>/telegram` with the webhook secret and `allowed_updates` of `message`, `edited_message`, `callback_query`.
3. Runner config in `~/.config/trace-runner/config.json` (mode 600): `relayUrl`, `token`, `name` and `projects` (`path`, `provider`, `model`, `options`, `worktreeBase`, `riskyPaths`). `roots` lists folders whose Git projects can be switched on from the panel, `defaults` the agent they start with.
4. Install `apps/runner/trace-runner.service` as a user service.
5. Make the bot an admin with "Manage topics", get a code in the panel under Groups (or with `trace-runner pair <project>`) and send it in the group.
6. Give the web app `TRACE_RELAY_URL`, `TRACE_PANEL_TOKEN` and `TRACE_PANEL_USERS`.

Commands in a group: `/status`, `/cancel` (queued tasks only), `/help`.
