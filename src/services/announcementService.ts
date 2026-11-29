import { API_CONFIG } from '../config/api.config';
import { Announcement, AnnouncementFeed, ReleaseItem } from '../types/release';
import { validateFeed } from '../../shared/news-schema.mjs';
import { pruneNewsFeed } from '../../shared/news-retention.mjs';

export function parseAnnouncementFeed(data: unknown, now = new Date()): AnnouncementFeed {
  return pruneNewsFeed(validateFeed(data, { now }), now);
}

export function formatAnnouncement(item: Announcement): ReleaseItem {
  const company = API_CONFIG.CATEGORIES.find(category => category.id === item.company)!;
  const level = item.kind === 'model' ? 3 : ['feature', 'api_update'].includes(item.kind) ? 2 : 1;
  const body = (lang: 'en' | 'tr') => `${item.summary[lang]}\n\n### ${lang === 'tr' ? 'Öne çıkan özellikler' : 'Key features'}\n\n${item.highlights[lang].map(point => '- ' + point).join('\n')}\n\n### ${lang === 'tr' ? 'Ne zaman kullanılabilir?' : 'When will it be available?'}\n\n${item.releaseTiming[lang]}`;
  return {
    id: item.id, sourceKind: 'announcement', updateKind: item.kind,
    audience: item.audience || 'general', sourceOriginal: item.provenance?.translation === 'source-original',
    aiEdited: item.provenance?.translation === 'ai-edited',
    originalLanguage: item.provenance?.originalLanguage,
    repoName: item.product, repoFullName: company.nameEn, category: item.company,
    tag: company.nameEn, tagName: item.kind, title: item.title.en, translatedTitle: item.title.tr,
    logoUrl: company.logoUrl ? import.meta.env.BASE_URL + company.logoUrl : undefined,
    body: body('en'), translatedBody: body('tr'), summaryEn: item.summary.en, summaryTr: item.summary.tr,
    whatChangedEn: item.summary.en, whatChangedTr: item.summary.tr,
    highlightsEn: item.highlights.en, highlightsTr: item.highlights.tr,
    releaseTimingEn: item.releaseTiming.en, releaseTimingTr: item.releaseTiming.tr,
    developerImpactEn: item.impact.en, developerImpactTr: item.impact.tr,
    availabilityEn: item.availability.en, availabilityTr: item.availability.tr,
    importanceLevel: level, importanceReasonEn: item.impact.en, importanceReasonTr: item.impact.tr,
    publishedAt: `${item.date}T12:00:00Z`, author: company.nameEn, authorAvatar: '',
    htmlUrl: item.url, prerelease: item.preview ?? false
  };
}

const CACHE_KEY = 'ai-radar_news_feed_v1';
const timestamp = (feed: AnnouncementFeed) => Date.parse(feed.updatedAt || feed.verifiedAt);
type NewsResult = { items: ReleaseItem[]; verifiedAt: string | null; networkOk?: boolean };
const formatFeed = (feed: AnnouncementFeed | null): NewsResult => ({
  verifiedAt: feed?.verifiedAt ?? null,
  items: (feed?.items ?? []).map(formatAnnouncement).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
});

function localFeed(now: Date): AnnouncementFeed | null {
  try {
    const value = localStorage.getItem(CACHE_KEY);
    const raw = value ? validateFeed(JSON.parse(value), { now }) : null;
    const cached = raw ? pruneNewsFeed(raw, now) : null;
    if (cached && raw !== cached) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(cached)); } catch { /* Still use valid cached data if writes are blocked. */ }
    }
    return cached;
  } catch { /* First visits and unavailable storage load from the JSON endpoint. */ }
  return null;
}

async function requestFeed(url: string, forceRefresh: boolean, signal?: AbortSignal): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { cache: forceRefresh ? 'reload' : 'no-cache', signal: controller.signal });
    if (!response.ok) throw new Error('Announcement feed: ' + response.status);
    const data = await response.text();
    if (data.length > 5_000_000) throw new Error('Announcement feed exceeds size limit');
    return data;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}

export function createAnnouncementService(clock = () => new Date()) {
  let feed: AnnouncementFeed | null = null;
  let current = formatFeed(null);
  let normalized = '';
  let lastResponse = '';
  let checkedDay = '';

  function setFeed(next: AnnouncementFeed, json: string, persist: boolean) {
    feed = next;
    normalized = json;
    lastResponse = '';
    current = formatFeed(next);
    if (persist) {
      try { localStorage.setItem(CACHE_KEY, json); } catch { /* Keep the in-memory feed. */ }
    }
  }

  function readLocalFeed() {
    const now = clock();
    const day = now.toISOString().slice(0, 10);
    if (day !== checkedDay) {
      if (!checkedDay) {
        const saved = localFeed(now);
        if (saved) setFeed(saved, JSON.stringify(saved), false);
      }
      checkedDay = day;
      if (feed) {
        const retained = pruneNewsFeed(feed, now);
        if (retained !== feed) setFeed(retained, JSON.stringify(retained), true);
      }
    }
    return current;
  }

  async function fetchFeed(forceRefresh = false, onUpdate?: (result: NewsResult) => void, signal?: AbortSignal): Promise<NewsResult> {
    readLocalFeed();
    let networkOk = false;
    if (feed && !signal?.aborted) onUpdate?.(current);
    const urls = [import.meta.env.BASE_URL + 'data/announcements.json'];
    if (!import.meta.env.DEV) urls.push(API_CONFIG.NEWS_FEED_URL);
    await Promise.allSettled(urls.map(async url => {
      const data = await requestFeed(url, forceRefresh, signal);
      if (signal?.aborted) return;
      readLocalFeed();
      if (feed && (data === normalized || (lastResponse && data === lastResponse))) {
        networkOk = true;
        return;
      }
      const now = clock();
      const raw = validateFeed(JSON.parse(data), { now });
      const candidate = pruneNewsFeed(raw, now);
      networkOk = true;
      if (feed && timestamp(candidate) < timestamp(feed)) return;
      const json = JSON.stringify(candidate);
      if (json !== normalized) {
        setFeed(candidate, json, true);
        onUpdate?.({ ...current, networkOk: true });
      }
      // Never retain a response body containing expired articles.
      if (candidate === raw) lastResponse = data;
    }));
    return { ...readLocalFeed(), networkOk };
  }
  return { readLocalFeed, fetchFeed };
}

export const announcementService = createAnnouncementService();
