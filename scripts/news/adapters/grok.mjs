import { githubSource } from './common.mjs';
export default { company: 'grok', product: 'Grok API', sources: [
  githubSource('xai-python', 'xai-org/xai-sdk-python', 'xAI Python SDK', { kind: 'api_update' })
], limitations: ['No verified news RSS endpoint; the SDK source covers developers, not all Grok product launches.'] };
