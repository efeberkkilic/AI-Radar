import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import React from 'react';
import { create, act } from 'react-test-renderer';
import { loadTsModule } from './load-ts-module.mjs';
import { providers } from '../scripts/news/adapters/index.mjs';
import { editorialFeed } from './fixtures/editorial-feed.mjs';

const load = async path => import(await loadTsModule('../src/' + path));
const { getMonthWindow, filterToLastMonth, getFortnightWindow, filterToLastFortnight } = await load('utils/recentAnnouncements.ts');
const { LanguageProvider, useLanguage } = await load('context/LanguageContext.tsx');
const { ThemeProvider } = await load('context/ThemeContext.tsx');
const { Header } = await load('components/layout/Header.tsx');
const { Footer } = await load('components/layout/Footer.tsx');
const { CategoryTabs } = await load('components/filters/CategoryTabs.tsx');
const { FilterSelect } = await load('components/filters/FilterSelect.tsx');
const { SearchBar } = await load('components/filters/SearchBar.tsx');
const { announcementText } = await load('utils/announcementText.ts');
const { ReleaseDetailModal } = await load('components/modal/ReleaseDetailModal.tsx');
const { MinimalistGrid } = await load('components/presets/MinimalistGrid.tsx');
const { formatAnnouncement } = await load('services/announcementService.ts');
const { API_CONFIG } = await load('config/api.config.ts');
const { NEWS_SOURCES } = await load('config/sources.ts');
const { NewNewsNotice } = await load('components/common/NewNewsNotice.tsx');
const { AnnouncementSections } = await load('components/common/AnnouncementSections.tsx');
const { ActiveFilters } = await load('components/filters/ActiveFilters.tsx');
const { cardHighlights, cardContent } = await load('utils/cardHighlights.ts');
const { newsUpdatesReducer, newAnnouncements } = await load('utils/newsUpdates.ts');
const { MobileFilters } = await load('components/filters/MobileFilters.tsx');
const { useLocalState } = await load('hooks/useLocalState.ts');
const { NEWS_FILTERS_KEY, DEFAULT_NEWS_FILTERS, parseNewsFilters } = await load('utils/localPreferences.ts');
const feed = await editorialFeed();

test('saved news preferences ignore unknown companies and malformed values; blocked storage keeps session filters usable', () => {
  for (const invalid of [null, [], 1, 'invalid']) assert.deepEqual(parseNewsFilters(invalid), DEFAULT_NEWS_FILTERS);
  assert.deepEqual(parseNewsFilters({ companies: ['openai', 'missing-company', 'openai', null, 'all'], kinds: ['feature', 'bad', 'feature'],
    audience: 'bad', unreadOnly: 'true', previews: true }), { companies: ['openai'], kinds: ['feature'], audience: 'all', unreadOnly: false });
  for (const blocked of [false, true]) {
    setupStorage('tr', blocked);
    if (!blocked) localStorage.setItem(NEWS_FILTERS_KEY, '{corrupt JSON');
    let current, update, renderer;
    const Harness = () => { [current, update] = useLocalState(NEWS_FILTERS_KEY, DEFAULT_NEWS_FILTERS, parseNewsFilters); return null; };
    try {
      act(() => { renderer = create(React.createElement(Harness)); });
      assert.deepEqual(current, DEFAULT_NEWS_FILTERS);
      act(() => update(previous => ({ ...previous, unreadOnly: true, companies: ['gemini'] })));
      assert.deepEqual(current.companies, ['gemini']); assert.equal(current.unreadOnly, true);
    } finally { if (renderer) act(() => renderer.unmount()); }
  }
});

test('unread toggle and removable chip use the selected language and accessible pressed state', () => {
  for (const lang of ['tr', 'en']) {
    setupStorage(lang); let renderer;
    const label = lang === 'tr' ? 'Yalnızca okunmayanlar' : 'Unread only';
    const Harness = () => {
      const [unreadOnly, setUnread] = React.useState(false);
      const onToggleUnread = () => setUnread(previous => !previous);
      return React.createElement(React.Fragment, null,
        React.createElement(SearchBar, { value: '', onChange() {}, resultsCount: 2, selectedKinds: [], onToggleKind() {}, onClearKinds() {},
          audience: 'all', onAudienceChange() {}, showPreviews: false, onTogglePreviews() {}, unreadOnly, onToggleUnread }),
        React.createElement(ActiveFilters, { companies: [], kinds: [], audience: 'all', query: '', previews: false, unreadOnly, onUnread: onToggleUnread,
          onCompany() {}, onKind() {}, onAudience() {}, onQuery() {}, onPreviews() {}, onClear() {} }));
    };
    try {
      act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Harness))); });
      const toggle = () => renderer.root.findAllByType('button').find(button => button.children.includes(label));
      assert.equal(toggle().props['aria-pressed'], false);
      act(() => toggle().props.onClick());
      assert.equal(toggle().props['aria-pressed'], true);
      const prefix = lang === 'tr' ? 'Filtreyi kaldır: ' : 'Remove filter: ';
      act(() => renderer.root.findByProps({ 'aria-label': prefix + label }).props.onClick());
      assert.equal(toggle().props['aria-pressed'], false);
    } finally { if (renderer) act(() => renderer.unmount()); }
  }
});

