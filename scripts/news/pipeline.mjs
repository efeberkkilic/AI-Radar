import { createHash } from 'node:crypto';
import { canonicalUrl, officialUrl, validDate, validateFeed } from '../../shared/news-schema.mjs';
import { plainText, releaseDescription } from './parsers.mjs';
import { readSource } from './adapters/common.mjs';
import { pollSource, probeGitHub } from './polling.mjs';
import { isWithinNewsWindow, pruneNewsFeed, pruneNewsReview } from '../../shared/news-retention.mjs';

const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 20);
const tokens = value => new Set(value.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || []);
function overlap(a, b) {
  const intersection = [...a].filter(word => b.has(word)).length;
  return intersection / new Set([...a, ...b]).size;
}
export function isDuplicate(a, b) {
  if (a.company !== b.company) return false;
  if (canonicalUrl(a.url) === canonicalUrl(b.url)) return true;
  const pa = a.provenance; const pb = b.provenance;
  if (pa && pb && pa.adapterId === pb.adapterId) return pa.sourceId === pb.sourceId;
  return false;
}
export function hasSimilarContent(a, b) {
  if (a.company !== b.company) return false;
  if (a.provenance && b.provenance && a.provenance.adapterId === b.provenance.adapterId) return false;
  if (a.product !== b.product || a.kind !== b.kind || Boolean(a.preview) !== Boolean(b.preview) || Math.abs(Date.parse(a.date) - Date.parse(b.date)) > 86400000) return false;
  // Version numbers and preview qualifiers must agree, even when the rest is almost identical.
  const identity = title => (title.toLowerCase().match(/\d+(?:\.\d+)*|\b(?:preview|beta|alpha|mini|pro|flash|lite|thinking)\b/g) || []).sort().join('|');
  if (identity(a.title.en) !== identity(b.title.en)) return false;
  const ta = tokens(a.title.en), tb = tokens(b.title.en), sa = tokens(a.summary.en), sb = tokens(b.summary.en);
  return Math.min(ta.size, tb.size) >= 6 && Math.min(sa.size, sb.size) >= 15 && overlap(ta, tb) >= 0.94 && overlap(sa, sb) >= 0.96;
}

