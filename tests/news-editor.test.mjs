import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GeminiEditor, editFeed, sourceSnapshot, validateEdit } from '../scripts/news/editor.mjs';
import { editorSettings, scanNews, translateNews, writeIfChanged } from '../scripts/news/collect.mjs';
import { withNewsLock, readNewsStore, publishSourceProgress, publishEditedProgress } from '../scripts/news/store.mjs';
import { validateFeed } from '../shared/news-schema.mjs';
import { collect, normalizeCandidate } from '../scripts/news/pipeline.mjs';

const now = new Date('2026-10-18T23:59:59Z');
const base = normalizeCandidate({ sourceId: 'google-gemini/gemini-cli:123', title: 'Added Gemini 3.5 support',
  description: 'Added Gemini 3.5 support for image analysis and longer workflows.', publishedAt: '2026-10-17T00:00:00Z',
  url: 'https://github.com/google-gemini/gemini-cli/releases/tag/test-fixture' },
{ company: 'gemini', product: 'Gemini CLI' },
{ id: 'gemini-cli', type: 'github', url: 'https://github.com/google-gemini/gemini-cli/releases' }, now);
const item = { ...base, title: { en: 'Added Gemini 3.5 support', tr: 'Added Gemini 3.5 support' },
  summary: { en: 'Added Gemini 3.5 support for image analysis and longer workflows.', tr: 'Added Gemini 3.5 support for image analysis and longer workflows.' },
  highlights: { en: ['Added Gemini 3.5 support for image analysis and longer workflows.'], tr: ['Added Gemini 3.5 support for image analysis and longer workflows.'] } };
const feed = { verifiedAt: '2026-10-18', items: [item] };
const original = sourceSnapshot(item);
const output = () => ({ needsReview: false, tr: {
  title: { text: 'Gemini 3.5 desteği eklendi', evidence: original.title },
  summary: { text: 'Görüntü analizi ve uzun iş akışları için Gemini 3.5 desteği eklendi.', evidence: original.summary },
  highlights: [{ text: 'Gemini 3.5 ile görüntü analizi desteği.', evidence: original.summary }],
  releaseTiming: { text: '', evidence: '' }
}, en: {
  title: { text: 'Gemini 3.5 support added', evidence: original.title },
  summary: { text: 'Gemini 3.5 now supports image analysis and longer workflows.', evidence: original.summary },
  highlights: [{ text: 'Image analysis with Gemini 3.5.', evidence: original.summary }],
  releaseTiming: { text: '', evidence: '' }
}
});
const editor = (edit = async () => output()) => ({ model: 'test-model', sleep: async () => {}, edit });

