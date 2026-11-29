import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { create, act } from 'react-test-renderer';
import { creatorCompany, validateBenchmarks, validateCodingAgents, rankBenchmarks, benchmarkScale } from '../shared/benchmark-schema.mjs';
import { collectBenchmarks, normalizeModel, benchmarkKey } from '../scripts/benchmarks/collect.mjs';
import { loadTsModule } from './load-ts-module.mjs';
import { editorialFeed } from './fixtures/editorial-feed.mjs';

const now = new Date('2026-10-01T12:00:00Z');
const raw = (id, creator, intelligence, coding) => ({ id, name: id, slug: id, release_date: '2026-09-01', model_creator: { name: creator },
  evaluations: { artificial_analysis_intelligence_index: intelligence, artificial_analysis_coding_index: coding } });
const page = (data, current = 1, pages = 1, version = 4.3) => ({ intelligence_index_version: version, data,
  pagination: { page: current, total_pages: pages, page_size: 200, has_more: current < pages } });
const response = value => new Response(JSON.stringify(value));
const options = fetchImpl => ({ apiKey: 'test-secret-do-not-publish', fetchImpl, wait: async () => {}, now });

test('free API pagination collects only tracked creators, preserves null/zero, and never publishes the key', async () => {
  const requests = [];
  const data = [page([raw('test-a', 'OpenAI', 0, null), raw('other', 'Other company', 99, 99)], 1, 2),
    page([raw('test-b', 'Moonshot AI', 55.5, 42)], 2, 2)];
  const feed = await collectBenchmarks(options(async (url, config) => { requests.push({ url, config }); return response(data[requests.length - 1]); }));
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /\/api\/v2\/language\/models\/free\?page=1$/);
  assert.equal(requests[0].config.headers['x-api-key'], 'test-secret-do-not-publish');
  assert.equal(requests[0].config.redirect, 'error');
  assert.equal(feed.models.length, 2);
  assert.equal(feed.models[0].intelligence, 0); assert.equal(feed.models[0].coding, null);
  assert.equal(feed.models[1].company, 'kimi');
  assert.doesNotMatch(JSON.stringify(feed), /test-secret-do-not-publish/);
  validateBenchmarks(feed);
});

test('known creators map to company filters without reassigning unknown or derivative developers', () => {
  for (const [name, company] of [['OpenAI', 'openai'], ['Google', 'gemini'], ['Anthropic', 'anthropic'], ['DeepSeek', 'deepseek'], ['xAI', 'grok'],
    ['SpaceXAI', 'grok'], ['Moonshot AI', 'kimi'], ['Meta', 'meta'], ['Alibaba (Qwen)', 'qwen'], ['Mistral AI', 'mistral']]) assert.equal(creatorCompany(name), company);
  assert.equal(creatorCompany('Unofficial OpenAI model'), null);
  assert.equal(creatorCompany('Unofficial SpaceXAI model'), null);
  assert.throws(() => normalizeModel(raw('bad', 'OpenAI', '99', 1)), /not numeric/);
});

test('SpaceXAI Grok models retain measured scores in both chart rankings without inventing missing scores', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([
    raw('grok-measured', 'SpaceXAI', 42, 75), raw('grok-no-coding', 'SpaceXAI', 20, null)
  ]))));
  assert.equal(feed.models.length, 2);
  assert.deepEqual(rankBenchmarks(feed.models, 'intelligence', 'grok').map(x => x.id), ['grok-measured', 'grok-no-coding']);
  assert.deepEqual(rankBenchmarks(feed.models, 'coding', 'grok').map(x => x.id), ['grok-measured']);
});

test('ranking filters company/search, sorts scores correctly, and excludes missing measurements', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([
    raw('zero-model', 'OpenAI', 0, null), raw('coding-model', 'Google', null, 75), raw('high-model', 'OpenAI', 60, 50)
  ]))));
  assert.deepEqual(rankBenchmarks(feed.models, 'intelligence').map(x => x.id), ['high-model', 'zero-model']);
  assert.deepEqual(rankBenchmarks(feed.models, 'coding', 'openai').map(x => x.id), ['high-model']);
  assert.deepEqual(rankBenchmarks(feed.models, 'coding', 'all', 'Google').map(x => x.id), ['coding-model']);
  assert.deepEqual(rankBenchmarks(feed.models, 'intelligence', 'kimi'), []);
  assert.throws(() => rankBenchmarks(feed.models, 'invented-index'));
  const scale = benchmarkScale([{ intelligence: -10 }, { intelligence: 130 }], 'intelligence');
  assert.ok(scale.min <= -10 && scale.max >= 130);
  const turkish = [{ ...feed.models.find(model => typeof model.intelligence === 'number'), name: 'İLERİ KODLAMA', creator: 'KIMI' }];
  assert.equal(rankBenchmarks(turkish, 'intelligence', 'all', 'ileri kodlama').length, 1);
  assert.equal(rankBenchmarks(turkish, 'intelligence', 'all', 'kimi').length, 1);
});

test('index search matches company/product aliases and reordered words without losing version distinctions', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([
    { ...raw('moonshot-model', 'Moonshot AI', 42, 15), name: 'K2.5 (High)' },
    { ...raw('spacex-model', 'SpaceXAI', 43, 16), name: 'Model 4 (Fast)' },
    { ...raw('google-model', 'Google', 44, 17), name: 'Flash 3.1' },
    { ...raw('meta-model', 'Meta', 45, 18), name: 'Scout 4' }
  ]))));
  for (const metric of ['coding', 'intelligence']) {
    for (const [query, id] of [['kimi', 'moonshot-model'], ['high moonshot', 'moonshot-model'], ['xai', 'spacex-model'],
      ['grok', 'spacex-model'], ['gemini', 'google-model'], ['google 3.1 flash', 'google-model'], ['llama', 'meta-model']]) {
      assert.deepEqual(rankBenchmarks(feed.models, metric, 'all', query).map(model => model.id), [id], `${metric}: ${query}`);
    }
    assert.equal(rankBenchmarks(feed.models, metric, 'all', '3.2 google').length, 0);
    assert.equal(rankBenchmarks(feed.models, metric, 'openai', 'kimi').length, 0);
    assert.equal(rankBenchmarks(feed.models, metric, 'all', '   ').length, 4);
  }
});

test('identical API data retains the original update timestamp and object', async () => {
  const fetchImpl = async () => response(page([raw('test-model', 'OpenAI', 42, 15)]));
  const previous = await collectBenchmarks(options(fetchImpl));
  const next = await collectBenchmarks({ ...options(fetchImpl), previous, now: new Date('2026-10-02T12:00:00Z') });
  assert.equal(next, previous);
});

test('incomplete pages, version drift, conflicting identities, and invalid scores fail without mutating old data', async () => {
  const good = raw('model-a', 'OpenAI', 42, 15);
  const previous = await collectBenchmarks(options(async () => response(page([good]))));
  const before = structuredClone(previous);
  for (const pages of [
    [page([good], 1, 2), page([good], 2, 2, 5)],
    [page([good], 1, 2), page([{ ...good, name: 'Changed mid-scan' }], 2, 2)],
    [page([good], 1, 21)],
    [page([raw('bad', 'OpenAI', '42', 5)])],
    [page([])]
  ]) {
    let count = 0;
    await assert.rejects(collectBenchmarks({ ...options(async () => response(pages[count++])), previous }));
    assert.deepEqual(previous, before);
  }
  assert.throws(() => validateBenchmarks({ ...previous, models: [...previous.models, ...previous.models] }));
  assert.throws(() => validateBenchmarks({ ...previous, sourceUrl: 'https://unofficial.example/' }));
});

test('authentication and quota failures do not retry; transient failures and timeouts are bounded and sanitized', async () => {
  for (const status of [401, 403, 429]) {
    let calls = 0; let deferred;
    await assert.rejects(collectBenchmarks({ ...options(async () => { calls++; return new Response('test-secret-do-not-publish', { status, headers: { 'retry-after': '60' } }); }),
      onRateLimit: until => { deferred = until; } }), { message: 'AA HTTP ' + status });
    assert.equal(calls, 1);
    if (status === 429) assert.ok(deferred > now.getTime());
  }
  let calls = 0;
  await collectBenchmarks(options(async () => ++calls === 1 ? new Response('', { status: 503 }) : response(page([raw('test-model', 'OpenAI', 1, 2)]))));
  assert.equal(calls, 2);
  await assert.rejects(collectBenchmarks(options(async () => { throw new TypeError('test-secret-do-not-publish'); })), { message: 'AA request failed' });
  await assert.rejects(collectBenchmarks({ ...options(async (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))), timeoutMs: 5 }), { message: 'AA request timed out' });
});

