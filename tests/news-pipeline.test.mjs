import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSyndication, parseDeepSeekChangelog, parseKimiWhatsNew, parseArticleDescription, releaseDescription } from '../scripts/news/parsers.mjs';
import { HttpClient } from '../scripts/news/http.mjs';
import { collect, normalizeCandidate, isDuplicate, hasSimilarContent, classify } from '../scripts/news/pipeline.mjs';
import { writeIfChanged } from '../scripts/news/collect.mjs';
import { validateFeed, validDate, officialUrl, canonicalUrl } from '../shared/news-schema.mjs';
import kimi from '../scripts/news/adapters/kimi.mjs';
import meta from '../scripts/news/adapters/meta.mjs';
import { readSource } from '../scripts/news/adapters/common.mjs';

const now = new Date('2026-10-18T12:00:00Z');
const provider = { company: 'openai', product: 'OpenAI' };
const source = { id: 'test-official', type: 'rss', url: 'https://openai.com/news/rss.xml' };
const raw = { sourceId: 'official-item-1', title: 'Introducing GPT-6 with new capabilities', description: 'The new model supports image understanding and improved reasoning for complex tasks.', publishedAt: '2026-10-17T12:00:00Z', url: 'https://openai.com/index/test-release' };
const item = () => normalizeCandidate(raw, provider, source, now);
const feed = () => ({ verifiedAt: '2026-10-17', items: [] });
const rss = description => '<?xml version="1.0"?><rss><channel><item><guid>official-item-1</guid><title>' + raw.title + '</title><link>' + raw.url + '</link><pubDate>' + raw.publishedAt + '</pubDate><description><![CDATA[' + description + ']]></description></item></channel></rss>';

test('source checkpoints publish translations before the next provider and retain them in the final feed', async () => {
  const events = [];
  const second = { ...source, id: 'second', url: 'https://openai.com/second/rss.xml' };
  const result = await collect({ feed: feed(), now, providers: [{ ...provider, sources: [source, second] }],
    http: { get: async url => { events.push(url === source.url ? 'read-first' : 'read-second'); return { body: rss(raw.description) }; } },
    onSource: async progress => {
      events.push('checkpoint-' + progress.report.id);
      return { ...progress, feed: { ...progress.feed, items: progress.feed.items.map(item => ({ ...item,
        title: { ...item.title, tr: 'Kaynağa sadık çevrilmiş başlık' } })) } };
    } });
  assert.deepEqual(events, ['read-first', 'checkpoint-test-official', 'read-second', 'checkpoint-second']);
  assert.equal(result.feed.items[0].title.tr, 'Kaynağa sadık çevrilmiş başlık');
  assert.equal(result.added, 1);
});

test('a source checkpoint failure stops collection instead of hiding a persistence failure', async () => {
  await assert.rejects(collect({ feed: feed(), now, providers: [{ ...provider, sources: [source] }],
    http: { get: async () => ({ body: rss(raw.description) }) }, onSource: async () => { throw new Error('disk-full'); } }), /disk-full/);
});

test('RSS and Atom preserve publication date, stable IDs, content, and official URLs', () => {
  const parsed = parseSyndication(rss('<p>' + raw.description + '</p>'), source.url);
  assert.equal(parsed[0].sourceId, raw.sourceId);
  assert.equal(parsed[0].description, raw.description);
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>tag:test:1</id><title>New feature</title><link href="https://openai.com/index/feature"/><published>2026-10-17T00:00:00Z</published><updated>2026-10-18T00:00:00Z</updated><summary>Source description.</summary></entry></feed>';
  assert.equal(parseSyndication(atom, source.url)[0].publishedAt, '2026-10-17T00:00:00Z');
  assert.equal(parseSyndication(atom.replace(/<published>.*?<\/published>/, ''), source.url)[0].publishedAt, '');
});

test('rejects XML entities, malformed XML, and HTML masquerading as a feed', () => {
  for (const body of ['<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///private">]><rss/>', '<rss><item></rss>', '<html><body>Sign in</body></html>']) assert.throws(() => parseSyndication(body, source.url));
});

test('dated changelog sections remain separate even though they share a page URL', () => {
  const entries = parseDeepSeekChangelog('<article><h2 id="date-2026-10-17">Date: 2026-10-17</h2><h3>New model</h3><p>Model notes.</p><h2 id="date-2026-10-16">Date: 2026-10-16</h2><h3>API update</h3><p>API notes.</p></article>', 'https://api-docs.deepseek.com/updates/');
  assert.equal(entries.length, 2);
  assert.notEqual(canonicalUrl(entries[0].url), canonicalUrl(entries[1].url));
  assert.throws(() => parseDeepSeekChangelog('<html>Layout changed</html>', source.url));
});