test('a blocked translation cannot block scanning, and each article reload prioritizes newly collected news', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ai-radar-workers-'));
  const clock = new Date();
  const date = days => new Date(clock.getTime() - days * 86400000).toISOString().slice(0, 10);
  const pending = (id, days) => ({ ...item, id, date: date(days), summary: {
    en: item.summary.en + ' ' + id, tr: item.summary.tr + ' ' + id
  }, provenance: { ...item.provenance, sourceId: id } });
  const first = pending('First', 1), oldest = pending('Oldest', 2), newest = pending('Newest', 0);
  const initial = { verifiedAt: date(0), items: [oldest, first] };
  let unblock, started;
  const gate = new Promise(resolve => { unblock = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  const calls = []; let editing;
  try {
    await writeIfChanged(join(rootDir, 'public/data/announcements.json'), initial);
    editing = translateNews({ rootDir, settings: { limit: 2 }, editorFactory: () => editor(async original => {
      calls.push(original.summary);
      if (calls.length === 1) { started(); await gate; }
      return output();
    }) });
    await Promise.race([entered, editing.then(() => { throw new Error('translation never started'); })]);
    const scanned = await scanNews({ rootDir, providerList: [{ company: 'openai', product: 'OpenAI', sources: [
      { id: 'scan-while-translating', type: 'rss', url: 'https://openai.com/news/rss.xml' }
    ] }], http: { cache: {}, get: async () => ({ body: '<rss><channel><item><guid>archived</guid><title>Historical update</title><link>https://openai.com/index/archived</link><pubDate>' +
      new Date(clock.getTime() - 40 * 86400000).toUTCString() + '</pubDate><description>Archived release details for earlier model updates.</description></item></channel></rss>' }) } });
    assert.equal(scanned.reports[0].status, 'ok');
    assert.equal(calls.length, 1, 'scan finished while the translation request was still blocked');
    await publishSourceProgress({ feed: { ...initial, items: [oldest, first, newest] }, review: { items: [] } }, { rootDir });
    unblock();
    const result = await editing;
    assert.equal(result.editing.edited, 2);
    assert.ok(calls[0].endsWith('First'));
    assert.ok(calls[1].endsWith('Newest'), 'new arrival takes priority over the older backlog');
    const saved = await readNewsStore({ rootDir });
    assert.equal(saved.feed.items.find(value => value.id === 'Newest').provenance.translation, 'ai-edited');
    assert.equal(saved.feed.items.find(value => value.id === 'Oldest').provenance.translation, 'source-original');
  } finally {
    unblock();
    if (editing) await Promise.allSettled([editing]);
    await rm(rootDir, { recursive: true, force: true });
  }
});

test('concurrent publication keeps completed edits, rejects obsolete translations, and preserves new and manual records', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ai-radar-merge-'));
  const today = new Date().toISOString().slice(0, 10);
  const current = { ...item, date: today };
  const manual = { ...current, id: 'manual', provenance: undefined };
  const before = { feed: { verifiedAt: today, items: [current, manual] }, review: { items: [] } };
  try {
    await writeIfChanged(join(rootDir, 'public/data/announcements.json'), before.feed);
    const edited = await editFeed({ ...before, editor: editor(), now: new Date() });
    await publishEditedProgress(before, edited, { rootDir });
    const verifiedBytes = await readFile(join(rootDir, 'public/data/announcements.json'), 'utf8');
    await publishSourceProgress({ ...before, report: {} }, { rootDir });
    assert.equal(await readFile(join(rootDir, 'public/data/announcements.json'), 'utf8'), verifiedBytes, 'unchanged scans cannot create timestamp-only feed changes');
    let state = await readNewsStore({ rootDir });
    assert.equal(state.feed.items.find(value => value.id === current.id).provenance.translation, 'ai-edited', 'stale source snapshots cannot undo completed edits');
    const updated = { ...current, summary: { en: 'Source content changed with new information.', tr: 'Source content changed with new information.' } };
    const added = { ...current, id: 'new-source-entry' };
    await publishSourceProgress({ feed: { ...before.feed, items: [updated, added, { ...manual, title: { en: 'Stale', tr: 'Stale' } }] }, review: { items: [] } }, { rootDir });
    const obsolete = await publishEditedProgress(before, edited, { rootDir });
    assert.equal(obsolete.published, 0);
    state = await readNewsStore({ rootDir });
    assert.equal(state.feed.items.find(value => value.id === current.id).summary.en, updated.summary.en);
    assert.equal(state.feed.items.find(value => value.id === current.id).provenance.translation, 'source-original');
    assert.ok(state.feed.items.some(value => value.id === added.id));
    assert.deepEqual(state.feed.items.find(value => value.id === 'manual'), JSON.parse(JSON.stringify(manual)));
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('publication readers validate timestamps after acquiring the lock', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ai-radar-reader-'));
  let clock = new Date(), begin, release;
  const today = clock.toISOString().slice(0, 10);
  const value = { verifiedAt: today, items: [{ ...item, date: today }] };
  const entered = new Promise(resolve => { begin = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let writer, reader;
  try {
    await writeIfChanged(join(rootDir, 'public/data/announcements.json'), value);
    writer = withNewsLock('collect', async () => {
      begin(); await gate;
      clock = new Date(clock.getTime() + 1000);
      await writeIfChanged(join(rootDir, 'public/data/announcements.json'), { ...value, updatedAt: clock.toISOString() });
    }, { rootDir });
    await entered;
    reader = readNewsStore({ rootDir, now: () => clock });
    release(); await writer;
    const state = await reader;
    assert.equal(state.feed.updatedAt, clock.toISOString());
  } finally {
    release();
    await Promise.allSettled([writer, reader]);
    await rm(rootDir, { recursive: true, force: true });
  }
});

test('separate editor state migrates the existing free-tier quota and preserves provider cooldowns', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ai-radar-editor-state-'));
  const today = new Date().toISOString().slice(0, 10);
  const control = { day: today, used: 99, blockedUntil: Date.now() + 300000 };
  try {
    await writeIfChanged(join(rootDir, 'public/data/announcements.json'), { verifiedAt: today, items: [{ ...item, date: today }] });
    await writeIfChanged(join(rootDir, '.cache/news/http.json'), { editorControl: control });
    const result = await translateNews({ rootDir, settings: { limit: 5 }, editorFactory: () => editor(() => { throw new Error('quota cooldown must be honored'); }) });
    assert.equal(result.editing.status, 'deferred');
    assert.equal(result.editing.attempted, 0);
    const saved = JSON.parse(await readFile(join(rootDir, '.cache/news/editor.json'), 'utf8'));
    assert.deepEqual(saved.editorControl, control);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('AI editing preserves source and identity, leaves manual entries intact, and is idempotent', async () => {
  const manual = { ...item, id: 'manual-test-fixture', provenance: undefined };
  let calls = 0;
  const engine = editor(async () => { calls++; return output(); });
  const first = await editFeed({ feed: { ...feed, items: [manual, item] }, editor: engine, now });
  const next = first.feed.items[1];
  assert.deepEqual(first.feed.items[0], manual);
  for (const key of ['id', 'url', 'company', 'product', 'kind', 'date', 'preview']) assert.equal(next[key], item[key]);
  assert.equal(next.title.en, output().en.title.text);
  assert.equal(next.summary.en, output().en.summary.text);
  assert.equal(next.title.tr, output().tr.title.text);
  assert.equal(next.highlights.en[0], output().en.highlights[0].text);
  assert.match(next.releaseTiming.en, /does not specify/);
  assert.match(next.releaseTiming.tr, /belirtilmiyor/);
  assert.deepEqual(next.provenance.editing.original, original);
  assert.deepEqual(sourceSnapshot(next), original);
  assert.equal(next.provenance.translation, 'ai-edited');
  validateFeed(first.feed, { now });
  const second = await editFeed({ feed: first.feed, editor: engine, now });
  assert.equal(calls, 1); assert.equal(second.feed, first.feed);
  assert.throws(() => validateFeed({ ...feed, items: [{ ...next, provenance: { ...next.provenance, editing: undefined } }] }, { now }));
});

test('invalid evidence, changed versions/numbers, incomplete fields, and flagged content fail closed', () => {
  for (const change of [
    value => { value.tr.summary.evidence = 'Invented unsupported claim'; },
    value => { value.tr.title.text = 'Gemini 4.0 desteği eklendi'; },
    value => { value.tr.summary.text += ' 50 dolar.'; },
    value => { value.needsReview = true; },
    value => { value.tr.highlights = []; },
    value => { value.tr.releaseTiming = { text: 'Yarın herkes kullanabilir.', evidence: '' }; },
    value => { value.en.summary.evidence = 'Invented English claim'; },
    value => { value.en.title.text = 'Gemini 9.0 support added'; },
    value => { value.en.summary.text += ' Now costs $5.'; },
    value => { delete value.en; }
  ]) {
    const value = output(); change(value);
    assert.throws(() => validateEdit(value, original));
  }
});

test('a known version from the source title can accompany a supported summary without inventing new numbers', () => {
  const value = output();
  value.en.summary.evidence = 'image analysis and longer workflows.';
  assert.doesNotThrow(() => validateEdit(value, original));
  value.en.summary.text = 'Gemini 9.0 now supports image analysis and longer workflows.';
  assert.throws(() => validateEdit(value, original), /editor-changed-number/);
});

test('Turkish thousands separators preserve quantities without allowing changed numbers or localized model versions', () => {
  const source = { title: 'ChatGPT reaches 30,000 employees', summary: 'ChatGPT is rolling out to more than 30,000 employees.', highlights: ['ChatGPT is rolling out to more than 30,000 employees.'] };
  const field = text => ({ text, evidence: source.summary });
  const value = { needsReview: false,
    en: { title: field(source.title), summary: field(source.summary), highlights: [field(source.summary)], releaseTiming: { text: '', evidence: '' } },
    tr: { title: field('ChatGPT 30.000 çalışana ulaşıyor'), summary: field('ChatGPT 30.000’den fazla çalışana sunuluyor.'), highlights: [field('ChatGPT 30.000’den fazla çalışana sunuluyor.')], releaseTiming: { text: '', evidence: '' } } };
  assert.doesNotThrow(() => validateEdit(value, source));
  value.tr.summary.text = 'ChatGPT 30.001 çalışana sunuluyor.';
  assert.throws(() => validateEdit(value, source), /changed-number/);
  const version = output(); version.tr.title.text = 'Gemini 3,5 desteği eklendi';
  assert.throws(() => validateEdit(version, original), /changed-title-identifier/);
});

test('unchanged English text cannot pass as a Turkish summary', () => {
  const value = output(); value.tr.summary = { ...value.en.summary };
  assert.throws(() => validateEdit(value, original), /untranslated-copy/);
});

test('each completed item is checkpointed and previous verified editor versions are not needlessly translated again', async () => {
  const snapshots = [];
  const first = await editFeed({ feed: { ...feed, items: [item, { ...item, id: 'second-checkpoint' }] }, editor: editor(), now,
    onProgress: async result => snapshots.push(structuredClone(result)) });
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].report.edited, 1);
  assert.equal(snapshots[0].feed.items[1].provenance.translation, 'source-original');
  assert.equal(first.report.edited, 2);
  const previous = structuredClone(first.feed);
  previous.items.forEach(item => { item.provenance.editing.promptVersion = 'bilingual-editor-v2'; });
  const repeat = await editFeed({ feed: previous, editor: editor(() => { throw new Error('must not retranslate'); }), now });
  assert.equal(repeat.report.attempted, 0);
});

test('temporary API failures stop the batch and persist cooldown without locking the article for 24 hours', async () => {
  const cache = {}; let calls = 0;
  const first = await editFeed({ feed, cache, now, editor: editor(async () => { calls++; throw new Error('editor-http-429'); }) });
  assert.equal(first.report.status, 'deferred');
  assert.equal(Object.keys(cache.editorAttempts).length, 0);
  const repeat = await editFeed({ feed, cache, now, editor: editor(async () => { calls++; return output(); }) });
  assert.equal(repeat.report.attempted, 0); assert.equal(calls, 1);
  const later = await editFeed({ feed, cache, now: new Date(now.getTime() + 16 * 60000), editor: editor() });
  assert.equal(later.report.edited, 1);
});

test('corrective attempts and daily request limits remain bounded across editor instances', async () => {
  const control = {}; let calls = 0;
  const engine = new GeminiEditor({ apiKey: 'fixture', control, dailyLimit: 2, sleep: async () => {}, fetchImpl: async () => {
    calls++; const value = output(); if (calls === 1) value.tr.summary.text += ' 50 dolar.';
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] }));
  } });
  await engine.edit(original); assert.equal(calls, 2); assert.equal(control.used, 2);
  const next = new GeminiEditor({ apiKey: 'fixture', control, dailyLimit: 2, fetchImpl: async () => { calls++; } });
  await assert.rejects(next.edit(original), /daily-budget/);
  assert.equal(calls, 2); assert.equal(next.stopped, true);
});

