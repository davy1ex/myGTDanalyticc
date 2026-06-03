# TickTick Productivity Analytics

CLI that pulls data from TickTick, scores daily GTD hygiene, and sends reports to Telegram.

The score (“parrots”) is a weighted balance of completed tasks minus inbox and stale backlog debt. A 7-day text heatmap shows trends; a daily worker posts the report on a schedule and responds to bot commands.

## Features

- **TickTick OAuth** — read tasks, projects, and completed items via the official Open API
- **Daily score** — reward for completions, penalties for inbox age and stale `#backlog`-tagged tasks
- **7-day heatmap** — GitHub-style ASCII chart with per-day breakdown
- **Telegram bot** — scheduled daily report plus on-demand `/today` / `/stats`
- **Local storage** — OAuth tokens, snapshots, completed events, and daily metrics in `data/`
- **Docker** — single-container worker with persistent volume

## Scoring

Each day starts at zero and earns “parrots” from rewards minus penalties:

| Signal | Default weight | Source |
|--------|----------------|--------|
| Completed task | +10 | TickTick completed API |
| Inbox open task | −1 per task-day | Inbox project (or hidden inbox) |
| Stale backlog task | −2 per stale day | Open tasks with `#backlog` tag in `next_action` + project group |

A backlog task gets **3 free days** after its last modification before staleness kicks in. Stale score = `days since modified − 3`.

Configure weights in `.env`:

```env
HEATMAP_COMPLETED_REWARD=10
HEATMAP_INBOX_PENALTY=1
HEATMAP_BACKLOG_FILTER_PENALTY=2
HEATMAP_BACKLOG_TAG=беклог
```

Historical days are read from `data/daily-metrics.json`. Today is always computed live from TickTick. Run `metrics:capture-yesterday` after midnight to persist yesterday’s snapshot.

## Quick start

```bash
npm install
npm run build
cp .env.example .env
# fill in TickTick + Telegram credentials

node dist/index.js auth:init
# open the printed URL, authorize, then:
node dist/index.js auth:init --code OAUTH_CODE

node dist/index.js worker:daily
```

## CLI commands

```bash
node dist/index.js auth:init [--code OAUTH_CODE]
node dist/index.js sync [--concurrency 1] [--delay-ms 1000] [--show-failures]
node dist/index.js projects:list [--filter inbox]

node dist/index.js report:today          # print today's Telegram report to stdout
node dist/index.js report:yesterday      # text report for yesterday
node dist/index.js heatmap:7days [--backfill]
node dist/index.js metrics:capture-yesterday
node dist/index.js telegram:send-daily   # one-shot Telegram send

node dist/index.js worker:daily          # scheduled report + Telegram command polling
node dist/index.js completed:recent --days 30 --limit 50
node dist/index.js import:completed-text --year 2026 --file completed.txt
```

### Heatmap

`heatmap:7days` prints a 7-day ASCII heatmap. Past days use stored observations; today is live. Use `--backfill` to heuristically reconstruct missing days from the current task snapshot (approximate, for debugging only).

Stale backlog tasks include debug lines when details are stored:

```
2026-06-03: 63 parrots (... backlog stale:1, +70/-7, raw:63)
  → backlog: score 3: Task title [Project] (6d, mod 2026-05-28)
```

### Sync

`sync` saves an active-task snapshot and detects newly completed tasks by diffing snapshots. TickTick’s Open API has no “recent completions” feed for all projects, so `completed:recent` uses `POST /open/v1/task/completed` separately.

If TickTick returns many `500` errors, slow down:

```bash
node dist/index.js sync --concurrency 1 --delay-ms 1000
```

## Configuration

Copy `.env.example` to `.env`. Real environment variables override `.env` values.

| Variable | Description |
|----------|-------------|
| `TICKTICK_CLIENT_ID` / `TICKTICK_CLIENT_SECRET` | From [TickTick Developer Portal](https://developer.ticktick.com/manage) |
| `TICKTICK_REDIRECT_URI` | Default `http://127.0.0.1:8765/callback` — must match the portal exactly |
| `TICKTICK_INBOX_PROJECT_ID` | Optional; auto-detects `Inbox` / `Входящие` if unset |
| `TICKTICK_NEXT_ACTION_PROJECT_ID` | `next_action` list for backlog staleness |
| `TICKTICK_PROJECTS_GROUP_ID` | Project folder group for backlog staleness |
| `APP_TIMEZONE` | Default `Europe/Moscow` |
| `TELEGRAM_BOT_TOKEN` | From `@BotFather` |
| `TELEGRAM_CHAT_ID` | Target chat (private or group) |
| `DAILY_REPORT_TIME` | Default `21:30` in `APP_TIMEZONE` |

### Telegram setup

1. Create a bot via `@BotFather`.
2. Add the bot to your target chat.
3. Send any message in that chat.
4. Read `chat.id` from `https://api.telegram.org/bot<token>/getUpdates`.
5. Set `TELEGRAM_CHAT_ID` to that value (group IDs are negative).

In groups with **privacy mode** enabled, address the bot explicitly: `/today@your_bot_name`.

## Daily worker

`worker:daily` runs forever and does two things:

1. **Scheduled report** — at `DAILY_REPORT_TIME`, captures live metrics, saves to `data/daily-metrics.json`, and sends the Telegram message.
2. **Command polling** — checks Telegram every ~60 seconds for:

| Command | Action |
|---------|--------|
| `/today`, `/stats` | Live report for today (does not persist metrics) |
| `/help`, `/start` | Command list |

Run **exactly one** worker instance per bot token. Multiple replicas will fight over Telegram updates.

## Docker

```bash
docker compose build
docker compose up -d
```

The container runs `node dist/index.js worker:daily` by default. Mount `./data` to `/app/data` for persistent tokens and metrics.

For Coolify or similar:

- Deploy as a Dockerfile app
- Mount persistent storage to `/app/data`
- Set env vars from `.env.example`
- **Replicas: 1**

## Data layout

```
data/
  config.json           # saved app config
  tokens.json           # OAuth tokens (gitignored)
  daily-metrics.json    # daily observations for heatmap
  completed-events.json # completed task history
  snapshots/            # active-task snapshots from sync
```

## Development

```bash
npm test    # build + run tests
npm run build
```

## License

Private project — no license specified.
