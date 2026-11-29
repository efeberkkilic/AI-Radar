import { rssSource, githubSource } from './common.mjs';
export default { company: 'openai', product: 'OpenAI', sources: [
  rssSource('openai-news', 'https://openai.com/news/rss.xml', { retryTimeoutMs: 25_000 }),
  githubSource('openai-codex', 'openai/codex', 'Codex')
] };