test('release notes remove credits and boilerplate while retaining actual feature and fix descriptions', () => {
  const metadata = 'Minor Changes - #4159 0a3a2fb Thanks @RealKai42!';
  assert.equal(releaseDescription(metadata), '');
  const notes = '### Minor Changes\n\n- [#4159](https://github.com/org/repo/pull/4159) [`0a3a2fb`](https://github.com/org/repo/commit/0a3a2fb) Thanks [@RealKai42](https://github.com/RealKai42)! - Add an optional progress panel for running tasks.\n\n### Patch Changes\n- #3922 9df7a9c Thanks @sailist! - Fix messages appearing twice after resuming a session.';
  const cleaned = releaseDescription(notes);
  assert.doesNotMatch(cleaned, /Thanks|#4159|0a3a2fb|Minor Changes|Patch Changes/);
  assert.match(cleaned, /Add an optional progress panel/);
  assert.match(cleaned, /Fix messages appearing twice/);
  assert.equal(releaseDescription(cleaned), cleaned);
});

test('Kimi ignores routine patch releases, rejects metadata-only excerpts, and allows genuine features', () => {
  assert.equal(kimi.sources.some(source => source.type === 'github'), false);
  const source = { id: 'kimi-code', type: 'github', url: 'https://github.com/MoonshotAI/kimi-code/releases', allowedKinds: ['feature', 'model', 'api_update', 'pricing'] };
  const raw = { sourceId: 'MoonshotAI/kimi-code:123', title: 'Kimi Code v2.2.0', publishedAt: '2026-10-17T00:00:00Z', url: 'https://github.com/MoonshotAI/kimi-code/releases/tag/v2.2.0' };
  assert.throws(() => normalizeCandidate({ ...raw, description: 'Patch Changes - #3922 9df7a9c Thanks @sailist!' }, kimi, source, now));
  assert.equal(normalizeCandidate({ ...raw, description: 'Fix messages appearing twice in the chat after resuming a session.' }, kimi, source, now), null);
  const feature = normalizeCandidate({ ...raw, description: 'Add an optional progress panel for running tasks in the desktop app.' }, kimi, source, now);
  assert.equal(feature.kind, 'feature');
  assert.match(feature.summary.en, /progress panel/);
});

test('Kimi curated journal preserves exact dates, distinct product identities, and source-backed feature paragraphs', () => {
  const section = (product, version, date, id, text) => `<div class="wn-entry"><div class="wn-meta"><span class="wn-product">${product}</span><h2 id="${id}"><span class="ignore-header">${version}</span><span class="wn-date">${date}</span></h2></div><div class="wn-content"><h4>Remote Control</h4><p>${text} → <a href="/docs">Learn more</a></p></div></div>`;
  const description = 'Control the local agent from a phone while tasks continue running on your desktop computer.';
  const html = '<div class="vp-doc">' + section('Kimi Code Desktop', 'v1.1.0', 'October 14, 2026', 'desktop-1-1', description)
    + section('Kimi Code CLI', 'v2.2.0', 'October 14, 2026', 'cli-2-2', description)
    + section('Kimi Code CLI', 'v0.1.0', 'May 2026', 'historical', description) + '</div>';
  const entries = parseKimiWhatsNew(html, kimi.sources[0].url);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].publishedAt, '2026-10-14');
  assert.notEqual(entries[0].url, entries[1].url);
  assert.equal(entries[0].highlights[0], description);
  const normalized = normalizeCandidate(entries[0], kimi, kimi.sources[0], now);
  assert.equal(normalized.product, 'Kimi Code Desktop');
  assert.equal(normalized.audience, 'both');
  assert.deepEqual(normalized.highlights.en, [description]);
  assert.throws(() => parseKimiWhatsNew('<html>Changed layout</html>', kimi.sources[0].url));
  assert.throws(() => parseKimiWhatsNew(html.replace('October 14, 2026', 'Unknown date'), kimi.sources[0].url));
});

