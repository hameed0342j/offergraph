# 3. User journey

## Today (observed)

1. Open the link → Singapore **Offers** map (synthetic). Small title "Family day out", a lot of panels, no statement of what OfferGraph is.
2. The visitor has to guess that "Dubai" in the nav is the main feature.
3. Dubai → an attraction chip → product cards → product detail → offer table. **This is the strongest flow, and it is three clicks deep.**
4. Proof lives on Benchmark, with no link from the Dubai page to "how do we know this is right?"
5. Live India and chat are separate from Dubai: a different search, a different card style.

## Proposed: the jury / first-time visitor (primary, the 5-minute demo)

| Step | Question in the visitor's head | Screen | What it must show |
|---|---|---|---|
| 1 | What is this? | **Home**, hero | One sentence of problem + one of answer, big. Live counts from the catalog: 3,333 listings → 2,585 products |
| 2 | Show me the problem | Home, "The mess" section | One real attraction (Burj Khalifa, 110 listings) shown the way suppliers list it, then collapsing into products → variants |
| 3 | Show me it working | **Dubai catalog** → Burj Khalifa | Product → variant → offers, "Cheapest identical", the price spread |
| 4 | Why should I trust the grouping? | Product detail, "Why one product?" | The decisions, then a link "See how we measure this" |
| 5 | Does it scale, and what does it cost? | **Proof** (Benchmark) | 1M records in 37.7 s, $0.03 / 1,000 records, 148 ms p95, human labels |
| 6 | Is it real beyond Dubai? | **Live India** | Real Viator results with checks, Ask an agent |
| 7 | Come back | Any page | Persistent nav; deep links keep working |

## Proposed: travel agent (product user)

Search or pick a destination → attraction → product → pick a variant (by inclusions) → compare offers → check live price → View on Viator / ask about it. Must-haves typed in the request filter variants, and "not stated" never counts as a match.

## Proposed: labeller (tool, mobile first)

`/?label` → name + team code → slot → 90-second demo → pairs. Not part of the public nav; reachable from a small "Team tools" link in the footer. The redesign only restyles this flow; its logic stays the same.

## Proposed: agent desk

`/?agent`, `/?inbox` stay as they are (Nexconn Chat UI). Out of scope apart from colour tokens.

## Principles

- The hero feature is never more than one click from anywhere.
- Every claim has a "how we know" link to Proof.
- Real data and synthetic demo are never mixed on one screen without a label.
