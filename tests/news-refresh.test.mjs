import assert from 'node:assert/strict';
import test from 'node:test';
import { startNewsRefresh } from '../shared/news-refresh.mjs';
import { pollSource, sourceInterval, probeGitHub } from '../scripts/news/polling.mjs';
import { readSource } from '../scripts/news/adapters/common.mjs';
import { HttpClient } from '../scripts/news/http.mjs';
import { loadTsModule } from './load-ts-module.mjs';

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function browser(run) {
  let time = 0, id = 0, connected = true;
  const timers = new Map();
  const doc = new EventTarget(); doc.visibilityState = 'visible';
  const win = new EventTarget();
  const worker = startNewsRefresh({ run, doc, win, online: () => connected, now: () => time,
    schedule: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; },
    cancel: key => timers.delete(key) });
  return { doc, win, worker, timers, online: value => { connected = value; win.dispatchEvent(new Event(value ? 'online' : 'offline')); },
    async advance(ms) {
      const end = time + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        time = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      time = end; await flush();
    } };
}

test('open pages refresh every 30 seconds; focus and visibility resume without a request storm', async () => {
  let calls = 0;
  const b = browser(async () => { calls++; return true; });
  await flush(); assert.equal(calls, 1);
  await b.advance(30_000); assert.equal(calls, 2);
  for (let i = 0; i < 5; i++) b.win.dispatchEvent(new Event('focus'));
  await b.advance(4999); assert.equal(calls, 2);
  await b.advance(1); assert.equal(calls, 3);
  b.doc.visibilityState = 'hidden'; b.doc.dispatchEvent(new Event('visibilitychange'));
  await b.advance(60_000); assert.equal(calls, 3); assert.equal(b.timers.size, 0);
  b.doc.visibilityState = 'visible'; b.doc.dispatchEvent(new Event('visibilitychange'));
  await flush(); assert.equal(calls, 4);
  b.worker.stop(); assert.equal(b.timers.size, 0);
});

test('offline pages pause, failures back off, reconnect checks immediately, and stop aborts requests', async () => {
  let calls = 0, signal, pending;
  const b = browser(async value => { calls++; signal = value; if (pending) await pending; return false; });
  await flush(); await b.advance(59_999); assert.equal(calls, 1);
  await b.advance(1); assert.equal(calls, 2);
  await b.advance(119_999); assert.equal(calls, 2);
  await b.advance(1); assert.equal(calls, 3);
  b.online(false); await b.advance(600_000); assert.equal(calls, 3);
  let release; pending = new Promise(resolve => { release = resolve; });
  b.online(true); await flush(); assert.equal(calls, 4);
  b.worker.refresh(); b.worker.refresh(); await b.advance(60_000); assert.equal(calls, 4, 'never overlaps');
  b.worker.stop(); assert.equal(signal.aborted, true);
  release(); await flush(); assert.equal(b.timers.size, 0);
  b.win.dispatchEvent(new Event('focus')); assert.equal(calls, 4, 'listeners removed');
});

test('feed-change notification received during a fetch queues one subsequent check', async () => {
  let release, calls = 0;
  const b = browser(async () => { calls++; if (calls === 1) await new Promise(resolve => { release = resolve; }); return true; });
  b.worker.refresh(); b.worker.refresh(); release(); await flush();
  await b.advance(5000); assert.equal(calls, 2);
  b.worker.stop();
});

test('source pacing persists across workers and distinguishes feeds and changelogs', async () => {
  assert.equal(sourceInterval({ type: 'rss' }, false), 60_000);
  assert.equal(sourceInterval({ type: 'changelog' }, true), 300_000);
  assert.equal(sourceInterval({ type: 'github' }, true), 60_000);
  assert.equal(sourceInterval({ type: 'github' }, false), 60_000);
  const cache = {}; const source = { id: 'fixture', type: 'rss' }; let calls = 0;
  const read = async () => { calls++; return []; };
  await pollSource({ source, cache, now: new Date(0), read });
  assert.equal(await pollSource({ source, cache: structuredClone(cache), now: new Date(59_999), read }), null);
  await pollSource({ source, cache, now: new Date(60_000), read });
  assert.equal(calls, 2);
});