test('API key settings support ignored local env and environment override without loading unrelated secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-radar-aa-'));
  try {
    const path = join(dir, '.env.local');
    await writeFile(path, 'ARTIFICIAL_ANALYSIS_API_KEY="local-aa-key"\nGEMINI_API_KEY=unrelated\n');
    assert.equal(await benchmarkKey({}, path), 'local-aa-key');
    assert.equal(await benchmarkKey({ ARTIFICIAL_ANALYSIS_API_KEY: 'process-aa-key' }, path), 'process-aa-key');
    assert.equal(await benchmarkKey({}, join(dir, 'missing')), '');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const { benchmarkService } = await import(await loadTsModule('../src/services/benchmarkService.ts'));
const { LanguageProvider, useLanguage } = await import(await loadTsModule('../src/context/LanguageContext.tsx'));
const { BenchmarkPanel } = await import(await loadTsModule('../src/components/benchmarks/BenchmarkPanel.tsx'));
const { ModelPicker } = await import(await loadTsModule('../src/components/benchmarks/ModelPicker.tsx'));
const { CategoryTabs } = await import(await loadTsModule('../src/components/filters/CategoryTabs.tsx'));
const { API_CONFIG } = await import(await loadTsModule('../src/config/api.config.ts'));
const { ThemeProvider } = await import(await loadTsModule('../src/context/ThemeContext.tsx'));
const { App } = await import(await loadTsModule('../src/App.tsx'));
const { SearchBar } = await import(await loadTsModule('../src/components/filters/SearchBar.tsx'));
const { modelNameParts } = await import(await loadTsModule('../src/utils/modelName.ts'));
const { BenchmarkModelName } = await import(await loadTsModule('../src/components/benchmarks/BenchmarkModelName.tsx'));
const { ComparisonSummary } = await import(await loadTsModule('../src/components/benchmarks/ComparisonSummary.tsx'));
const { IndexInfo } = await import(await loadTsModule('../src/components/benchmarks/IndexInfo.tsx'));

async function codingIndexFixture() {
  const intelligence = await collectBenchmarks(options(async () => response(page([raw('test-shared-model', 'OpenAI', 40, null)]))));
  const sourceUrl = 'https://artificialanalysis.ai/agents/coding-agents';
  const feed = validateCodingAgents({
    ...intelligence, metric: 'coding-agent', collectionMethod: 'manual', sourceUrl,
    models: intelligence.models.map(model => ({
      ...model, intelligence: null, coding: 50, agent: 'Test agent', sourceUrl: sourceUrl + '/comparisons/test-comparison'
    }))
  });
  return { feed, intelligence };
}

test('Coding Agent scores are verified separately, match existing models, and exclude other companies', async () => {
  const { feed, intelligence } = await codingIndexFixture();
  const known = new Map(intelligence.models.map(model => [model.id, model]));
  assert.ok(feed.models.length > 0);
  assert.equal(feed.collectionMethod, 'manual');
  for (const model of feed.models) {
    assert.ok(API_CONFIG.CATEGORIES.some(company => company.id === model.company && company.id !== 'all'));
    assert.equal(known.get(model.id)?.slug, model.slug);
    assert.equal(known.get(model.id)?.company, model.company);
    assert.equal(model.intelligence, null);
    assert.ok(model.agent && model.sourceUrl);
  }
  for (const mutate of [
    value => { value.models[0].company = 'untracked'; },
    value => { value.models[0].creator = 'Untracked developer'; },
    value => { value.models[0].coding = null; },
    value => { value.models[0].coding = 101; },
    value => { value.models[0].intelligence = 99; },
    value => { value.models[0].agent = ''; },
    value => { value.models[0].sourceUrl = 'https://example.com/result'; },
    value => { value.collectionMethod = 'api'; },
    value => { delete value.metric; }
  ]) {
    const invalid = structuredClone(feed); mutate(invalid);
    assert.throws(() => validateCodingAgents(invalid));
  }
});

test('coding panels show the manual verification date and source, localize, and reject legacy API coding fields', async () => {
  const { feed } = await codingIndexFixture();
  for (const language of ['tr', 'en']) {
    browser(language); let renderer;
    const render = value => React.createElement(LanguageProvider, null, React.createElement(BenchmarkPanel, {
      metric: 'coding', category: 'all', feed: value, loading: false, cached: false, error: false, onBack() {}, onRetry() {}
    }));
    act(() => { renderer = create(render(feed)); });
    assert.match(JSON.stringify(renderer.toJSON()), language === 'tr' ? /Son kontrol/ : /Last verified/);
    const chart = renderer.root.findByProps({ 'aria-label': language === 'tr' ? 'Kodlama Ajanı Endeksi' : 'Coding Agent Index' });
    assert.ok(chart.findAllByType('li').length > 0);
    assert.ok(chart.findAllByType('a').every(link => link.props.href.startsWith(feed.sourceUrl + '/comparisons/')));
    const legacy = { ...feed, sourceUrl: 'https://artificialanalysis.ai/' }; delete legacy.metric;
    act(() => renderer.update(render(legacy)));
    assert.equal(renderer.root.findAllByType('ol').length, 0, 'retired API coding scores cannot populate the new index');
    act(() => renderer.unmount());
  }
});

test('model names retain exact variant identities on separate lines, including nested and multiple annotations', () => {
  for (const [full, name, variant] of [
    ['Claude Sonnet 5.5 (Medium, Default Fallback)', 'Claude Sonnet 5.5', '(Medium, Default Fallback)'],
    ['Model v2 (May 2026) (High)', 'Model v2', '(May 2026) (High)'],
    ['Model v2 (Reasoning (High))', 'Model v2', '(Reasoning (High))'],
    ['Qwen3.5 Omni Plus', 'Qwen3.5 Omni Plus', ''], ['Model (unfinished', 'Model (unfinished', '']
  ]) assert.deepEqual(modelNameParts(full), { name, variant });
  let renderer;
  act(() => { renderer = create(React.createElement(BenchmarkModelName, { name: 'GPT-6 (High)' })); });
  assert.equal(renderer.root.findByProps({ title: 'GPT-6 (High)' }).findAllByType('span')[1].children[0], 'GPT-6');
  assert.match(JSON.stringify(renderer.toJSON()), /\(High\)/); act(() => renderer.unmount());
});

test('comparison summaries use only measured rows, handle zero, negative values and ties, and report point differences', () => {
  const model = (id, intelligence) => ({ id, name: id, company: 'openai', coding: null, intelligence });
  for (const language of ['tr', 'en']) {
    browser(language); let renderer;
    const models = [model('leader', 0), model('joint-leader', 0), model('other', -2.25), model('unmeasured', null)];
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(ComparisonSummary, { models, selectedCount: 5, metric: 'intelligence' }))); });
    const markup = JSON.stringify(renderer.toJSON());
    assert.match(markup, language === 'tr' ? /5 seçimden 3 model/ : /3 of 5 selected models/);
    assert.match(markup, language === 'tr' ? /2 model en yüksek puanı paylaşıyor/ : /2 models share the highest score/);
    assert.match(markup, language === 'tr' ? /2,25/ : /2\.25/); assert.doesNotMatch(markup, /unmeasured/);
    assert.match(markup, language === 'tr' ? /yüzde değişimi değildir/ : /not percentage changes/);
    act(() => renderer.unmount());
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(ComparisonSummary, { models: [model('only', 2)], selectedCount: 2, metric: 'intelligence' }))); });
    assert.match(JSON.stringify(renderer.toJSON()), language === 'tr' ? /en az iki/ : /at least two/); act(() => renderer.unmount());
  }
  assert.deepEqual(modelNameParts('Model (Low)'), { name: 'Model', variant: '(Low)' });
});

test('index explanations open by button and close on Escape or outside focus, with localized Intelligence text', () => {
  for (const language of ['tr', 'en']) {
    browser(language); const handlers = new Map();
    document.addEventListener = (event, fn) => handlers.set(event, fn);
    document.removeEventListener = event => handlers.delete(event);
    let renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(IndexInfo))); });
    assert.equal(renderer.root.findByType('button').props['aria-expanded'], false);
    act(() => renderer.root.findByType('button').props.onClick());
    assert.match(JSON.stringify(renderer.toJSON()), /Intelligence Index/);
    assert.ok(renderer.root.findAllByType('a').some(a => a.props.href === 'https://artificialanalysis.ai/methodology/intelligence-benchmarking'));
    act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
    assert.equal(renderer.root.findAllByProps({ role: 'note' }).length, 0);
    act(() => renderer.root.findByType('button').props.onClick());
    act(() => handlers.get('focusin')({ target: {} }));
    assert.equal(renderer.root.findByType('button').props['aria-expanded'], false);
    act(() => renderer.unmount());
  }
});