test('the initial news window contains exactly 14 UTC dates across months, leap years and year boundaries', () => {
  for (const [today, from] of [['2026-10-26', '2026-10-13'], ['2026-03-01', '2026-02-16'], ['2024-03-01', '2024-02-17'], ['2026-01-05', '2025-12-23']]) {
    const now = new Date(today + 'T23:59:00Z');
    assert.deepEqual(getFortnightWindow(now), { from, to: today });
    const before = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
    const after = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
    const items = [before, from, today, after].map(date => ({ publishedAt: date + 'T12:00:00Z' }));
    assert.deepEqual(filterToLastFortnight([...items, { publishedAt: 'invalid' }], now).map(x => x.publishedAt.slice(0, 10)), [from, today]);
  }
});

test('mobile filters preserve choices across closing, trap focus, honor nested Escape, clear, and close on desktop resize', () => {
  const oldWindow = globalThis.window;
  try {
    for (const language of ['tr', 'en']) {
      setupStorage(language); const handlers = new Map(); let mediaChange;
      const media = { matches: false, addEventListener: (_, fn) => { mediaChange = fn; }, removeEventListener() {} };
      globalThis.window = { matchMedia: () => media };
      document.addEventListener = (event, fn) => handlers.set(event, fn);
      document.removeEventListener = event => handlers.delete(event);
      document.body = { style: { overflow: 'auto' } };
      let restored = 0, firstFocus = 0, lastFocus = 0;
      const first = { focus: () => { firstFocus++; } }, last = { focus: () => { lastFocus++; } };
      document.activeElement = { focus: () => { restored++; } };
      const Harness = () => {
        const [selected, select] = React.useState(false);
        return React.createElement(MobileFilters, { activeCount: Number(selected), resultsCount: selected ? 1 : 3, onClear: () => select(false) },
          React.createElement('input', { type: 'checkbox', checked: selected, 'aria-label': 'fixture-company', onChange: () => select(!selected) }));
      };
      let renderer;
      const closeName = language === 'tr' ? 'Filtre panelini kapat' : 'Close filter panel';
      act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Harness)), {
        createNodeMock: ({ props }) => props.role === 'dialog' ? { querySelectorAll: () => [first, last] } : props['aria-label'] === closeName ? first : null
      }); });
      const trigger = () => renderer.root.findAllByType('button').find(x => x.props['aria-haspopup'] === 'dialog');
      assert.equal(renderer.root.findAllByProps({ role: 'dialog' }).length, 0);
      act(() => trigger().props.onClick()); assert.equal(document.body.style.overflow, 'hidden');
      assert.equal(firstFocus, 1);
      act(() => renderer.root.findByType('input').props.onChange());
      assert.equal(renderer.root.findByType('input').props.checked, true);
      document.activeElement = last;
      act(() => handlers.get('keydown')({ key: 'Tab', preventDefault() {}, shiftKey: false })); assert.equal(firstFocus, 2);
      document.activeElement = first;
      act(() => handlers.get('keydown')({ key: 'Tab', preventDefault() {}, shiftKey: true })); assert.equal(lastFocus, 1);
      act(() => handlers.get('keydown')({ key: 'Escape', defaultPrevented: true })); assert.equal(trigger().props['aria-expanded'], true);
      act(() => renderer.root.findByProps({ 'aria-label': closeName }).props.onClick());
      assert.equal(document.body.style.overflow, 'auto'); assert.equal(restored, 1);
      act(() => trigger().props.onClick()); assert.equal(renderer.root.findByType('input').props.checked, true);
      act(() => renderer.root.findAllByType('button').find(x => x.children.includes(language === 'tr' ? 'Temizle' : 'Clear')).props.onClick());
      assert.equal(renderer.root.findByType('input').props.checked, false);
      act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} })); assert.equal(trigger().props['aria-expanded'], false);
      act(() => trigger().props.onClick()); media.matches = true;
      act(() => mediaChange()); assert.equal(trigger().props['aria-expanded'], false); assert.equal(document.body.style.overflow, 'auto');
      act(() => renderer.unmount());
    }
  } finally { globalThis.window = oldWindow; }
});

