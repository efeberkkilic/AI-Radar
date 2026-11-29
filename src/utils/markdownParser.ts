function sanitizeLinkUrl(url: string): string {
  const normalized = url.trim().replace(/&amp;/g, '&');
  return /^(https?:|mailto:|[./#])/i.test(normalized) ? url : '#';
}

export function renderMarkdownToHtml(text: string): string {
  if (!text) return '<p class="text-subtle italic">No detailed changelog provided.</p>';

  // Escape HTML characters
  let md = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  // Fenced code blocks
  md = md.replace(/```([\s\S]*?)```/g, '<pre class="my-4 p-4 rounded-lg bg-canvas text-foreground font-mono text-xs overflow-x-auto border border-edge"><code>$1</code></pre>');

  // Inline code
  md = md.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-surface-hover text-foreground font-mono text-xs border border-edge">$1</code>');

  // Headings
  md = md.replace(/^### (.*$)/gim, '<h3 class="text-lg font-semibold text-foreground mt-6 mb-2 tracking-tight">$1</h3>');
  md = md.replace(/^## (.*$)/gim, '<h2 class="text-xl font-bold text-foreground mt-8 mb-3 tracking-tight border-b border-edge pb-1.5">$1</h2>');
  md = md.replace(/^# (.*$)/gim, '<h1 class="text-2xl font-bold text-foreground mt-8 mb-4 tracking-tight border-b border-edge pb-2">$1</h1>');

  // Bold and Italic
  md = md.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-foreground">$1</strong>');
  md = md.replace(/\*(.*?)\*/g, '<em class="italic">$1</em>');

  // Links
  md = md.replace(/\[(.*?)\]\((.*?)\)/g, (_match, label: string, url: string) => (
    `<a href="${sanitizeLinkUrl(url)}" target="_blank" rel="noopener noreferrer" class="text-accent-ink hover:underline font-medium">${label}</a>`
  ));

  // Unordered list items
  md = md.replace(/^\s*[-*]\s+(.*$)/gim, '<li class="ml-4 list-disc text-muted my-1 leading-relaxed">$1</li>');

  // Line breaks
  md = md.replace(/\n\n/g, '<div class="h-3"></div>');

  return md;
}
