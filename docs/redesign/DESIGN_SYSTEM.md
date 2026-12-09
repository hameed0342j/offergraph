# 6. Design system (proposal)

**Direction: experimental poster type + disciplined editorial grid + one immersive glass stage.**
Reference 01 supplies the moments, reference 02 the structure, reference 03 the depth. The brand keeps what it already owns: black and acid lime.

## How the three references map onto OfferGraph

| Reference | Used for | Not used for |
|---|---|---|
| **01 Acid / experimental** | Home hero word-mark, section openers ("ONE PRODUCT."), Proof headline numbers, grain over hero imagery, hand-drawn style circle/underline marks to highlight one number | Body text, tables, buttons, form fields |
| **02 Editorial grid** | Every page layout: 12-column grid, oversized page titles, a **vertical right rail** carrying context (e.g. `DUBAI · DEST 828 · 3,333 LISTINGS · BUILT 05 DEC`), numbered sections `01 / 02 / 03`, hairline rules, 2-column justified explanatory text | Data tables (these stay left-aligned) |
| **03 Immersive glass** | One "stage" per hero screen: a full-bleed atmospheric image (Dubai skyline at dusk / existing night satellite map), a large central frosted container, and a floating foreground **decision card** (best identical offer) | Every panel. Lists, tables and filters sit on solid surfaces |

## Typography

| Role | Font | Use |
|---|---|---|
| Display | **Archivo Variable**, width axis 62–125, weight 800–900 (SIL OFL, `@fontsource-variable/archivo` 5.3.1, which ships `wdth.css`) | Condensed (wdth 62–75) uppercase for hero and section words; expanded (wdth 112–125) for big numbers |
| Text / UI | **Inter Variable** (already installed) | Everything functional |
| Data / meta | **JetBrains Mono** (or Geist Mono) | Script tags, ids, rail labels, timestamps |

Scale (desktop, rem = 16 px): display 9 / 6 / 4.5 rem · H1 3 rem · H2 2 rem · H3 1.375 rem · body 1 rem (16 px, up from 12–13) · small 0.875 · micro 0.75 (mono, uppercase, 0.08em tracking). Display line-height 0.86, tracking −0.02em. Body line-height 1.5.

## Colour

| Token | Value | Role |
|---|---|---|
| `--ink` | `#0B0C0A` | Base background (slightly lifted from `#040504`) |
| `--ink-2` | `#141612` | Solid surfaces |
| `--ink-3` | `#1E211B` | Raised / hover |
| `--paper` | `#EEEBE4` | Warm light surface for the decision card and editorial blocks (ref 03) |
| `--paper-ink` | `#1A1916` | Text on paper |
| `--lime` | `#DEFF47` | **Brand / "identical, best"**. Reserved: primary CTA, best-offer, active state |
| `--coral` | `#FF5A36` | Second fluorescent (ref 01). **Price spread / "differs"** emphasis, hero graphics |
| `--text` / `-2` / `-3` | `#F3F4F1` / `#B4B7B0` / `#8A8D86` | `-3` raised to pass AA on `--ink` (`--text-4` is retired) |
| `--line` | `rgba(255,255,255,.10)` | Hairlines and rules |
| Semantic | pass `#C6F432`, fail `#FF6B5B`, not stated `#8A8D86`, warn `#F5C451` | Checks |

Rules: lime appears at most once per component. Coral never means "error" in hero graphics. No purple or blue glows, and no gradients apart from the hero image grade.

## Grid and spacing

- 12 columns, max width 1440, gutter 24, margins 32 (desktop) / 20 (mobile). Right rail = 1 column on ≥1280.
- Spacing scale (px): 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 · 128.
- The page scrolls normally (no more `overflow: hidden` body). The map stays full-bleed only on map pages.
- Breakpoints: 480 · 768 · 1024 · 1280 · 1600. Replace the global fluid root font size with per-breakpoint type tokens.

## Surfaces and radius

- Radius: 4 (chips and status tags), 10 (inputs, buttons), 20 (cards), 32 (glass stage). Buttons ≠ chips ≠ tags.
- Glass (only the stage and the floating nav): `background: rgba(20,22,18,.55)`, `backdrop-filter: blur(24px) saturate(1.2)`, 1 px `rgba(255,255,255,.12)` border, inner top highlight. Text on glass ≥ AA.
- Shadows: one soft elevation `0 24px 60px -20px rgba(0,0,0,.6)`.

## Components

Buttons (primary lime, secondary outline, ghost, icon), segmented control, filter chip, status tag (pass/fail/not stated), input + search, select/dropdown, sheet/drawer, modal, toast, product card, **decision card** (best identical offer), offer row, variant row, stat block (number + caption + script tag), rail label, section header (`01 — TITLE`), nav bar, bottom bar, skeleton loaders, empty and error states.

Implemented as CSS custom properties in `src/styles/tokens.css` plus shared component classes in `src/ui/`. No UI framework is added.

## Imagery

- The product images come from suppliers and contain their own text. Show them in a fixed **mask** (rounded top + grain overlay + bottom fade) and never place our type over them.
- Hero atmosphere: an openly licensed Dubai skyline photo (credited like the existing photos), or the existing Sentinel-2 imagery. To be chosen at Stage 4.