test('Meta RSS accepts AI model/product titles and excludes unrelated corporate stories', async () => {
  const source = meta.sources[0];
  const xml = '<rss><channel><item><guid>model</guid><title>Introducing Muse Wonder: Frontier Models for Agents</title><link>https://about.fb.com/news/2026/10/muse/</link><pubDate>2026-10-12T00:00:00Z</pubDate><description>Meta is introducing its most capable models for personal and professional agent tasks. The post Introducing Muse Wonder appeared first on Meta Newsroom.</description></item><item><guid>business</guid><title>New offices and partnerships</title><link>https://about.fb.com/news/2026/10/business/</link></item></channel></rss>';
  const entries = await readSource(source, { get: async () => ({ body: xml }) }, now);
  assert.equal(entries.length, 1); assert.doesNotMatch(entries[0].description, /appeared first/);
  assert.equal(normalizeCandidate(entries[0], meta, source, now).kind, 'model');
  assert.equal(officialUrl(entries[0].url, 'meta'), true);
  assert.equal(officialUrl('https://about.fb.com.evil.test/news', 'meta'), false);
});

test('missing RSS descriptions can use same-host official metadata without changing publication dates', async () => {
  const source = { id: 'mistral-news', type: 'rss', url: 'https://mistral.ai/news/rss', articleMetadata: true };
  const xml = '<rss><channel><item><guid>large4</guid><title>Introducing Mistral Large 4</title><link>https://mistral.ai/news/large-4/</link><pubDate>2026-10-06T12:00:00Z</pubDate><description></description></item></channel></rss>';
  const requests = [];
  const entries = await readSource(source, {
    assertRobots: async url => requests.push(url),
    get: async url => ({ body: url === source.url ? xml : '<meta property="og:description" content="Generic corporate platform tagline."><article><p>A new multimodal model for complex enterprise and coding tasks, now in public preview.</p></article>' })
  }, now);
  assert.equal(requests.length, 1);
  assert.equal(entries[0].publishedAt, '2026-10-06T12:00:00Z');
  assert.match(entries[0].description, /multimodal model/);
  assert.doesNotMatch(entries[0].description, /corporate platform/);
  assert.equal(entries[0].preview, true);
  const blocked = await readSource(source, { assertRobots: async () => { throw new Error('denied'); }, get: async () => ({ body: xml }) }, now);
  assert.equal(blocked[0].description, '');
  assert.equal(parseArticleDescription('<meta property="og:description" content="The most powerful enterprise AI platform.">', 'Introducing Mistral Large 4'), '');
});

test('bounded stable GitHub collection excludes drafts and prereleases', async () => {
  const source = { id: 'qwen-code', type: 'github', repo: 'QwenLM/qwen-code', product: 'Qwen Code', stableOnly: true, maxEntries: 2, releaseNamePattern: /^Release v/ };
  const releases = [
    { id: 1, prerelease: true }, { id: 2, draft: true }, { id: 3 }, { id: 4 }, { id: 5 }
  ].map(release => ({ ...release, name: release.id === 3 ? 'SDK TypeScript v0.1' : 'Release v1.0', body: 'Added support for a new model.', published_at: '2026-10-15T00:00:00Z', html_url: 'https://github.com/QwenLM/qwen-code/releases/tag/' + release.id }));
  let calls = 0;
  const entries = await readSource(source, { get: async () => { calls++; return { body: JSON.stringify(releases) }; } }, now);
  assert.equal(calls, 1); assert.equal(entries.length, 2); assert.equal(entries.truncated, true);
  assert.deepEqual(entries.map(item => item.sourceId), ['QwenLM/qwen-code:4', 'QwenLM/qwen-code:5']);
});

test('Qwen summaries prefer concrete user features over internal engineering bookkeeping', () => {
  const source = { id: 'qwen-code', type: 'github', preferFeatureExcerpt: true, url: 'https://github.com/QwenLM/qwen-code/releases' };
  const raw = { sourceId: 'release-1', title: 'Qwen Code: Release v1.0', publishedAt: '2026-10-17T00:00:00Z', url: 'https://github.com/QwenLM/qwen-code/releases/tag/v1.0',
    description: '- feat(managed-agent): internal journal-only fault gates for agent bookkeeping.\n- Add keyboard shortcuts for selecting and reviewing files in the terminal.' };
  const result = normalizeCandidate(raw, { company: 'qwen', product: 'Qwen Code' }, source, now);
  assert.equal(result.summary.en, 'Add keyboard shortcuts for selecting and reviewing files in the terminal.');
  assert.equal(normalizeCandidate({ ...raw, description: raw.description.split('\n')[0] }, { company: 'qwen', product: 'Qwen Code' }, source, now), null);
});

