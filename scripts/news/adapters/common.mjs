import { parseSyndication, parseDeepSeekChangelog, parseKimiWhatsNew, parseArticleDescription, releaseDescription } from '../parsers.mjs';

export function rssSource(id, url, extra = {}) { return { id, type: 'rss', url, ...extra }; }
export function githubSource(id, repo, product, extra = {}) {
  return { id, type: 'github', repo, product, url: 'https://github.com/' + repo + '/releases', audience: 'developer', ...extra };
}
export async function readSource(source, http, now, { incremental = false } = {}) {
  if (source.type === 'github') {
    const entries = [];
    const cutoff = now.getTime() - 35 * 86400000;
    // Small pages avoid huge release-asset arrays (notably Codex).
    for (let page = 1; page <= 12; page++) {
      const result = await http.get('https://api.github.com/repos/' + source.repo + '/releases?per_page=5&page=' + page, { github: true, allowedHosts: ['api.github.com'], maxBytes: 8_000_000 });
      // Frequent polls stop at an unchanged page. A full reconciliation still runs every six hours.
      if (incremental && result.cached) break;
      const releases = JSON.parse(result.body);
      if (!Array.isArray(releases)) throw new Error('Unexpected GitHub releases response');
      // Keep only needed fields in the conditional cache, not large binary-asset manifests.
      result.body = JSON.stringify(releases.map(({ id, name, tag_name, body, published_at, html_url, draft, prerelease }) => ({ id, name, tag_name, body, published_at, html_url, draft, prerelease })));
      for (const release of releases) {
        if (release.draft || (source.stableOnly && release.prerelease) || (source.releaseNamePattern && !source.releaseNamePattern.test(release.name || release.tag_name || ''))) continue;
        entries.push({ sourceId: source.repo + ':' + release.id, title: source.product + ': ' + (release.name || release.tag_name || ''),
          description: releaseDescription(release.body), publishedAt: release.published_at || '', url: release.html_url, preview: Boolean(release.prerelease) });
        if (source.maxEntries && entries.length >= source.maxEntries) { entries.truncated = true; return entries; }
      }
      if (releases.length < 5 || releases.every(item => Date.parse(item.published_at) < cutoff)) break;
      if (page === 12) entries.truncated = true;
    }
    return entries;
  }
  if (source.type === 'changelog') {
    // Only explicitly reviewed public documentation adapters are enabled, never arbitrary article scraping.
    if (source.policy !== 'public-documentation' || !['deepseek', 'kimi-features'].includes(source.parser)) throw new Error('Changelog policy/parser not reviewed');
    await http.assertRobots(source.url);
  }
  const result = await http.get(source.url, { allowedHosts: [new URL(source.url).hostname], retryTimeoutMs: source.retryTimeoutMs });
  if (source.type === 'rss') {
    const entries = parseSyndication(result.body, source.url).filter(entry => !source.titlePattern || source.titlePattern.test(entry.title));
    let enriched = 0;
    for (const entry of entries) {
      if (source.stripPostFooter) entry.description = entry.description.replace(/\s*The post [\s\S]*? appeared first on Meta Newsroom\.?\s*$/, '').trim();
      if (source.articleMetadata && !entry.description && enriched < 3 && Date.parse(entry.publishedAt) >= now.getTime() - 35 * 86400000) {
        // Supplement missing RSS descriptions with the official article's short lead/metadata. RSS publication dates stay unchanged.
        const url = new URL(entry.url);
        if (url.protocol !== 'https:' || url.hostname !== new URL(source.url).hostname) continue;
        enriched++;
        try {
          await http.assertRobots(entry.url);
          entry.description = parseArticleDescription((await http.get(entry.url, { allowedHosts: [url.hostname] })).body, entry.title);
          entry.preview = /\b(?:public preview|private preview|early access)\b/i.test(entry.description);
        } catch { /* Missing metadata is held by normalization; other feed entries still run. */ }
      }
    }
    return entries;
  }
  if (source.type === 'changelog') return source.parser === 'kimi-features' ? parseKimiWhatsNew(result.body, source.url) : parseDeepSeekChangelog(result.body, source.url);
  throw new Error('Unsupported source type');
}