test('new announcements wait for acceptance, accumulate once, and hold translated pending entries until accepted', () => {
  const date = new Date().toISOString().slice(0, 10);
  const existing = { ...formatAnnouncement(feed.items[0]), id: 'existing', publishedAt: date + 'T12:00:00Z', sourceOriginal: false };
  const first = { ...existing, id: 'new-first' }, second = { ...existing, id: 'new-second' };
  const initial = newsUpdatesReducer({ visible: [], latest: null }, { type: 'receive', items: [existing], initial: true });
  let state = newsUpdatesReducer(initial, { type: 'receive', items: [first, existing] });
  assert.deepEqual(state.visible.map(x => x.id), ['existing']);
  state = newsUpdatesReducer(state, { type: 'receive', items: [second, first, existing] });
  assert.equal(newAnnouncements(state.visible, state.latest).length, 2);
  state = newsUpdatesReducer(state, { type: 'accept' });
  assert.deepEqual(state.visible.map(x => x.id), ['new-second', 'new-first', 'existing']);
  assert.equal(state.latest, null);
  state = newsUpdatesReducer({ visible: [{ ...first, sourceOriginal: true }, existing], latest: null }, { type: 'receive', items: [first, existing] });
  assert.equal(state.visible[0].sourceOriginal, true, 'translation must not insert a previously hidden card mid-read');
  assert.equal(newAnnouncements(state.visible, state.latest).length, 1);
  assert.equal(newsUpdatesReducer(state, { type: 'accept' }).visible[0].sourceOriginal, false);
  assert.equal(newAnnouncements([existing], [{ ...first, publishedAt: '2020-01-01T12:00:00Z' }]).length, 0);
});

test('the new-news notice localizes its count, announces politely, and reveals news only on click', () => {
  for (const lang of ['tr', 'en']) {
    setupStorage(lang); let accepted = 0, renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 3, onShow: () => { accepted++; } }))); });
    assert.match(JSON.stringify(renderer.toJSON()), lang === 'tr' ? /3 yeni haber var/ : /3 new announcements/);
    assert.equal(renderer.root.findByProps({ role: 'status' }).children[0], lang === 'tr' ? '3 yeni haber var' : '3 new announcements');
    assert.equal(accepted, 0);
    act(() => renderer.root.findByType('button').props.onClick()); assert.equal(accepted, 1);
    act(() => renderer.update(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 4, loading: true, onShow: () => { accepted++; } }))));
    assert.equal(renderer.root.findByProps({ role: 'status' }).children[0], lang === 'tr' ? 'Şu anda yeni haberler çekiliyor…' : 'Fetching new announcements…');
    assert.equal(renderer.root.findAllByType('button').length, 0, 'partial batches cannot be shown before collection finishes');
    act(() => renderer.update(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 5, loading: false, onShow: () => { accepted++; } }))));
    assert.equal(renderer.root.findByProps({ role: 'status' }).children[0], lang === 'tr' ? '5 yeni haber var' : '5 new announcements');
    act(() => renderer.root.findByType('button').props.onClick()); assert.equal(accepted, 2);
    act(() => renderer.update(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 0, loading: true, onShow() {} }))));
    assert.equal(renderer.toJSON(), null, 'background scans stay silent until the first matching announcement');
    act(() => renderer.update(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 0, loading: false, onShow() {} }))));
    assert.equal(renderer.toJSON(), null, 'a completed scan with no new announcements leaves no notice');
    act(() => renderer.unmount());
  }
});

test('the notice moves to the bottom after scrolling past its slot and restores its place without a layout jump', () => {
  setupStorage('tr');
  const previousIntersection = globalThis.IntersectionObserver, previousResize = globalThis.ResizeObserver;
  let callback, observed, resized, disconnected = 0, renderer;
  const slot = {}, notice = { getBoundingClientRect: () => ({ height: 50 }) };
  globalThis.IntersectionObserver = class {
    constructor(handler) { callback = handler; }
    observe(element) { observed = element; }
    disconnect() { disconnected++; }
  };
  globalThis.ResizeObserver = class { observe(element) { resized = element; } disconnect() { disconnected++; } };
  try {
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(NewNewsNotice, { count: 1, onShow() {} })), {
      createNodeMock: ({ props }) => props['data-news-notice'] ? slot : props['data-news-notice-content'] ? notice : null
    }); });
    assert.equal(observed, slot); assert.equal(resized, notice);
    assert.equal(renderer.root.findByProps({ 'data-news-notice': true }).props.style.minHeight, 50);
    act(() => callback([{ boundingClientRect: { top: -100 } }]));
    assert.match(renderer.root.findByProps({ 'data-news-notice-content': true }).props.className, /fixed bottom-6/);
    act(() => callback([{ boundingClientRect: { top: 300 } }]));
    assert.doesNotMatch(renderer.root.findByProps({ 'data-news-notice-content': true }).props.className, /fixed bottom-6/);
    assert.equal(renderer.root.findAllByType('button').length, 1);
    act(() => renderer.unmount()); renderer = null;
    assert.equal(disconnected, 2);
  } finally {
    if (renderer) act(() => renderer.unmount());
    globalThis.IntersectionObserver = previousIntersection; globalThis.ResizeObserver = previousResize;
  }
});

