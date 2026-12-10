# 2. Existing functionality audit

Legend: **Functional** = works on real or labelled data and was observed working. **Partial** = works, with a stated gap. **Illustrative** = UI on synthetic or illustrative data (this is labelled in the app). **Not verified** = wired to a real service but not exercised in this audit (to avoid writing to production).

Nothing was found **broken**: every screen rendered with zero console errors, desktop and mobile.

## Hero: Dubai sightseeing (`#/sightseeing`, `src/views/Sightseeing.tsx`, `api/sightseeing.ts`)

| Feature | Status | Notes |
|---|---|---|
| Catalog summary (listings → products → variants, 75% / 21% / 40% stats) | Functional | From `/api/sightseeing` (Redis), real Viator data |
| Attraction list (Desert safari 2289, Burj Khalifa 110 …) | Functional | Left rail, chips with counts |
| Product cards per attraction + "Tours and combos that include …" | Functional | Image, rating, sellers, variants, "N listings merged", "same variant, up to 182% apart" |
| Product detail: Matched variants / As sellers list them | Functional | Level and transfer filters, variant rows, offer table |
| "Cheapest identical", "Cheapest with free cancellation" badges | Functional | |
| "Why are these one product?" drawer | Functional | Shows the matching decisions |
| Check live prices (per variant) | Not verified | Real Viator call behind a token bucket. Not clicked, to avoid spending supplier quota |
| Deep links `#/sightseeing/<poi>/<product>` | Functional | |

## Live India (`#/live`, `src/views/Live.tsx`, `api/live.ts`)

| Feature | Status | Notes |
|---|---|---|
| Destination results with pass / fail / not-stated checks | Functional | Goa loaded: 35 fit, 264 live listings |
| Edit request / search bar → `/api/intent` | Functional | Understanding runs on Gemini. Claude Haiku is coded but its key is not set |
| Follow-up (clarify) dialog | Functional | |
| View on Viator | Functional | External link |
| Ask agent / Ask a travel agent (Nexconn chat) | Not verified | Needs a Nexconn token. Not opened, to avoid creating chat users |
| Video call | Partial | Code shows error 80006 when VoIP is not enabled on the App Key |

## Singapore synthetic demo (runs fully in the browser)

| Page | Status | Notes |
|---|---|---|
| Offers (`#/`) | Illustrative, functional | Request panel, supplier matching histogram, map clusters, ranked offers, ranking modes, live price-change simulation |
| Compare (`#/compare`) | Illustrative, functional | Raw feed vs variants matrix |
| Hotels (`#/hotels`) | Illustrative, functional | Property matching, rooms, review queue (Same property / Different) |
| Network (`#/network`) | Illustrative | Market sizes outside Singapore are illustrative (stated on the page) |

## Proof

| Feature | Status | Notes |
|---|---|---|
| Benchmark, Real data · Dubai tab | Functional | Scale, corpus funnel, LLM cost, like-for-like, serving. Numbers come from script outputs in `public/bench` |
| Benchmark, "Matching quality on human labels" | Partial | Empty until 150 pairs are settled. This is the validation gap on the roadmap |
| Benchmark, Synthetic demo · Singapore tab | Illustrative, functional | Computed in the browser |

## Tools (hidden modes)

| Feature | Status | Notes |
|---|---|---|
| Labelling `/?label` (name → slot → demo video → 225 pairs, offline queue) | Functional | Needs `LABEL_CODE`. Not submitted during the audit |
| Agent desk `/?agent`, Agent inbox `/?inbox` (Nexconn Chat UI) | Not verified | |

## Integrations

| Integration | Status |
|---|---|
| Upstash Redis | On |
| Viator | On |
| Gemini | On |
| Anthropic (Claude Haiku 5.5) | Key not set |
| Hotelbeds | Secret missing, off |
| TBO staging | Stub, waiting for access |
| Nexconn Chat / Call / Chat UI | Configured in code; not exercised here |

## What the redesign must preserve

Every row above, every route (including the old hash URLs, which the deck and write-up link to), the query-string modes, the `?t=` and `?nolive` screenshot modes used by `scripts/shoot.mjs`, `window.__shotReady`, reduced-motion handling, and every number shown (they must keep matching the Benchmark scripts).