test('index info stays open during text selection and copy, but closes on outside pointer, keyboard focus and Escape', async () => {
  const { parseHTML } = await import('linkedom');
  const previous = { window: globalThis.window, document: globalThis.document, storage: globalThis.localStorage, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  let root;
  try {
    const { window, document } = parseHTML('<html><head></head><body><div id="info-root"></div><button id="outside">Outside</button></body></html>');
    globalThis.window = window; globalThis.document = document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = await import('react-dom/client');
    const dispatch = async (node, type, props = {}) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, props);
      await act(async () => node.dispatchEvent(event));
      return event;
    };
    for (const metric of ['intelligence']) {
      const values = new Map();
      globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
      root = createRoot(document.getElementById('info-root'));
      await act(async () => root.render(React.createElement(LanguageProvider, null, React.createElement(IndexInfo))));
      const trigger = () => document.querySelector('#info-root button');
      const panel = () => document.querySelector('[role="note"]');
      await dispatch(trigger(), 'click');
      const paragraph = panel().querySelectorAll('p')[1];
      assert.equal((await dispatch(paragraph, 'pointerdown')).defaultPrevented, false);
      // A click in non-interactive text can move browser focus back to the body.
      await dispatch(document.body, 'focusin');
      assert.ok(panel(), metric + ': text pointer interaction must not dismiss the note');
      assert.equal((await dispatch(paragraph, 'selectstart')).defaultPrevented, false);
      assert.equal((await dispatch(paragraph, 'keydown', { key: 'c', ctrlKey: true })).defaultPrevented, false);
      await dispatch(paragraph, 'pointerup');
      assert.ok(panel(), 'copy shortcut and pointer release keep the text available');
      await dispatch(panel().querySelector('a'), 'focusin');
      assert.ok(panel(), 'keyboard focus on the source link stays inside');
      await dispatch(document.getElementById('outside'), 'focusin');
      assert.equal(panel(), null, 'Tab outside still dismisses');
      await dispatch(trigger(), 'click');
      await dispatch(panel().querySelector('p'), 'pointerdown');
      await dispatch(panel(), 'pointercancel');
      await dispatch(document.getElementById('outside'), 'focusin');
      assert.equal(panel(), null, 'cancelled pointer gestures do not disable later keyboard dismissal');
      await dispatch(trigger(), 'click');
      await dispatch(document.getElementById('outside'), 'pointerdown');
      assert.equal(panel(), null, 'outside click still dismisses');
      await dispatch(trigger(), 'click');
      assert.equal((await dispatch(panel(), 'keydown', { key: 'Escape' })).defaultPrevented, true);
      assert.equal(panel(), null);
      await act(async () => root.unmount()); root = null;
    }
  } finally {
    if (root) await act(async () => root.unmount());
    globalThis.window = previous.window; globalThis.document = previous.document; globalThis.localStorage = previous.storage;
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous.act;
  }
});

function browser(saved = 'tr') {
  const values = new Map([['ai-radar_language', saved]]);
  globalThis.localStorage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  globalThis.document = { title: '', querySelector: () => null, documentElement: { lang: '' } };
  return values;
}

test('browser uses the newest valid snapshot and saved fallback on network failure', async () => {
  browser();
  const feed = await collectBenchmarks(options(async () => response(page([raw('test-model', 'OpenAI', 42, 15)]))));
  const previousFetch = globalThis.fetch;
  try {
    globalThis.fetch = async url => String(url).startsWith('https:') ? response({ invalid: true }) : response(feed);
    assert.deepEqual((await benchmarkService.fetchFeed()).feed, feed);
    globalThis.fetch = async () => { throw new Error('offline'); };
    const fallback = await benchmarkService.fetchFeed();
    assert.deepEqual(fallback.feed, feed); assert.equal(fallback.cached, true);
    browser();
    await assert.rejects(benchmarkService.fetchFeed());
  } finally { globalThis.fetch = previousFetch; }
});

test('local development loads news and charts without requesting unpublished GitHub feeds', async () => {
  browser();
  const environment = { BASE_URL: '/', DEV: true };
  const { announcementService: localNews } = await import(await loadTsModule('../src/services/announcementService.ts', environment));
  const { benchmarkService: localCharts } = await import(await loadTsModule('../src/services/benchmarkService.ts', environment));
  const news = await editorialFeed();
  const chart = await collectBenchmarks(options(async () => response(page([raw('local-chart', 'OpenAI', 42, 15)]))));
  const oldFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async url => { requests.push(url); return response(String(url).includes('benchmarks') ? chart : news); };
  try {
    assert.equal((await localNews.fetchFeed()).items.length, news.items.length);
    assert.equal((await localCharts.fetchFeed()).feed.models[0].id, 'local-chart');
    assert.deepEqual(requests, ['/data/announcements.json', '/data/benchmarks.json']);
  } finally { globalThis.fetch = oldFetch; }
});

test('charts publish a valid local response while GitHub is pending and never regress to an older response', async () => {
  browser();
  const feed = await collectBenchmarks(options(async () => response(page([raw('grok-local', 'SpaceXAI', 42, 75)]))));
  const older = { ...feed, updatedAt: '2026-09-01T12:00:00Z', models: [{ ...feed.models[0], intelligence: 1 }] };
  const originalFetch = globalThis.fetch;
  let releaseRemote; let notify;
  const emitted = new Promise(resolve => { notify = resolve; });
  globalThis.fetch = async url => String(url).startsWith('https:')
    ? new Promise(resolve => { releaseRemote = () => resolve(response(older)); }) : response(feed);
  try {
    let finished = false;
    const updates = [];
    const pending = benchmarkService.fetchFeed(result => { updates.push(result); notify(); }).then(result => { finished = true; return result; });
    await emitted;
    assert.equal(finished, false);
    assert.equal(updates[0].feed.models[0].intelligence, 42);
    releaseRemote();
    assert.deepEqual((await pending).feed, feed);
    assert.equal(updates.length, 1);
  } finally { releaseRemote?.(); globalThis.fetch = originalFetch; }
});

test('intelligence distinguishes missing source scores, company misses and a measured zero', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([
    raw('availability-a', 'OpenAI', 42, null), raw('availability-b', 'Google', 60, null)
  ], 1, 1, 5))));
  for (const language of ['tr', 'en']) {
    browser(language); let renderer;
    let props = { metric: 'intelligence', category: 'all', feed: { ...feed, models: feed.models.map(model => ({ ...model, intelligence: null })) },
      loading: false, error: false, cached: false, onBack() {}, onRetry() {}, onCategoryChange() {} };
    const render = () => React.createElement(LanguageProvider, null, React.createElement(BenchmarkPanel, props));
    try {
      act(() => { renderer = create(render()); });
      assert.match(JSON.stringify(renderer.toJSON()), language === 'tr' ? /Kaynak bu endeks için puan yayımlamıyor/ : /The source has no scores for this index/);
      assert.equal(renderer.root.findAllByType('ol').length, 0);
      props = { ...props, feed, category: 'grok' }; act(() => renderer.update(render()));
      assert.match(JSON.stringify(renderer.toJSON()), language === 'tr' ? /Eşleşen model bulunamadı/ : /No matching models/);
      props = { ...props, category: 'openai', feed: { ...feed, models: feed.models.map(model => ({ ...model, intelligence: model.company === 'openai' ? 0 : null })) } };
      act(() => renderer.update(render()));
      assert.equal(renderer.root.findByType('ol').findAllByType('li').length, 1);
    } finally { if (renderer) act(() => renderer.unmount()); }
  }
});

test('chart shows real scores, filters models, localizes labels, and always credits Artificial Analysis', async () => {
  browser();
  document.addEventListener = () => {}; document.removeEventListener = () => {};
  const feed = await collectBenchmarks(options(async () => response(page([raw('alpha-model', 'OpenAI', 42, 15), raw('beta-model', 'Google', 60, null)]))));
  let renderer; let context; let back = false;
  const Probe = () => { context = useLanguage(); return null; };
  act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(BenchmarkPanel, {
    metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack: () => { back = true; }, onRetry() {}
  }))); });
  const markup = () => JSON.stringify(renderer.toJSON());
  assert.match(markup(), /Genel Zekâ/); assert.match(markup(), /alpha-model/); assert.match(markup(), /beta-model/);
  assert.equal(renderer.root.findByType('a').props.href, 'https://artificialanalysis.ai/');
  assert.equal(renderer.root.findAllByType('input').length, 0);
  act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
  act(() => renderer.root.findByProps({ 'aria-label': 'Model seçiminde ara' }).props.onChange({ target: { value: 'alpha' } }));
  act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'alpha-model' }).props.onClick());
  act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
  assert.match(markup(), /alpha-model/); assert.doesNotMatch(markup(), /beta-model/);
  act(() => context.setLanguage('en'));
  assert.match(markup(), /Intelligence Index/); assert.match(markup(), /Back to news/);
  act(() => renderer.root.findAllByType('button').find(button => button.children.includes('Back to news')).props.onClick());
  assert.equal(back, true);
  act(() => renderer.unmount());
});