test('active company chips show every selected company, remove one at a time, and clear all filters in both languages', () => {
  for (const lang of ['tr', 'en']) {
    setupStorage(lang); let removed, cleared = false, renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(ActiveFilters, {
      companies: ['openai', 'gemini'], kinds: ['model'], audience: 'developer', query: 'GPT', previews: true,
      onCompany: id => { removed = id; }, onKind() {}, onAudience() {}, onQuery() {}, onPreviews() {}, onClear: () => { cleared = true; }
    }))); });
    assert.equal(renderer.root.findAllByType('img').length, 2);
    const prefix = lang === 'tr' ? 'Filtreyi kaldır: ' : 'Remove filter: ';
    const name = API_CONFIG.CATEGORIES.find(x => x.id === 'openai')[lang === 'tr' ? 'nameTr' : 'nameEn'];
    act(() => renderer.root.findByProps({ 'aria-label': prefix + name }).props.onClick()); assert.equal(removed, 'openai');
    act(() => renderer.root.findAllByType('button').find(x => x.children.includes(lang === 'tr' ? 'Filtreleri temizle' : 'Clear filters')).props.onClick());
    assert.equal(cleared, true); act(() => renderer.unmount());
  }
});

test('cards remove only repeated facts and preserve distinct versions; full announcement details stay complete', () => {
  const summary = 'Model v2.0 adds support for working with large local repositories.';
  const point = 'Model v3.0 adds support for working with large local repositories.';
  assert.deepEqual(cardHighlights(summary, [summary, point, point]), [point]);
  const item = { ...formatAnnouncement(feed.items[0]), sourceOriginal: false, whatChangedTr: summary, highlightsTr: [summary, point] };
  setupStorage('tr'); let renderer;
  act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(AnnouncementSections, { item, compact: true, onOpenDetails() {} }))); });
  const paragraphs = renderer.root.findAllByType('p').map(x => x.children.join('')).join('\n');
  const bullets = renderer.root.findAllByType('li').map(x => JSON.stringify(x.children.map(y => typeof y === 'string' ? y : y.children)));
  assert.ok(paragraphs.includes(summary)); assert.equal(bullets.length, 1); assert.ok(bullets[0].includes(point));
  assert.equal(renderer.root.findAllByType('h3').length, 3);
  act(() => renderer.unmount());
  act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(AnnouncementSections, { item }))); });
  assert.equal(renderer.root.findAllByType('li').length, 2); act(() => renderer.unmount());
});

test('compact cards move an existing independent feature without repeating it or changing versions', () => {
  for (const [summary, point, remainder] of [
    ['Model v2.7 adds image input for local workflows. Local repositories can now be indexed without uploading files.',
      'Model v2.7 adds image input for local workflows.', 'Local repositories can now be indexed without uploading files.'],
    ['Local repositories can now be indexed without uploading files. Model v2.7 adds image input for local workflows.',
      'Model v2.7 adds image input for local workflows.', 'Local repositories can now be indexed without uploading files.'],
    ['Bağlam için yan sorular yeniden oynatılıyor ve Yönetilen Aracı, isteğe bağlı oturum özetleriyle özel takip ekliyor.',
      'Bağlam için yan sorular yeniden oynatılıyor.', 'Yönetilen Aracı, isteğe bağlı oturum özetleriyle özel takip ekliyor.'],
    ['Local repositories can now be indexed without uploading files and Model v2.7 adds image input for local workflows.',
      'Model v2.7 adds image input for local workflows.', 'Local repositories can now be indexed without uploading files']
  ]) {
    assert.deepEqual(cardContent(summary, [summary, point]), { summary: remainder, highlights: [point] });
  }
  const fact = 'Model v2.7 adds support for working with local repositories.';
  assert.deepEqual(cardContent(fact, [fact]), { summary: fact, highlights: [] }, 'a single fact cannot produce an invented second feature');
  assert.deepEqual(cardContent(null, []), { summary: '', highlights: [] });
});

