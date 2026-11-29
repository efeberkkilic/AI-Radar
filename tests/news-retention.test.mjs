import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, writeFile, mkdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getMonthWindow, isWithinNewsWindow, pruneNewsFeed, pruneNewsReview } from '../shared/news-retention.mjs';
import { pruneStoredNews } from '../scripts/news/retention.mjs';
import { collect, normalizeCandidate } from '../scripts/news/pipeline.mjs';
import { editorialFeed } from './fixtures/editorial-feed.mjs';
import { loadTsModule } from './load-ts-module.mjs';

const now = new Date('2026-10-31T12:00:00Z');
const base = (await editorialFeed(now)).items.find(item => item.company === 'openai');
const sample = (id, date, automatic = false) => ({ ...structuredClone(base), id, date,
  ...(automatic ? { provenance: { mode: 'automatic', verification: 'official-source', adapterId: 'openai-rss', sourceId: id,
    sourceUrl: 'https://openai.com/news/rss.xml', translation: 'source-original' } } : {}) });
const feed = (...items) => ({ verifiedAt: '2026-10-01', updatedAt: '2026-10-30T12:00:00Z', items });

test('retention uses the inclusive UTC calendar-month window across short months, leap years and year boundaries', () => {
  for (const [at, from] of [['2026-10-31T23:59:59Z', '2026-09-30'], ['2026-03-31T01:00:00Z', '2026-02-28'],
    ['2024-03-31T23:00:00Z', '2024-02-29'], ['2026-01-31T12:00:00Z', '2025-12-31']]) {
    const clock = new Date(at);
    assert.equal(getMonthWindow(clock).from, from);
    assert.equal(isWithinNewsWindow(from, clock), true);
    assert.equal(isWithinNewsWindow(new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10), clock), false);
  }
  assert.equal(isWithinNewsWindow('2026-11-01', now), false);
  assert.equal(isWithinNewsWindow('2026-02-30', now), false);
});

test('expired manual and automatic news are removed without altering current records or verification, with stable no-op timestamps', () => {
  const input = feed(sample('old-manual', '2026-09-29'), sample('old-auto', '2026-08-31', true),
    sample('boundary', '2026-09-30'), sample('today', '2026-10-31', true));
  const original = structuredClone(input);
  const browser = pruneNewsFeed(input, now);
  assert.deepEqual(browser.items.map(item => item.id), ['boundary', 'today']);
  assert.equal(browser.updatedAt, input.updatedAt, 'local expiry must not pretend the source became newer');
  const published = pruneNewsFeed(input, now, { stamp: true });
  assert.equal(published.updatedAt, now.toISOString());
  assert.equal(published.verifiedAt, input.verifiedAt);
  assert.deepEqual(input, original);
  assert.equal(pruneNewsFeed(published, new Date('2026-10-31T13:00:00Z'), { stamp: true }), published);
});

test('review cleanup removes only reliably expired entries and preserves boundary, unknown and impossible dates', () => {
  const review = { items: [
    { id: 'old', publishedAt: '2026-09-29T23:59:59Z' }, { id: 'boundary', publishedAt: '2026-09-30T00:00:00Z' },
    { id: 'missing' }, { id: 'invalid', publishedAt: 'unknown' }, { id: 'impossible', publishedAt: '2026-02-30' }
  ] };
  const next = pruneNewsReview(review, now);
  assert.deepEqual(next.items.map(item => item.id), ['boundary', 'missing', 'invalid', 'impossible']);
  assert.equal(pruneNewsReview(next, now), next);
  assert.equal(review.items.length, 5);
});

test('source normalization cannot reimport expired news even within the former 35-day lookback', () => {
  const provider = { company: 'openai', product: 'OpenAI' };
  const source = { id: 'retention-source', type: 'rss', url: 'https://openai.com/news/rss.xml' };
  const raw = { sourceId: 'new-feature', title: 'New feature: added image support',
    description: 'The application now supports sharing an image directly in a conversation.', url: base.url };
  assert.equal(normalizeCandidate({ ...raw, publishedAt: '2026-09-29T23:59:59Z' }, provider, source, now), null);
  assert.equal(normalizeCandidate({ ...raw, publishedAt: '2026-09-30T00:00:00Z' }, provider, source, now).date, '2026-09-30');
});

test('all failed or deferred sources still expire old records, while retaining valid recent news', async () => {
  const input = feed(sample('old', '2026-09-29'), sample('recent', '2026-10-01'));
  const source = { id: 'offline', type: 'rss', url: 'https://openai.com/news/rss.xml' };
  const options = { feed: input, now, providers: [{ company: 'openai', product: 'OpenAI', sources: [source] }],
    review: { items: [{ id: 'expired-review', publishedAt: '2026-09-29' }] } };
  const result = await collect({ ...options, http: { get: async () => { throw new Error('offline'); } } });
  assert.equal(result.reports[0].status, 'error');
  assert.deepEqual(result.feed.items.map(item => item.id), ['recent']);
  assert.deepEqual(result.review.items, []);
  assert.equal(input.items.length, 2);
  const deferred = await collect({ ...options, poll: true, http: { cache: { $sourceScans: { offline: { nextAt: now.getTime() + 60000 } } } } });
  assert.equal(deferred.reports[0].status, 'deferred');
  assert.deepEqual(deferred.feed.items.map(item => item.id), ['recent']);
});