test('anonymous GitHub polling uses Atom changes to avoid repeated Releases API calls', async () => {
  const source = { id: 'codex', repo: 'openai/codex' }; let body = '<feed><entry>first</entry></feed>', calls = 0;
  const http = { cache: {}, get: async url => { assert.equal(url, 'https://github.com/openai/codex/releases.atom'); return { body }; } };
  const read = async () => { calls++; return ['release']; };
  assert.deepEqual(await probeGitHub({ source, http, incremental: false, read }), ['release']);
  assert.deepEqual(await probeGitHub({ source, http, incremental: true, read }), []);
  body = '<feed><entry>second</entry></feed>';
  assert.deepEqual(await probeGitHub({ source, http, incremental: true, read }), ['release']);
  assert.equal(calls, 2);
  await probeGitHub({ source, http, incremental: false, read }); assert.equal(calls, 3, 'full reconciliation bypasses probe');
  body = '<html>Blocked</html>';
  await assert.rejects(probeGitHub({ source, http, incremental: true, read }), /Invalid release change feed/);
});

test('source failures back off independently and GitHub gets a full reconciliation every six hours', async () => {
  const cache = {}; const source = { id: 'broken', type: 'rss' }; let calls = 0;
  const read = async () => { calls++; throw new Error('offline'); };
  await assert.rejects(pollSource({ source, cache, now: new Date(0), read }));
  await assert.rejects(pollSource({ source, cache, now: new Date(60_000), read }));
  assert.equal(await pollSource({ source, cache, now: new Date(120_000), read }), null);
  assert.equal(calls, 2);
  const modes = []; const github = { id: 'github', type: 'github' };
  const scan = async incremental => { modes.push(incremental); return []; };
  for (const time of [0, 60_000, 6 * 3600_000]) await pollSource({ source: github, authenticated: true, cache, now: new Date(time), read: scan });
  assert.deepEqual(modes, [false, true, false]);
});

test('incremental release polling stops at unchanged pages, while full scans still parse cached releases', async () => {
  const source = { type: 'github', repo: 'openai/codex', product: 'Codex' };
  const release = { id: 1, name: 'v1.0', body: 'Added a feature.', published_at: '2026-10-24T12:00:00Z', html_url: 'https://github.com/openai/codex/releases/tag/v1.0' };
  let calls = 0;
  const http = { get: async () => { calls++; return { cached: true, body: JSON.stringify([release]) }; } };
  assert.deepEqual(await readSource(source, http, new Date('2026-10-25'), { incremental: true }), []);
  assert.equal(calls, 1);
  assert.equal((await readSource(source, http, new Date('2026-10-25'))).length, 1);
});

test('GitHub credentials stay on its API and server-specified poll intervals survive client restarts', async () => {
  const cache = {}; const calls = []; const url = 'https://api.github.com/repos/openai/codex/releases';
  const fetchImpl = async (url, options) => { calls.push({ url, headers: options.headers }); return new Response('[]', { headers: { 'x-poll-interval': '120', etag: 'v1' } }); };
  await new HttpClient({ githubToken: 'fixture-secret', cache, fetchImpl }).get(url, { github: true, allowedHosts: ['api.github.com'] });
  assert.equal(calls[0].headers.Authorization, 'Bearer fixture-secret');
  const result = await new HttpClient({ githubToken: 'fixture-secret', cache, fetchImpl }).get(url, { github: true, allowedHosts: ['api.github.com'] });
  assert.equal(result.cached, true); assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(cache).includes('fixture-secret'));
});

test('unchanged browser feeds cause no storage rewrite; offline and aborted fetches keep local content', async () => {
  const { announcementService } = await import(await loadTsModule('../src/services/announcementService.ts', { BASE_URL: '/', DEV: true }));
  const { editorialFeed } = await import('./fixtures/editorial-feed.mjs');
  // Use a deterministic current cache, independent of a live worker replacing
  // the public feed between module compilation and this test's network response.
  await new Promise(resolve => setTimeout(resolve, 2));
  const feed = await editorialFeed();
  const oldFetch = globalThis.fetch, oldStorage = globalThis.localStorage;
  let writes = 0;
  globalThis.localStorage = { getItem: () => JSON.stringify(feed), setItem: () => { writes++; } };
  try {
    globalThis.fetch = async () => new Response(JSON.stringify(feed));
    const updates = [];
    assert.equal((await announcementService.fetchFeed(false, value => updates.push(value))).networkOk, true);
    assert.equal(writes, 0); assert.equal(updates.length, 1);
    globalThis.fetch = async () => new Response('', { status: 503 });
    const offline = await announcementService.fetchFeed();
    assert.equal(offline.networkOk, false); assert.equal(offline.items.length, feed.items.length);
    const controller = new AbortController(); controller.abort();
    globalThis.fetch = async () => new Response(JSON.stringify({ ...feed, updatedAt: new Date().toISOString() }));
    await announcementService.fetchFeed(false, () => { throw new Error('aborted callback'); }, controller.signal);
    assert.equal(writes, 0);
  } finally { globalThis.fetch = oldFetch; globalThis.localStorage = oldStorage; }
});
