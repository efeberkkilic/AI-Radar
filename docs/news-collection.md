# Official news collection

## Architecture

The browser still renders `public/data/announcements.json` through `announcementService` and the existing cards and filters. Collection runs separately in Node, locally or in GitHub Actions. There is no database or paid news service requirement. Gemini translation/copy editing is optional; collection and display work without any AI key.

```text
provider adapters -> bounded HTTP + conditional cache -> RSS/Atom/changelog parser
  -> official-host/date validation -> conservative classification + extractive excerpt
  -> URL/source-ID deduplication -> similarity review -> backward-compatible JSON
```

`shared/news-schema.mjs` validates both browser and collector data. Existing fields and retained manual entries remain intact. `shared/news-retention.mjs` defines the inclusive UTC calendar-month window shared by storage, normalization, browser cache and UI. Both manual and automatic news older than that window are deleted. Optional additions are `audience`, `provenance`, and feed-level `updatedAt`; new kind values are `api_update` and `pricing`. `verifiedAt` remains the editorial verification date and is never advanced by collection or cleanup.

## Run

Use Node 22 (also used by the workflow). Only `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MAX_ITEMS`, `GEMINI_DAILY_LIMIT` and optional `GITHUB_TOKEN` are read from ignored `.env.local`; process environment takes precedence. The GitHub token is passed directly to the server HTTP client, not exported into the browser or child environment. Other credentials in that file are never loaded by the news collector.

```bash
npm ci
npm run news:preview
npm run news:collect
npm run news:preview -- --source=gemini-blog
npm test
npm run build
```

`--dry-run` writes nothing, including HTTP cache. Normal collection writes:

- `public/data/announcements.json`: existing entries plus validated new announcements.
- `data/news-review.json`: uncertain candidates with a reason and short source excerpt. Never rendered by the app.
- `.cache/news/http.json`: local ETag/Last-Modified/body cache and deferred rate-limit deadlines; ignored by Git.
- `.cache/news/latest-report.json`: operational scan results, also ignored by Git.

Failures in one source do not prevent other sources from running. If every source fails, the command exits nonzero; existing announcements are preserved. Successful zero-result sources do not generate placeholder news. Existing manual or automatic entries are not pruned when a source is unavailable or an entry leaves the display window. The user-requested removal of metadata-only Kimi entries is preserved in `data/excluded-announcements.json`; raw GitHub records are superseded by the curated product journal and manual entries remain untouched.

## Sources and limits

Each provider has a separate file in `scripts/news/adapters/`. These are source-specific integrations, not a claim of complete coverage of every company's announcements.