test('single-fact cards show a localized one-line feature notice while full details preserve the source', () => {
  for (const language of ['tr', 'en']) {
    setupStorage(language); let renderer;
    const source = { ...formatAnnouncement(feed.items[0]), sourceOriginal: false,
      whatChangedTr: 'Model v2.7 yerel kod depolarıyla çalışmayı destekliyor.',
      whatChangedEn: 'Model v2.7 supports working with local repositories.' };
    source.highlightsTr = [source.whatChangedTr]; source.highlightsEn = [source.whatChangedEn];
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(AnnouncementSections, { item: source, compact: true, onOpenDetails() {} }))); });
    const features = renderer.root.findAllByType('section')[1];
    assert.equal(features.findAllByType('button').length, 0);
    assert.equal(features.findByType('p').children[0], language === 'tr' ? 'Bu duyuruda ek özellik detayı bulunmuyor.' : 'No additional feature details are provided for this announcement.');
    assert.equal(renderer.root.findAllByType('h3').length, 3);
    act(() => renderer.update(React.createElement(LanguageProvider, null, React.createElement(AnnouncementSections, { item: source }))));
    assert.equal(renderer.root.findByType('li').children[0], language === 'tr' ? source.whatChangedTr : source.whatChangedEn);
    act(() => renderer.unmount());
  }
});

test('the inclusive past-month window clamps month ends and handles year boundaries', () => {
  for (const [today, from] of [['2026-10-18', '2026-09-18'], ['2026-03-31', '2026-02-28'], ['2024-03-31', '2024-02-29'], ['2026-01-12', '2025-12-12']]) {
    assert.deepEqual(getMonthWindow(new Date(today)), { from, to: today });
  }
  const dates = ['2026-09-17', '2026-09-18', '2026-10-18', '2026-10-19'];
  assert.deepEqual(filterToLastMonth(dates.map(date => ({ publishedAt: date + 'T12:00:00Z' })), new Date('2026-10-18')).map(item => item.publishedAt.slice(0, 10)), ['2026-09-18', '2026-10-18']);
});

test('every company has a local, valid logo asset', async () => {
  for (const company of API_CONFIG.CATEGORIES.filter(item => item.id !== 'all')) {
    const svg = await readFile(new URL('../public/' + company.logoUrl, import.meta.url), 'utf8');
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /<script|onload=|<image|<foreignObject/i);
    const announcement = feed.items.find(item => item.company === company.id);
    if (announcement) assert.equal(formatAnnouncement(announcement).logoUrl, '/' + company.logoUrl);
  }
});

function setupStorage(saved, blocked = false) {
  const values = new Map(saved ? [['ai-radar_language', saved]] : []);
  globalThis.localStorage = {
    getItem: key => { if (blocked) throw new Error('Storage blocked'); return values.get(key) ?? null; },
    setItem: (key, value) => { if (blocked) throw new Error('Storage blocked'); values.set(key, value); }
  };
  globalThis.document = { title: '', querySelector: () => null, documentElement: { lang: '', classList: { add() {}, remove() {} } } };
  return values;
}

test('language toggle updates cards, accessible logo filters, navbar, footer, HTML language, and persistence', () => {
  const values = setupStorage('tr');
  const items = feed.items.map(formatAnnouncement);
  let selection;
  const counts = Object.fromEntries(API_CONFIG.CATEGORIES.map(item => [item.id, items.filter(entry => item.id === 'all' || entry.category === item.id).length]));
  let renderer;
  act(() => { renderer = create(React.createElement(ThemeProvider, null, React.createElement(LanguageProvider, null,
    React.createElement(Header),
    React.createElement(CategoryTabs, { activeCategory: 'all', onSelectCategory: value => { selection = value; }, categoryCounts: counts, selectedTech: 'all', onSelectTech() {}, releases: items }),
    React.createElement(MinimalistGrid, { releases: items, onSelectRelease() {} }),
    React.createElement(Footer)))) });
  const markup = () => JSON.stringify(renderer.toJSON());
  assert.match(markup(), /Ne değişti\?/);
  assert.match(markup(), /Öne çıkan özellikler/);
  assert.match(markup(), /Ne zaman kullanılabilir\?/);
  assert.doesNotMatch(markup(), /Sana etkisi|Kimler kullanabiliyor/);
  assert.match(markup(), /efeberk.dev/);
  assert.equal(document.documentElement.lang, 'tr');
  act(() => renderer.root.findByProps({ 'aria-label': 'İngilizceye geç' }).props.onClick());
  assert.equal(document.documentElement.lang, 'en');
  assert.match(document.title, /^AI-Radar/);
  assert.equal(values.get('ai-radar_language'), 'en');
  assert.match(markup(), /What changed\?/);
  assert.match(markup(), /Key features/);
  assert.match(markup(), /When will it be available\?/);
  assert.doesNotMatch(markup(), /What it means for you|Who can use it/);
  assert.doesNotMatch(markup(), /Ne değişti|ürünct|Ürünsi/);
  const gemini = renderer.root.findAllByType('button').find(button => button.props['aria-label']?.startsWith('Google / Gemini'));
  assert.ok(gemini.findByType('img').props.src.endsWith('/logos/gemini.svg'));
  act(() => gemini.props.onClick());
  assert.equal(selection, 'gemini');
  assert.equal(renderer.root.findAllByType('article').length, items.length);
  for (const card of renderer.root.findAllByType('article')) assert.ok(card.findByType('img').props.src.startsWith('/logos/'));
  act(() => renderer.unmount());
});