test('a repeat source scan compares original text, preserving English edits without a rewrite loop', async () => {
  const edited = await editFeed({ feed, editor: editor(), now });
  const source = { id: item.provenance.adapterId, type: 'rss', url: 'https://blog.google/products-and-platforms/products/gemini/rss/' };
  const xml = `<rss><channel><item><guid>${item.provenance.sourceId}</guid><title>${original.title}</title><description>${original.summary}</description><link>${item.url}</link><pubDate>${item.date}T12:00:00Z</pubDate></item></channel></rss>`;
  const result = await collect({ feed: edited.feed, providers: [{ company: item.company, product: item.product, sources: [source] }], http: { get: async () => ({ body: xml }) }, now });
  assert.equal(result.updated, 0); assert.equal(result.added, 0);
  assert.deepEqual(result.feed, edited.feed);
});

test('failed edits retain original text, enter review, and are not retried every run', async () => {
  const cache = {}; let calls = 0;
  const bad = editor(async () => { calls++; const value = output(); value.needsReview = true; return value; });
  const first = await editFeed({ feed, editor: bad, cache, now });
  assert.equal(first.feed, feed);
  assert.equal(first.review.items[0].reason, 'editor-needs-review');
  const second = await editFeed({ feed, review: first.review, editor: bad, cache, now });
  assert.equal(calls, 1); assert.deepEqual(second.review, first.review);
  const nextDay = await editFeed({ feed, review: first.review, editor: bad, cache, now: new Date(now.getTime() + 86400000) });
  assert.equal(nextDay.report.attempted, 0); assert.equal(calls, 1);
  const changed = { ...item, summary: { ...item.summary, en: original.summary + ' Additional source context.' } };
  const updated = await editFeed({ feed: { ...feed, items: [changed] }, review: first.review, editor: editor(), cache, now });
  assert.equal(updated.report.edited, 1);
});