test('date and official-source validation rejects impossible, future, missing, and spoofed data', () => {
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('2024-02-29'), true);
  for (const publishedAt of ['', 'not-a-date', '2026-02-30', '2026-02-30T00:00:00Z', '2026-10-19T00:00:00Z']) assert.throws(() => normalizeCandidate({ ...raw, publishedAt }, provider, source, now));
  for (const url of ['https://openai.com.evil.test/news', 'http://openai.com/news', 'https://github.com/unofficial/model/releases/tag/v1']) assert.equal(officialUrl(url, 'openai'), false);
  assert.equal(officialUrl('https://github.com/openai/codex/releases/tag/v1', 'openai'), true);
  assert.throws(() => validateFeed({ ...feed(), items: [{ ...item(), date: '2026-02-30' }] }, { now }));
});

test('normalization uses extractive text, preserves original language, and does not infer rollout dates', () => {
  const normalized = item();
  assert.equal(normalized.summary.en, raw.description);
  assert.equal(normalized.title.tr, raw.title);
  assert.equal(normalized.provenance.translation, 'source-original');
  assert.match(normalized.releaseTiming.en, /not a confirmed availability date/);
  assert.equal(normalized.kind, 'model');
  assert.throws(() => normalizeCandidate({ ...raw, description: '' }, provider, source, now));
  assert.equal(normalizeCandidate({ ...raw, publishedAt: '2025-01-01' }, provider, source, now), null);
});

test('excerpts preserve decimal model versions, URLs, and complete release-note bullets', () => {
  const description = 'Introducing Gemini 3.8 Live with Live Avatar, which brings near real-time visual presence to conversational AI.';
  const gemini = normalizeCandidate({ ...raw, title: 'Introducing Gemini 3.8 Live', description, url: 'https://blog.google/products-and-platforms/products/gemini/live/' }, { company: 'gemini', product: 'Gemini' }, { ...source, url: 'https://blog.google/gemini/rss/' }, now);
  assert.equal(gemini.summary.en, description);
  const bullet = 'Fixed reading config.json and .env files when a command includes an exclamation mark (!).';
  const release = normalizeCandidate({ ...raw, title: 'Codex v1.0.0', description: '- ' + bullet + '\n- ' + 'Fixed another issue in the editor. '.repeat(20) }, provider, { ...source, type: 'github' }, now);
  assert.equal(release.summary.en, bullet);
});

test('classification distinguishes API, pricing, feature, and improvement; corporate news is held', () => {
  assert.equal(classify('API endpoint update', 'New endpoint support.'), 'api_update');
  assert.equal(classify('New pricing and lower prices', 'Details.'), 'pricing');
  assert.equal(classify('New feature for chat', 'Added support.'), 'feature');
  assert.equal(classify('Faster responses', 'Improved performance.'), 'improvement');
  assert.equal(classify('New funding round', 'Introducing a new model.'), null);
  assert.notEqual(classify('Mistral Inference v2', 'Released a model inference library with improvements.', { type: 'github' }), 'model');
});

test('deduplication uses canonical URL and source identity but never collapses different versions or same-source releases', () => {
  const a = item();
  a.summary.en += ' It also supports longer daily professional workflows.';
  assert.equal(isDuplicate(a, { ...a, url: a.url + '?utm_source=test' }), true);
  assert.equal(isDuplicate(a, { ...a, url: a.url + '-mirror' }), true);
  assert.equal(isDuplicate(a, { ...a, url: a.url + '-2', provenance: { ...a.provenance, sourceId: 'different-release' } }), false);
  const cross = { ...a, url: a.url + '-mirror', provenance: { ...a.provenance, adapterId: 'second-feed' } };
  assert.equal(isDuplicate(a, cross), false);
  assert.equal(hasSimilarContent(a, cross), true);
  assert.equal(isDuplicate(a, { ...cross, title: { ...a.title, en: a.title.en.replace('GPT-6', 'GPT-7') } }), false);
  assert.equal(hasSimilarContent(a, { ...cross, title: { ...a.title, en: a.title.en.replace('GPT-6', 'GPT-7') } }), false);
  assert.equal(isDuplicate(a, { ...cross, preview: true }), false);
});

