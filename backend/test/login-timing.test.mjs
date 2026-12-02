import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const API_URL = process.env.API_URL ?? 'http://localhost:4242';
const KNOWN_EMAIL = process.env.TEST_KNOWN_EMAIL;
const PASSWORD = 'IntentionallyWrongPassword123!';
const SAMPLES = 12;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

async function measureLogin(email) {
  const start = performance.now();
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password: PASSWORD,
    }),
  });

  const duration = performance.now() - start;
  await response.text();
  assert.equal(response.status, 401);
  return duration;
}

test('Known and unknown emails have comparable login times', async () => {
  assert.ok(KNOWN_EMAIL, 'TEST_KNOWN_EMAIL must be defined');

  const unknownEmail = `unknown-${Date.now()}@area.dev`;

  const knownTimes = [];
  const unknownTimes = [];

  await measureLogin(KNOWN_EMAIL);
  await measureLogin(unknownEmail);

  for (let i = 0; i < SAMPLES; i++) {
    if (i % 2 === 0) {
      knownTimes.push(await measureLogin(KNOWN_EMAIL));
      unknownTimes.push(await measureLogin(unknownEmail));
    } else {
      unknownTimes.push(await measureLogin(unknownEmail));
      knownTimes.push(await measureLogin(KNOWN_EMAIL));
    }
  }

  const knownMedian = median(knownTimes);
  const unknownMedian = median(unknownTimes);
  const ratio =
    Math.max(knownMedian, unknownMedian) /
    Math.max(Math.min(knownMedian, unknownMedian), 0.001);

  console.log('\nLogin timing results:');
  console.log(`Known email:   ${knownMedian.toFixed(2)} ms`);
  console.log(`Unknown email: ${unknownMedian.toFixed(2)} ms`);
  console.log(`Ratio:         ${ratio.toFixed(2)}x`);
  assert.ok(
    ratio < 3,
    `Login timing difference is too large: ${ratio.toFixed(2)}x`,
  );
});
