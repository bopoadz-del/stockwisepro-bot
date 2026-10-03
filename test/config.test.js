// WEBSITE_URL is environment-only, and production refuses to start without it.
// Each case loads the compiled config in a fresh process (npm run build first).
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');

const CONFIG = path.join(__dirname, '..', 'dist', 'config.js');

function load(env) {
  const clean = { ...process.env };
  for (const key of ['WEBSITE_URL', 'NODE_ENV', 'STOCKWISE_API_BASE_URL']) delete clean[key];
  return spawnSync(
    process.execPath,
    ['-e', `const { config } = require(${JSON.stringify(CONFIG)}); console.log('URL=' + config.websiteUrl + '|API=' + config.stockwiseApiBaseUrl);`],
    {
      // An empty cwd so no stray .env supplies the value under test.
      cwd: require('os').tmpdir(),
      env: { ...clean, SESSION_SECRET: 'test-secret-test-secret-test-secret', DOTENV_CONFIG_PATH: path.join(require('os').tmpdir(), 'no-such.env'), ...env },
      encoding: 'utf8',
    }
  );
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('✅', name);
}

test('config_fails_loud_without_WEBSITE_URL_in_production', () => {
  const missing = load({ NODE_ENV: 'production' });
  assert.notStrictEqual(missing.status, 0, 'production must not start without WEBSITE_URL');
  assert.match(missing.stderr, /WEBSITE_URL is required in production/);

  const noTld = load({ NODE_ENV: 'production', WEBSITE_URL: 'stockwisepro-bot-web' });
  assert.notStrictEqual(noTld.status, 0, 'a host with no dot is not a website');
  assert.match(noTld.stderr, /WEBSITE_URL is required in production/);

  const ok = load({ NODE_ENV: 'production', WEBSITE_URL: 'https://app.example.com/' });
  assert.strictEqual(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /URL=https:\/\/app\.example\.com\|/);
});

test('website_url_is_optional_outside_production', () => {
  const dev = load({ NODE_ENV: 'development' });
  assert.strictEqual(dev.status, 0, dev.stderr);
  assert.match(dev.stdout, /URL=\|/);
});

test('no_hostname_is_baked_into_source', () => {
  const dev = load({ NODE_ENV: 'development' });
  assert.match(dev.stdout, /\|API=$/m, 'STOCKWISE_API_BASE_URL must have no default host');
});

console.log(`\nconfig: ${passed} passed`);
