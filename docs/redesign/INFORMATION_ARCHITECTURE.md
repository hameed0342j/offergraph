# 4. Information architecture

## Current (flat, 7 equal tabs)

`Offers (default) · Dubai · Live India · Compare · Hotels · Network · Benchmark`, plus hidden modes `?label`, `?agent`, `?inbox`.

## Proposed sitemap

```
Home                     #/                 NEW: story + live counts + entry points
Dubai catalog            #/sightseeing      HERO (unchanged route)
  └ Product detail       #/sightseeing/<poi>/<product>
Proof                    #/benchmark        renamed label "Proof"; route unchanged
Live India               #/live
Singapore demo  ▾        (grouped, labelled "Synthetic demo")
  ├ Offer flow           #/offers           (was #/)
  ├ Compare variants     #/compare
  ├ Hotels               #/hotels
  └ Rollout network      #/network
Footer: Team tools → Labelling (/?label), Agent desk (/?agent), Inbox (/?inbox) · Credits · GitHub
```

## Purpose of each section

| Section | Purpose | Primary action |
|---|---|---|
| Home | Explain the problem and the answer in 10 seconds, with real numbers | "Open the Dubai catalog" |
| Dubai catalog | The hero: every seller → one product → honest price per variant | Open a product |
| Product detail | Compare identical offers; prove the grouping | Check live price / View on Viator |
| Proof | Scalability, validation, cost, speed, as measured | Read a metric → its script |
| Live India | Same thinking on live supplier search, with an agent in the loop | Search / Ask agent |
| Singapore demo | The full request-to-offer flow, incl. hotels, on labelled synthetic data | Explore |

## Navigation

- **Desktop:** top bar with brand · Dubai · Proof · Live India · Demo ▾. Search lives on the pages that use it (Live India, demo), not globally.
- **Mobile:** bottom bar with 4 items (Home, Dubai, Proof, Live) plus a "More" sheet for the demo pages. Nothing scrolls off-screen.
- **Secondary navigation:** inside Dubai, the attraction index becomes a filterable index (search + grouped by kind) instead of a 30-chip wall.

## Backwards compatibility (needs your approval)

- **Decision needed:** `#/` becomes Home. The old Offers page moves to `#/offers`. Any old link to `#/` would land on Home instead of the Singapore map. The deck, write-up and video should link `#/sightseeing` anyway.
- All other routes stay the same. `go('offers')` and `?t=` screenshot mode keep working (`scripts/shoot.mjs` page ids need `offers` instead of `''`).
- No page or feature is removed.
