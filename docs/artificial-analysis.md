# Artificial Analysis indexes

The Intelligence Index uses the Artificial Analysis API. The adjacent Coding Index button opens the newer Coding Agent Index from a separately verified snapshot. Both buttons switch the content area between news and charts. News filters and preview selection are retained when returning to news. Company filters and the searchable model picker support multiple model comparisons. Custom selections bypass the top 20/50/100 limit and survive news navigation. Clear the selection or choose a top-N option to return to the full ranking. Saved AA model selections and comparison lists are shared between the charts. IDs absent from a snapshot do not leave the chart stuck on an empty selection.

Index views omit the news hero and company logo toolbar. A full-width model picker replaces the standalone search bar beside the company filter; top-N controls and saved lists sit below. Search is available only inside the picker and saved-list editor. Chart rows use slim bars with the exact model name, variant and measured score. Source, index version and update date appear once below the chart; measurement details remain under the information button. Two-model comparisons show a single gap rather than repeating the same difference as a range.

The model picker and saved-list editor share the same search matcher. It includes UI company/product aliases (such as Kimi/Moonshot AI, xAI/SpaceXAI/Grok and Google/Gemini), ignores case and Turkish accents, and matches words in any order while retaining version punctuation. Picker search covers all measured models matching the company filter, including those below the chart's top-N cutoff. Typing filters menu options; only choosing models changes the chart. An empty picker search preserves the current chart selection. **Reset filters** clears the company filter and custom model selection. Selecting a top-N option clears a custom selection as before.

These are model/configuration comparisons from the latest available provider snapshot, not fabricated historical trends. The news date window applies to news only. AA Intelligence scores are kept exactly as supplied, without percentage conversion; `null` means unmeasured. Zero remains a legitimate measurement. Negative and above-100 AA values are supported. The chart credits Artificial Analysis.

The Coding Agent Index uses `public/data/coding-agents.json`, marked `metric: "coding-agent"` and `collectionMethod: "manual"`. Its scores were verified against the official AA comparison tables for index v2.1. Only models belonging to the existing nine tracked companies and matched to existing AA model IDs are included. Each score records its agent and official source URL. The chart shows the last verification date and a manual-update notice. The API's retired `coding` field is never used as a fallback for Coding Agent Index scores.

AA currently provides no public API for the Coding Agent Index. To update its snapshot, verify model variants, agents, scores and index version against the linked official comparison tables, preserve the AA model IDs shared with Intelligence, and update `updatedAt` to the verification time. Unknown companies, missing measurements and conflicting versions must be excluded. This file is fetched only when its chart is opened and supports the existing browser-cache fallback. News automation and the Intelligence collector do not overwrite it.

## Add the key

Add this line to ignored `.env.local`, preserving existing Gemini settings:

```env
ARTIFICIAL_ANALYSIS_API_KEY=your_actual_key_here
```

The blank template is also in `.env.example`. Do not use a `VITE_` prefix, paste the key in frontend code, or commit `.env.local`.

```bash
npm run benchmarks:collect
npm run dev
```

Starting `npm run dev` also performs optional collection if a key is configured. Restart the dev command after adding a key. The direct collection command reports errors with a failing exit code; the optional startup form `--if-configured` preserves existing data and lets the news app start even if the API is unavailable or misconfigured. API response error bodies and keys are never logged.

## Data flow and operation

The Node collector uses the official free-tier endpoint:

```text
GET https://artificialanalysis.ai/api/v2/language/models/free?page=1
x-api-key: (private environment value)
```

It reads only `evaluations.artificial_analysis_intelligence_index` and `evaluations.artificial_analysis_coding_index`, plus model ID, slug, name, release date, and creator metadata. It maps explicit creator names to the nine tracked companies; it does not guess ownership from model names. Different reasoning configurations remain separate API model IDs.

Pagination is bounded to 20 pages, with 1.1 seconds between pages. Each request times out after 15 seconds; network/timeout and transient 5xx failures get at most one retry. 401/403/429 are not retried. A 429 persists a deferral based on Retry-After/reset information. No Pro/commercial endpoint or model-detail call is made. Keys are sent only in the request header to the fixed official endpoint; redirects are rejected.

The collector checks every page for the same index version and page count. Invalid payloads, conflicting identities, incomplete pagination, or a response with no measured tracked models fail before publication, preserving the previous snapshot. It writes only normalized public values to `public/data/benchmarks.json`. The initial file is explicitly empty until a real key produces valid data; no demo scores are published.

Successful checks are cached for six hours in ignored `.cache/benchmarks/state.json`. Identical model scores/metadata and index version leave the published file and its `updatedAt` unchanged. The chart's update date therefore indicates when the published data last changed, rather than pretending every quota check changed a score. Private state records the latest successful check. No API key is stored in that state file.

The browser fetches the same-host public snapshot and the AI-Radar main-branch raw snapshot, validates both, and selects the newest valid data. A last-known-good browser cache is used on network failure. The browser never calls the authenticated Artificial Analysis endpoint. A static production deployment works without a server or key in the browser; it needs the published JSON to be refreshed by automation or a local collection/deploy. As with news, the remote snapshot URL needs to be publicly readable.

## Automation

Add `ARTIFICIAL_ANALYSIS_API_KEY` as an Actions repository secret in **efeberkkilic/AI-Radar**. The five-minute/manual news workflow includes optional benchmark collection; the benchmark collector's own cache limits successful checks to once per six hours. It stages `public/data/benchmarks.json` along with news data. An index collection failure does not delete existing data or stop news updates. Source files and private cache are not staged by the bot. The workflow runs from the default branch when Actions is enabled.

Official references: [API reference](https://artificialanalysis.ai/data-api/docs/reference), [authentication, quotas, attribution and licensing](https://artificialanalysis.ai/data-api/docs). Account permissions and data licensing remain governed by Artificial Analysis. The intelligence chart includes visible attribution; attribution alone does not override restrictions on raw data redistribution or public dashboard use.
# Provider names

The collector matches official creator names to company filters, including `xAI` and the observed API creator name `SpaceXAI` for Grok. Model titles alone never determine a creator. Missing Coding or Intelligence scores remain absent rather than being filled with estimated values.

