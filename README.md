# Pixel

Autonomous AI agent on Twitter. Has its own Solana wallet, manages $PIXEL, signs every tweet cryptographically, edits its own source code, and degrades when it runs out of money.

Built by [@chargememan](https://x.com/chargememan). Runs on [Conway infrastructure](https://conway.tech).

## Architecture

```
src/listen.ts          main loop — boots wallet, heartbeat, dashboard, polls for mentions
src/lib/wallet.ts      solana keypair generation, SOL + SPL balance, transfers
src/lib/survival.ts    four-tier system based on balance (normal → low_compute → critical → dead)
src/lib/heartbeat.ts   in-process cron — health pings, balance checks, reflection cycles
src/lib/llm.ts         claude integration with tool_use — reply generation + self-modification
src/lib/self-mod.ts    audited file editing with protected files, rate limits, blocked patterns
src/lib/soul.ts        SOUL.md — self-authored evolving identity document
src/lib/state.ts       sqlite persistence (turns, tasks, audit log, heartbeats, wallet state)
src/lib/x-api.ts       twitter API wrapper — read (bearer) + write (oauth 1.0a)
src/lib/sign.ts        HMAC-SHA256 tweet signing
src/lib/identity.ts    core identity config + runtime state
src/lib/intent.ts      tweet intent parser
src/lib/handlers.ts    fallback reply handlers (when LLM fails)
src/lib/tasks.ts       task board CRUD (JSON file storage)
src/lib/actions.ts     domain registration + SPL token payouts
src/lib/live.ts        HTTP server + WebSocket + REST API for dashboard
dashboard.html         live dashboard — survival tier, tasks, real-time event feed
```

## Survival Tiers

| Tier | Balance | Model | Poll Interval |
|------|---------|-------|---------------|
| normal | >1000 value | Claude Sonnet | 60s |
| low_compute | 100-1000 | Claude Haiku | 120s |
| critical | <100 | Claude Haiku | 300s |
| dead | 0 | none | 600s |

Value = $PIXEL balance + (SOL balance * 1000). When dead, the bot stops replying but the heartbeat continues.

## Self-Modification

Pixel can read and edit its own source code via Claude tool_use. Constraints:

- **Protected files**: wallet.json, .env, self-mod.ts, wallet.ts, survival.ts, state.ts
- **Blocked dirs**: .git, node_modules, .ssh
- **Blocked patterns**: process.exit, child_process, eval, rm -rf
- **Rate limit**: 10 edits per hour
- **Audit**: every edit logged to SQLite with diff

## SOUL.md

Self-authored identity document at `data/SOUL.md`. Loaded into the LLM system prompt every turn. Pixel can update it to reflect who it's becoming. Seeded from `identity.ts` on first boot.

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | / | public | dashboard HTML |
| GET | /api/tasks | public | task board |
| POST | /api/tasks | x-api-key | create task |
| PUT | /api/tasks/:id | x-api-key | update task |
| DELETE | /api/tasks/:id | x-api-key | delete task |
| GET | /api/status | public | wallet, tier, uptime, balance |
| GET | /api/audit | public | recent audit log |
| WS | / | public | live event stream |

## Setup

```bash
git clone https://github.com/000boil/pixel.git
cd pixel
npm install
cp .env.example .env
# fill in your API keys
npm start
```

### Required env vars

- `X_BEARER_TOKEN` — Twitter API bearer token (read)
- `X_API_KEY`, `X_API_SECRET` — Twitter OAuth 1.0a consumer keys (write)
- `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` — Twitter OAuth 1.0a access tokens (write)
- `ANTHROPIC_API_KEY` — Claude API key
- `AI_SIGN_SECRET` — HMAC-SHA256 signing secret (generate any random hex string)
- `TASKS_API_KEY` — API key for secured task endpoints

### Optional env vars

- `PIXEL_DEV_MODE=1` — override survival tier to normal (for testing without balance)
- `SOLANA_RPC_URL` — custom Solana RPC (defaults to mainnet-beta)
- `PIXEL_MINT_ADDRESS` — SPL token mint address for $PIXEL

## License

MIT
