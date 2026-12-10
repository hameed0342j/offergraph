# 8. Implementation roadmap

Constraint: the content freeze is **19 Dec** and the exam freeze runs 20–23 Dec (team roadmap). UI work must finish by **18 Dec**, so the deck and video can be recorded on the new UI. Work happens on a new branch `redesign` off `round2-sightseeing`. Each stage ends with a build, lint, the screenshot set (desktop + mobile) and a check that every number still matches Benchmark.

| Stage | Dates | Scope | Verify |
|---|---|---|---|
| 1–2 Discovery, journey, IA | 10 Dec | These 8 documents | **Your review and approval** |
| 3 Design system | 11 Dec | Tokens (type, colour, spacing, radius, motion), fonts, base styles, button / chip / tag / input / card / rail / section header, nav + mobile bottom bar | Component sheet page `?ds`, contrast check |
| 4 Home + hero flow | 12–13 Dec | New Home (hero, "the collapse", live counts, entry points); Dubai catalog listing + product detail + decision card + "Why one product?" | Full demo path on 1440 / 1024 / 390 |
| 5 Other pages | 14–15 Dec | Proof (Benchmark) editorial layout; Live India; Singapore demo pages re-skinned (layout kept); labelling page re-skinned | Every page renders, 0 console errors |
| 6 Motion | 16 Dec | View transitions, scroll reveals, count-ups, reduced-motion pass | Recorded walkthrough, no jank (60 fps on a laptop) |
| 7 Responsive | 17 Dec | Mobile bottom bar + More sheet, Compare horizontal scroll, Hotels map labels, tablet layouts | 390 / 768 / 1024 screenshots, no horizontal overflow |
| 8 Test & refine | 18 Dec | Functional regression against `EXISTING_FUNCTIONALITY_AUDIT.md`, Lighthouse, bundle size, deploy a preview | Checklist signed off, then merge |

## Out of scope

Engine, API, data, numbers, Nexconn Chat UI internals, new features.

## Risks

- **Time:** 7 working days beside labelling. Mitigation: Stages 3–4 are the must-haves. Stages 5–7 can be reduced to a re-skin.
- **Archivo width axis availability:** fall back to a condensed static display face (e.g. Anton or Bebas Neue, both SIL OFL).
- **Hero image licence:** use CC0 / CC BY only, credited in the README like the existing photos.

## Decisions needed from you before Stage 3

1. Approve making `#/` the new Home (Singapore Offers moves to `#/offers`).
2. Approve renaming the nav labels: "Dubai" → "Dubai catalog", "Benchmark" → "Proof", and grouping the Singapore pages under "Demo".
3. Theme: **dark ink with warm paper accents** (recommended: keeps the brand and the night maps) vs a light, paper-first theme like reference 03.
4. Approve the second accent colour, coral `#FF5A36`, and the display face (Archivo condensed).
5. Work on a new `redesign` branch, merged only after Stage 8.
