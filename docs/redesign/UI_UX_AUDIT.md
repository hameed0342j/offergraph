# 5. UI/UX audit

Based on headless screenshots of every screen at 1440×900 and 390×844, plus the CSS in `src/styles` and `src/views/*.css`.

## What already works and should be kept

- **A strong, coherent dark identity:** near-black `#040504`, one acid accent (lime `#DEFF47`), Inter Variable, satellite night maps. It already looks closer to reference 01 and 03 than to a generic dashboard.
- **Honest data presentation:** pass / fail / not-stated, "supplier fact vs inferred", "illustrative" labels, script names on Benchmark cards. This is a product value and must stay visible.
- **A real motion system** (`src/styles/motion.css`): staggered blur-in entrances, an intro that plays once per page and then settles, `prefers-reduced-motion` respected.
- **Dubai product detail:** the offer table with "Cheapest identical" and "Cheapest with free cancellation" is exactly the hero feature, and it reads well.

## Problems, ranked by impact on the finale

### P1. The story is not on screen
- The default route `#/` is the **synthetic Singapore** Offers page. The hero (real Dubai like-for-like) is the 2nd of 7 equal tabs, labelled just "Dubai".
- There is no landing moment that states the problem ("hundreds of Burj Khalifa options"), the answer, and the proof. A judge opening the link cold sees a map with circles.
- Real and synthetic data sit side by side in one flat nav, so it is unclear which numbers are measured on real data.

### P2. Everything has the same visual weight
- Every page uses the same recipe: small 28–32 px title top-left, dark rounded panels floating over a map, 12–14 px text. Headline numbers (75%, 21%, 37.7 s, $0.03) are not much louder than labels.
- Single typeface (Inter) at similar sizes everywhere. There is no display typography, so nothing feels like a "brand moment".
- Lime is used for active tabs, badges, numbers, bars, buttons and map clusters at once, so it no longer signals "this matters".

### P3. Hero feature layout
- Dubai listing: the left rail mixes the page headline, three stats and a 30+ attraction chip list in one column. The chip list scrolls inside a fixed-height page.
- Product cards use supplier images that carry their own poster text ("OBSERVATION DECK 124th & 125th"), which clashes with our type and is cropped mid-word.
- The single most persuasive fact (same variant, sellers up to 182% apart) is a small amber line at the bottom of a card.
- Detail page: the price range (`$58.49 – $165`) and the "Why are these one product?" proof sit at the same weight as filters.

### P4. Density and legibility
- Body text 12–13 px at 1440 wide, secondary text in `#71746f` on near-black, and some table text in `#4c4f4a` (`--text-4`), which is below WCAG AA contrast.
- Long names truncate in narrow panels ("Singapore River …", "Why they are one prop…", "Real Dubai corpus: where each pair is …").
- The Benchmark "Serving" table wraps scenario names into 4 lines.

### P5. Mobile (390 px)
- The bottom nav shows 5 of 7 tabs. Network and Benchmark are off-screen, with no hint that it scrolls.
- On Live India the floating "Ask a travel agent" button sits on top of the nav pill.
- Compare: the variants matrix is cut off on the right (horizontal overflow, no scroll affordance).
- Hotels: map labels run off the right edge.
- Offers: the map takes the first ~550 px and the title sits under it.
- The root font size is fixed at 13 px below 900 px and fluid above that, a jump that makes tablet layouts cramped.

### P6. Scaffolding not designed for 1440+ or for 1024
- `html { font-size: clamp(..., min(100vw/127.7, 100vh/66.7), 16px) }` scales the whole UI to a 1277×667 frame. On short, wide screens everything shrinks together instead of the layout reflowing.
- Panels have fixed positions around a full-screen map (`body { overflow: hidden }` on desktop), so long content scrolls inside panels, never the page.

### P7. Small inconsistencies
- Three button styles for the same action weight (lime pill, outlined pill, ghost).
- Chips, badges and pills share one radius (`99rem`), so status tags, filters and buttons look alike.
- Mono font only on Benchmark script tags (system mono).

## Reference fit

| Reference | Already present | Missing |
|---|---|---|
| 01 acid / experimental type | Acid lime on black | Display type, scale contrast, a second fluorescent, grain, layered graphic moments |
| 02 editorial grid | Some numbered stats | A real grid, oversized headings, vertical rail labels, rules, columned text, clear reading order |
| 03 immersive glass | Floating panels over imagery | Atmospheric hero image, one large central glass container, a foreground "decision card", warm light surfaces, a big hero object |