test('saved English survives remount; invalid or unavailable storage falls back safely to Turkish', () => {
  for (const [saved, blocked, expected] of [['en', false, 'en'], ['invalid', false, 'tr'], [null, true, 'tr']]) {
    setupStorage(saved, blocked);
    let current;
    const Probe = () => { current = useLanguage(); return null; };
    let renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe))); });
    assert.equal(current.language, expected);
    act(() => { current.toggleLanguage(); current.toggleLanguage(); });
    assert.equal(current.language, expected);
    act(() => renderer.unmount());
  }
});

test('footer news sources match configured official adapters', () => {
  const listed = NEWS_SOURCES.flatMap(source => source.links.map(link => source.company + ':' + link.href)).sort();
  const configured = providers.flatMap(provider => provider.sources.map(source => provider.company + ':' + source.url)).sort();
  assert.deepEqual(listed, configured);
});

test('footer sources dialog lists three stacked groups, changes language, and closes on backdrop or Escape', () => {
  setupStorage('tr');
  document.body = { style: { overflow: 'auto' } };
  const handlers = new Map();
  globalThis.window = { addEventListener: (name, handler) => handlers.set(name, handler), removeEventListener: name => handlers.delete(name) };
  let context; let renderer;
  const Probe = () => { context = useLanguage(); return null; };
  act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe), React.createElement(Footer))); });
  const trigger = () => renderer.root.findByProps({ 'aria-haspopup': 'dialog' });
  assert.equal(trigger().props['aria-expanded'], false);
  act(() => trigger().props.onClick());
  assert.equal(renderer.root.findAllByProps({ role: 'dialog' }).length, 1);
  assert.equal(document.body.style.overflow, 'hidden');
  assert.deepEqual(renderer.root.findAllByType('h3').map(node => node.children.join('')), ['Haber ve duyuru kaynakları', 'Çeviri ve metin düzenleme', 'Grafik ve endeks verileri']);
  for (const url of [...NEWS_SOURCES.flatMap(source => source.links.map(link => link.href)), 'https://ai.google.dev/gemini-api/docs', 'https://artificialanalysis.ai/']) {
    const link = renderer.root.findByProps({ href: url });
    assert.equal(link.props.target, '_blank');
    assert.equal(link.props.rel, 'noopener noreferrer');
  }
  act(() => context.setLanguage('en'));
  assert.deepEqual(renderer.root.findAllByType('h3').map(node => node.children.join('')), ['News and announcements', 'Translation and text editing', 'Charts and index data']);
  act(() => renderer.root.findAll(node => node.type === 'div' && node.props['aria-hidden'] === 'true' && node.props.onClick)[0].props.onClick());
  assert.equal(trigger().props['aria-expanded'], false); assert.equal(document.body.style.overflow, 'auto');
  act(() => trigger().props.onClick());
  act(() => handlers.get('keydown')({ key: 'Escape', preventDefault() {} }));
  assert.equal(renderer.root.findAllByProps({ role: 'dialog' }).length, 0);
  act(() => trigger().props.onClick());
  act(() => renderer.root.findByProps({ 'aria-label': 'Close sources' }).props.onClick());
  assert.equal(trigger().props['aria-expanded'], false);
  act(() => renderer.unmount());
  assert.equal(handlers.size, 0); assert.equal(document.body.style.overflow, 'auto');
});

test('shared filter menus support selection, keyboard navigation, escape, and outside dismissal', () => {
  setupStorage('tr');
  const listeners = new Map();
  document.addEventListener = (name, handler) => listeners.set(name, handler);
  document.removeEventListener = name => listeners.delete(name);
  let selected = 'all'; let renderer;
  act(() => { renderer = create(React.createElement(LanguageProvider, null,
    React.createElement(FilterSelect, { label: 'Audience', menuLabel: 'Select audience', value: 'all',
      options: [{ value: 'all', label: 'All' }, { value: 'general', label: 'General users' }, { value: 'developer', label: 'Developers' }],
      onChange: value => { selected = value; } }))); });
  const trigger = () => renderer.root.findByProps({ 'aria-haspopup': 'listbox' });
  const list = () => renderer.root.findByProps({ role: 'listbox' });
  const key = key => act(() => list().props.onKeyDown({ key, preventDefault() {} }));
  assert.equal(trigger().props['aria-expanded'], false);
  act(() => trigger().props.onClick());
  assert.equal(trigger().props['aria-expanded'], true);
  assert.equal(renderer.root.findAllByProps({ role: 'option' }).length, 3);
  assert.equal(renderer.root.findAllByProps({ role: 'option' })[0].props['aria-selected'], true);
  key('End'); key('Enter');
  assert.equal(selected, 'developer');
  assert.equal(trigger().props['aria-expanded'], false);
  act(() => trigger().props.onClick());
  key('g'); key('Enter');
  assert.equal(selected, 'general');
  act(() => trigger().props.onKeyDown({ key: 'ArrowDown', preventDefault() {} }));
  key('Escape');
  assert.equal(trigger().props['aria-expanded'], false);
  act(() => trigger().props.onClick());
  act(() => listeners.get('pointerdown')({ target: {} }));
  assert.equal(trigger().props['aria-expanded'], false);
  assert.equal(listeners.size, 0);
  act(() => trigger().props.onClick());
  act(() => renderer.root.findAllByProps({ role: 'option' })[0].props.onClick());
  assert.equal(selected, 'all');
  act(() => renderer.unmount());
});

