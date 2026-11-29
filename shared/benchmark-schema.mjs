import { COMPANIES, validDate } from './news-schema.mjs';
import { searchText } from './search-text.mjs';

export const BENCHMARK_SOURCE = 'https://artificialanalysis.ai/';
export const BENCHMARK_ENDPOINT = 'https://artificialanalysis.ai/api/v2/language/models/free';
export const CODING_AGENT_SOURCE = 'https://artificialanalysis.ai/agents/coding-agents';
const aliases = {
  openai: 'openai', google: 'gemini', googledeepmind: 'gemini', anthropic: 'anthropic',
  deepseek: 'deepseek', xai: 'grok', spacexai: 'grok', moonshotai: 'kimi', moonshot: 'kimi', kimi: 'kimi',
  meta: 'meta', metaai: 'meta', alibaba: 'qwen', alibabacloud: 'qwen', alibabaqwen: 'qwen', qwen: 'qwen',
  mistral: 'mistral', mistralai: 'mistral'
};
export function creatorCompany(name) {
  return typeof name === 'string' ? aliases[name.toLowerCase().replace(/[^a-z0-9]/g, '')] || null : null;
}
export const isScore = value => typeof value === 'number' && Number.isFinite(value);
export function validateBenchmarks(feed) {
  if (!feed || feed.schemaVersion !== 1 || feed.source !== 'artificial-analysis' || feed.sourceUrl !== BENCHMARK_SOURCE || !Array.isArray(feed.models) || feed.models.length > 10000) throw new Error('Invalid benchmark feed');
  if (feed.updatedAt !== null && (typeof feed.updatedAt !== 'string' || !Number.isFinite(Date.parse(feed.updatedAt)) || Date.parse(feed.updatedAt) > Date.now() + 60000)) throw new Error('Invalid benchmark timestamp');
  if (feed.indexVersion !== null && (!isScore(feed.indexVersion) || feed.indexVersion <= 0)) throw new Error('Invalid index version');
  if (feed.models.length && (!feed.updatedAt || feed.indexVersion === null)) throw new Error('Missing benchmark metadata');
  const ids = new Set();
  for (const model of feed.models) {
    if (!model || typeof model.id !== 'string' || !model.id || ids.has(model.id) ||
        typeof model.name !== 'string' || !model.name.trim() || model.name.length > 300 ||
        typeof model.slug !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(model.slug) ||
        typeof model.creator !== 'string' || !model.creator.trim() || !COMPANIES.includes(model.company) ||
        (model.releaseDate !== null && !validDate(model.releaseDate)) ||
        ![model.intelligence, model.coding].every(value => value === null || isScore(value))) throw new Error('Invalid benchmark model');
    ids.add(model.id);
  }
  return feed;
}
export function validateCodingAgents(feed) {
  if (!feed || feed.metric !== 'coding-agent' || feed.collectionMethod !== 'manual' || feed.sourceUrl !== CODING_AGENT_SOURCE) {
    throw new Error('Invalid Coding Agent Index metadata');
  }
  validateBenchmarks({ ...feed, sourceUrl: BENCHMARK_SOURCE });
  for (const model of feed.models) {
    if (!isScore(model.coding) || model.coding < 0 || model.coding > 100 || model.intelligence !== null || creatorCompany(model.creator) !== model.company ||
        typeof model.agent !== 'string' || !model.agent.trim() || model.agent.length > 100) {
      throw new Error('Invalid Coding Agent Index measurement');
    }
    try {
      const url = new URL(model.sourceUrl);
      if (url.origin !== 'https://artificialanalysis.ai' || url.username || url.password || url.search || url.hash ||
          !/^\/agents\/coding-agents\/comparisons\/[a-z0-9-]+$/.test(url.pathname)) throw new Error();
    } catch { throw new Error('Invalid Coding Agent Index source'); }
  }
  return feed;
}
const searchAliases = {
  openai: 'OpenAI ChatGPT', gemini: 'Google DeepMind Gemini', anthropic: 'Anthropic Claude',
  deepseek: 'DeepSeek', grok: 'xAI Grok SpaceXAI', kimi: 'Moonshot AI Kimi',
  meta: 'Meta AI Llama', qwen: 'Alibaba Qwen', mistral: 'Mistral AI'
};
export function matchesBenchmarkSearch(model, query) {
  // Search the names used by the UI as well as the API creator. Each word can
  // occur anywhere, while decimal/version punctuation remains significant.
  const normalize = value => searchText(value).replace(/[-_()/,]+/g, ' ');
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const text = normalize(`${model.name} ${model.creator} ${model.agent || ''} ${searchAliases[model.company] || model.company}`);
  return words.every(word => text.includes(word));
}
export function rankBenchmarks(models, metric, company = 'all', query = '') {
  if (!['coding', 'intelligence'].includes(metric)) throw new Error('Unknown benchmark metric');
  return models.filter(model => isScore(model[metric]) && (company === 'all' || model.company === company)
    && matchesBenchmarkSearch(model, query))
    .sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
export function benchmarkScale(models, metric) {
  const values = models.map(model => model[metric]).filter(isScore);
  const min = Math.min(0, ...values);
  const max = Math.max(10, ...values);
  const step = Math.max(1, Math.ceil((max - min) / 5 / 5) * 5);
  return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step };
}
