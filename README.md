# TRACE

> **Every request leaves a trace.**

TRACE lets a team hand work to coding agents from Telegram. Every topic in a group is connected to an agent thread on your own server. People write what they need in their own words; the agent does it, checks it, ships it, and answers in the same topic.

```text
Telegram topic → Relay (Cloudflare) ⇄ Runner (your server) → T3 → agent
       ↑                    │
       └──── result ────────┴──→ Panel: today, tasks, reports
```

## What it does

- **One topic, one thread.** The agent remembers the conversation. Requests in a topic run one after another; topics run side by side on separate copies of the project.
- **Normal work ships by itself, risky work needs a yes.** TRACE reads the changed files itself and does not rely on the agent's word alone.
- **Nothing gets lost.** If the server or the agent is away, work waits and is tried again for up to a week.
- **Two tasks, one file?** Both topics are told.
- **Reports from real work.** Who asked for what, what changed, who confirmed it and what is still open: every evening in the group, and by day, week or month in the panel.
- **A memory for the people who steer.** TRACE reads the work conversations and keeps what was done and why, what was decided, what is unfinished and what is at risk, each with the words it rests on. Projects have goals that only a person can tick off. Agents read the memory before they start.
- **Persian and English**, right to left and left to right, everywhere.

## Parts

| Path | What it is |
| --- | --- |
| `apps/relay` | Cloudflare Worker with the groups, queue, confirmations and reports. [How it works and how to set it up](apps/relay/README.md) |
| `apps/runner` | Runs on your server, connects outwards, hands tasks to T3 |
| `apps/web` | Website and panel (Next.js), on [your own server](deploy/self-hosted/README.md) or Cloudflare |
| `packages/trace-bridge` | The contract between the three, and the report builder |
| `packages/trace-cli`, `skills/trace` | The TRACE CLI and `.trace` project memory, usable on their own. [CLI guide](packages/trace-cli/README.md) |

## Develop

Node.js 22.14+ and pnpm.

```text
pnpm install
pnpm check        # format, lint, types, unit tests, build
pnpm test:e2e     # browser tests; needs PostgreSQL, see playwright.config.ts
```

The panel needs `TRACE_RELAY_URL`, `TRACE_PANEL_TOKEN` (the relay's `PANEL_TOKEN`) and `TRACE_PANEL_USERS`, a comma-separated list of GitHub logins. Without that list nobody gets in. Sign-in is GitHub, or one long `TRACE_ACCESS_KEY` for an installation without it.

## Know the limits

Agents run with full access to the server. "Stop before shipping" is an instruction they follow, not a lock, and everyone in a connected group can send work. Put real locks in the project, such as branch protection. See [SECURITY.md](SECURITY.md).

## License

Not decided yet. Do not assume the project is open source until a license is added. Fonts in `apps/web/public/fonts` are under the SIL Open Font License.
