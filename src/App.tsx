import React, { useState, useEffect, useMemo, useCallback, useRef, useReducer } from 'react';
import { CategoryId, ReleaseItem, UpdateKind, Audience } from './types/release';
import { API_CONFIG } from './config/api.config';
import { createAnnouncementService } from './services/announcementService';
import { useLanguage } from './context/LanguageContext';

// Layout Components
import { Header } from './components/layout/Header';
import { HeroBanner } from './components/layout/HeroBanner';
import { Footer } from './components/layout/Footer';

// Filter Components
import { NewsFilterControls, SearchBar } from './components/filters/SearchBar';
import { MobileFilters } from './components/filters/MobileFilters';
import { CategoryTabs } from './components/filters/CategoryTabs';
import { ActiveFilters } from './components/filters/ActiveFilters';
import { NewNewsNotice } from './components/common/NewNewsNotice';

// Minimalist Card Grid
import { MinimalistGrid } from './components/presets/MinimalistGrid';

// Modal
import { ReleaseDetailModal } from './components/modal/ReleaseDetailModal';
import { ChevronDown, Inbox, Loader2 } from 'lucide-react';
import ShaderBackground from '@/components/ui/shader-background';
import { filterToLastFortnight, filterToLastMonth } from './utils/recentAnnouncements';
import { BenchmarkFeed, BenchmarkMetric, ContentView } from './types/benchmark';
import { benchmarkService, codingAgentService } from './services/benchmarkService';
import { BenchmarkPanel } from './components/benchmarks/BenchmarkPanel';
import { isScore } from '../shared/benchmark-schema.mjs';
import { useLocalState } from './hooks/useLocalState';
import { READ_NEWS_KEY, SELECTION_KEY, NEWS_FILTERS_KEY, DEFAULT_NEWS_FILTERS, parseNewsFilters, parseIds } from './utils/localPreferences';
import { searchText } from '../shared/search-text.mjs';
import { startNewsRefresh } from '../shared/news-refresh.mjs';
import { newAnnouncements, newsUpdatesReducer } from './utils/newsUpdates';

type BenchmarkState = { feed: BenchmarkFeed | null; loading: boolean; error: boolean; cached: boolean };

