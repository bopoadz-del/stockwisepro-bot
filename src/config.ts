import dotenv from 'dotenv';
import path from 'path';
import { logger } from './utils/logger';

dotenv.config();

const parsedInterval = parseInt(process.env.ALERT_CHECK_INTERVAL_MINUTES || '5', 10);
const alertInterval = Number.isNaN(parsedInterval) ? 5 : Math.min(Math.max(parsedInterval, 1), 60);

// Render's blueprint `fromService ... property: host` yields a bare hostname with
// no scheme, so accept both that and a fully-qualified URL.
function normalizeWebsiteUrl(raw?: string): string {
  const value = (raw || '').trim().replace(/\/+$/, '');
  if (!value) return '';
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;

  // A host with no dot is not reachable — Render's `property: host` was
  // observed yielding the bare service name, which turned into
  // "https://stockwisepro-bot-web". Prefer no button over a dead one; that is
  // what returning '' does at both call sites.
  const host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  if (!host.includes('.')) return '';

  return url;
}

export const config = {
  telegramToken: process.env.TELEGRAM_BOT_TOKEN || '',
  // No default host: an address baked into source outlives the service behind it.
  stockwiseApiBaseUrl: (process.env.STOCKWISE_API_BASE_URL || '').trim().replace(/\/+$/, ''),
  stockwiseApiKey: process.env.STOCKWISE_API_KEY || '',
  braveApiKey: process.env.BRAVE_API_KEY || '',
  dataDir: process.env.DATA_DIR || './data',
  adminTelegramIds: (process.env.BOT_ADMIN_TELEGRAM_IDS || '').split(',').map(id => id.trim()).filter(Boolean),
  alertCheckIntervalMinutes: alertInterval,
  stockwiseBotEmail: process.env.STOCKWISE_BOT_USER_EMAIL || '',
  stockwiseBotPassword: process.env.STOCKWISE_BOT_USER_PASSWORD || '',
  port: parseInt(process.env.PORT || process.env.HEALTH_PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databentoApiKey: process.env.DATABENTO_API_KEY || '',
  redisUrl: process.env.REDIS_URL || '',
  upstashRedisRestUrl: process.env.UPSTASH_REDIS_REST_URL || '',
  upstashRedisRestToken: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  alpacaApiKey: process.env.ALPACA_API_KEY || '',
  alpacaSecretKey: process.env.ALPACA_SECRET_KEY || '',
  alpacaPaper: (process.env.ALPACA_PAPER || 'true').toLowerCase() === 'true',
  fmpApiKey: process.env.FMP_API_KEY || '',
  jwtSecret: process.env.JWT_SECRET || '',
  sessionSecret: process.env.SESSION_SECRET || process.env.JWT_SECRET || '',
  webCorsOrigins: (process.env.WEB_CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  websiteUrl: normalizeWebsiteUrl(process.env.WEBSITE_URL),
  ollamaUrl: (process.env.OLLAMA_URL || '').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL || 'llama3.1',
  ollamaApiKey: process.env.OLLAMA_API_KEY || '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'openrouter/free',
};

// A missing or malformed Telegram token disables the bot; it does not stop the
// process. index.ts already treats bot.launch() failure as survivable — it starts
// the web server at Step 7, before launching at Step 8, and logs and continues on
// 401. Throwing here contradicted that: it killed the process at import, so an
// unset or revoked token took the whole website down with the bot.
if (!config.telegramToken) {
  logger.warn(
    'TELEGRAM_BOT_TOKEN is not set. The Telegram bot is disabled; the web server ' +
    'and API still start. Set it in the environment to enable the bot.'
  );
} else if (!/^\d+:[A-Za-z0-9_-]+$/.test(config.telegramToken)) {
  logger.warn(
    'TELEGRAM_BOT_TOKEN appears to be malformed. Expected format: <numbers>:<alphanumeric-string>. ' +
    'The Telegram bot will not start; verify your token from @BotFather. The web server still starts.'
  );
}

export const DB_PATH = path.resolve(config.dataDir, 'bot_analytics.db');

if (isNaN(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('PORT/HEALTH_PORT must be a valid port number (1-65535)');
}

if (!config.sessionSecret) {
  throw new Error('SESSION_SECRET (or JWT_SECRET) is required. Generate one with: openssl rand -base64 48');
}

// WEBSITE_URL comes from the environment only. In production a missing or
// unusable value stops the process: the bot's /start and /profile buttons link
// to it, and a deploy that silently drops them (or points them at a host that
// no longer exists) is worse than one that refuses to start.
if (config.nodeEnv === 'production' && !config.websiteUrl) {
  throw new Error(
    'WEBSITE_URL is required in production and must be a full hostname ' +
    '(for example https://app.example.com). It is read from the environment only; ' +
    `received: ${JSON.stringify(process.env.WEBSITE_URL ?? null)}`
  );
}

/**
 * Warn — never throw — when WEBSITE_URL does not answer. Called once the web
 * server is listening, because the site is usually this same process.
 */
export async function warnIfWebsiteUnreachable(
  url: string = config.websiteUrl,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetchImpl(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10000) });
    if (res.status >= 200 && res.status < 400) return true;
    logger.warn(`WEBSITE_URL ${url} answered HTTP ${res.status} to a HEAD request; links to it may be dead.`);
  } catch (err) {
    logger.warn(`WEBSITE_URL ${url} could not be reached: ${String(err)}`);
  }
  return false;
}