| Provider | Configured official sources | Coverage / limitations |
| --- | --- | --- |
| OpenAI | [News RSS](https://openai.com/news/rss.xml), [Codex releases](https://github.com/openai/codex/releases) | RSS can reject automated connections; API rate limits or large asset manifests can defer a scan. |
| Google Gemini | [Product RSS](https://blog.google/products-and-platforms/products/gemini/rss/), [Gemini CLI releases](https://github.com/google-gemini/gemini-cli/releases) | Product feed plus developer CLI. It is not Google's entire news feed. |
| Anthropic Claude | [Claude Code releases](https://github.com/anthropics/claude-code/releases) | No verified official newsroom RSS was found. This does not collect every Claude model launch. |
| DeepSeek | [Public dated changelog](https://api-docs.deepseek.com/updates/) | Public documentation only; robots policy is checked before HTML access. Structure changes stop this source instead of producing guessed items. |
| xAI Grok | [Official Python SDK releases](https://github.com/xai-org/xai-sdk-python/releases) | Developer/API coverage only. No verified official product-news feed was enabled. |
| Moonshot AI Kimi | [Curated product feature journal](https://www.kimi.com/code/docs/en/kimi-code/whats-new.html) | Explicitly dated Desktop/CLI product entries with feature paragraphs. Replaces raw GitHub release notes; model/blog coverage remains incomplete. Month-only dates are skipped. |
| Qwen | [Qwen Code releases](https://github.com/QwenLM/qwen-code/releases), [Qwen Agent releases](https://github.com/QwenLM/Qwen-Agent/releases) | At most five latest stable main CLI releases per scan; SDK version bundles, duplicate Desktop tags, routine improvement-only entries, and internal engineering bookkeeping excerpts are excluded. Blog RSS/robots paths return HTML, so no blog scraping is enabled; model-news coverage remains incomplete. |
| Mistral | [Official news RSS](https://mistral.ai/news/rss), [Mistral Inference releases](https://github.com/mistralai/mistral-inference/releases) | Uses the RSS URL linked on the official news page. Missing RSS descriptions can use a same-host short article introduction or title-specific metadata after robots checks, at most three per scan; RSS publication dates are preserved. Generic corporate SEO text is rejected. Only the retained short excerpt is sent to Gemini. |
| Meta | [Official Newsroom RSS](https://about.fb.com/news/feed/) | Only titles about Meta AI, Muse models, or Llama are eligible. Unrelated Meta app, corporate, research-survey and donation stories are excluded. Recent feed size bounds coverage. |

Meta's manual announcements remain intact; its automatic Newsroom adapter was added when source coverage was expanded. The official `about.fb.com` host is explicitly allowed for Meta only.

Only RSS/Atom subscriptions, public GitHub Releases endpoints, and explicitly enabled public documentation feature journals/changelogs are fetched. Mistral RSS may request an official article page only to read a short article introduction or title-specific description when the feed omits its description. There is no paywall, authentication-challenge, CAPTCHA, or anti-bot bypass. HTML sources fail closed on robots denial, unavailable robots policy, or an HTML app shell masquerading as robots.txt. A missing robots file (404/410) permits the public documentation adapter; this is not a blanket license to scrape other pages. Provider terms and source availability must be rechecked when adding or changing an HTML adapter. Disable an adapter if the provider withdraws permission. Full article text is never sent to the editor; for an enriched Mistral RSS item, only its short lead is retained.

Sources were tested on October 18, 2026. Endpoints may change. Source limitations are also recorded in the adapter definitions. Add a new source only after verifying ownership, feed format, publication dates, and applicable access/reuse rules. The source-host allowlist is shared with the browser.

## Fidelity, language, and review

- Titles remain source titles. HTML and Markdown presentation are removed without executing scripts. GitHub Changesets headings, PR/commit credits, and thank-you prefixes are stripped before excerpt selection. A metadata-only excerpt is never a news summary.
- Summaries keep short source descriptions whole. Longer RSS descriptions use locale-aware sentence segmentation (preserving decimal model versions and abbreviations); release notes use complete bullets/lines up to 360 characters, never fragments split at punctuation inside code or URLs. If neither is reliable, the candidate is held for review.
- Pending automatic entries preserve the original source in both schema language slots for compatibility and are marked `translation: source-original`. They remain in the data file but are excluded from the dashboard and its counts in both languages until validated bilingual copy is ready. Source-language fallback headlines remain available for isolated component use; the application does not publish placeholder cards. Accepted Gemini results use `translation: ai-edited`; no AI-editing label is shown on cards.
- Automatic highlights repeat the retained source excerpt unless a reviewed structured adapter supplies separate source paragraphs (currently Kimi); every paragraph must occur in the source text. They do not invent product capabilities.
- A publication date is never used as a promised rollout date. Automatic availability/release-timing fields direct the reader to the official source.
- Corporate-only news and unclassifiable content are held. SDK sources can be explicitly classified as API updates. Library releases are not automatically promoted to new model launches.
- Audience is `general`, `developer`, or `both`. Existing unannotated manual entries default to `general`, preserving their display behavior. An editor can set `audience` explicitly without changing other fields.

Review an entry's source before publishing it manually. Add a properly translated editorial entry to the feed (or correct its text), then remove the corresponding review record if desired. The collector never overwrites a manual entry with a machine interpretation. If editing an automatic entry manually, set its provenance translation to `editorial` to protect it. Changed title/retained excerpt text from the same automatic source identity refreshes that automatic entry and makes it eligible for translation again.

## Optional Gemini bilingual translation and copy editing

Copy the Gemini settings from `.env.example` into ignored `.env.local`, preserving any existing local settings. Never use a `VITE_` prefix. Add `GEMINI_API_KEY` as an Actions repository secret for automation; optional repository variable `GEMINI_MODEL` overrides the model. The default is `gemini-3.5-flash-lite`; no automatic switch to another model or paid service occurs. Choose a Google project configured for the desired free-tier usage. Local budgets cannot prevent charges if the Google project already has billing enabled. Public source excerpts may be processed under Google's unpaid-service data terms.

```bash
npm run news:edit                  # Edit the existing automatic backlog only
npm run news:translate             # Drain eligible backlog, checkpointing each item
npm run news:edit -- --dry-run     # Validate existing data; no Gemini calls or writes
npm run news:collect               # Fetch; translate and publish after each source
npm run news:watch                 # Keep a near-real-time worker running without Vite
```

The default `GEMINI_MAX_ITEMS=5` limits attempts per background translation pass (1-30). The source worker checks RSS/Atom and GitHub every minute, and changelogs every five minutes. An independent translation worker checks pending articles every 15 seconds, including when source feeds are unchanged. Anonymous GitHub polling first checks official release Atom feeds, calling the Releases API only after changes or a six-hour full reconciliation. Authenticated polling uses the API directly. Incremental API scans stop at an unchanged page; full scans also reconcile older releases. Source failures back off independently, up to 15 minutes, and HTTP rate-limit deferrals still apply. Keep either Vite or `news:watch` running for continuous collection.

`GEMINI_DAILY_LIMIT=100` limits actual requests per UTC day, including retries (1-1000). Gemini calls are sequential and paced across worker restarts. Eligible automatic entries are processed newest first, with stable releases first when dates tie. The worker reloads the queue after every article so newly collected announcements can overtake older pending translations. Manual/editorial entries are excluded. Validation failures enter review and are not retried for unchanged source/policy hashes. Operational failures use a persistent provider cooldown. Accepted edits, cache and review state persist after each article. Unchanged verified edits are reused; saved original source text is used, never already edited English text. Provider quotas or validation can delay publication; failed translations never become placeholder cards.

Source scanning and translation run independently. `--scan-only --poll` runs only source collection; `--edit-only` runs a bounded translation pass. The regular `news:collect` command overlaps scanning with translation and finishes with a pass over late arrivals.

The scanner owns `.cache/news/http.json`; the translator owns `.cache/news/editor.json`. Existing editor quotas and cooldowns migrate from the old shared cache on the first translation run. Separate scan/edit locks prevent duplicate workers. A short shared publication lock protects the feed and review queue while API requests run outside it. Publication preserves completed translations, new records and manual edits, and rejects a translation if its source text changed while Gemini was responding. The separate translation report is `.cache/news/latest-edit-report.json`.

Only the retained public title, excerpt, and source highlights are sent, never API keys in prompts, user data, repository files, or complete articles. Editing cannot rescue source candidates already held for insufficient description or uncertain classification. Identity, URL, category, preview status, and publication date are unchanged. Gemini edits the English and Turkish titles, summaries, highlights, and explicit availability information in one structured request. Both languages must pass the same checks before either is applied. The source snapshot is kept separately from displayed English text, so repeat scans do not mistake edited wording for changed source content. If availability is absent, application code supplies a neutral message. Each generated section needs an exact supporting quote from the source. Changed numbers/identifiers, invalid shape, missing evidence, incomplete output, or a model review flag reject the output. Full original source text used for the request, evidence, model, prompt version, hash, and edit date are preserved under provenance `editing`.

These checks reduce errors; quote matching and numeric checks cannot prove semantic faithfulness or perfect translation. Review questionable wording against the linked source. A failed edit preserves source copy. Content failures enter `data/news-review.json`; transport/auth/quota errors appear as sanitized operational report codes. A 429 or authentication/configuration failure stops further Gemini calls and persists its cooldown across runs; Retry-After is honored. One corrective attempt is allowed for recoverable validation errors, using only original source text and a sanitized error code. English thousands separators may be localized into Turkish without changing the quantity; dotted model/version identifiers remain exact. Identical English/Turkish summaries are rejected. Network/timeout and transient 5xx failures get at most one retry, each request has a 25-second timeout, and response size is bounded to 100 KB. API response error bodies and credentials are never logged or saved.

Accepted records retain the `ai-edited` provenance in JSON and are validated through the same backward-compatible schema. Cards do not show an AI-editing badge; the Sources dialog identifies the translation/editing provider. Missing keys disable editing while collection, local/remote JSON delivery, and the existing UI continue working. Preview commands never consume Gemini quota. Setup is based on [Google's structured JSON documentation](https://ai.google.dev/gemini-api/docs/generate-content/structured-output), [model catalog](https://ai.google.dev/gemini-api/docs/models), and [pricing](https://ai.google.dev/gemini-api/docs/pricing); available models and quotas can change.

## Duplicate handling

1. Normalize URLs by removing known tracking parameters, keeping meaningful query parameters and **keeping changelog fragments**.
2. Match canonical URLs or `(adapterId, sourceId)` identities within a company.
3. Compare conservative title/description token similarity only across distinct sources, within a one-day window, with matching product, kind, version numbers, and preview qualifiers.
4. Similarity alone is insufficient to merge. Ambiguous near-duplicates go to review (`possible-duplicate-needs-review`). Distinct releases with different IDs from the same source remain separate.

Scans with no new, updated or expired news leave JSON bytes, timestamps, and `updatedAt` unchanged. Removing expired news advances the published `updatedAt` once, while preserving `verifiedAt`. Browser-side expiry never advances source timestamps, so it cannot block a subsequently fetched update. HTTP/report caches may change locally but are not committed. The tests cover these properties.

## HTTP policy

Requests are sequential with at least 1.1 seconds between requests to a host. Each request has a 12-second timeout and at most two retries for network/timeout errors, 429, transient 5xx, and explicit GitHub rate exhaustion. Retry-After and GitHub reset headers are respected. A wait over 30 seconds is persisted as a host-level deferral until a later scan instead of repeatedly hitting the limited host.

ETag and Last-Modified validators are persisted; 304 uses the saved body. A 304 with no cached body is an error. Redirects are bounded to four and cannot leave the configured host allowlist. GitHub authorization is attached only to `api.github.com`; it is never stored in the cache or sent to a redirected third-party host.

RSS/HTML bodies are bounded to 2 MB; GitHub JSON to 8 MB because release asset manifests can be large. Asset metadata is discarded from cached GitHub payloads. Releases are paginated in small pages, at most 60 per repository per scan; `truncated: true` in a report explicitly means coverage hit that budget or a configured per-source entry cap (five stable Qwen Code releases). Normalization accepts only the current calendar-month window; the former 35-day allowance is removed, so a cached upstream release cannot reintroduce expired news.

## GitHub Actions

`.github/workflows/update-news.yml` schedules scans every five minutes, offset from the top of the hour (UTC), and supports manual `workflow_dispatch`. It uses the persistent incremental polling cache. GitHub may delay scheduled jobs, and schedules run only after the workflow is on the default branch with Actions enabled. A continuously running local worker provides the one-minute cadence; Actions scheduling is not an instant-delivery guarantee.

The workflow is guarded to run only in **efeberkkilic/AI-Radar**, uses a job-scoped GitHub-provided `GITHUB_TOKEN`, and needs no user-supplied secret. This token provides GitHub API quota and permission to update this repository. Private repositories are subject to the account's free Actions allowance; no paid API is required.

It stages only the published feed and review queue, commits only if those files changed, and pushes to the current repository's default branch without force. It never writes to TechScout or another project. Branch protection can reject the bot push; the workflow will fail visibly rather than weakening protection. Concurrent scans are serialized. The scan report is retained as a 14-day artifact.

Adding the workflow locally does not enable it on GitHub. It must be pushed to the default branch with Actions enabled. Set `GEMINI_API_KEY` and, for benchmark refreshes, `ARTIFICIAL_ANALYSIS_API_KEY` in the repository's Actions secrets; never commit a local environment file. The separate validation workflow runs tests and builds pull requests without access to these secrets.

## Browser delivery

`public/data/announcements.json` remains the authoritative published feed. The browser fetches it at runtime; news is not imported into JavaScript. The generated `src/data/announcements.json` and `news:snapshot` command have been removed. The production build serves news JSON as a separate resource so collection can update it independently of the application code.

`npm run news:prune` runs before `dev` and `build`; it deletes expired news and reliably dated review entries without network or API calls. It uses the shared publication lock and waits up to 15 seconds for a file update to complete. Network requests and translation do not hold this lock. Every publication prunes expired data and never restores an expired record from an older worker snapshot. Undated or invalidly dated review entries are retained. Dry-run collection computes expiry in memory only. Tests do not generate news modules or modify the canonical feed. GitHub Actions prepares cleanup before validation/collection; the existing guarded data-publication step publishes only meaningful changes when the workflow is deployed and enabled.

On startup and every 30 seconds while visible/online, the service revalidates same-host JSON using the browser HTTP cache. Production also requests `API_CONFIG.NEWS_FEED_URL`; development uses local data. It validates responses, compares `updatedAt`/`verifiedAt`, and uses the newest valid result. Focus/visibility/reconnect trigger a check, coalesced with a five-second minimum gap. Requests never overlap; failures back off up to five minutes, hidden/offline tabs pause, and unmount aborts requests. Unchanged content causes no storage rewrite or card rerender. Local Vite notifications refresh cards without resetting filters or dialogs. Requests time out after six seconds; invalid or unofficial data is rejected.

The first visit has an explicit loading state until a valid JSON response arrives. The first successful local response ends loading even if the remote fallback is still pending. A saved, validated and unexpired browser cache renders synchronously on later visits. Without a cache, network failure shows an error and Retry; the first successful retry is applied directly rather than treated as incoming-news notification content. When storage is unavailable, a failed refresh emits no empty replacement, preserving cards already in React state. A genuinely empty valid feed is still applied. An offline first visit has no news fallback and never fabricates news.

The remote URL must serve a public CORS-enabled JSON resource. A private GitHub raw URL will not work anonymously; use a publicly published static copy instead, and set `NEWS_FEED_URL` accordingly. Never put a GitHub credential in frontend code or query parameters. UI deployment is independent of feed refresh: a published static JSON endpoint can update without rebuilding the UI.

## Validation

`npm test` covers RSS/Atom parsing, unsafe XML, dated changelog parsing, impossible/future dates, official URLs, backward-compatible schema validation, classification, deduplication and near-duplicate review, partial failures, idempotency, conditional requests, retry/rate limits, timeout, robots denial, redirect boundaries, and remote/local fallback. Existing interface/language and shader-budget tests remain enabled.

The feed's month rule is preserved: previous calendar month through today, UTC, inclusive, clamped at month ends (October 31 retains September 30 onward). Storage retention enforces that same window physically, including manual entries. The UI initially renders only today and the previous 13 dates; Show more reveals the remainder of that month using the same filters. Search and company/result counts still cover the full month. The browser removes expired records from its persisted news cache when read and filters old remote JSON without changing source timestamps. Cleanup runs while the worker/automation runs, or at the next startup/build/manual prune; it is not a filesystem timer running while the computer is off. Git history is not rewritten. Benchmark scores are independent of news retention.
