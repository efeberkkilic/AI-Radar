import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { loadTsModule } from './load-ts-module.mjs';
import { editorialFeed } from './fixtures/editorial-feed.mjs';

const { parseAnnouncementFeed, formatAnnouncement, createAnnouncementService } = await import(await loadTsModule('../src/services/announcementService.ts'));
const feed = await editorialFeed();
const copy = () => structuredClone(feed);

test('the editorial feed covers all seven companies with official, bilingual announcements', () => {
  const parsed = parseAnnouncementFeed(feed);
  assert.deepEqual([...new Set(parsed.items.filter(item => !item.provenance).map(item => item.company))].sort(),
    ['anthropic', 'deepseek', 'gemini', 'grok', 'kimi', 'meta', 'openai']);
  assert.ok(parsed.items.filter(item => !item.provenance).every(item => !/SDK|bugfix|chore:/i.test(item.title.en)));
});

test('rejects unofficial, insecure, or credential-bearing source URLs', () => {
  for (const url of ['https://example.com/news', 'http://blog.google/news', 'https://user:pass@blog.google/news', 'https://blog.google.evil.example/news']) {
    const invalid = copy();
    invalid.items[0].url = url;
    assert.throws(() => parseAnnouncementFeed(invalid));
  }
});

test('rejects duplicate IDs, missing translations, unknown kinds, and future announcements', () => {
  for (const mutate of [
    data => data.items.push(data.items[0]),
    data => { data.items[0].impact.tr = ''; },
    data => { data.items[0].highlights.tr = []; },
    data => { data.items[0].releaseTiming.en = ''; },
    data => { data.items[0].kind = 'sdk-patch'; },
    data => { data.items[0].date = '2099-01-01'; }
  ]) {
    const invalid = copy();
    mutate(invalid);
    assert.throws(() => parseAnnouncementFeed(invalid));
  }
});

test('preserves key features, release timing, source, and Turkish content in cards', () => {
  for (const announcement of feed.items) {
    const item = formatAnnouncement(announcement);
    assert.equal(item.translatedTitle, announcement.title.tr);
    assert.equal(item.developerImpactTr, announcement.impact.tr);
    assert.equal(item.availabilityEn, announcement.availability.en);
    assert.deepEqual(item.highlightsTr, announcement.highlights.tr);
    assert.deepEqual(item.highlightsEn, announcement.highlights.en);
    assert.equal(item.releaseTimingTr, announcement.releaseTiming.tr);
    assert.equal(item.releaseTimingEn, announcement.releaseTiming.en);
    assert.equal(item.htmlUrl, announcement.url);
    assert.equal(item.sourceKind, 'announcement');
    assert.equal(item.importanceLevel, { model: 3, feature: 2, improvement: 1, api_update: 2, pricing: 1 }[announcement.kind]);
    assert.equal(item.prerelease, Boolean(announcement.preview));
  }
  assert.equal(formatAnnouncement({ ...feed.items[0], preview: true }).prerelease, true);
});

test('fetches the local selection and sorts actual announcement dates newest first', async () => {
  const announcementService = createAnnouncementService();
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, text: async () => JSON.stringify(copy()) };
  };
  try {
    const result = await announcementService.fetchFeed(true);
    assert.equal(result.verifiedAt, feed.verifiedAt);
    assert.equal(requests[0].url, '/data/announcements.json');
    assert.equal(requests[0].options.cache, 'reload');
    const dates = result.items.map(item => item.publishedAt);
    assert.deepEqual(dates, [...dates].sort().reverse());
  } finally { globalThis.fetch = originalFetch; }
});

test('first visits have no embedded news and report network failure without fabricating content', async () => {
  const announcementService = createAnnouncementService();
  const originalFetch = globalThis.fetch, originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    assert.deepEqual(announcementService.readLocalFeed(), { items: [], verifiedAt: null });
    const result = await announcementService.fetchFeed();
    assert.equal(result.items.length, 0); assert.equal(result.networkOk, false); assert.equal(result.verifiedAt, null);
  } finally { globalThis.fetch = originalFetch; globalThis.localStorage = originalStorage; }
});

