# 1. Product discovery

Status: Stage 1 (discovery). No code has been changed. Branch inspected: `round2-sightseeing` (commit `39fe580`), which is what https://offergraph-ecru.vercel.app serves (the local build hash matches production).

## What OfferGraph is

A multi-supplier offer intelligence layer for **TBO**, a B2B travel distributor. TBO pulls the same inventory from many suppliers, so one attraction appears hundreds of times ("Search Dubai and you get hundreds of Burj Khalifa options", Pankaj, TBO). OfferGraph:

1. groups every seller's listing of an attraction into **one product**,
2. splits it into **variants** by what is actually included (level, time slot, transfer, meal, fast track, private, duration),
3. compares prices **only between identical variants** (offers),
4. ranks results against what the traveller asked for, and never breaks a must-have to show a cheaper price.

Hierarchy: **Attraction → Product → Variant → Offer**. Price, cancellation and confirmation belong to the offer, not to the product.

## Who it is for

| User | What they need | Where they are in the app today |
|---|---|---|
| **TBO jury** (VoyageHack 4.0 finale, 7–8 Jan 2027) | Understand the problem in seconds, see it work end to end, believe the numbers (scalability, validation, cost, speed) | Have to find the Dubai tab and the Benchmark tab themselves |
| **B2B travel agent** (the product's real user) | Find the right product fast, compare honest prices, see what is and is not included, book with confidence | Dubai, Live India, Offers |
| **Traveller** (indirect) | Ask an agent about a specific offer | Live India + chat |
| **Team labellers** (Hameed, Sayeed, Subhasree, Naveed) | Label 225 pairs each, on a phone, without losing work | `/?label` |
| **Agent desk** | Reply to traveller chats | `/?agent`, `/?inbox` |

## What the jury scores (from the Round 2 briefing, roadmap slide 3)

Feasibility, architecture, **scalability and validation (most important)**, speed and LLM cost, one hero feature done brilliantly, business impact. "Any B2C-style UI is fine (MakeMyTrip or CheapAir format)." Finale: ~5 min talk + live demo + 5–10 min Q&A.

**Design consequence:** the UI has to tell this story on its own during a live demo: the problem, the hero feature, the proof. Today the hero feature is the second tab and the default landing page is the synthetic Singapore demo.

## Architecture (observed)

- **Frontend:** React 19, Vite 8, TypeScript 7, hand-written CSS per view (no CSS framework), Inter Variable, Lucide icons. Hash routing (`src/shell/route.ts`), with sub-paths such as `#/sightseeing/burj-khalifa/<product>`. Modes are set by query string: `?label`, `?inbox`, `?agent`, `?t=` (frozen intro for screenshots), `?nolive`.
- **Backend:** Vercel functions in `api/` (Mumbai, `bom1`): `sightseeing` (catalog + live price check), `live` (Viator India), `intent` (request understanding: Redis → Claude Haiku 5.5 → Gemini → browser rules), `label`, `chat-token` (Nexconn), `track`, `stats`, `health`.
- **Data:** Upstash Redis (catalog, caches, rate limits, labels, analytics). Viator Partner API (production). Dubai catalog built offline (`npm run build:catalog`) and served with zero supplier calls per search.
- **Auth:** no user accounts. The labelling page uses a shared team code (`LABEL_CODE`). Chat uses server-issued Nexconn tokens per browser id; the agent desk is one shared identity.
- **Engine:** `src/engine/match/` (extract → block → score → cascade → catalog), shared by scripts, API and browser. `src/engine/` also holds the Singapore synthetic engine (parse, resolve, rank, hotels, bench).

## Health checks run during this audit (10 Dec 2026)

- `npm run build`: passes, no type errors. `npm run lint`: 0 errors, 5 warnings.
- All 8 screens rendered headless at 1440×900 and 390×844: **no console errors**.
- Production `/api/health`: Redis ok (57 ms), understanding = Gemini (Anthropic key not set), Viator = on, Hotelbeds = off.
- `/api/sightseeing`: full Dubai catalog (5,578 offers, 3,333 listings, 846 operators, 2,585 products, 3,933 variants).

## Assumptions (to confirm)

- A1. The redesign targets the **round2-sightseeing** branch, which is later merged to `main`.
- A2. Dubai sightseeing stays the hero; the Singapore pages (Offers, Compare, Hotels, Network) are kept as a supporting demo, not deleted.
- A3. The visual redesign must not change engine, API or data behaviour, or any measured number.
- A4. Content freeze is 19 Dec and submission is 24 Dec (roadmap), so the redesign has to fit inside ~9 days and leave time for the deck and video.
