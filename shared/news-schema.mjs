export const COMPANIES = ['openai', 'gemini', 'anthropic', 'deepseek', 'grok', 'kimi', 'meta', 'qwen', 'mistral'];
export const UPDATE_KINDS = ['model', 'feature', 'improvement', 'api_update', 'pricing'];
export const OFFICIAL_HOSTS = {
  openai: ['openai.com'], gemini: ['blog.google', 'deepmind.google'],
  anthropic: ['anthropic.com', 'www.anthropic.com', 'platform.claude.com'],
  deepseek: ['api-docs.deepseek.com'], grok: ['x.ai', 'docs.x.ai'],
  kimi: ['www.kimi.com', 'kimi.com', 'platform.kimi.com'], meta: ['ai.meta.com', 'about.fb.com'],
  qwen: ['qwen.ai', 'qwenlm.github.io'], mistral: ['mistral.ai', 'docs.mistral.ai']
};
const GITHUB_OWNERS = {
  openai: ['openai'], gemini: ['google-gemini', 'googleapis'], anthropic: ['anthropics'],
  deepseek: ['deepseek-ai'], grok: ['xai-org'], kimi: ['moonshotai'],
  meta: ['meta-llama', 'facebookresearch'], qwen: ['qwenlm', 'qwen'], mistral: ['mistralai']
};

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function officialUrl(value, company) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    if (url.hostname === 'github.com') return GITHUB_OWNERS[company]?.includes(url.pathname.split('/')[1].toLowerCase()) ?? false;
    return OFFICIAL_HOSTS[company]?.includes(url.hostname) ?? false;
  } catch { return false; }
}
export function canonicalUrl(value) {
  const url = new URL(value);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|trk$|ref$|source$|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  // Changelog fragments identify different announcements: never remove them.
  url.pathname = url.pathname.replace(/\/$/, '') || '/';
  return url.toString();
}
const bilingualText = value => value && ['en', 'tr'].every(lang => typeof value[lang] === 'string' && value[lang].trim().length > 0 && value[lang].length <= 20_000);

export function validateFeed(data, { now = new Date() } = {}) {
  if (!data || typeof data !== 'object' || !validDate(data.verifiedAt) || !Array.isArray(data.items)) throw new Error('Invalid feed metadata');
  const today = now.toISOString().slice(0, 10);
  if (data.verifiedAt > today) throw new Error('Future verification date');
  if (data.updatedAt !== undefined && (!Number.isFinite(Date.parse(data.updatedAt)) || Date.parse(data.updatedAt) > now.getTime())) throw new Error('Invalid update timestamp');
  const ids = new Set();
  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || !COMPANIES.includes(item.company) ||
        typeof item.product !== 'string' || !item.product.trim() || !UPDATE_KINDS.includes(item.kind) ||
        !validDate(item.date) || item.date > today || !officialUrl(item.url, item.company) ||
        (item.preview !== undefined && typeof item.preview !== 'boolean')) throw new Error('Invalid announcement');
    for (const key of ['title', 'summary', 'impact', 'availability', 'releaseTiming']) {
      if (!bilingualText(item[key])) throw new Error('Missing announcement translation: ' + key);
    }
    for (const lang of ['en', 'tr']) {
      if (!Array.isArray(item.highlights?.[lang]) || !item.highlights[lang].length || item.highlights[lang].some(text => typeof text !== 'string' || !text.trim() || text.length > 20_000)) throw new Error('Missing announcement highlights');
    }
    if (item.audience !== undefined && !['general', 'developer', 'both'].includes(item.audience)) throw new Error('Invalid audience');
    if (item.provenance !== undefined) {
      const p = item.provenance;
      if (!p || p.mode !== 'automatic' || p.verification !== 'official-source' ||
          typeof p.adapterId !== 'string' || !p.adapterId || typeof p.sourceId !== 'string' || !p.sourceId ||
          !['source-original', 'editorial', 'ai-edited'].includes(p.translation) || !officialUrl(p.sourceUrl, item.company)) throw new Error('Invalid provenance');
      if (p.translation === 'ai-edited') {
        const e = p.editing;
        if (!e || e.provider !== 'gemini' || typeof e.model !== 'string' || !e.model ||
            typeof e.promptVersion !== 'string' || !/^[a-f0-9]{64}$/.test(e.sourceHash) ||
            typeof e.original?.title !== 'string' || !e.original.title || typeof e.original.summary !== 'string' || !e.original.summary ||
            !Array.isArray(e.original.highlights) || !e.original.highlights.length || e.original.highlights.some(x => typeof x !== 'string' || !x) ||
            !e.evidence || !Number.isFinite(Date.parse(e.editedAt)) || Date.parse(e.editedAt) > now.getTime()) throw new Error('Invalid AI editing metadata');
      }
    }
    ids.add(item.id);
  }
  return data;
}
