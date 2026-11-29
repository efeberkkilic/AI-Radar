import { githubSource } from './common.mjs';
export default { company: 'anthropic', product: 'Claude', sources: [
  githubSource('claude-code', 'anthropics/claude-code', 'Claude Code')
], limitations: ['No verified official newsroom RSS endpoint. Newsroom model announcements are not scraped or invented.'] };