export function classify(title, description, source = {}) {
  const text = title + '\n' + description;
  if (/\b(?:funding|fundrais|valuation|acquisition|partnership|appoint|lawsuit|politic|sponsor)\w*\b/i.test(title)) return null;
  if (/\b(?:pricing|price (?:cut|change|reduction|increase)|cheaper|cost reduction|lower prices)\b/i.test(title)) return 'pricing';
  if (source.kind === 'api_update' || /\b(?:API|SDK|endpoint|rate limit)\b/i.test(title)) return 'api_update';
  if (source.kind === 'feature') return 'feature';
  if (source.type !== 'github' && /\b(?:introducing|launching|releasing|released|now available)\b/i.test(text) && /\b(?:models?|GPT[- ]?\d|Gemini[- ]?\d|Claude (?:Opus|Sonnet|Haiku)|DeepSeek[- ]?V\d|Grok[- ]?\d|Kimi[- ]?K\d|Qwen[- ]?\d|Mistral|Magistral|Devstral|Timestral)\b/i.test(title)) return 'model';
  if (/\b(?:feat\(|new feature|add|added|adds|support for|now supports|can now|rolling out)\b/i.test(text)) return 'feature';
  if (/\b(?:improv\w*|fix(?:ed|es)?|faster|enhance\w*|performance|stability|optimiz\w*)\b/i.test(text)) return 'improvement';
  return null;
}
export function normalizeCandidate(raw, provider, source, now) {
  if (!officialUrl(raw.url, provider.company)) throw new Error('unofficial-url');
  if (typeof raw.sourceId !== 'string' || !raw.sourceId.trim()) throw new Error('missing-source-id');
  // Accept publication dates, never fetch dates or Atom updated timestamps.
  const rawDate = String(raw.publishedAt || '');
  if (!rawDate || !Number.isFinite(Date.parse(rawDate))) throw new Error('missing-or-invalid-publication-date');
  const date = new Date(rawDate).toISOString().slice(0, 10);
  const isoDate = rawDate.match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)?.[1];
  if (isoDate && !validDate(isoDate)) throw new Error('invalid-calendar-date');
  if (Date.parse(rawDate) > now.getTime() || date > now.toISOString().slice(0, 10)) throw new Error('future-publication-date');
  if (!isWithinNewsWindow(date, now)) return null;
  const title = plainText(raw.title).replace(/\s+/g, ' ').trim();
  const sourceText = source.type === 'github' ? releaseDescription(raw.description) : plainText(raw.description);
  const description = sourceText.replace(/\s+/g, ' ').trim();
  if (title.length < 6 || title.length > 300 || description.length < 40) throw new Error('insufficient-source-description');
  if (/^(?:sign in|access denied|just a moment|page not found)/i.test(title)) throw new Error('source-challenge-page');
  const kind = classify(title, description, source);
  if (!kind) throw new Error('needs-editorial-classification');
  if (source.allowedKinds && !source.allowedKinds.includes(kind)) return null;
  // Extract complete source sentences where possible. Never invent a Turkish translation or a capability.
  // Keep short descriptions whole. Segmenter preserves decimal versions, URLs and abbreviations.
  // For release notes use complete bullets/lines, never a fragment cut at punctuation inside code.
  const passages = source.type === 'github'
    ? sourceText.split(/\n+/).map(line => line.replace(/^\s*[-•]\s*/, '').trim())
    : [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(description)].map(part => part.segment.trim());
  const featurePassage = source.preferFeatureExcerpt ? passages.find(passage => passage.length >= 40 && passage.length <= 360
    && /\b(?:feat\(|add|added|adds|enable|new|support)\b/i.test(passage)
    && !/\b(?:managed-agent|journal-only|fault gates|monitor_run|regression gates|ci\(|test\(|chore\()/i.test(passage)) : null;
  if (source.preferFeatureExcerpt && !featurePassage) return null;
  const summary = featurePassage || (description.length <= 360 ? description
    : passages.find(passage => passage.length >= 40 && passage.length <= 360) || null);
  if (!summary) throw new Error('source-description-needs-review');
  if (source.type === 'github' && releaseDescription(summary).length < 40) throw new Error('release-metadata-not-news');
  const url = canonicalUrl(raw.url);
  const audience = source.audience || (/\b(?:API|SDK|developers?|coding|terminal)\b/i.test(title) ? 'developer' : 'general');
  const id = 'auto-' + provider.company + '-' + digest(source.id + ':' + raw.sourceId);
  const highlights = source.structuredHighlights && Array.isArray(raw.highlights)
    ? raw.highlights.map(value => plainText(value).replace(/\s+/g, ' ').trim())
      .filter(value => value.length >= 40 && value.length <= 360 && description.includes(value)).slice(0, 4) : [];
  const item = {
    id, company: provider.company, product: (source.structuredHighlights && raw.product) || source.product || provider.product, kind, date, url,
    title: { en: title, tr: title }, summary: { en: summary, tr: summary },
    highlights: { en: highlights.length ? highlights : [summary], tr: highlights.length ? [...highlights] : [summary] },
    impact: { en: 'See the official announcement for details.', tr: 'Ayrıntılar için resmî duyuruyu inceleyin.' },
    availability: { en: 'Check the official source for access conditions.', tr: 'Erişim koşulları için resmî kaynağı inceleyin.' },
    releaseTiming: { en: 'The publication date is not a confirmed availability date. See the official source.', tr: 'Yayın tarihi, kesin kullanıma açılma tarihi değildir. Resmî kaynağı inceleyin.' },
    audience, preview: Boolean(raw.preview),
    provenance: { mode: 'automatic', verification: 'official-source', adapterId: source.id, sourceId: raw.sourceId,
      sourceUrl: source.url, translation: 'source-original', originalLanguage: /\p{Script=Han}/u.test(title + summary) ? 'zh' : 'und', excerpt: 'extractive' }
  };
  validateFeed({ verifiedAt: date, items: [item] }, { now });
  return item;
}

export async function collect({ feed, providers, http, review = { items: [] }, now = new Date(), poll = false, onSource = async value => value }) {
  validateFeed(feed, { now });
  feed = pruneNewsFeed(feed, now, { stamp: true });
  review = pruneNewsReview(review, now);
  let items = [...feed.items]; const reports = []; let held = new Map((review.items || []).map(item => [item.id, item]));
  let added = 0; let updated = 0;
  for (const provider of providers) {
    for (const source of provider.sources) {
      const report = { id: source.id, company: provider.company, added: 0, updated: 0, held: 0, duplicates: 0 };
      try {
        const candidates = poll ? await pollSource({ source, cache: http.cache, now,
          read: incremental => {
            const read = () => readSource(source, http, now, { incremental });
            return source.type === 'github' && !http.githubToken ? probeGitHub({ source, http, incremental, read }) : read();
          } }) : await readSource(source, http, now);
        if (candidates === null) { report.status = 'deferred'; reports.push(report); continue; }
        if (candidates.truncated) report.truncated = true;
        for (const raw of candidates) {
          try {
            const item = normalizeCandidate(raw, provider, source, now);
            if (!item) continue;
            const duplicateIndex = items.findIndex(existing => existing.id === item.id || isDuplicate(existing, item));
            if (duplicateIndex !== -1) {
              const existing = items[duplicateIndex];
              // Refresh only the same machine-owned source identity. Manual/editorial text is immutable.
              const sameSource = existing.provenance?.mode === 'automatic' && existing.provenance.translation !== 'editorial' &&
                existing.provenance.adapterId === item.provenance.adapterId && existing.provenance.sourceId === item.provenance.sourceId;
              const originalText = value => {
                const original = value.provenance?.editing?.original;
                return JSON.stringify(original ? [original.title, original.summary, original.highlights] : [value.title.en, value.summary.en, value.highlights.en]);
              };
              const textChanged = originalText(existing) !== originalText(item);
              const metadata = ['date', 'preview', 'kind', 'audience', 'product', 'url'];
              if (sameSource && (textChanged || metadata.some(field => existing[field] !== item[field]))) {
                // Release flags/dates can change without a new body (e.g. prerelease → stable).
                // Keep verified copy when only source metadata changed.
                items[duplicateIndex] = textChanged ? item : { ...existing,
                  ...Object.fromEntries(metadata.map(field => [field, item[field]])) };
                updated++; report.updated++;
              } else report.duplicates++;
              continue;
            }
            // Similarity alone is not proof of identity: hold rather than silently merge distinct announcements.
            if (items.some(existing => hasSimilarContent(existing, item))) throw new Error('possible-duplicate-needs-review');
            items.push(item); added++; report.added++;
          } catch (error) {
            const id = digest(source.id + ':' + (raw.sourceId || raw.url || raw.title));
            // Do not put arbitrary URLs or full article bodies into the review queue.
            held.set(id, { id, adapterId: source.id, company: provider.company, reason: error.message,
              title: plainText(raw.title).slice(0, 300), url: officialUrl(raw.url, provider.company) ? raw.url : null,
              publishedAt: String(raw.publishedAt || '').slice(0, 100), description: plainText(raw.description).slice(0, 360) });
            report.held++;
          }
        }
        report.status = 'ok';
      } catch (error) { report.status = 'error'; report.error = error.message; }
      reports.push(report);
      // Checkpoint and translate this source before waiting for another provider.
      // Persistence failures must abort the run rather than masquerade as source failures.
      const progress = await onSource({ feed: report.added || report.updated ? { ...feed,
        updatedAt: new Date(Math.max(now.getTime(), Date.parse(feed.updatedAt || feed.verifiedAt))).toISOString(),
        items: [...items].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)) } : feed,
        review: pruneNewsReview({ items: [...held.values()] }, now), report });
      feed = progress.feed;
      items = [...feed.items];
      held = new Map(progress.review.items.map(item => [item.id, item]));
    }
  }
  const next = added || updated ? { ...feed, items: items.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)) } : feed;
  validateFeed(next, { now: new Date(Math.max(now.getTime(), Date.now())) });
  return { feed: next, review: pruneNewsReview({ items: [...held.values()].sort((a, b) => a.id.localeCompare(b.id)) }, now), reports, added, updated };
}