test('partial source failures keep existing manual news; repeat scans are idempotent', async () => {
  const manual = { ...item(), id: 'manual-existing', url: raw.url + '-manual', title: { en: 'A separate editorial announcement', tr: 'Editoryal duyuru' }, provenance: undefined };
  const sources = [{ ...source, id: 'broken' }, source];
  const http = { get: async url => { if (url.includes('broken')) throw new Error('timeout'); return { body: rss(raw.description) }; } };
  sources[0].url = 'https://openai.com/broken';
  const first = await collect({ feed: { ...feed(), items: [manual] }, providers: [{ ...provider, sources }], http, now });
  assert.equal(first.reports[0].status, 'error');
  assert.equal(first.added, 1);
  assert.deepEqual(first.feed.items.find(entry => entry.id === manual.id), manual);
  const second = await collect({ feed: first.feed, review: first.review, providers: [{ ...provider, sources }], http, now: new Date('2026-10-18T13:00:00Z') });
  assert.deepEqual(second.feed, first.feed);
  assert.equal(second.added, 0);
});

test('unreliable descriptions are held; all failed sources leave the feed unchanged', async () => {
  const input = feed();
  const held = await collect({ feed: input, providers: [{ ...provider, sources: [source] }], http: { get: async () => ({ body: rss('Too short') }) }, now });
  assert.equal(held.added, 0); assert.equal(held.review.items.length, 1); assert.deepEqual(held.feed, input);
  const failed = await collect({ feed: input, providers: [{ ...provider, sources: [source] }], http: { get: async () => { throw new Error('offline'); } }, now });
  assert.deepEqual(failed.feed, input);
});

test('changed official source text refreshes automatic copy while manual/editorial copy remains intact', async () => {
  const automatic = item();
  const manual = { ...automatic, id: 'manual-owner', provenance: undefined };
  const editorial = { ...automatic, provenance: { ...automatic.provenance, translation: 'editorial' } };
  const description = 'The new model now supports improved image analysis and longer context for complex tasks.';
  const http = { get: async () => ({ body: rss(description) }) };
  for (const existing of [automatic, manual, editorial]) {
    const result = await collect({ feed: { ...feed(), items: [existing] }, providers: [{ ...provider, sources: [source] }], http, now });
    if (existing === automatic) {
      assert.equal(result.updated, 1); assert.equal(result.added, 0);
      assert.equal(result.feed.items[0].summary.en, description);
      assert.equal(result.feed.items[0].summary.tr, description);
    } else {
      assert.equal(result.updated, 0); assert.deepEqual(result.feed.items[0], existing);
    }
  }
});

test('a preview becoming stable updates release metadata without discarding verified translations', async () => {
  const github = { id: 'lifecycle-codex', type: 'github', repo: 'openai/codex', product: 'Codex', url: 'https://github.com/openai/codex/releases' };
  const release = { id: 123, name: 'v9.0.0', tag_name: 'v9.0.0', body: 'New feature: added support for longer coding workflows and local file tools.',
    published_at: '2026-10-17T12:00:00Z', html_url: 'https://github.com/openai/codex/releases/tag/lifecycle-fixture', draft: false, prerelease: true };
  const http = { get: async () => ({ body: JSON.stringify([release]) }) };
  const providers = [{ ...provider, sources: [github] }];
  const first = await collect({ feed: feed(), providers, http, now });
  const saved = structuredClone(first.feed);
  const original = { title: saved.items[0].title.en, summary: saved.items[0].summary.en, highlights: [...saved.items[0].highlights.en] };
  saved.items[0].title.tr = 'Kodlama iş akışları için yeni özellik';
  saved.items[0].provenance = { ...saved.items[0].provenance, translation: 'ai-edited', editing: {
    provider: 'gemini', model: 'fixture', promptVersion: 'fixture', sourceHash: '0'.repeat(64), original, evidence: {}, editedAt: now.toISOString()
  } };
  release.prerelease = false;
  release.published_at = '2026-10-18T08:00:00Z';
  const next = await collect({ feed: saved, providers, http, now });
  assert.equal(next.updated, 1);
  assert.equal(next.feed.items[0].preview, false);
  assert.equal(next.feed.items[0].date, '2026-10-18');
  assert.deepEqual(next.feed.items[0].title, saved.items[0].title);
  assert.deepEqual(next.feed.items[0].provenance, saved.items[0].provenance);
  const repeat = await collect({ feed: next.feed, providers, http, now });
  assert.equal(repeat.updated, 0);
  assert.equal(repeat.feed, next.feed);
  const editorial = structuredClone(saved);
  editorial.items[0].provenance.translation = 'editorial';
  const protectedResult = await collect({ feed: editorial, providers, http, now });
  assert.equal(protectedResult.updated, 0);
});