test('first-visit news is fetched from JSON and appears before a slow remote response', async () => {
  const announcementService = createAnnouncementService();
  const originalFetch = globalThis.fetch;
  const updates = []; let releaseRemote; let localReady;
  const localEmitted = new Promise(resolve => { localReady = resolve; });
  const fresh = copy();
  fresh.updatedAt = new Date().toISOString();
  fresh.items[0].title.en += ' [fresh-local]';
  globalThis.fetch = async url => String(url).startsWith('https:')
    ? new Promise(resolve => { releaseRemote = () => resolve({ ok: false, status: 404 }); })
    : { ok: true, text: async () => JSON.stringify(fresh) };
  try {
    assert.equal(announcementService.readLocalFeed().items.length, 0);
    let finished = false;
    const pending = announcementService.fetchFeed(false, result => {
      updates.push(result);
      if (result.items.some(item => item.title.includes('[fresh-local]'))) localReady();
    }).then(result => { finished = true; return result; });
    assert.equal(updates.length, 0, 'there is no embedded news before a JSON response');
    await localEmitted;
    assert.equal(finished, false, 'fresh local news must not wait for GitHub');
    releaseRemote(); await pending;
    assert.ok(updates.at(-1).items.some(item => item.title.includes('[fresh-local]')));
  } finally { releaseRemote?.(); globalThis.fetch = originalFetch; }
});

test('a newer remote feed is used; invalid remote data falls back to a valid local JSON response', async () => {
  const announcementService = createAnnouncementService();
  const originalFetch = globalThis.fetch;
  const remote = copy();
  remote.items = remote.items.map(item => ({ ...item, title: { ...item.title, en: item.title.en + ' [remote]' } }));
  remote.updatedAt = new Date().toISOString();
  globalThis.fetch = async url => ({ ok: true, text: async () => JSON.stringify(String(url).startsWith('https:') ? remote : feed) });
  try {
    assert.ok((await announcementService.fetchFeed()).items.every(item => item.title.endsWith('[remote]')));
    globalThis.fetch = async url => ({ ok: true, text: async () => String(url).startsWith('https:') ? '{"items":[]}' : JSON.stringify(feed) });
    assert.ok((await createAnnouncementService().fetchFeed()).items.every(item => !item.title.endsWith('[remote]')));
  } finally { globalThis.fetch = originalFetch; }
});

test('saved news is emitted synchronously and remains available when both endpoints fail', async () => {
  const announcementService = createAnnouncementService();
  const oldFetch = globalThis.fetch, oldStorage = globalThis.localStorage;
  const releases = []; let finish;
  const response = new Promise(resolve => { finish = resolve; });
  globalThis.localStorage = { getItem: () => JSON.stringify(feed), setItem() {} };
  globalThis.fetch = async () => response;
  try {
    const pending = announcementService.fetchFeed(false, value => releases.push(value));
    assert.equal(releases.length, 1);
    assert.equal(releases[0].items.length, feed.items.length);
    finish(new Response('', { status: 503 }));
    const result = await pending;
    assert.equal(result.networkOk, false); assert.equal(result.items.length, feed.items.length);
  } finally { finish?.(new Response('', { status: 503 })); globalThis.fetch = oldFetch; globalThis.localStorage = oldStorage; }
});