test('intelligence uses only the model picker for search and preserve ranking, company filters, selection and localized controls', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([
    ...Array.from({ length: 55 }, (_, i) => raw(`leader-${i}`, 'OpenAI', 100 - i, 100 - i)),
    { ...raw('kimi-alias-fixture', 'Moonshot AI', 2, 2), name: 'K2.5 (High)' },
    { ...raw('google-alias-fixture', 'Google', 3, 3), name: 'Flash 3.1' }
  ]))));
  for (const metric of ['intelligence']) {
    const stored = browser(); const handlers = new Map(); let renderer, context;
    document.addEventListener = (name, handler) => handlers.set(name, handler);
    document.removeEventListener = name => handlers.delete(name);
    const Probe = () => { context = useLanguage(); return null; };
    const Harness = () => {
      const [category, setCategory] = React.useState('all');
      return React.createElement(BenchmarkPanel, { metric, category, onCategoryChange: setCategory, feed,
        loading: false, error: false, cached: false, onBack() {}, onRetry() {} });
    };
    const names = () => renderer.root.findAllByType('ol').flatMap(list => list.findAllByType('li').map(row => row.findAllByType('span').find(span => span.props.title)?.props.title));
    const search = value => act(() => renderer.root.findByProps({ 'aria-label': 'Model seçiminde ara' }).props.onChange({ target: { value } }));
    const click = label => act(() => renderer.root.findAllByType('button').find(button => button.children.includes(label)).props.onClick());
    try {
      act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(Harness))); });
      assert.equal(names().length, 20);
      assert.equal(renderer.root.findAllByProps({ 'aria-label': 'Seçilen modelleri temizle' }).length, 0);
      assert.equal(renderer.root.findAllByType('input').length, 0, 'no separate chart search remains');
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
      search('  KIMI  ');
      assert.equal(renderer.root.findAllByProps({ role: 'checkbox' }).length, 1);
      assert.equal(names().length, 20, 'menu search filters options without hiding chart rows');
      act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'K2.5 (High)' }).props.onClick());
      assert.deepEqual(names(), ['K2.5 (High)'], 'choosing a model bypasses the first 20');
      assert.equal(renderer.root.findByProps({ 'aria-label': 'Model seç' }).props['aria-expanded'], true);
      act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
      act(() => renderer.root.findByProps({ 'aria-label': 'Seçilen modelleri temizle' }).props.onClick());
      assert.equal(names().length, 20);
      assert.equal(renderer.root.findAllByProps({ 'aria-label': 'Seçilen modelleri temizle' }).length, 0);
      click('İlk 50'); assert.equal(names().length, 50);
      click('İlk 100'); assert.equal(names().length, 57);
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
      search('google 3.1 flash');
      act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'Flash 3.1' }).props.onClick());
      act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
      assert.deepEqual(names(), ['Flash 3.1']);
      act(() => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Endeks şirket filtresi:')).props.onClick());
      act(() => renderer.root.findAllByProps({ role: 'option' }).find(option => option.children.some(child => child.children?.includes('OpenAI / ChatGPT'))).props.onClick());
      assert.equal(names().length, 0);
      act(() => renderer.root.findByProps({ 'aria-label': 'Seçilen modelleri temizle' }).props.onClick());
      assert.equal(names().length, 55, 'clearing models preserves the company filter and top-100 setting');
      assert.ok(renderer.root.findByProps({ 'aria-label': 'Endeks şirket filtresi: OpenAI / ChatGPT' }));
      click('Filtreleri sıfırla'); assert.equal(names().length, 57);
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seçiminde ara' }).props.onChange({ target: { value: 'high moonshot' } }));
      const check = renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'K2.5 (High)' });
      act(() => check.props.onClick());
      act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
      assert.deepEqual(names(), ['K2.5 (High)']);
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
      search('does-not-exist');
      assert.equal(renderer.root.findAllByProps({ role: 'checkbox' }).length, 0);
      assert.deepEqual(names(), ['K2.5 (High)'], 'an empty picker search retains the chosen chart models');
      act(() => context.setLanguage('en'));
      assert.ok(renderer.root.findByProps({ 'aria-label': 'Search model selection' }));
      act(() => renderer.root.findByProps({ 'aria-label': 'Search model selection' }).props.onChange({ target: { value: 'gemini' } }));
      assert.equal(renderer.root.findAllByProps({ role: 'checkbox' }).length, 1);
      act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'Flash 3.1' }).props.onClick());
      assert.deepEqual(names(), ['Flash 3.1', 'K2.5 (High)']);
      act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
      act(() => renderer.root.findByProps({ 'aria-label': 'Clear selected models' }).props.onClick());
      assert.equal(names().length, 57);
      assert.deepEqual(JSON.parse(stored.get('ai-radar_model_selection_v1')), []);
      click('Top 20'); assert.equal(names().length, 20);
      assert.equal(renderer.root.findByProps({ 'aria-label': 'Number of models shown' }).findAllByProps({ 'aria-pressed': true }).length, 1);
      assert.equal(renderer.root.findAllByType('input').length, 0);
      assert.match(JSON.stringify(renderer.toJSON()), /Showing 20 of 57 models/);
    } finally { if (renderer) act(() => renderer.unmount()); }
  }
});

test('model picker compares multiple chosen models beyond the top limit and respects metric, company, language, and clearing', async () => {
  browser();
  const events = new Map();
  document.addEventListener = (name, handler) => events.set(name, handler);
  document.removeEventListener = name => events.delete(name);
  const feed = await collectBenchmarks(options(async () => response(page([
    ...Array.from({ length: 22 }, (_, index) => raw(`leader-${index}`, 'OpenAI', 100 - index, 100 - index)),
    raw('alpha-low', 'OpenAI', 42, 15), raw('beta-low', 'Google', 55, 25), raw('intelligence-only', 'Google', null, null)
  ]))));
  let renderer; let context;
  const Probe = () => { context = useLanguage(); return null; };
  let props = { metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {} };
  const render = () => React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(BenchmarkPanel, props));
  const chartNames = () => renderer.root.findByType('ol').findAllByType('li').map(row => row.findAllByType('span').find(span => span.props.title)?.props.title);
  const picker = () => renderer.root.findByProps({ 'aria-haspopup': 'dialog' });
  const check = name => renderer.root.findByProps({ role: 'checkbox', 'aria-label': name });
  const clickText = text => renderer.root.findAllByType('button').find(button => button.children.includes(text)).props.onClick();
  try {
    act(() => { renderer = create(render()); });
    assert.equal(chartNames().length, 20);
    assert.ok(!chartNames().includes('alpha-low'));
    act(() => picker().props.onClick());
    assert.equal(renderer.root.findAllByProps({ role: 'checkbox', 'aria-label': 'intelligence-only' }).length, 0);
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seçiminde ara' }).props.onChange({ target: { value: 'alpha' } }));
    assert.equal(renderer.root.findAllByProps({ role: 'checkbox' }).length, 1);
    act(() => check('alpha-low').props.onClick());
    assert.deepEqual(chartNames(), ['alpha-low']);
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seçiminde ara' }).props.onChange({ target: { value: '' } }));
    act(() => check('beta-low').props.onClick());
    assert.deepEqual(chartNames(), ['beta-low', 'alpha-low']);
    act(() => events.get('keydown')({ key: 'Escape', preventDefault() {} }));
    assert.equal(picker().props['aria-expanded'], false);
    assert.equal(events.size, 0);
    act(() => picker().props.onClick());
    act(() => context.setLanguage('en'));
    assert.equal(picker().props['aria-label'], 'Select models');
    assert.ok(renderer.root.findByProps({ role: 'dialog', 'aria-label': 'Models to compare' }));
    act(() => clickText('Clear selection'));
    assert.equal(chartNames().length, 20);
    act(() => check('alpha-low').props.onClick());
    props = { ...props, category: 'gemini' };
    act(() => renderer.update(render()));
    assert.equal(renderer.root.findAllByType('ol').length, 0);
    act(() => clickText('Clear selection'));
    assert.deepEqual(chartNames(), ['beta-low']);
    act(() => events.get('pointerdown')({ target: {} }));
    assert.equal(picker().props['aria-expanded'], false);
  } finally { if (renderer) act(() => renderer.unmount()); }
});

