import robotsParser from 'robots-parser';

const USER_AGENT = 'AI-Radar/1.0 (+https://github.com/efeberkkilic/AI-Radar)';
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
export class HttpClient {
  constructor({ cache = {}, githubToken = process.env.GITHUB_TOKEN, fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), timeoutMs = 12000, retries = 2, minIntervalMs = 1100, maxWaitMs = 30000 } = {}) {
    Object.assign(this, { cache, githubToken, fetchImpl, sleep, timeoutMs, retries, minIntervalMs, maxWaitMs });
    this.lastRequest = new Map();
    this.blockedUntil = cache.$blockedUntil ||= {};
  }
  async get(url, { github = false, allowedHosts = [], allowMissing = false, maxBytes = 2_000_000, retryTimeoutMs = this.timeoutMs } = {}) {
    const initial = new URL(url);
    if (initial.protocol !== 'https:' || !allowedHosts.includes(initial.hostname)) throw new Error('Disallowed source host');
    if ((this.blockedUntil[initial.hostname] || 0) > Date.now()) throw new Error('Rate limit deferred until next scheduled scan');
    const old = this.cache[url];
    if (old?.pollAfter > Date.now()) return { ...old, cached: true };
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      let retryDelay = 0;
      try {
        const wait = this.minIntervalMs - (Date.now() - (this.lastRequest.get(initial.hostname) ?? 0));
        if (wait > 0) await this.sleep(wait);
        this.lastRequest.set(initial.hostname, Date.now());
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), attempt ? retryTimeoutMs : this.timeoutMs);
        try {
          let current = url;
          let response;
          for (let redirect = 0; redirect <= 4; redirect++) {
            const parsed = new URL(current);
            if (parsed.protocol !== 'https:' || !allowedHosts.includes(parsed.hostname)) throw new Error('Disallowed redirect');
            const headers = { 'User-Agent': USER_AGENT, Accept: github ? 'application/vnd.github+json' : 'application/rss+xml, application/atom+xml, text/html, */*;q=0.1' };
            if (attempt && retryTimeoutMs > this.timeoutMs) headers.Connection = 'close';
            if (old?.etag) headers['If-None-Match'] = old.etag;
            if (old?.lastModified) headers['If-Modified-Since'] = old.lastModified;
            if (github && parsed.hostname === 'api.github.com' && this.githubToken) headers.Authorization = 'Bearer ' + this.githubToken;
            response = await this.fetchImpl(current, { headers, signal: controller.signal, redirect: 'manual' });
            if ([301, 302, 303, 307, 308].includes(response.status)) {
              await response.body?.cancel();
              current = new URL(response.headers.get('location'), current).href;
              if (redirect === 4) throw new Error('Too many redirects');
              continue;
            }
            break;
          }
          const pollSeconds = Number(response.headers.get('x-poll-interval'));
          const pollAfter = pollSeconds > 0 && Number.isFinite(pollSeconds) ? Date.now() + pollSeconds * 1000 : 0;
          if (response.status === 304) {
            if (!old?.body) throw new Error('304 response without cached body');
            old.pollAfter = pollAfter;
            return { ...old, cached: true };
          }
          if (allowMissing && [404, 410].includes(response.status)) return { body: '', status: response.status };
          const limited = response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0';
          const secondaryLimit = response.status === 403 && response.headers.has('retry-after');
          if (RETRY_STATUSES.has(response.status) || limited || secondaryLimit) {
            const after = response.headers.get('retry-after');
            retryDelay = after ? (/^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now())
              : response.status === 429 || secondaryLimit ? 60_000 : 1000 * 2 ** attempt;
            if (!Number.isFinite(retryDelay)) retryDelay = 1000 * 2 ** attempt;
            if (limited) retryDelay = Math.max(retryDelay, Number(response.headers.get('x-ratelimit-reset') || 0) * 1000 - Date.now());
            await response.body?.cancel();
            if (retryDelay > this.maxWaitMs) {
              this.blockedUntil[initial.hostname] = Date.now() + retryDelay;
              throw new Error('Rate limit deferred until next scheduled scan');
            }
            if (attempt === this.retries) throw new Error('Source unavailable after retries: ' + response.status);
          } else {
            if (!response.ok) throw new Error('Source HTTP ' + response.status);
            const reader = response.body?.getReader();
            let body = '';
            if (reader) {
              const decoder = new TextDecoder(); let size = 0;
              while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                size += value.byteLength;
                if (size > maxBytes) { await reader.cancel(); throw new Error('Source body exceeds limit'); }
                body += decoder.decode(value, { stream: true });
              }
              body += decoder.decode();
            } else body = await response.text();
            const result = { body, status: response.status, contentType: response.headers.get('content-type') || '', etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified'), pollAfter };
            this.cache[url] = result;
            return result;
          }
        } finally { clearTimeout(timer); }
      } catch (error) {
        const transient = error.name === 'AbortError' || error instanceof TypeError;
        if (!transient) throw error;
        if (attempt === this.retries) {
          const reason = error.name === 'AbortError' ? 'timeout' : error.cause?.code || 'network error';
          throw new Error(initial.hostname + ': ' + reason + ' after ' + (attempt + 1) + ' attempts', { cause: error });
        }
        retryDelay = 1000 * 2 ** attempt;
      }
      await this.sleep(Math.max(0, Math.min(retryDelay, this.maxWaitMs)));
    }
    throw new Error('Source unavailable');
  }
  async assertRobots(url) {
    const parsed = new URL(url);
    const robotsUrl = parsed.origin + '/robots.txt';
    const result = await this.get(robotsUrl, { allowedHosts: [parsed.hostname], allowMissing: true });
    if (result.status === 404 || result.status === 410) return;
    if (/<!doctype|<html|<body/i.test(result.body)) throw new Error('Invalid robots policy response');
    const rules = robotsParser(robotsUrl, result.body);
    if (rules.isAllowed(url, 'AI-Radar') === false) throw new Error('Robots policy disallows source');
    const delay = rules.getCrawlDelay('AI-Radar');
    if (delay && delay * 1000 > this.maxWaitMs) throw new Error('Crawl delay exceeds scan budget');
    if (delay) await this.sleep(delay * 1000);
  }
}
