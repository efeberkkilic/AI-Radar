import { createHash } from 'node:crypto';

// Persistent source-level pacing, separate from the one-minute worker tick.
export function sourceInterval(source) {
  return source.type === 'changelog' ? 5 * 60_000 : 60_000;
}

// Anonymous GitHub API quota is small. Detect changes through the official Atom feed
// first, then use the Releases API for authoritative dates and prerelease flags.
export async function probeGitHub({ source, http, incremental, read }) {
  const probes = http.cache.$releaseProbes ||= {};
  const response = await http.get('https://github.com/' + source.repo + '/releases.atom', { allowedHosts: ['github.com'] });
  if (!/<feed[\s>]/.test(response.body) || !/<\/feed>/.test(response.body)) throw new Error('Invalid release change feed');
  const hash = createHash('sha256').update(response.body).digest('hex');
  if (incremental && probes[source.id] === hash) return [];
  const entries = await read();
  probes[source.id] = hash;
  return entries;
}

export async function pollSource({ source, cache, now, read }) {
  const scans = cache.$sourceScans ||= {};
  const previous = scans[source.id] || {};
  if ((previous.nextAt || 0) > now.getTime()) return null;
  const incremental = source.type === 'github' && previous.fullAt != null
    && now.getTime() - previous.fullAt < 6 * 3600_000;
  try {
    const entries = await read(incremental);
    scans[source.id] = { nextAt: now.getTime() + sourceInterval(source),
      fullAt: incremental ? previous.fullAt : now.getTime(), failures: 0 };
    return entries;
  } catch (error) {
    const failures = Math.min((previous.failures || 0) + 1, 10);
    scans[source.id] = { ...previous, failures,
      nextAt: now.getTime() + Math.max(sourceInterval(source), Math.min(15 * 60_000, 60_000 * 2 ** (failures - 1))) };
    throw error;
  }
}
