# StockWiseBot

A Telegram bot and a website that score stocks from 0 to 100 and explain the score.
Both run in one Node.js process, with a SQLite database. It is an experiment, not financial advice.

## Status

**In progress.** Checked on 1 January 2027 at commit `01188ba`.

| | |
|---|---|
| Last change on `main` | 26 December 2026: code that until then existed only in the copy running on AWS |
| CI on `main` | Green for this commit: server tests, website tests, then a Docker image pushed to GHCR |
| Deployment | A copy runs on AWS, according to that commit. It was not confirmed: the address could not be reached from where this check was made |
| Open work | A draft pull request adds more investors to `/mimic` and removes the fallback prices described below. It conflicts with `main` |

About the deployment:

- `infra/aws/` holds the AWS template and the deploy script. The script is run by hand. Nothing in CI deploys to AWS, so a push to `main` does not change the running copy.
- The commit text says that the running image was built from local commits that were not on GitHub, and that `main` now holds the same changes plus later ones. The running copy can therefore be older than `main`.
- `render.yaml` describes a Render web service. An earlier commit (`f68542f`, 3 October 2026) says that the old Render addresses had all stopped answering.

## What works

Covered by the tests that CI runs:

- **One verdict rule.** 70 and above is BUY, 45 to 69 is HOLD, below 45 is SELL, and no score means no verdict. The API and website use only this rule (`src/services/openbox/verdict.ts`).
- **No made-up scores on the website.** The table and the detail drawer show the server's score, or a dash.
- **Startup checks.** In production the process refuses to start without a usable `WEBSITE_URL`.
- **Telegram command flows**, with the data providers stubbed: watchlist, portfolio, experiment, mimic, plain-text chat and input checks.
- **Chat logging** and the admin learning report.

Written and wired in, but with no automated test:

- The scoring engine itself, against live Yahoo Finance and FMP data.
- The live score feed: one ticker every five minutes by default, from `data/stock_universe.json`, stored in `score_history`.
- Market-move alerts at 3%, 6% and 10%. The two larger sizes are pushed to Telegram users who opted in.
- `/insights`: how often a BUY or SELL score was followed by a price move in that direction, from the recorded history.
- `/explain`: a short text from a language model. It tries OpenRouter first, then an Ollama server. If a model is set but fails, the reply is the recorded figures. If none is set, it says so.
- Limits on calls to data providers: FMP per day and Brave Search per month, counted in `DATA_DIR`. After the limit, calls are skipped until the next day or month.
- Screenshot reading: finds tickers in a picture (Google Vision if a key is set, otherwise Tesseract) and scores them.
- The WhatsApp webhook at `POST /api/whatsapp`.
- The website's API, sign-in and Telegram link sign-in. The server now trusts one proxy in front of it, which the secure sign-in cookie needs behind a load balancer.

## What does not work yet

**Sample content on the website.** These are fixed text or generated values in the source, not live data:

- The scrolling price strip (`LiveTicker.tsx`) and the "trending now" percentages (`LiveMarketData.tsx`).
- The headline figures for investors, assets and accuracy (`Hero.tsx`), and the investor count in the banner near the foot of the page. They are typed in, not measured.
- The product tour (`DemoModal.tsx`), including its returns, portfolio value and security claims.
- The small line charts beside indices and in the stock table. They are random movement around the current price.
- The price chart in the detail drawer, when the provider returns no history. If the quote is missing as well, the drawer shows sample data for some tickers under a "Demo Mode" banner.
- The FAQ. It describes paid plans, but there is no payment or plan code. It also gives a different HOLD range from the one the code uses. The pricing and testimonial sections exist in the source but are not on the page.

**Mimic portfolios.** Unless the StockWisePro API supplies them, the holdings are built from rules in `data/investor_sheet.json`, not from current filings. If no live price is found, share counts use a fixed price table in `src/services/mimic.ts`. The website then falls back to $100 a share.

**Commands that need a separate StockWisePro API.** Without `STOCKWISE_API_BASE_URL`, `/alert` cannot create an alert, `/experiment` returns an error and `/portfolio` is always empty. `/score`, `/mimic`, `/search` and the watchlist have local fallbacks.

**The experiment backtest is not a true backtest.** It picks from the first 30 tickers in the list using today's metrics, then reports their past six months.

**Parts of a score are fixed.** Governance is a constant, ethics always gives its full 10 points to a stock that passes, and many missing inputs get a middle value. Symbols caught by the ethics filter get a score of 0. Telegram `/score` says that they were blocked, but WhatsApp shows only the 0 and the website reads it as SELL.

**Website watchlist and alerts.** The watchlist panel and the price alerts live in the browser only. The alerts never send anything.