test('focus transitions within model rows do not dismiss the picker; keyboard focus outside still closes it', async () => {
  browser();
  const handlers = new Map();
  document.addEventListener = (event, handler) => handlers.set(event, handler);
  document.removeEventListener = event => handlers.delete(event);
  const inside = {};
  const feed = await collectBenchmarks(options(async () => response(page([raw('clickable-model', 'OpenAI', 42, 15)]))));
  let renderer;
  const Harness = () => {
    const [selected, setSelected] = React.useState(new Set());
    return React.createElement(ModelPicker, { models: feed.models, selected, onChange: setSelected });
  };
  try {
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Harness)), {
      createNodeMock: () => ({ contains: target => target === inside, focus() {} })
    }); });
    const trigger = () => renderer.root.findByProps({ 'aria-haspopup': 'dialog' });
    act(() => trigger().props.onClick());
    act(() => handlers.get('focusin')?.({ target: inside }));
    act(() => renderer.root.findByProps({ role: 'checkbox' }).props.onClick());
    assert.equal(renderer.root.findByProps({ role: 'checkbox' }).props['aria-checked'], true);
    assert.equal(trigger().props['aria-expanded'], true);
    act(() => renderer.root.findByProps({ role: 'checkbox' }).props.onClick());
    assert.equal(renderer.root.findByProps({ role: 'checkbox' }).props['aria-checked'], false);
    act(() => handlers.get('focusin')?.({ target: {} }));
    assert.equal(trigger().props['aria-expanded'], false);
    assert.equal(handlers.size, 0);
  } finally { if (renderer) act(() => renderer.unmount()); }
});

test('clicking model names and variant text selects once and keeps the Intelligence picker open in the DOM', async () => {
  const { parseHTML } = await import('linkedom');
  const previous = { window: globalThis.window, document: globalThis.document, storage: globalThis.localStorage, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  let root;
  try {
    const { window, document } = parseHTML('<html><head></head><body><div id="test-root"></div></body></html>');
    globalThis.window = window; globalThis.document = document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = await import('react-dom/client');
    const models = [
      { id: 'pointer-a', name: 'GPT Test (High)', company: 'openai', creator: 'OpenAI', coding: 25, intelligence: 40 },
      { id: 'pointer-b', name: 'Gemini Test (Low)', company: 'gemini', creator: 'Google', coding: 30, intelligence: 45 }
    ];
    const feed = { source: 'artificial-analysis', models, updatedAt: '2026-10-25T00:00:00Z', indexVersion: 4.3 };
    const click = async node => {
      assert.ok(node, 'click target exists');
      await act(async () => {
        for (const type of ['pointerdown', 'mousedown', 'focusin', 'mouseup', 'click']) node.dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true }));
      });
    };
    for (const metric of ['intelligence']) {
      const values = new Map();
      globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
      root = createRoot(document.getElementById('test-root'));
      await act(async () => root.render(React.createElement(LanguageProvider, null, React.createElement(BenchmarkPanel, {
        metric, category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {}
      }))));
      await click(document.querySelector('[aria-label="Model seç"]'));
      const dialog = () => document.querySelector('[role="dialog"]');
      await click(dialog().querySelector('[title="GPT Test (High)"] span'));
      assert.deepEqual(JSON.parse(values.get('ai-radar_model_selection_v1')), ['pointer-a'], metric + ': name click selects the model');
      assert.ok(dialog(), 'selection menu remains open');
      await click(dialog().querySelector('[title="Gemini Test (Low)"] span:last-child'));
      assert.deepEqual(JSON.parse(values.get('ai-radar_model_selection_v1')), ['pointer-a', 'pointer-b'], metric + ': variant click adds a second model');
      assert.ok(dialog());
      assert.ok(document.querySelector('[aria-label="Karşılaştırma özeti"]'));
      await click(dialog().querySelector('[title="GPT Test (High)"] span'));
      assert.deepEqual(JSON.parse(values.get('ai-radar_model_selection_v1')), ['pointer-b'], 'one click toggles once');
      await act(async () => root.unmount()); root = null;
    }
  } finally {
    if (root) await act(async () => root.unmount());
    globalThis.window = previous.window; globalThis.document = previous.document; globalThis.localStorage = previous.storage;
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous.act;
  }
});

test('selected models and named comparison lists survive remount, load, and deletion', async () => {
  const saved = browser();
  const handlers = new Map();
  document.addEventListener = (event, handler) => handlers.set(event, handler);
  document.removeEventListener = event => handlers.delete(event);
  const feed = await collectBenchmarks(options(async () => response(page([
    raw('persist-alpha', 'OpenAI', 42, 15), raw('persist-beta', 'Google', 60, 75)
  ]))));
  let renderer; let loaded = 0; let language;
  const Probe = () => { language = useLanguage(); return null; };
  const render = () => React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(BenchmarkPanel, {
    metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {}, onComparisonLoad() { loaded++; }
  }));
  const chartNames = () => renderer.root.findByType('ol').findAllByType('li').map(row => row.findAllByType('span').find(span => span.props.title)?.props.title);
  const clickText = text => act(() => renderer.root.findAllByType('button').find(button => button.children.includes(text)).props.onClick());
  try {
    act(() => { renderer = create(render()); });
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
    act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'persist-alpha' }).props.onClick());
    assert.deepEqual(chartNames(), ['persist-alpha']);
    act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
    clickText('Listelerim');
    assert.equal(renderer.root.findByProps({ type: 'submit' }).props.disabled, true);
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste modellerini seç' }).props.onClick());
    act(() => renderer.root.findByProps({ type: 'checkbox', 'aria-label': 'persist-alpha' }).props.onChange());
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste adı' }).props.onChange({ target: { value: 'Kodlama listem' } }));
    act(() => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
    assert.equal(JSON.parse(saved.get('ai-radar_comparisons_v1'))[0].name, 'Kodlama listem');
    assert.deepEqual(JSON.parse(saved.get('ai-radar_model_selection_v1')), ['persist-alpha']);
    act(() => renderer.unmount());
    act(() => { renderer = create(render()); });
    assert.deepEqual(chartNames(), ['persist-alpha']);
    clickText('Listelerim');
    assert.ok(renderer.root.findByProps({ 'aria-label': 'Listeyi aç: Kodlama listem' }));
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
    clickText('Seçimi temizle');
    assert.equal(chartNames().length, 2);
    act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
    const loadsBefore = loaded;
    act(() => renderer.root.findByProps({ 'aria-label': 'Listeyi aç: Kodlama listem' }).props.onClick());
    assert.deepEqual(chartNames(), ['persist-alpha']); assert.equal(loaded, loadsBefore + 1);
    // Duplicate names are rejected without overwriting the saved models.
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste modellerini seç' }).props.onClick());
    act(() => renderer.root.findByProps({ type: 'checkbox', 'aria-label': 'persist-alpha' }).props.onChange());
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste adı' }).props.onChange({ target: { value: 'Kodlama listem' } }));
    act(() => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
    assert.ok(renderer.root.findByProps({ role: 'alert' }));
    act(() => language.setLanguage('en'));
    assert.match(renderer.root.findByProps({ role: 'alert' }).children.join(''), /A list with this name/);
    assert.ok(renderer.root.findByProps({ 'aria-label': 'Delete list: Kodlama listem' }));
    act(() => language.setLanguage('tr'));
    assert.equal(JSON.parse(saved.get('ai-radar_comparisons_v1')).length, 1);
    act(() => renderer.root.findByProps({ 'aria-label': 'Listeyi sil: Kodlama listem' }).props.onClick());
    assert.deepEqual(JSON.parse(saved.get('ai-radar_comparisons_v1')), []);
    assert.deepEqual(chartNames(), ['persist-alpha'], 'deleting a list does not change the active comparison');
  } finally { if (renderer) act(() => renderer.unmount()); }
});

