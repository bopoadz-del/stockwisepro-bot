// One threshold source. Runs against the compiled server (npm run build first).
const assert = require('assert');
const fs = require('fs');
const path = require('path');

process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-test-secret-test-secret';
process.env.NODE_ENV = 'test';

const { verdictFor, BUY_FLOOR, HOLD_FLOOR } = require('../dist/services/openbox/verdict');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('✅', name);
}

test('score_40_to_44_reads_same_verdict_everywhere', () => {
  // The band the server and the website used to disagree on.
  for (let score = 40; score <= 44; score++) assert.strictEqual(verdictFor(score), 'sell', `score ${score}`);
  assert.strictEqual(verdictFor(HOLD_FLOOR), 'hold');
  assert.strictEqual(verdictFor(BUY_FLOOR - 1), 'hold');
  assert.strictEqual(verdictFor(BUY_FLOOR), 'buy');
  assert.strictEqual(verdictFor(0), 'sell');

  // "Everywhere": no file but verdict.ts may turn a score into a verdict.
  const offenders = [];
  // A numeric comparison and a verdict literal on one line: a threshold.
  const inline = /(>=|<=|>|<)\s*\d+[^\n]*['"`](buy|hold|sell)['"`]/;
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'dist' && entry.name !== '__tests__') walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/verdict\.ts$/.test(full)) {
        fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
          if (inline.test(line)) offenders.push(`${path.relative(process.cwd(), full)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  })(path.join(__dirname, '..', 'src'));
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
          if (inline.test(line)) offenders.push(`${path.relative(process.cwd(), full)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  })(path.join(__dirname, '..', 'web', 'src'));
  assert.deepStrictEqual(offenders, [], 'a verdict is derived outside verdict.ts:\n' + offenders.join('\n'));
});

test('no_score_means_no_verdict', () => {
  assert.strictEqual(verdictFor(null), null);
  assert.strictEqual(verdictFor(undefined), null);
  assert.strictEqual(verdictFor(NaN), null);
});

console.log(`\nverdict: ${passed} passed`);