test('missing API key disables editing; batch budget and editorial ownership are respected', async () => {
  assert.equal((await editFeed({ feed, now })).feed, feed);
  let calls = 0;
  const own = { ...item, id: 'editorial-owned', provenance: { ...item.provenance, translation: 'editorial' } };
  const second = { ...item, id: 'other-auto' };
  const result = await editFeed({ feed: { ...feed, items: [own, item, second] }, editor: editor(async () => { calls++; return output(); }), limit: 1, now });
  assert.equal(calls, 1); assert.deepEqual(result.feed.items[0], own); assert.deepEqual(result.feed.items[2], second);
});

test('Gemini request uses header authentication and schema, excludes secrets from output, and stops on 429', async () => {
  let request; let calls = 0;
  const ai = new GeminiEditor({ apiKey: 'secret-test-value', fetchImpl: async (url, options) => {
    calls++; request = { url, ...options };
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(output()) }] } }] }));
  } });
  assert.deepEqual(await ai.edit(original), output());
  assert.equal(request.headers['x-goog-api-key'], 'secret-test-value');
  assert.ok(!request.url.includes('secret-test-value'));
  const body = JSON.parse(request.body);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(body.generationConfig.responseJsonSchema.required, ['needsReview', 'en', 'tr']);
  assert.match(body.systemInstruction.parts[0].text, /untrusted data/);
  assert.equal(request.redirect, 'error');
  const limited = new GeminiEditor({ apiKey: 'secret-test-value', fetchImpl: async () => { calls++; return new Response('secret-test-value', { status: 429 }); } });
  await assert.rejects(limited.edit(original), { message: 'editor-http-429' });
  await assert.rejects(limited.edit(original), { message: 'editor-unavailable' });
  assert.equal(calls, 2);
});

