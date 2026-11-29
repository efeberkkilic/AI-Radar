import assert from 'node:assert/strict';
import test from 'node:test';
import { createRefreshScheduler, trackNewsCollection, devRefreshPlugin } from '../scripts/dev-refresh.mjs';

test('collection stays busy until every source and translation finishes, including failure cleanup', async () => {
  for (const failed of [false, true]) {
    const states = []; let finish;
    const pending = trackNewsCollection(() => new Promise((resolve, reject) => {
      finish = () => failed ? reject(new Error('offline')) : resolve('complete');
    }), running => states.push(running));
    assert.deepEqual(states, [true]);
    await Promise.resolve(); assert.deepEqual(states, [true]);
    finish();
    if (failed) await assert.rejects(pending, /offline/);
    else assert.equal(await pending, 'complete');
    assert.deepEqual(states, [true, false]);
  }
});

test('new tabs can read collection status even when automatic collection is disabled', () => {
  const previous = process.env.AI_RADAR_DISABLE_DEV_REFRESH;
  process.env.AI_RADAR_DISABLE_DEV_REFRESH = '1';
  const handlers = new Map(); let onClose, response;
  try {
    devRefreshPlugin().configureServer({
      ws: { on: (event, handler) => handlers.set(event, handler), off: event => handlers.delete(event) },
      httpServer: { once: (_, handler) => { onClose = handler; } }
    });
    handlers.get('ai-radar:news-collection-status-request')({}, { send: data => { response = data; } });
    assert.deepEqual(response, { type: 'custom', event: 'ai-radar:news-collection-status', data: { running: false } });
    onClose(); assert.equal(handlers.size, 0);
  } finally {
    if (previous === undefined) delete process.env.AI_RADAR_DISABLE_DEV_REFRESH;
    else process.env.AI_RADAR_DISABLE_DEV_REFRESH = previous;
  }
});

test('local refresh runs immediately, repeats after six hours, and persists its cooldown across restarts', async () => {
  let time = 1000; let news = 0; let benchmarks = 0; let saved;
  const jobs = { news: async () => { news++; }, benchmarks: async () => { benchmarks++; } };
  const scheduler = createRefreshScheduler({ jobs, now: () => time, save: async state => { saved = structuredClone(state); } });
  await scheduler.tick();
  assert.deepEqual([news, benchmarks], [1, 1]);
  await scheduler.tick();
  const restarted = createRefreshScheduler({ jobs, state: saved, now: () => time });
  await restarted.tick();
  assert.deepEqual([news, benchmarks], [1, 1]);
  time += 6 * 3600000;
  await restarted.tick();
  assert.deepEqual([news, benchmarks], [2, 2]);
});

test('a failed source job preserves other refreshes, retries after 15 minutes, and never overlaps', async () => {
  let time = 0; let calls = 0; let benchmarks = 0; let release;
  const pending = new Promise(resolve => { release = resolve; });
  const scheduler = createRefreshScheduler({ now: () => time, log() {}, jobs: {
    news: async () => { calls++; await pending; throw new Error('offline'); },
    benchmarks: async () => { benchmarks++; }
  } });
  const first = scheduler.tick();
  await scheduler.tick();
  release(); await first;
  assert.deepEqual([calls, benchmarks], [1, 1]);
  await scheduler.tick(); assert.equal(calls, 1);
  time += 15 * 60000;
  await scheduler.tick(); assert.deepEqual([calls, benchmarks], [2, 1]);
  scheduler.stop(); time += 6 * 3600000;
  await scheduler.tick(); assert.equal(calls, 2);
});

test('translation backlog has its own 15-minute cadence without refetching news every time', async () => {
  let time = 0; let news = 0; let translations = 0;
  const scheduler = createRefreshScheduler({ now: () => time, intervals: { translations: 15 * 60000 }, jobs: {
    news: async () => { news++; }, translations: async () => { translations++; }
  } });
  await scheduler.tick(); time += 15 * 60000; await scheduler.tick();
  assert.deepEqual([news, translations], [1, 2]);
});

test('minute-by-minute news scans are not held by the default failure cooldown; benchmarks remain six-hourly', async () => {
  let time = 1000, news = 0, benchmarks = 0, saved;
  const jobs = { news: async () => { news++; }, benchmarks: async () => { benchmarks++; } };
  const options = { jobs, intervals: { news: 60_000 }, retryDelays: { news: 60_000 }, now: () => time };
  const first = createRefreshScheduler({ ...options, save: async value => { saved = structuredClone(value); } });
  await first.tick(); time += 59_999; await first.tick(); assert.equal(news, 1);
  time++; await createRefreshScheduler({ ...options, state: saved }).tick();
  assert.deepEqual([news, benchmarks], [2, 1]);
});

test('a long translation does not delay later news scans and jobs and state saves never overlap themselves', async () => {
  let time = 1000, scans = 0, translations = 0, release;
  let activeSaves = 0, peakSaves = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const scheduler = createRefreshScheduler({ now: () => time,
    intervals: { news: 60000, translations: 15000 },
    save: async () => { activeSaves++; peakSaves = Math.max(peakSaves, activeSaves); await Promise.resolve(); activeSaves--; },
    jobs: { news: async () => { scans++; }, translations: async () => { translations++; await gate; } }
  });
  const first = scheduler.tick();
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(scans, 1); assert.equal(translations, 1);
  time += 60000;
  await scheduler.tick();
  assert.equal(scans, 2); assert.equal(translations, 1, 'an in-flight translation never duplicates itself');
  release(); await first;
  assert.equal(peakSaves, 1);
  scheduler.stop();
});