test('disk cleanup prunes public JSON without generating embedded news and leaves unchanged files untouched', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ai-radar-retention-'));
  try {
    await mkdir(join(rootDir, 'public/data'), { recursive: true }); await mkdir(join(rootDir, 'data'), { recursive: true });
    const path = join(rootDir, 'public/data/announcements.json');
    await writeFile(path, JSON.stringify(feed(sample('old', '2026-09-29'), sample('current', '2026-09-30'))));
    await writeFile(join(rootDir, 'data/news-review.json'), JSON.stringify({ items: [{ id: 'old-review', publishedAt: '2026-09-01' }, { id: 'keep-review' }] }));
    const first = await pruneStoredNews({ rootDir, now });
    assert.equal(first.removed, 1); assert.equal(first.removedReview, 1);
    const bytes = await readFile(path, 'utf8'), modified = (await stat(path)).mtimeMs;
    await assert.rejects(readFile(join(rootDir, 'src/data/announcements.json'), 'utf8'), { code: 'ENOENT' });
    assert.equal(JSON.parse(bytes).verifiedAt, '2026-10-01');
    const next = await pruneStoredNews({ rootDir, now: new Date('2026-10-31T14:00:00Z') });
    assert.equal(next.removed, 0); assert.equal(next.removedReview, 0);
    assert.equal(await readFile(path, 'utf8'), bytes); assert.equal((await stat(path)).mtimeMs, modified);
    const dry = await pruneStoredNews({ rootDir, now: new Date('2026-12-01T00:00:00Z'), write: false });
    assert.equal(dry.feed.items.length, 0); assert.equal(await readFile(path, 'utf8'), bytes);
    await pruneStoredNews({ rootDir, now: new Date('2026-12-01T00:00:00Z') });
    assert.equal(JSON.parse(await readFile(path, 'utf8')).items.length, 0);
    const invalid = JSON.stringify(feed({ ...sample('bad', '2026-09-01'), url: 'https://unofficial.example/' }));
    await writeFile(path, invalid);
    await assert.rejects(pruneStoredNews({ rootDir, now }));
    assert.equal(await readFile(path, 'utf8'), invalid, 'an invalid source is not silently deleted');
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

const { announcementService, createAnnouncementService, parseAnnouncementFeed } = await import(await loadTsModule('../src/services/announcementService.ts'));
test('an open page reuses prepared cards and expires them across UTC midnight even with a stale endpoint', async () => {
  let time = new Date('2026-10-31T23:59:59Z');
  const service = createAnnouncementService(() => time);
  const payload = JSON.stringify(feed(sample('boundary', '2026-09-30'), sample('keep', '2026-10-01')), null, 2);
  const oldStorage = globalThis.localStorage, oldFetch = globalThis.fetch;
  let reads = 0, stored = payload;
  try {
    globalThis.localStorage = { getItem() { reads++; return stored; }, setItem(_, value) { stored = value; } };
    globalThis.fetch = async () => new Response(payload);
    const initial = service.readLocalFeed();
    assert.equal(initial.items.length, 2);
    assert.equal((await service.fetchFeed()).items, initial.items);
    assert.equal((await service.fetchFeed()).items, initial.items);
    time = new Date('2026-11-01T00:00:01Z');
    const retained = service.readLocalFeed();
    assert.deepEqual(retained.items.map(item => item.id), ['keep']);
    assert.deepEqual(JSON.parse(stored).items.map(item => item.id), ['keep']);
    assert.equal((await service.fetchFeed()).items, retained.items);
    assert.equal(reads, 1);
  } finally { globalThis.localStorage = oldStorage; globalThis.fetch = oldFetch; }
});
test('old remote snapshots are filtered without inventing a newer source timestamp', () => {
  const input = feed(sample('expired', '2026-09-29'), sample('current', '2026-09-30'));
  const result = parseAnnouncementFeed(input, now);
  assert.deepEqual(result.items.map(item => item.id), ['current']);
  assert.equal(result.updatedAt, input.updatedAt);
});

test('browser cache physically expires old entries, never rewrites unchanged cache and works when writes are blocked', async () => {
  const oldStorage = globalThis.localStorage, oldFetch = globalThis.fetch;
  const clock = new Date(); const from = getMonthWindow(clock).from;
  const oldDate = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
  const input = { verifiedAt: from, updatedAt: clock.toISOString(), items: [sample('expired-cache', oldDate), sample('current-cache', from)] };
  try {
    let stored = JSON.stringify(input), writes = 0;
    globalThis.localStorage = { getItem: () => stored, setItem: (_, value) => { writes++; stored = value; } };
    announcementService.readLocalFeed();
    assert.deepEqual(JSON.parse(stored).items.map(item => item.id), ['current-cache']);
    assert.equal(JSON.parse(stored).updatedAt, input.updatedAt);
    announcementService.readLocalFeed(); assert.equal(writes, 1);
    globalThis.fetch = async () => { throw new Error('offline'); };
    const result = await announcementService.fetchFeed();
    assert.ok(!result.items.some(item => item.id === 'expired-cache'));
    globalThis.localStorage = { getItem: () => JSON.stringify(input), setItem() { throw new Error('storage is read-only'); } };
    assert.ok(!announcementService.readLocalFeed().items.some(item => item.id === 'expired-cache'));
  } finally { globalThis.localStorage = oldStorage; globalThis.fetch = oldFetch; }
});