test('audience filter uses the themed menu with localized options and preserves selected filter values', () => {
  for (const language of ['tr', 'en']) {
    setupStorage(language);
    document.addEventListener = () => {};
    document.removeEventListener = () => {};
    let selected;
    const Harness = () => {
      const [audience, setAudience] = React.useState('all');
      return React.createElement(SearchBar, { value: '', onChange() {}, resultsCount: 3, selectedKinds: [], onToggleKind() {}, onClearKinds() {},
        showPreviews: true, onTogglePreviews() {}, previewCount: 0, audience,
        onAudienceChange: value => { selected = value; setAudience(value); } });
    };
    let renderer;
    act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Harness))); });
    const trigger = () => renderer.root.findByProps({ 'aria-haspopup': 'listbox' });
    assert.match(trigger().props['aria-label'], language === 'tr' ? /Hedef kitle: Herkes/ : /Audience: All audiences/);
    act(() => trigger().props.onClick());
    assert.equal(renderer.root.findAllByProps({ role: 'option' }).length, 3);
    act(() => renderer.root.findAllByProps({ role: 'option' })[2].props.onClick());
    assert.equal(selected, 'developer');
    assert.match(trigger().props['aria-label'], language === 'tr' ? /Geliştirici/ : /Developers/);
    assert.equal(trigger().props['aria-expanded'], false);
    act(() => renderer.unmount());
  }
});

test('untranslated headlines remain usable while unverified body translations are withheld', () => {
  const item = { ...formatAnnouncement(feed.items[0]), sourceOriginal: true, originalLanguage: 'en', title: 'Untranslated source headline', translatedTitle: 'Untranslated source headline',
    whatChangedTr: 'English source paragraph', highlightsTr: ['English source feature'] };
  const tr = announcementText(item, 'tr');
  assert.equal(tr.pending, true);
  assert.equal(tr.title, item.title);
  assert.doesNotMatch(tr.title, /Çeviri bekleniyor/);
  assert.doesNotMatch(JSON.stringify(tr), /English source paragraph|English source feature/);
  assert.equal(announcementText(item, 'en').title, item.title);
  const chinese = announcementText({ ...item, originalLanguage: 'zh', title: '中文公告' }, 'en');
  assert.equal(chinese.pending, true);
  assert.equal(chinese.title, '中文公告');
  setupStorage('tr');
  let renderer;
  act(() => { renderer = create(React.createElement(LanguageProvider, null,
    React.createElement(MinimalistGrid, { releases: [item], onSelectRelease() {} }))); });
  assert.equal(renderer.root.findByType('h2').props.lang, 'en');
  assert.match(JSON.stringify(renderer.toJSON()), /Untranslated source headline/);
  assert.match(JSON.stringify(renderer.toJSON()), /Türkçe çeviri bekleniyor/);
  act(() => renderer.unmount());
});

