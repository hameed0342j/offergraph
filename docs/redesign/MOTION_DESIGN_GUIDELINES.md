# 7. Motion design guidelines

## Library choice

The app already has a CSS motion system (`src/styles/motion.css`: staggered blur-in, settle-after-intro, reduced-motion support). Speed and cost are judged metrics, so:

- **Keep CSS** for entrances, hovers and micro-interactions.
- **View Transitions API** (native, 0 KB) for page and product-detail transitions, with a plain cut where unsupported.
- **CSS scroll-driven animations** (`animation-timeline: view()`) for scroll reveals and light parallax, falling back to an IntersectionObserver class toggle.
- **No GSAP / Framer Motion** unless a specific effect needs it. If one is added, it is lazy-loaded on Home only.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--dur-1` | 120 ms | Hover, press |
| `--dur-2` | 220 ms | Chips, toggles, rows |
| `--dur-3` | 420 ms | Cards, drawers, sheets |
| `--dur-4` | 800 ms | Hero type, image reveals |
| `--ease` | `cubic-bezier(.22,1,.36,1)` | Default (existing) |
| `--ease-snap` | `cubic-bezier(.3,1.4,.5,1)` | Small overshoot on press / select |
| Stagger | 40 ms, capped at 8 items | Lists and grids (existing behaviour) |

## Signature moments (one per page, not more)

1. **Home: "the collapse".** 110 Burj Khalifa listing cards fly in scattered, then snap into 1 product → its variants. This is the product's idea told as motion. Runs once, and can be skipped.
2. **Display type:** words rise from a mask line by line, with a slight horizontal stretch (width axis 75 → 62). Hero and section openers only.
3. **Product open:** the card image morphs into the detail header (shared-element View Transition).
4. **Decision card:** when "Cheapest identical" changes after a live price check, the price ticks to the new value and the card lifts. This makes the live check visible.
5. **Proof numbers:** count up once when scrolled into view.

## Micro-interactions

Buttons press to scale .97. Rows highlight on hover with the existing `--tile-hover`. Chips slide their active fill (segmented control). Drawers slide from the right on desktop and from the bottom on mobile. Skeletons shimmer at most 1.2 s, and only for loads over 300 ms.

## Rules

- Motion explains a change in state or structure. No looping decoration.
- Never animate layout during a live demo interaction for longer than 420 ms.
- Animate only `transform` and `opacity` (plus `filter` for the existing blur-in, entrances only).
- `prefers-reduced-motion: reduce` → no movement; fades of 120 ms or less; the collapse becomes a static before/after.
- `?t=<sec>` screenshot freezing and `window.__shotReady` keep working.