test('comparison form filters models inline and replaces previous comparisons when starting or loading a list', async () => {
  const saved = browser();
  saved.set('ai-radar_model_selection_v1', JSON.stringify(['form-alpha']));
  document.addEventListener = () => {}; document.removeEventListener = () => {};
  const feed = await collectBenchmarks(options(async () => response(page([
    raw('form-alpha', 'OpenAI', 42, 15), raw('form-beta', 'Google', 60, 75), raw('not-measured', 'OpenAI', null, null)
  ]))));
  let renderer; let language;
  const Probe = () => { language = useLanguage(); return null; };
  const chartNames = () => renderer.root.findByType('ol').findAllByType('li').map(row => row.findAllByType('span').find(span => span.props.title)?.props.title);
  const checkbox = name => renderer.root.findByProps({ type: 'checkbox', 'aria-label': name });
  const saveList = name => {
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste adı' }).props.onChange({ target: { value: name } }));
    act(() => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  };
  try {
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(BenchmarkPanel, {
      metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {}
    }))); });
    assert.deepEqual(chartNames(), ['form-alpha']);
    act(() => renderer.root.findAllByType('button').find(button => button.children.includes('Listelerim')).props.onClick());
    const toggleModels = () => renderer.root.findByProps({ 'aria-label': 'Liste modellerini seç' });
    assert.equal(toggleModels().props['aria-expanded'], false);
    assert.equal(renderer.root.findAllByProps({ type: 'checkbox' }).length, 0);
    assert.equal(renderer.root.findAllByProps({ 'aria-label': 'Liste için model ara' }).length, 0);
    act(() => toggleModels().props.onClick());
    assert.equal(toggleModels().props['aria-expanded'], true);
    assert.equal(checkbox('form-alpha').props.checked, false, 'new list starts with a fresh draft');
    assert.equal(renderer.root.findAllByProps({ type: 'checkbox', 'aria-label': 'not-measured' }).length, 0);
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste için model ara' }).props.onChange({ target: { value: 'beta' } }));
    assert.equal(renderer.root.findAllByProps({ type: 'checkbox' }).length, 1);
    act(() => checkbox('form-beta').props.onChange());
    assert.deepEqual(chartNames(), ['form-beta'], 'first draft choice replaces the previous comparison');
    act(() => toggleModels().props.onClick());
    assert.equal(renderer.root.findAllByProps({ type: 'checkbox' }).length, 0);
    assert.deepEqual(chartNames(), ['form-beta'], 'collapsing keeps the selected comparison');
    assert.ok(toggleModels().findAllByType('span').some(span => span.props.title === 'form-beta'), 'collapsed header summarizes the selection');
    act(() => toggleModels().props.onClick());
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Liste için model ara' }).props.value, 'beta');
    assert.equal(checkbox('form-beta').props.checked, true);
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste için model ara' }).props.onChange({ target: { value: '' } }));
    act(() => checkbox('form-alpha').props.onChange());
    assert.deepEqual(chartNames(), ['form-beta', 'form-alpha']);
    saveList('İki model');
    assert.deepEqual(JSON.parse(saved.get('ai-radar_comparisons_v1'))[0].modelIds.sort(), ['form-alpha', 'form-beta']);
    assert.equal(toggleModels().props['aria-expanded'], false, 'saved draft collapses for the next list');
    act(() => toggleModels().props.onClick());
    assert.equal(checkbox('form-alpha').props.checked, false, 'saved draft is cleared for the next list');
    act(() => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Listedeki şirket filtresi:')).props.onClick());
    act(() => renderer.root.findAllByProps({ role: 'option' }).find(option => option.findAllByType('span').some(span => span.children.includes('Google / Gemini'))).props.onClick());
    assert.equal(renderer.root.findAllByProps({ type: 'checkbox' }).length, 1);
    act(() => checkbox('form-beta').props.onChange());
    assert.deepEqual(chartNames(), ['form-beta']);
    saveList('Tek model');
    act(() => renderer.root.findByProps({ 'aria-label': 'Listeyi aç: İki model' }).props.onClick());
    assert.deepEqual(chartNames(), ['form-beta', 'form-alpha']);
    act(() => renderer.root.findByProps({ 'aria-label': 'Listeyi aç: Tek model' }).props.onClick());
    assert.deepEqual(chartNames(), ['form-beta'], 'loading another list replaces rather than merges model IDs');
    assert.equal(toggleModels().props['aria-expanded'], false);
    act(() => toggleModels().props.onClick());
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Liste için model ara' }).props.value, '');
    act(() => language.setLanguage('en'));
    assert.ok(renderer.root.findByProps({ 'aria-label': 'Search models for list' }));
  } finally { if (renderer) act(() => renderer.unmount()); }
});

test('invalid or blocked preference storage does not break model selection', async () => {
  const feed = await collectBenchmarks(options(async () => response(page([raw('safe-selection', 'OpenAI', 42, 15)]))));
  for (const blocked of [false, true]) {
    const saved = browser();
    saved.set('ai-radar_model_selection_v1', '{broken');
    saved.set('ai-radar_comparisons_v1', '{broken');
    if (blocked) globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    document.addEventListener = () => {}; document.removeEventListener = () => {};
    let renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(BenchmarkPanel, {
      metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {}
    }))); });
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
    act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'safe-selection' }).props.onClick());
    assert.equal(renderer.root.findByProps({ role: 'checkbox' }).props['aria-checked'], true);
    act(() => renderer.unmount());
  }
});

test('external model changes discard an outdated comparison draft instead of saving a different selection than the chart', async () => {
  browser();
  document.addEventListener = () => {}; document.removeEventListener = () => {};
  const feed = await collectBenchmarks(options(async () => response(page([raw('draft-alpha', 'OpenAI', 42, 15), raw('draft-beta', 'Google', 60, 75)]))));
  let renderer;
  try {
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(BenchmarkPanel, {
      metric: 'intelligence', category: 'all', feed, loading: false, error: false, cached: false, onBack() {}, onRetry() {}
    }))); });
    act(() => renderer.root.findAllByType('button').find(button => button.children.includes('Listelerim')).props.onClick());
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste modellerini seç' }).props.onClick());
    act(() => renderer.root.findByProps({ type: 'checkbox', 'aria-label': 'draft-alpha' }).props.onChange());
    act(() => renderer.root.findByProps({ 'aria-label': 'Liste adı' }).props.onChange({ target: { value: 'Old draft' } }));
    assert.equal(renderer.root.findByProps({ type: 'submit' }).props.disabled, false);
    act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
    const dialog = renderer.root.findByProps({ role: 'dialog' });
    act(() => dialog.findByProps({ role: 'checkbox', 'aria-label': 'draft-beta' }).props.onClick());
    assert.equal(renderer.root.findByType('ol').findAllByType('li').length, 2);
    assert.equal(renderer.root.findByProps({ type: 'submit' }).props.disabled, true);
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Liste adı' }).props.value, '');
  } finally { if (renderer) act(() => renderer.unmount()); }
});

test('Intelligence and Coding Agent buttons are adjacent and both toggle back to news in both languages', () => {
  for (const language of ['tr', 'en']) {
    browser(language); let current = 'news'; let renderer;
    const counts = Object.fromEntries(API_CONFIG.CATEGORIES.map(x => [x.id, 0]));
    const Harness = () => {
      const [view, setView] = React.useState('news');
      return React.createElement(CategoryTabs, { activeCategory: 'all', onSelectCategory() {}, categoryCounts: counts, view,
        showCompanies: false, onViewChange: value => { current = value; setView(value); } });
    };
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Harness))); });
    assert.equal(renderer.root.findAllByType('button').length, 2);
    const labels = language === 'tr' ? ['Genel Zekâ', 'Kodlama Endeksi'] : ['Intelligence Index', 'Coding Agent Index'];
    for (const [index, metric] of ['intelligence', 'coding'].entries()) {
      const button = () => renderer.root.findAllByType('button')[index];
      assert.ok(button().children.includes(labels[index]));
      act(() => button().props.onClick()); assert.equal(current, metric); assert.equal(button().props['aria-pressed'], true);
      act(() => button().props.onClick()); assert.equal(current, 'news'); assert.equal(button().props['aria-pressed'], false);
    }
    act(() => renderer.unmount());
  }
});

test('AA selection survives news navigation with blocked storage and obsolete coding IDs do not hide the chart', async () => {
  const originalFetch = globalThis.fetch, oldWindow = globalThis.window;
  let renderer;
  try {
    for (const blocked of [false, true]) {
      const saved = browser();
      saved.set('ai-radar_model_selection_v1', JSON.stringify(['swe:retired-model']));
      if (blocked) globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
      document.body = { style: { overflow: '' } };
      document.documentElement.classList = { add() {}, remove() {} };
      document.addEventListener = () => {}; document.removeEventListener = () => {};
      globalThis.window = { setInterval: () => 1, clearInterval() {}, clearTimeout() {}, addEventListener() {}, removeEventListener() {},
        matchMedia: query => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }) };
      const news = await editorialFeed();
      const benchmark = await collectBenchmarks(options(async () => response(page([
        raw('shared-a', 'OpenAI', 42, null), raw('shared-b', 'Google', 60, null)
      ]))));
      const requests = [];
      globalThis.fetch = async url => { requests.push(String(url)); return response(String(url).includes('benchmarks.json') ? benchmark : news); };
      await act(async () => {
        renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App))));
        await new Promise(resolve => setTimeout(resolve, 0));
      });
      const view = async () => act(async () => {
        renderer.root.findAllByType('button').find(button => button.children.includes('Genel Zekâ')).props.onClick();
        await new Promise(resolve => setTimeout(resolve, 0));
      });
      const names = () => renderer.root.findByType('ol').findAllByType('li').map(row => row.findAllByType('span').find(span => span.props.title)?.props.title).sort();
      await view(); assert.deepEqual(names(), ['shared-a', 'shared-b']);
      act(() => renderer.root.findByProps({ 'aria-label': 'Model seç' }).props.onClick());
      act(() => renderer.root.findByProps({ role: 'checkbox', 'aria-label': 'shared-a' }).props.onClick());
      assert.deepEqual(names(), ['shared-a']);
      act(() => renderer.root.findByProps({ 'aria-label': 'AI-Radar ana sayfa' }).props.onClick());
      await view(); assert.deepEqual(names(), ['shared-a']);
      assert.ok(requests.every(url => /announcements\.json|benchmarks\.json/.test(url)), 'no coding provider is requested');
      assert.ok(!renderer.root.findAllByType('button').some(button => button.children.includes('Yazılım Görevi Başarısı')));
      act(() => renderer.unmount()); renderer = null;
    }
  } finally {
    if (renderer) act(() => renderer.unmount());
    globalThis.fetch = originalFetch; globalThis.window = oldWindow;
  }
});