test('language changes update both open detail modal and card title, copy, features, timing, and source controls', () => {
  setupStorage('tr');
  document.body = { style: { overflow: '' } };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const item = { ...formatAnnouncement(feed.items.find(item => !item.provenance)), sourceOriginal: false,
    title: 'English announcement title', translatedTitle: 'Türkçe duyuru başlığı',
    whatChangedEn: 'English change description', whatChangedTr: 'Türkçe değişiklik açıklaması',
    highlightsEn: ['English feature description'], highlightsTr: ['Türkçe özellik açıklaması'],
    releaseTimingEn: 'English rollout details', releaseTimingTr: 'Türkçe erişim ayrıntıları' };
  let context; let renderer;
  const Probe = () => { context = useLanguage(); return null; };
  act(() => { renderer = create(React.createElement(LanguageProvider, null, React.createElement(Probe),
    React.createElement(MinimalistGrid, { releases: [item], onSelectRelease() {} }),
    React.createElement(ReleaseDetailModal, { item, onClose() {} }))); });
  const markup = () => JSON.stringify(renderer.toJSON());
  for (const language of ['tr', 'en', 'tr']) {
    act(() => context.setLanguage(language));
    if (language === 'tr') {
      assert.match(markup(), /Türkçe duyuru başlığı/); assert.match(markup(), /Türkçe değişiklik açıklaması/);
      assert.match(markup(), /Türkçe özellik açıklaması/); assert.match(markup(), /Türkçe erişim ayrıntıları/);
      assert.doesNotMatch(markup(), /English announcement title|English change description|English feature description|English rollout details/);
    } else {
      assert.match(markup(), /English announcement title/); assert.match(markup(), /English change description/);
      assert.match(markup(), /English feature description/); assert.match(markup(), /English rollout details/);
      assert.doesNotMatch(markup(), /Türkçe duyuru başlığı|Türkçe değişiklik açıklaması|Türkçe özellik açıklaması|Türkçe erişim ayrıntıları/);
    }
  }
  act(() => renderer.unmount());
  assert.equal(document.body.style.overflow, '');
});

test('clicking a card opens its announcement once, while child actions and text selection remain usable', async () => {
  const { parseHTML } = await import('linkedom');
  const previous = { window: globalThis.window, document: globalThis.document, storage: globalThis.localStorage, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  let root;
  try {
    const { window, document } = parseHTML('<html><head></head><body><div id="cards"></div></body></html>');
    globalThis.window = window; globalThis.document = document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = await import('react-dom/client');
    const item = formatAnnouncement(feed.items.find(item => !item.provenance));
    for (const language of ['tr', 'en']) {
      globalThis.localStorage = { getItem: key => key === 'ai-radar_language' ? language : null, setItem() {} };
      let selection = null; window.getSelection = () => selection;
      const opened = [];
      root = createRoot(document.getElementById('cards'));
      await act(async () => root.render(React.createElement(LanguageProvider, null, React.createElement(MinimalistGrid, {
        releases: [item], onSelectRelease: value => opened.push(value.id)
      }))));
      const card = document.querySelector('article');
      const click = async target => act(async () => target.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })));
      await click(card.querySelector('p')); assert.deepEqual(opened, [item.id]);
      await click(card.querySelector('img')); assert.equal(opened.length, 2);
      await click(card); assert.equal(opened.length, 3);
      await click(card.querySelector('h2 button')); assert.equal(opened.length, 4, 'headline bubbling must not open twice');
      await click(card.querySelector('button[aria-label] svg')); assert.equal(opened.length, 5, 'View icon bubbling must not open twice');
      const paragraph = card.querySelector('p');
      selection = { isCollapsed: false, anchorNode: paragraph.firstChild };
      await click(paragraph); assert.equal(opened.length, 5, 'selecting card text must not open the announcement');
      selection = { isCollapsed: true, anchorNode: paragraph.firstChild };
      await click(card.querySelector('time')); assert.equal(opened.length, 6);
      await act(async () => root.unmount()); root = null;
    }
  } finally {
    if (root) await act(async () => root.unmount());
    globalThis.window = previous.window; globalThis.document = previous.document; globalThis.localStorage = previous.storage;
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous.act;
  }
});

test('refreshing an open announcement preserves focus and Escape uses the latest close callback', () => {
  setupStorage('tr');
  const handlers = new Map();
  globalThis.window = { addEventListener: (name, handler) => handlers.set(name, handler), removeEventListener: name => handlers.delete(name) };
  document.body = { style: { overflow: 'auto' } };
  let focused = 0; let restored = 0; let closed = '';
  document.activeElement = { focus() { restored++; } };
  const item = formatAnnouncement(feed.items.find(item => !item.provenance));
  const render = (copy, onClose) => React.createElement(LanguageProvider, null, React.createElement(ReleaseDetailModal, { item: copy, onClose }));
  let renderer;
  try {
    act(() => { renderer = create(render(item, () => { closed = 'old'; }), { createNodeMock: element =>
      element.type === 'button' ? { focus() { focused++; } } : null }); });
    assert.equal(focused, 1);
    act(() => renderer.update(render({ ...item, summaryTr: 'Kaynak metni güncellendi.' }, () => { closed = 'new'; })));
    assert.equal(focused, 1, 'same announcement refresh must not move focus back to close');
    assert.equal(restored, 0, 'focus returns only when the dialog closes');
    handlers.get('keydown')({ key: 'Escape' });
    assert.equal(closed, 'new');
  } finally { if (renderer) act(() => renderer.unmount()); }
  assert.equal(restored, 1);
  assert.equal(document.body.style.overflow, 'auto');
});
