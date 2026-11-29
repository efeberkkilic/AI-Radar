import { githubSource, rssSource } from './common.mjs';
export default { company: 'mistral', product: 'Mistral', sources: [
  rssSource('mistral-news', 'https://mistral.ai/news/rss', { articleMetadata: true, retryTimeoutMs: 25_000 }),
  githubSource('mistral-inference', 'mistralai/mistral-inference', 'Mistral Inference')
], limitations: ['News RSS is the site-linked /news/rss endpoint. Missing descriptions may use a short official article lead or title-specific metadata, with robots checked. Generic corporate SEO descriptions are rejected.'] };