test('news initially shows two weeks, expands the filtered month once and preserves that progress across chart navigation', async () => {
  const originalFetch = globalThis.fetch, oldWindow = globalThis.window;
  let renderer;
  try {
    browser(); document.body = { style: { overflow: '' } }; document.documentElement.classList = { add() {}, remove() {} };
    document.addEventListener = () => {}; document.removeEventListener = () => {};
    globalThis.window = { setInterval: () => 1, clearInterval() {}, clearTimeout() {}, addEventListener() {}, removeEventListener() {},
      matchMedia: query => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }) };
    const snapshot = await editorialFeed();
    const date = days => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days)).toISOString().slice(0, 10); };
    const item = (id, company, days, preview = false) => ({ ...snapshot.items.find(x => x.company === company && !x.provenance), id, date: date(days), preview,
      title: { tr: id === 'archive-gemini' ? 'Önceki Gemini duyurusu' : id, en: id } });
    const news = { verifiedAt: date(0), updatedAt: new Date().toISOString(), items: [
      item('recent-openai', 'openai', 0), item('recent-gemini', 'gemini', 13), item('archive-gemini', 'gemini', 14),
      item('archive-openai', 'openai', 27), item('outside-month', 'openai', 35), item('archive-preview', 'openai', 20, true)
    ] };
    const benchmark = await collectBenchmarks(options(async () => response(page([raw('month-test-model', 'Google', 42, 15)]))));
    globalThis.fetch = async url => response(String(url).includes('benchmarks.json') ? benchmark : news);
    const mount = async () => act(async () => {
      renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App))));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const cards = () => renderer.root.findAllByType('article');
    const more = () => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Daha fazla göster:'));
    await mount(); assert.equal(cards().length, 2);
    assert.match(more().props['aria-label'], /2 önceki duyuru/);
    assert.match(JSON.stringify(renderer.toJSON()), /Son 2 hafta/);
    act(() => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Google / Gemini ·')).props.onClick());
    assert.equal(cards().length, 1); assert.match(more().props['aria-label'], /1 önceki duyuru/);
    act(() => renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.onChange({ target: { value: 'Önceki Gemini duyurusu' } }));
    assert.equal(cards().length, 0); assert.ok(more());
    assert.match(JSON.stringify(renderer.toJSON()), /Son 2 haftada eşleşen duyuru yok/);
    act(() => more().props.onClick());
    assert.equal(cards().length, 1, 'older-only search results become accessible'); assert.equal(more(), undefined);
    act(() => renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.onChange({ target: { value: '' } }));
    assert.equal(cards().length, 2); assert.match(JSON.stringify(renderer.toJSON()), /Son 1 ay/);
    await act(async () => {
      renderer.root.findAllByType('button').find(button => button.children.includes('Genel Zekâ')).props.onClick();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    act(() => renderer.root.findByProps({ 'aria-label': 'AI-Radar ana sayfa' }).props.onClick());
    assert.equal(cards().length, 2, 'expanded month and company filter survive navigation');
    act(() => renderer.root.findAllByType('button').find(button => button.children.includes('Filtreleri temizle')).props.onClick());
    assert.equal(cards().length, 4);
    act(() => renderer.root.findAllByType('button').find(button => button.children.some(child => typeof child === 'string' && child.includes('Önizlemeleri dahil et'))).props.onClick());
    assert.equal(cards().length, 5); assert.doesNotMatch(JSON.stringify(renderer.toJSON()), /outside-month/);
    act(() => renderer.root.findByProps({ 'aria-label': 'İngilizceye geç' }).props.onClick());
    assert.match(JSON.stringify(renderer.toJSON()), /Past month/);
    act(() => renderer.unmount()); renderer = null;
    await mount(); assert.equal(cards().length, 2, 'a new page session starts with 14 days and previews disabled');
    assert.match(JSON.stringify(renderer.toJSON()), /Past 2 weeks/);
    assert.ok(renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Show more:')));
  } finally {
    if (renderer) act(() => renderer.unmount());
    globalThis.fetch = originalFetch; globalThis.window = oldWindow;
  }
});

test('app replaces news with charts, applies company filters, and restores news search and preview state', async () => {
  const preferences = browser();
  document.body = { style: { overflow: '' } };
  document.documentElement.classList = { add() {}, remove() {} };
  document.addEventListener = () => {}; document.removeEventListener = () => {};
  globalThis.window = { setInterval: () => 1, clearInterval() {}, clearTimeout() {}, addEventListener() {}, removeEventListener() {},
    matchMedia: query => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }) };
  const snapshot = await editorialFeed();
  const date = new Date().toISOString().slice(0, 10);
  const rawNews = ['openai', 'gemini'].map(company => ({ ...snapshot.items.find(x => x.company === company && !x.provenance), date, preview: false }));
  rawNews[0].title = { ...rawNews[0].title, tr: 'İŞ AKIŞI İYİLEŞTİRMESİ' };
  const news = { verifiedAt: date, updatedAt: new Date().toISOString(), items: [...rawNews, { ...rawNews[0], id: 'preview-only-test', preview: true },
    { ...rawNews[0], id: 'pending-translation-test', title: { en: 'Pending translation fixture', tr: 'Pending translation fixture' },
      provenance: { mode: 'automatic', verification: 'official-source', adapterId: 'fixture', sourceId: 'fixture', sourceUrl: rawNews[0].url, translation: 'source-original' } }] };
  const benchmark = await collectBenchmarks(options(async () => response(page([raw('bench-openai', 'OpenAI', 42, 15), raw('bench-google', 'Google', 60, 75)]))));
  const coding = validateCodingAgents({ ...benchmark, metric: 'coding-agent', collectionMethod: 'manual', indexVersion: 2.1,
    sourceUrl: 'https://artificialanalysis.ai/agents/coding-agents', models: benchmark.models.map(model => ({ ...model, id: model.id === 'bench-openai' ? 'coding-only' : model.id, intelligence: null,
      agent: 'Test agent', sourceUrl: 'https://artificialanalysis.ai/agents/coding-agents/comparisons/claude-code-vs-codex' })) });
  const oldFetch = globalThis.fetch; let renderer;
  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    return response(String(url).includes('coding-agents.json') ? coding : String(url).includes('benchmarks.json') ? benchmark : news);
  };
  const click = async text => act(async () => {
    renderer.root.findAllByType('button').find(button => button.children.includes(text)).props.onClick();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  try {
    await act(async () => {
      renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App))));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    assert.equal(renderer.root.findAllByType('article').length, 2);
    const companyButton = id => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith(API_CONFIG.CATEGORIES.find(x => x.id === id).nameTr + ' ·'));
    act(() => companyButton('openai').props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 1);
    act(() => companyButton('gemini').props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 2, 'company selections combine with OR');
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Aktif filtreler' }).findAllByType('img').length, 2);
    act(() => renderer.root.findByProps({ 'aria-label': 'Filtreyi kaldır: ' + API_CONFIG.CATEGORIES.find(x => x.id === 'openai').nameTr }).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 1);
    act(() => renderer.root.findAllByType('button').find(button => button.children.includes('Filtreleri temizle')).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 2);
    act(() => renderer.root.findByProps({ 'aria-label': 'Haber filtrelerini aç' }).props.onClick());
    let mobile = renderer.root.findByProps({ role: 'dialog' });
    act(() => mobile.findAllByType('button').find(button => button.props['aria-label']?.startsWith(API_CONFIG.CATEGORIES.find(x => x.id === 'openai').nameTr + ' ·')).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 1, 'mobile companies use the same filter state');
    mobile = renderer.root.findByProps({ role: 'dialog' });
    act(() => mobile.findAllByType('button').find(button => button.children.some(child => typeof child === 'string' && child.includes('Önizlemeleri dahil et'))).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 2, 'mobile preview setting applies to news');
    mobile = renderer.root.findByProps({ role: 'dialog' });
    act(() => mobile.findAllByType('button').find(button => button.children.includes('Temizle')).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 2);
    act(() => renderer.root.findByProps({ 'aria-label': 'Filtre panelini kapat' }).props.onClick());
    assert.equal(renderer.root.findAllByProps({ role: 'dialog' }).length, 0);
    act(() => renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.onChange({ target: { value: 'is akisi iyilestirmesi' } }));
    assert.equal(renderer.root.findAllByType('article').length, 1, 'Turkish headlines match search without dotted-I or accent artifacts');
    assert.match(companyButton('openai').props['aria-label'], /1 duyuru$/);
    assert.match(companyButton('gemini').props['aria-label'], /0 duyuru$/);
    act(() => renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.onChange({ target: { value: '' } }));
    assert.equal(renderer.root.findAllByType('article')[0].props['data-read'], false);
    const untouchedCardClick = renderer.root.findAllByType('article')[1].props.onClick;
    act(() => renderer.root.findAllByType('article')[0].findAllByType('button')[0].props.onClick());
    assert.equal(renderer.root.findAllByType('article')[0].props['data-read'], true);
    assert.equal(renderer.root.findAllByType('article')[1].props['data-read'], false);
    assert.equal(renderer.root.findAllByType('article')[1].props.onClick, untouchedCardClick, 'opening and marking one card read must not re-render other cards');
    assert.deepEqual(JSON.parse(preferences.get('ai-radar_read_news_v1')), [rawNews[0].id]);
    act(() => renderer.root.findByProps({ 'aria-label': 'Detay penceresini kapat' }).props.onClick());
    assert.equal(renderer.root.findAllByType('article')[1].props.onClick, untouchedCardClick, 'closing details must not re-render the news grid');
    assert.doesNotMatch(JSON.stringify(renderer.toJSON()), /Pending translation fixture/);
    assert.equal(renderer.root.findAllByType('button').some(button => button.props['aria-label']?.startsWith('Ürün filtresi:')), false);
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.value, '');
    act(() => renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.onChange({ target: { value: rawNews[0].product } }));
    const newsCount = renderer.root.findAllByType('article').length;
    await click('Genel Zekâ');
    assert.equal(renderer.root.findAllByType('article').length, 0);
    assert.match(JSON.stringify(renderer.toJSON()), /bench-openai|bench-google/);
    assert.equal(renderer.root.findAllByProps({ 'aria-label': 'Şirket filtreleri' }).length, 0, 'index navigation no longer repeats the company logo toolbar');
    assert.equal(renderer.root.findAllByType('h1').length, 0, 'the news hero does not crowd the index view');
    const companies = () => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Endeks şirket filtresi:'));
    act(() => companies().props.onClick());
    act(() => renderer.root.findAllByProps({ role: 'option' }).find(option => option.children.some(child => child.children?.includes('Google / Gemini'))).props.onClick());
    assert.match(JSON.stringify(renderer.toJSON()), /bench-google/);
    assert.doesNotMatch(JSON.stringify(renderer.toJSON()), /bench-openai/);
    assert.ok(requested.every(url => !url.includes('coding-agents.json')), 'coding data is loaded only on demand');
    await click('Kodlama Endeksi');
    assert.equal(renderer.root.findAllByType('article').length, 0);
    const codingChart = () => renderer.root.findByProps({ 'aria-label': 'Kodlama Ajanı Endeksi' });
    assert.equal(codingChart().findAllByType('li').length, 1, 'company filter survives switching metrics');
    assert.ok(codingChart().findAllByType('span').some(span => span.children.includes('75')), 'coding chart uses its own measured scores');
    assert.ok(renderer.root.findAllByType('span').some(span => span.children.join('') === 'Coding Agent Index v2.1'));
    const codingRequestCount = requested.filter(url => url.includes('coding-agents.json')).length;
    act(() => renderer.root.findByType(ModelPicker).props.onChange(new Set(['bench-google'])));
    await click('Genel Zekâ');
    assert.deepEqual([...renderer.root.findByType(ModelPicker).props.selected], ['bench-google'], 'selected model persists from coding to intelligence');
    assert.ok(renderer.root.findByProps({ 'aria-label': 'Genel Zekâ' }).findAllByType('span').some(span => span.children.includes('60')));
    await click('Kodlama Endeksi');
    assert.deepEqual([...renderer.root.findByType(ModelPicker).props.selected], ['bench-google'], 'selected model persists from intelligence to coding');
    const picker = () => renderer.root.findByType(ModelPicker);
    const toggleGoogle = () => {
      const trigger = picker().findByProps({ 'aria-label': 'Model seç' });
      if (!trigger.props['aria-expanded']) act(() => trigger.props.onClick());
      act(() => picker().findByProps({ role: 'checkbox', 'aria-label': 'bench-google' }).props.onClick());
    };
    for (const [exclusive, otherView, originalView] of [
      ['coding-only', 'Genel Zekâ', 'Kodlama Endeksi'],
      ['bench-openai', 'Kodlama Endeksi', 'Genel Zekâ']
    ]) {
      if (originalView === 'Genel Zekâ') await click(originalView);
      act(() => picker().props.onChange(new Set([exclusive])));
      await click(otherView);
      toggleGoogle();
      await click(originalView);
      assert.deepEqual([...picker().props.selected].sort(), [exclusive, 'bench-google'].sort());
    }
    assert.equal(requested.filter(url => url.includes('coding-agents.json')).length, codingRequestCount, 'switching back reuses the loaded feed');
    await click('Haberlere dön');
    assert.equal(renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.value, rawNews[0].product);
    act(() => renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Tüm şirketler')).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, newsCount);
    assert.ok(renderer.root.findAllByType('button').find(button => button.props['aria-pressed'] === false && button.children.some(child => typeof child === 'string' && child.includes('Önizlemeleri dahil et'))));
    for (const view of ['Genel Zekâ', 'Kodlama Endeksi']) {
      await click(view);
      assert.equal(renderer.root.findAllByType('article').length, 0);
      const home = renderer.root.findByProps({ 'aria-label': 'AI-Radar ana sayfa' });
      assert.equal(home.props.href, '#top');
      assert.ok(home.findByType('img'), 'logo and name share the same home link');
      act(() => home.props.onClick());
      assert.equal(renderer.root.findAllByType('article').length, newsCount);
      assert.equal(renderer.root.findByProps({ 'aria-label': 'Duyurularda ara' }).props.value, rawNews[0].product);
    }
    act(() => renderer.unmount());
    await act(async () => {
      renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App))));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    assert.equal(renderer.root.findAllByType('article').filter(card => card.props['data-read']).length, 1);
    assert.equal(renderer.root.findAllByType('article').length, 2);
    await click('Yalnızca okunmayanlar');
    assert.equal(renderer.root.findAllByType('article').length, 1);
    assert.equal(renderer.root.findAllByType('article')[0].props['data-read'], false);
    act(() => renderer.root.findAllByType('article')[0].findAllByType('button')[0].props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 0, 'opening an unread card immediately removes it from the filtered list');
    assert.equal(renderer.root.findAllByProps({ role: 'dialog' }).length, 1, 'details remain open after the card leaves the list');
    act(() => renderer.root.findByProps({ 'aria-label': 'Detay penceresini kapat' }).props.onClick());
    assert.match(JSON.stringify(renderer.toJSON()), /Eşleşen okunmamış duyuru yok/);
    assert.equal(JSON.parse(preferences.get('ai-radar_news_filters_v1')).unreadOnly, true);
    act(() => renderer.root.findByProps({ 'aria-label': 'Haber filtrelerini aç' }).props.onClick());
    mobile = renderer.root.findByProps({ role: 'dialog' });
    act(() => mobile.findAllByType('button').find(button => button.children.includes('Yalnızca okunmayanlar')).props.onClick());
    assert.equal(renderer.root.findAllByType('article').length, 2, 'mobile unread control updates the same state');
    act(() => renderer.root.findByProps({ 'aria-label': 'Filtre panelini kapat' }).props.onClick());
    act(() => companyButton('openai').props.onClick());
    await click('Yeni modeller');
    const controls = renderer.root.findByType(SearchBar);
    act(() => controls.props.onAudienceChange('developer'));
    act(() => controls.props.onTogglePreviews());
    act(() => controls.props.onToggleUnread());
    assert.deepEqual(JSON.parse(preferences.get('ai-radar_news_filters_v1')), {
      companies: ['openai'], kinds: ['model'], audience: 'developer', unreadOnly: true
    });
    act(() => renderer.unmount());
    await act(async () => {
      renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null, React.createElement(App))));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const savedControls = renderer.root.findByType(SearchBar).props;
    assert.deepEqual(savedControls.selectedKinds, ['model']);
    assert.equal(savedControls.audience, 'developer');
    assert.equal(savedControls.unreadOnly, true);
    assert.equal(savedControls.showPreviews, false, 'previews remain opt-in on every startup');
    assert.equal(companyButton('openai').props['aria-pressed'], true);
    await click('Filtreleri temizle');
    assert.equal(renderer.root.findAllByType('article').length, 2);
    assert.deepEqual(JSON.parse(preferences.get('ai-radar_news_filters_v1')), {
      companies: [], kinds: [], audience: 'all', unreadOnly: false
    });
  } finally {
    if (renderer) act(() => renderer.unmount());
    globalThis.fetch = oldFetch;
  }
});