export const App: React.FC = () => {
  const { language } = useLanguage();
  const isTr = language === 'tr';

  const [announcementService] = useState(createAnnouncementService);
  const [newsUpdates, updateNews] = useReducer(newsUpdatesReducer, undefined, () => ({ visible: announcementService.readLocalFeed().items, latest: null }));
  const releases = newsUpdates.visible;
  const [activeCategory, setActiveCategory] = useState<CategoryId>('all');
  const [newsFilters, setNewsFilters] = useLocalState(NEWS_FILTERS_KEY, DEFAULT_NEWS_FILTERS, parseNewsFilters);
  const { companies: selectedCompanies, kinds: selectedKinds, audience, unreadOnly } = newsFilters;
  const [showPreviews, setShowPreviews] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFullMonth, setShowFullMonth] = useState(false);
  const [selectedRelease, setSelectedRelease] = useState<string | null>(null);
  const [readIds, setReadIds] = useLocalState<string[]>(READ_NEWS_KEY, [], parseIds);
  const readNews = useMemo(() => new Set(readIds), [readIds]);
  const selectRelease = useCallback((item: ReleaseItem) => {
    setReadIds(previous => previous.includes(item.id) ? previous : [...previous.slice(-4999), item.id]);
    setSelectedRelease(item.id);
  }, [setReadIds]);
  const [isLoading, setIsLoading] = useState(() => releases.length === 0);
  const [isRefreshingNews, setIsRefreshingNews] = useState(false);
  const [isCollectingNews, setIsCollectingNews] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));
  const [contentView, setContentView] = useState<ContentView>('news');
  const [benchmarkStates, setBenchmarkStates] = useState<Record<BenchmarkMetric, BenchmarkState>>({
    intelligence: { feed: null, loading: false, error: false, cached: false },
    coding: { feed: null, loading: false, error: false, cached: false }
  });
  const benchmarkState = benchmarkStates[contentView === 'news' ? 'intelligence' : contentView];
  const benchmarks = benchmarkState.feed;
  const [benchmarkModelIds, setBenchmarkModelIds] = useLocalState<string[]>(SELECTION_KEY, [], parseIds);
  const benchmarksRequested = useRef(new Set<BenchmarkMetric>());
  const benchmarksInFlight = useRef(new Set<BenchmarkMetric>());
  const refreshNews = useRef<() => void>(() => {});

  const loadBenchmarks = useCallback(async (metric: BenchmarkMetric) => {
    if (benchmarksInFlight.current.has(metric)) return;
    benchmarksInFlight.current.add(metric);
    const update = (patch: Partial<BenchmarkState>) => setBenchmarkStates(previous => ({
      ...previous, [metric]: { ...previous[metric], ...patch }
    }));
    update({ loading: true, error: false });
    try {
      const service = metric === 'coding' ? codingAgentService : benchmarkService;
      const result = await service.fetchFeed(result => {
        update({ feed: result.feed, cached: result.cached, loading: false });
      });
      update({ feed: result.feed, cached: result.cached });
    } catch { update({ error: true }); }
    finally { benchmarksInFlight.current.delete(metric); update({ loading: false }); }
  }, []);
  useEffect(() => {
    if (contentView !== 'news' && !benchmarksRequested.current.has(contentView)) {
      benchmarksRequested.current.add(contentView);
      void loadBenchmarks(contentView);
    }
  }, [contentView, loadBenchmarks]);
  useEffect(() => {
    const refresh = () => { if (benchmarksRequested.current.has('intelligence')) void loadBenchmarks('intelligence'); };
    const refreshCoding = () => { if (benchmarksRequested.current.has('coding')) void loadBenchmarks('coding'); };
    import.meta.hot?.on('ai-radar:benchmarks-updated', refresh);
    import.meta.hot?.on('ai-radar:coding-agents-updated', refreshCoding);
    return () => {
      import.meta.hot?.off('ai-radar:benchmarks-updated', refresh);
      import.meta.hot?.off('ai-radar:coding-agents-updated', refreshCoding);
    };
  }, [loadBenchmarks]);
  const changeView = (view: ContentView) => {
    if (contentView === 'news' && view !== 'news') setActiveCategory(selectedCompanies.length === 1 ? selectedCompanies[0] : 'all');
    setContentView(view); setSelectedRelease(null);
  };

  useEffect(() => {
    const updateDate = () => setToday(new Date().toISOString().slice(0, 10));
    const interval = window.setInterval(updateDate, 60_000);
    document.addEventListener('visibilitychange', updateDate);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', updateDate);
    };
  }, []);

  useEffect(() => {
    announcementService.readLocalFeed();
    updateNews({ type: 'expire', now: new Date(today + 'T12:00:00Z') });
  }, [today, announcementService]);

  // Automatic source text stays in the queue until both display languages are ready.
  const recentReleases = useMemo(() => filterToLastMonth(releases.filter(item => !item.sourceOriginal), new Date(today + 'T12:00:00Z')), [releases, today]);

  useEffect(() => {

    let initial = true;
    const refresh = startNewsRefresh({ run: async signal => {
      setIsRefreshingNews(true);
      try {
        const bootstrap = initial;
        const data = await announcementService.fetchFeed(false, result => {
          if (signal.aborted) return;
          updateNews({ type: 'receive', items: result.items, initial: bootstrap });
          setIsLoading(false);
          if (result.networkOk) setLoadError(false);
        }, signal);
        // A failed first visit must still show the first successful retry directly,
        // rather than hiding all its announcements behind the new-news notice.
        if (data.networkOk || data.verifiedAt !== null) initial = false;
        if (!signal.aborted) { setLoadError(!data.networkOk); setIsLoading(false); }
        return Boolean(data.networkOk);
      } finally {
        if (!signal.aborted) setIsRefreshingNews(false);
      }
    } });
    // The local collector publishes translations incrementally. Keep the notice
    // busy through the entire source scan, not just each individual JSON fetch.
    let wasCollecting = false;
    const collectionStatus = ({ running }: { running: boolean }) => {
      setIsCollectingNews(running);
      if (wasCollecting && !running) refresh.refresh();
      wasCollecting = running;
    };
    refreshNews.current = refresh.refresh;
    import.meta.hot?.on('ai-radar:news-updated', refresh.refresh);
    import.meta.hot?.on('ai-radar:news-collection-status', collectionStatus);
    import.meta.hot?.send('ai-radar:news-collection-status-request');
    return () => {
      import.meta.hot?.off('ai-radar:news-updated', refresh.refresh);
      import.meta.hot?.off('ai-radar:news-collection-status', collectionStatus);
      refresh.stop(); refreshNews.current = () => {};
    };
  }, []);

  const handleToggleKind = (kind: UpdateKind) => {
    setNewsFilters(previous => {
      const next = previous.kinds.includes(kind) ? previous.kinds.filter(value => value !== kind) : [...previous.kinds, kind];
      return { ...previous, kinds: next.length === 5 ? [] : next };
    });
  };
  const handleClearKinds = () => setNewsFilters(previous => ({ ...previous, kinds: [] }));
  const setAudience = (audience: 'all' | Audience) => setNewsFilters(previous => ({ ...previous, audience }));
  const toggleUnread = () => setNewsFilters(previous => ({ ...previous, unreadOnly: !previous.unreadOnly }));
  const toggleCompany = (company: CategoryId) => setNewsFilters(previous => ({ ...previous, companies: company === 'all' ? []
    : previous.companies.includes(company) ? previous.companies.filter(id => id !== company) : [...previous.companies, company] }));
  const clearFilters = () => { setNewsFilters(DEFAULT_NEWS_FILTERS); setSearchQuery(''); setShowPreviews(false); };

  // Preview releases count
  const previewCount = useMemo(() => {
    return recentReleases.filter(r => r.prerelease).length;
  }, [recentReleases]);

  // Base stream: Exclude preview/pre-releases from main feed by default unless showPreviews is toggled
  const baseReleases = useMemo(() => {
    if (showPreviews) {
      return recentReleases;
    }
    return recentReleases.filter(r => !r.prerelease);
  }, [recentReleases, showPreviews]);

  // Use the same filters for visible cards and incoming announcement counts.
  const applyContentFilters = useCallback((items: ReleaseItem[]) => {
    let result = items;
    if (unreadOnly) result = result.filter(item => !readNews.has(item.id));

    if (selectedKinds.length > 0) {
      result = result.filter(r => r.updateKind && selectedKinds.includes(r.updateKind));
    }
    if (audience !== 'all') result = result.filter(r => r.audience === audience || r.audience === 'both');

    if (searchQuery.trim()) {
      const q = searchText(searchQuery.trim());
      result = result.filter(r => {
        const company = API_CONFIG.CATEGORIES.find(category => category.id === r.category);
        return searchText([r.title, r.translatedTitle, r.repoName, r.tagName, company?.nameEn, company?.nameTr,
          r.summaryEn, r.summaryTr, ...r.highlightsEn, ...r.highlightsTr].join('\n')).includes(q);
      });
    }

    return result;
  }, [selectedKinds, audience, searchQuery, unreadOnly, readNews]);
  const filterCompanies = useCallback((items: ReleaseItem[]) => selectedCompanies.length
    ? items.filter(item => selectedCompanies.includes(item.category)) : items, [selectedCompanies]);
  const matchingMonth = useMemo(() => applyContentFilters(baseReleases), [applyContentFilters, baseReleases]);
  const matchingWindow = useMemo(() => showFullMonth ? matchingMonth
    : filterToLastFortnight(matchingMonth, new Date(today + 'T12:00:00Z')), [matchingMonth, showFullMonth, today]);
  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(API_CONFIG.CATEGORIES.map(company => [company.id, 0])) as Record<CategoryId, number>;
    counts.all = matchingWindow.length;
    for (const item of matchingWindow) counts[item.category]++;
    return counts;
  }, [matchingWindow]);
  const displayedCounts = useMemo(() => {
    if (contentView === 'news') return categoryCounts;
    const counts = Object.fromEntries(API_CONFIG.CATEGORIES.map(category => [category.id, 0])) as Record<CategoryId, number>;
    benchmarks?.models.forEach(model => {
      if (isScore(model[contentView])) { counts.all++; counts[model.company]++; }
    });
    return counts;
  }, [contentView, benchmarks, categoryCounts]);

  const filteredReleases = useMemo(() => filterCompanies(matchingMonth), [matchingMonth, filterCompanies]);
  const displayedReleases = useMemo(() => filterCompanies(matchingWindow), [matchingWindow, filterCompanies]);
  const olderCount = filteredReleases.length - displayedReleases.length;
  const incomingReleases = useMemo(() => newsUpdates.latest ? filterCompanies(applyContentFilters(newAnnouncements(releases, newsUpdates.latest,
    new Date(today + 'T12:00:00Z')).filter(item => showPreviews || !item.prerelease))) : [],
    [newsUpdates.latest, releases, today, filterCompanies, applyContentFilters, showPreviews]);
  const newNewsCount = incomingReleases.length;
  const showNewNews = () => {
    // A delayed translation may concern an older publication. Show what the notice promises.
    if (filterToLastFortnight(incomingReleases, new Date(today + 'T12:00:00Z')).length < incomingReleases.length) setShowFullMonth(true);
    updateNews({ type: 'accept' });
    window.requestAnimationFrame?.(() => {
      const content = document.getElementById('radar-content');
      content?.focus({ preventScroll: true });
      content?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };
  const newsFilterProps = {
    value: searchQuery, onChange: setSearchQuery, resultsCount: filteredReleases.length,
    selectedKinds, onToggleKind: handleToggleKind, onClearKinds: handleClearKinds,
    showPreviews, onTogglePreviews: () => setShowPreviews(previous => !previous), previewCount,
    audience, onAudienceChange: setAudience, unreadOnly, onToggleUnread: toggleUnread
  };

  return (
    <div id="top" className="relative isolate min-h-screen flex flex-col bg-canvas text-foreground transition-colors duration-200">
      <ShaderBackground />
      
      {/* Clean Minimalist Header */}
      <Header onHome={() => changeView('news')} />

      {/* Main Container */}
      <main className="min-w-0 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Hero Metrics Banner */}
        {contentView === 'news' && <HeroBanner />}

        {/* Controls: Search, Preview Toggle, Star Ratings & Category Navigation with Tech Dropdown */}
        <section className="mt-6 space-y-4">
          {contentView === 'news' && <>
            <SearchBar {...newsFilterProps} hideFiltersOnMobile />
            <MobileFilters resultsCount={filteredReleases.length} activeCount={selectedCompanies.length + selectedKinds.length + Number(audience !== 'all') + Number(showPreviews) + Number(unreadOnly) + Number(Boolean(searchQuery.trim()))} onClear={clearFilters}>
              <div><h3 className="mb-1 text-xs font-semibold text-foreground">{isTr ? 'Şirketler' : 'Companies'}</h3>
                <p className="mb-3 text-[11px] text-subtle">{isTr ? 'Birden fazla şirket seçebilirsiniz.' : 'You can select multiple companies.'}</p>
                <CategoryTabs activeCategory="all" selectedCompanies={selectedCompanies} onSelectCategory={toggleCompany} categoryCounts={categoryCounts} showViews={false} />
              </div>
              <div><h3 className="mb-3 text-xs font-semibold text-foreground">{isTr ? 'Güncellemeler ve hedef kitle' : 'Updates and audience'}</h3><NewsFilterControls {...newsFilterProps} /></div>
            </MobileFilters>
          </>}
          <CategoryTabs
            activeCategory={activeCategory}
            onSelectCategory={contentView === 'news' ? toggleCompany : setActiveCategory}
            selectedCompanies={selectedCompanies}
            hideCompaniesOnMobile={contentView === 'news'}
            showCompanies={contentView === 'news'}
            categoryCounts={displayedCounts}
            view={contentView}
            onViewChange={changeView}
          />
          {contentView === 'news' && <ActiveFilters companies={selectedCompanies} kinds={selectedKinds} audience={audience} query={searchQuery} previews={showPreviews} unreadOnly={unreadOnly} onUnread={toggleUnread}
            onCompany={toggleCompany} onKind={handleToggleKind} onAudience={() => setAudience('all')} onQuery={() => setSearchQuery('')}
            onPreviews={() => setShowPreviews(false)} onClear={clearFilters} />}
        </section>

        {/* Minimalist Grid Stream Content */}
        <section id="radar-content" tabIndex={-1} className="mt-3 mb-12 scroll-mt-24 focus:outline-none">
          {contentView === 'news' && <NewNewsNotice count={newNewsCount} loading={!isLoading && (isCollectingNews || (isRefreshingNews && newNewsCount > 0))} onShow={showNewNews} />}
          {contentView === 'news' && !isLoading && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
            <span>{showFullMonth ? (isTr ? 'Son 1 ay' : 'Past month') : (isTr ? 'Son 2 hafta' : 'Past 2 weeks')}</span>
            <span role="status">{showFullMonth
              ? (isTr ? `${displayedReleases.length} duyuru` : `${displayedReleases.length} announcements`)
              : (isTr ? `${filteredReleases.length} duyurudan ${displayedReleases.length} tanesi gösteriliyor` : `Showing ${displayedReleases.length} of ${filteredReleases.length} announcements`)}</span>
          </div>}
          {contentView === 'news' && loadError && !isLoading && releases.length > 0 && (
            <p role="alert" className="mb-4 text-sm text-amber-700 dark:text-amber-300">
              {isTr ? 'Seçki yenilenemedi. Önceki içerikler gösteriliyor.' : 'Could not reload the selection. Showing previous content.'}
            </p>
          )}
          {contentView !== 'news' ? <BenchmarkPanel metric={contentView} category={activeCategory} feed={benchmarks}
            onCategoryChange={setActiveCategory}
            loading={benchmarkState.loading} error={benchmarkState.error} cached={benchmarkState.cached}
            modelSelection={{ ids: benchmarkModelIds, onChange: setBenchmarkModelIds }}
            onBack={() => changeView('news')} onRetry={() => void loadBenchmarks(contentView)} onComparisonLoad={() => setActiveCategory('all')} /> : isLoading ? (
            <div role="status" aria-live="polite" className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-accent-ink mb-3" />
              <p className="text-sm font-medium text-subtle">
                {isTr ? 'Ürün ve model duyuruları yükleniyor...' : 'Loading product and model announcements...'}
              </p>
            </div>
          ) : loadError && releases.length === 0 ? (
            <div className="text-center py-16 px-4 rounded-2xl bg-surface-raised border border-edge/80">
              <Inbox className="w-10 h-10 text-subtle mx-auto mb-3" />
              <h3 className="text-base font-semibold text-foreground">
                {isTr ? 'Duyurular yüklenemedi' : 'Unable to load announcements'}
              </h3>
              <button onClick={() => { setIsLoading(true); refreshNews.current(); }} className="mt-3 text-sm font-semibold rounded-xl bg-accent text-accent-foreground hover:bg-accent-strong px-4 py-2 transition-colors">
                {isTr ? 'Tekrar dene' : 'Try again'}
              </button>
            </div>
          ) : displayedReleases.length === 0 ? (
            <div className="text-center py-16 px-4 rounded-2xl bg-surface-raised border border-edge/80">
              <Inbox className="w-10 h-10 text-subtle mx-auto mb-3" />
              <h3 className="text-base font-semibold text-foreground">
                {olderCount > 0 && !showFullMonth ? (isTr ? 'Son 2 haftada eşleşen duyuru yok' : 'No matching announcements in the past 2 weeks') : unreadOnly ? (isTr ? 'Eşleşen okunmamış duyuru yok' : 'No matching unread announcements') : (isTr ? 'Eşleşen duyuru bulunamadı' : 'No matching announcements')}
              </h3>
              <p className="text-xs text-subtle mt-1">
                {olderCount > 0 && !showFullMonth ? (isTr ? 'Son bir ayın önceki duyurularını görmek için aşağıdaki butonu kullanabilirsiniz.' : 'Use the button below to see earlier announcements from the past month.') : unreadOnly
                  ? (isTr ? 'Bu filtrelerle eşleşen okunmamış haber kalmadı. Okuduğunuz haberleri de görmek için okunmayanlar filtresini kapatabilirsiniz.' : 'No unread news matches these filters. Turn off Unread only to include announcements you have read.') : isTr
                  ? 'Son bir ayın seçkisinde bu filtrelere uyan duyuru yok. Başka bir şirket veya güncelleme türü seçebilirsiniz.'
                  : 'No announcement in the past month’s selection matches these filters. Try another company or update type.'}
              </p>
            </div>
          ) : (
            <MinimalistGrid
              releases={displayedReleases}
              readIds={readNews}
              onSelectRelease={selectRelease}
            />
          )}
          {contentView === 'news' && !isLoading && !showFullMonth && olderCount > 0 && <div className="mt-6 flex flex-col items-center gap-2">
            <button type="button" onClick={() => setShowFullMonth(true)} aria-label={isTr ? `Daha fazla göster: ${olderCount} önceki duyuru` : `Show more: ${olderCount} earlier announcements`}
              className="inline-flex items-center gap-2 rounded-xl border border-accent-ink/40 bg-accent-soft px-5 py-3 text-xs font-semibold text-accent-ink transition-colors hover:border-accent-ink hover:bg-surface-hover">
              {isTr ? 'Daha fazla göster' : 'Show more'}<ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="text-center text-[11px] text-subtle">{isTr ? `Son 1 ayı tamamla · ${olderCount} önceki duyuru` : `Complete the past month · ${olderCount} earlier announcements`}</p>
          </div>}
        </section>

      </main>

      {/* Footer */}
      <Footer />

      {/* Release Detail Modal */}
      <ReleaseDetailModal
        item={recentReleases.find(item => item.id === selectedRelease) || null}
        onClose={() => setSelectedRelease(null)}
      />

    </div>
  );
};
