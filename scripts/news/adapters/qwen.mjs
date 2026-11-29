import { githubSource } from './common.mjs';
export default { company: 'qwen', product: 'Qwen', sources: [
  githubSource('qwen-code', 'QwenLM/qwen-code', 'Qwen Code', { stableOnly: true, maxEntries: 5, releaseNamePattern: /^Release v/i,
    preferFeatureExcerpt: true, allowedKinds: ['feature', 'api_update', 'pricing'] }),
  githubSource('qwen-agent', 'QwenLM/Qwen-Agent', 'Qwen Agent')
], limitations: ['Official blog RSS is unavailable and robots returns HTML, so no blog scraping is enabled. Qwen Code covers at most five recent stable releases; model-blog coverage remains incomplete.'] };