test('first-visit UI loads from JSON without waiting for remote fallback, uses saved news offline, and recovers directly after an initial error', async () => {
  const { App } = await import(await loadTsModule('../src/App.tsx'));
  const { ThemeProvider } = await import(await loadTsModule('../src/context/ThemeContext.tsx'));
  const { LanguageProvider } = await import(await loadTsModule('../src/context/LanguageContext.tsx'));
  const { NewNewsNotice } = await import(await loadTsModule('../src/components/common/NewNewsNotice.tsx'));
  const old = { fetch: globalThis.fetch, storage: globalThis.localStorage, window: globalThis.window, document: globalThis.document, now: Date.now };
  let renderer, localReady, remoteReady, elapsed = 0;
  const values = new Map();
  const windowEvents = new Map();
  const tree = () => React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App)));
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  try {
    globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    globalThis.document = { title: '', body: { style: { overflow: '' } }, querySelector: () => null,
      documentElement: { lang: '', classList: { add() {}, remove() {} } }, addEventListener() {}, removeEventListener() {} };
    globalThis.window = { setInterval: () => 1, clearInterval() {}, clearTimeout() {}, addEventListener: (event, handler) => windowEvents.set(event, handler), removeEventListener: event => windowEvents.delete(event),
      matchMedia: query => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }) };
    Date.now = () => old.now() + elapsed;
    globalThis.fetch = async url => new Promise(resolve => {
      if (String(url).startsWith('https:')) remoteReady = resolve; else localReady = resolve;
    });
    await act(async () => { renderer = create(tree()); await tick(); });
    assert.equal(renderer.root.findAllByType('article').length, 0);
    assert.match(JSON.stringify(renderer.toJSON()), /Ürün ve model duyuruları yükleniyor/);
    await act(async () => { localReady(new Response(JSON.stringify(feed))); await tick(); });
    assert.ok(renderer.root.findAllByType('article').length > 0, 'local JSON renders while remote is still pending');
    assert.doesNotMatch(JSON.stringify(renderer.toJSON()), /Ürün ve model duyuruları yükleniyor/);
    await act(async () => { remoteReady(new Response('', { status: 404 })); await tick(); });
    const initialCards = renderer.root.findAllByType('article').length;
    elapsed += 6000;
    await act(async () => { windowEvents.get('focus')(); await tick(); });
    const newer = copy();
    newer.items.unshift({ ...newer.items[0], id: 'notice-batch-first', preview: false });
    await act(async () => { localReady(new Response(JSON.stringify(newer))); await tick(); });
    let notice = renderer.root.findByType(NewNewsNotice);
    assert.equal(notice.props.count, 1);
    assert.equal(notice.props.loading, true, 'a partial response shows collection progress rather than a final count');
    assert.equal(renderer.root.findAllByType('article').length, initialCards, 'existing cards remain stable during collection');
    newer.items.unshift({ ...newer.items[0], id: 'notice-batch-second' });
    await act(async () => { remoteReady(new Response(JSON.stringify(newer))); await tick(); });
    notice = renderer.root.findByType(NewNewsNotice);
    assert.equal(notice.props.count, 2);
    assert.equal(notice.props.loading, false, 'the final count appears after all responses settle');
    elapsed += 6000;
    await act(async () => { windowEvents.get('focus')(); await tick(); });
    assert.equal(renderer.root.findByType(NewNewsNotice).props.loading, true);
    await act(async () => { localReady(new Response('', { status: 503 })); remoteReady(new Response('', { status: 503 })); await tick(); });
    assert.equal(renderer.root.findByType(NewNewsNotice).props.loading, false, 'failures cannot leave the notice busy');
    assert.equal(renderer.root.findByType(NewNewsNotice).props.count, 2, 'a failed refresh preserves announcements already collected');
    act(() => renderer.unmount()); renderer = null;

    globalThis.fetch = async () => { throw new Error('offline'); };
    act(() => { renderer = create(tree()); });
    assert.ok(renderer.root.findAllByType('article').length > 0, 'returning visitors see cached cards synchronously');
    await act(async () => { await tick(); });
    assert.match(JSON.stringify(renderer.toJSON()), /Önceki içerikler gösteriliyor/);
    act(() => renderer.unmount()); renderer = null;

    values.clear();
    await act(async () => { renderer = create(tree()); await tick(); });
    assert.equal(renderer.root.findAllByType('article').length, 0);
    assert.match(JSON.stringify(renderer.toJSON()), /Duyurular yüklenemedi/);
    globalThis.fetch = async () => new Response(JSON.stringify(feed));
    elapsed += 6000;
    await act(async () => {
      renderer.root.findAllByType('button').find(button => button.children.includes('Tekrar dene')).props.onClick();
      await tick();
    });
    assert.ok(renderer.root.findAllByType('article').length > 0);
    assert.equal(renderer.root.findByType(NewNewsNotice).props.count, 0, 'the first successful response is shown directly after retry');
  } finally {
    localReady?.(new Response('', { status: 503 })); remoteReady?.(new Response('', { status: 503 }));
    if (renderer) act(() => renderer.unmount());
    globalThis.fetch = old.fetch; globalThis.localStorage = old.storage; globalThis.window = old.window; globalThis.document = old.document; Date.now = old.now;
  }
});