**Telegram and WhatsApp word the same score differently.** They use their own bands instead of the shared verdict rule. A score of 50 is HOLD on the website, "avoid / exit" in Telegram and WATCH on WhatsApp.

**Weight sliders.** The sliders in the website's scoring section do not change any score. Use `/weights` in Telegram.

**WhatsApp.** `explain NVDA` returns only the score and a prompt to send the same message again. Company names are not looked up, a ticker on its own must be in capitals, and a picture is read only if its caption contains "portfolio", "score this" or "what".

**Arabic is partial.** `/start`, `/help`, `/profile`, `/language`, `/insights`, `/explain` and `/marketalerts` are translated. `/score`, `/watchlist`, `/mimic` and most other replies are English only. On the website the main sections are translated, but the detail drawer, comparison and watchlist panels are not.

The website was designed for a small experiment. This project has not been reviewed for wider public use.

## Run it

Use Node.js 22, the version in CI and the Dockerfile.

```bash
git clone https://github.com/bopoadz-del/stockwisepro-bot.git
cd stockwisepro-bot
npm ci
cp .env.example .env
```

Then edit `.env`. Replace every sample value with your own, or leave it blank:

- `SESSION_SECRET` is required. Make one with `openssl rand -base64 48`.
- `TELEGRAM_BOT_TOKEN` comes from @BotFather. Leave it blank to run only the web server and API. Do not use a token that is already running somewhere else.
- Leave `REDIS_URL` blank if you have no Redis server.
- Leave `STOCKWISE_API_BASE_URL` blank if you have no StockWisePro API.

Start the bot and API on port 3000:

```bash
npm run dev                  # from the TypeScript source
npm run build && npm start   # compiled
```

Start the website for development on port 5173, in a second terminal. It calls the API on port 3000:

```bash
cd web
npm ci
npm run dev
```

Outside Docker the server does not serve the website, because it looks for the built files in `/app/web-dist`.

### Docker

The image contains the bot, the API and the built website:

```bash
npm run docker:build
docker run --env-file .env -p 3000:3000 -v "$(pwd)/data:/app/data" stockwisepro-bot
```

The image runs in production mode, so `WEBSITE_URL` must be set and its host must contain a dot. `localhost` is rejected; `http://127.0.0.1:3000` is accepted, but website sign-in does not last over plain HTTP in this mode. The `-p 3000:3000` assumes that `PORT` is 3000.

`docker-compose up --build -d` starts the bot with a Redis server. `docker-compose.yml` publishes no port for the bot, so add `ports: ["3000:3000"]` to that service to reach the website.

### Other deploy files

- `infra/aws/deploy.sh`: creates or updates the AWS stack in `stockwise-bot-service.yaml`. It needs `IMAGE_TAG`, an image already pushed to the registry named in the script, and the secrets stored in AWS Parameter Store. The script names resources of one AWS account; change them for another. Run only one copy per Telegram token.
- `render.yaml`: Render blueprint. Secrets are set in Render, not in the file.
- `deploy/vps-setup.sh`: installs the bot as a systemd service on Ubuntu or Debian. It installs Node.js 20, not 22. It needs `/opt/stockwisepro-bot/.env` before the service can start, and it does not build the website.
- `deploy/set-ollama-env.sh`: sets the Ollama variables on a Render service. Run `export SERVICE_NAME=<service>` first; the script fails without it.

## Test it

```bash
npm test                          # build, then the server suites
cd web && npm ci && npm test      # website suite
```

The current website lock file needs Node 22.22.2 or later. `npm run lint` in `web/` has no ESLint config in the repo to use.

`test/final-comprehensive.js`, `test/render-integration.js` and `test/score-debug.js` are manual scripts that call live services. CI does not run them.

## Bot commands

| Command | What it does |
|---|---|
| `/start`, `/help`, `/ping`, `/cancel` | Register, show help, check the bot, cancel a pending step |
| `/search <ticker or name>` | Find a stock: StockWisePro, then Yahoo, Brave, DuckDuckGo |
| `/score <ticker>` | Score, pillar breakdown, risk flags and feedback buttons |
| `/weights`, `/weights_set <category> <value>` | Change your own scoring weights |
| `/simulate <ticker> <days> [runs]` | Monte Carlo price simulation from two years of prices |
| `/metrics <ticker>` | Volatility, Sharpe ratio, drawdown, value at risk |
| `/news <ticker or topic>` | Headlines. Needs `BRAVE_API_KEY` |
| `/dcf <ticker>`, `/insider <ticker>` | FMP valuation and insider trades. Need `FMP_API_KEY` |
| `/watchlist`, `/watchlist_add <ticker>`, `/watchlist_remove <ticker>` | Your watchlist |
| `/portfolio` | Your portfolio from the StockWisePro API |
| `/mimic` | Pick an investor or a US Congress member, an ethics filter and an amount |
| `/experiment` | Asks for a formula, such as `pe_ratio < 20 and debt_to_equity < 0.5` |
| `/alert <ticker> <above\|below> <price>`, `/alerts` | Price alerts. Need the StockWisePro API |
| `/marketalerts` | Turn big-move alerts on or off |
| `/insights [ticker]`, `/explain <ticker>` | Recorded history, and a model-written summary of it |
| `/profile [email]`, `/language` | Your email and language |
| `/alpaca` | Alpaca account summary. Read-only, needs Alpaca keys |
| `/admin`, `/admin_export`, `/admin_export_scores`, `/admin_export_weights`, `/admin_learning`, `/admin_export_misses` | Admins only |

