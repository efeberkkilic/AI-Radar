export default { company: 'kimi', product: 'Kimi', sources: [
  { id: 'kimi-product-features', type: 'changelog', parser: 'kimi-features', policy: 'public-documentation',
    url: 'https://www.kimi.com/code/docs/en/kimi-code/whats-new.html', kind: 'feature', audience: 'both', structuredHighlights: true }
], limitations: ['The blog RSS URL returns HTML, not a feed. The curated product-feature journal replaces raw GitHub releases, after robots checks. Month-only historical dates are skipped.'] };