test('near-identical cross-source content is held for review instead of silently merged', async () => {
  const description = raw.description.replace(/\.$/, ' and longer daily professional workflows.');
  const existing = normalizeCandidate({ ...raw, description }, provider, { ...source, id: 'other-official-feed' }, now);
  existing.url += '-other';
  const input = { ...feed(), items: [existing] };
  const result = await collect({ feed: input, providers: [{ ...provider, sources: [source] }], http: { get: async () => ({ body: rss(description) }) }, now });
  assert.deepEqual(result.feed, input);
  assert.equal(result.reports[0].duplicates, 0);
  assert.equal(result.review.items[0].reason, 'possible-duplicate-needs-review');
});

test('GitHub rate-limit deferral persists across clients and prevents more requests', async () => {
  const cache = {}; let calls = 0;
  const url = 'https://api.github.com/repos/openai/codex/releases';
  const options = { github: true, allowedHosts: ['api.github.com'] };
  const fetchImpl = async () => { calls++; return new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 3600) } }); };
  await assert.rejects(new HttpClient({ cache, fetchImpl }).get(url, options), /Rate limit deferred/);
  await assert.rejects(new HttpClient({ cache, fetchImpl }).get(url, options), /Rate limit deferred/);
  assert.equal(calls, 1);
});

test('HTTP sends validators and reuses 304 bodies; 429 retries respect Retry-After', async () => {
  const url = 'https://openai.com/news/rss.xml'; const calls = []; const sleeps = []; let count = 0;
  const cache = {};
  const http = new HttpClient({ cache, minIntervalMs: 0, sleep: async ms => sleeps.push(ms), fetchImpl: async (url, options) => {
    calls.push(options);
    count++;
    if (count === 1) return new Response('feed', { headers: { etag: 'v1', 'last-modified': 'Sat, 17 Oct 2026 12:00:00 GMT' } });
    if (count === 2) return new Response(null, { status: 304 });
    if (count === 3) return new Response('', { status: 429, headers: { 'retry-after': '1' } });
    return new Response('new feed');
  } });
  await http.get(url, { allowedHosts: ['openai.com'] });
  assert.equal((await http.get(url, { allowedHosts: ['openai.com'] })).body, 'feed');
  assert.equal(calls[1].headers['If-None-Match'], 'v1');
  assert.ok(calls[1].headers['If-Modified-Since']);
  assert.equal((await http.get(url, { allowedHosts: ['openai.com'] })).body, 'new feed');
  assert.deepEqual(sleeps, [1000]);
});

test('HTTP timeout, excessive rate delay, redirect escape, and robots denial fail closed', async () => {
  const options = { allowedHosts: ['openai.com'] };
  const timeout = new HttpClient({ timeoutMs: 5, retries: 0, minIntervalMs: 0, fetchImpl: async (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))) });
  await assert.rejects(timeout.get(source.url, options), /openai\.com: timeout after 1 attempts?/);
  const limited = new HttpClient({ fetchImpl: async () => new Response('', { status: 429, headers: { 'retry-after': '3600' } }) });
  await assert.rejects(limited.get(source.url, options), /Rate limit deferred/);
  const redirect = new HttpClient({ minIntervalMs: 0, fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://evil.test/feed' } }) });
  await assert.rejects(redirect.get(source.url, options), /Disallowed redirect/);
  const robots = new HttpClient({ fetchImpl: async () => new Response('User-agent: *\nDisallow: /news') });
  await assert.rejects(robots.assertRobots(source.url), /Robots policy/);
  const invalidRobots = new HttpClient({ fetchImpl: async () => new Response('<html><body>Application shell</body></html>') });
  await assert.rejects(invalidRobots.assertRobots(source.url), /Invalid robots policy/);
});

test('unchanged output leaves file bytes and modification time untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-radar-news-'));
  try {
    const path = join(dir, 'feed.json');
    assert.equal(await writeIfChanged(path, feed()), true);
    const before = await stat(path); const bytes = await readFile(path, 'utf8');
    assert.equal(await writeIfChanged(path, feed()), false);
    assert.equal((await stat(path)).mtimeMs, before.mtimeMs);
    assert.equal(await readFile(path, 'utf8'), bytes);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