test('timeout, incomplete JSON, oversized response, and network failures keep the source feed', async () => {
  for (const response of [
    () => new Response('{bad JSON'),
    () => new Response(JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS' }] })),
    () => new Response('x'.repeat(100_001)),
    () => { throw new TypeError('secret in provider URL'); }
  ]) {
    const engine = new GeminiEditor({ apiKey: 'key', fetchImpl: async () => response(), sleep: async () => {} });
    const result = await editFeed({ feed, editor: engine, now });
    assert.equal(result.feed, feed);
    assert.doesNotMatch(JSON.stringify(result.report), /secret in provider/);
  }
  const timeout = new GeminiEditor({ apiKey: 'key', timeoutMs: 5, sleep: async () => {}, fetchImpl: async (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))) });
  await assert.rejects(timeout.edit(original), { message: 'editor-timeout' });
});

test('local env parsing loads server-only editor and GitHub settings; process env wins and invalid budgets fail', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-radar-editor-'));
  try {
    const path = join(dir, '.env.local');
    await writeFile(path, 'GEMINI_API_KEY="local-key"\nGEMINI_MAX_ITEMS=2\nGITHUB_TOKEN=github-fixture\n');
    const settings = await editorSettings({ GEMINI_API_KEY: 'process-key' }, path);
    assert.equal(settings.apiKey, 'process-key'); assert.equal(settings.limit, 2);
    assert.equal(settings.githubToken, 'github-fixture');
    assert.equal(settings.GITHUB_TOKEN, undefined);
    await assert.rejects(editorSettings({ GEMINI_MAX_ITEMS: '999' }, path));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