You can also send plain text or a portfolio screenshot. `/mimic` lists six investors and the first four Congress members from `data/congress_traders.json`.

## Web API

Everything is under `/api`, plus `GET /health`.

- Stocks: `GET /stocks/search`, `/stocks/quote/:ticker`, `/stocks/quotes`, `/stocks/metrics/:ticker`, `/stocks/trending`, `/stocks/screener`, `/stocks/indices`, `/stocks/historical/:ticker`, `/stocks/:ticker`, `/scores/:ticker`
- Live feed: `GET /live/feed`, `/live/history`, `/live/insights`, `/live/insights/explain`
- Portfolios: `GET /investors`, `POST /portfolio/mimic`, `POST /experiments`, `POST /screenshots`
- Accounts: `/auth/...`, `/watchlist`, `/alerts`
- WhatsApp: `POST /whatsapp`, a Twilio webhook that answers in TwiML

## Configuration

Names only. `src/config.ts` reads most of them.

- Required: `SESSION_SECRET` (or `JWT_SECRET`), and `WEBSITE_URL` in production
- Bot: `TELEGRAM_BOT_TOKEN`, `BOT_ADMIN_TELEGRAM_IDS`, `ALERT_CHECK_INTERVAL_MINUTES` (default 5)
- Server: `PORT` (default 3000), `HEALTH_PORT`, `DATA_DIR` (default `./data`), `WEB_CORS_ORIGINS`, `NODE_ENV`
- StockWisePro API: `STOCKWISE_API_BASE_URL`, `STOCKWISE_API_KEY`, `STOCKWISE_BOT_USER_EMAIL`, `STOCKWISE_BOT_USER_PASSWORD`
- Data: `FMP_API_KEY`, `BRAVE_API_KEY`, `DATABENTO_API_KEY`, `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`, `ALPACA_PAPER`
- Explanations: `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (default `openrouter/free`), then `OLLAMA_URL`, `OLLAMA_MODEL` (default `llama3.1`), `OLLAMA_API_KEY`
- Limits: `FMP_DAILY_LIMIT` (default 230), `BRAVE_MONTHLY_LIMIT` (default 900)
- Live feed: `LIVE_FEED_ENABLED` (default on), `LIVE_FEED_INTERVAL_MINUTES` (default 5)
- Database: `SQLITE_JOURNAL_MODE` (default `WAL`; use `DELETE` on a network disk)
- Cache: `REDIS_URL`, or `UPSTASH_REDIS_REST_URL` with `UPSTASH_REDIS_REST_TOKEN`. Web sessions use `REDIS_URL` only when Upstash is not set. Otherwise they stay in memory
- Other: `GOOGLE_VISION_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `ALPACA_BROKER_MODE`, `TELEGRAM_SET_COMMANDS` (`false` leaves the bot's command menu as it is)

## Data

Users, commands, feedback, alerts, chat messages and score history are kept in `bot_analytics.db` inside `DATA_DIR`. Admins can export commands, scores, weights and missed chat messages as CSV from Telegram, or query the file:

```bash
sqlite3 data/bot_analytics.db \
  "SELECT command, COUNT(*) FROM analytics_events GROUP BY command;"
```

## Layout

```
src/index.ts             starts the web server, then the bot and scheduled jobs
src/commands/            one file per bot command
src/services/openbox/    the scoring engine, ethics filter and verdict rule
src/services/            live feed, alerts, insights, mimic, screenshot reading
src/api/                 clients for Yahoo, FMP, Brave, DuckDuckGo, Databento, Alpaca, StockWisePro
src/web/                 Express server, API routes, sign-in, WhatsApp webhook
src/i18n/                bot translations
web/                     website (React, Vite, Tailwind)
data/                    stock list and investor rules
infra/aws/               AWS template and deploy script
test/                    server tests
docs/                    design notes from April 2026; parts describe plans, not the code
```

## Licence

`package.json` says MIT. The repo has no LICENSE file.
