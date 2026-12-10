// The demo script. `text` is the on-screen caption (<em> marks the key phrase), `say` is what the voice reads
// (numbers spelled the way they should be spoken). Every number is the one the app shows.
// `act` drives the real site; it runs while the line is being read.

export const CHAPTERS = ['The problem', 'One product', 'Dubai catalog', 'A real request', 'Ranked offers', 'Compare', 'Hotels', 'Proof', 'Rollout']

export const STEPS = [
  {
    card: `<h1>How <i>OfferGraph</i><br>works</h1><p class="it">every seller, one product, honest prices.</p><p class="mono">VoyageHack 4.0 · TBO multi-supplier sightseeing · Team Zenithly</p>`,
    text: 'OfferGraph takes the same tour from many suppliers and turns it into <em>one honest comparison</em>.',
    say: "This is OfferGraph, built for T B O's multi-supplier challenge. It takes the same tour from many suppliers, and turns it into one honest comparison. Here is how it works.",
  },
  {
    ch: 0,
    text: 'TBO receives the same experience from dozens of suppliers. Our Dubai catalog is real Viator data: <em>3,333 listings from 846 sellers</em>.',
    say: 'T B O receives the same experience from dozens of suppliers, each with its own name, price and inclusions. Our Dubai catalog is real Viator data: three thousand three hundred and thirty three listings, from eight hundred and forty six sellers.',
    act: async (h) => { await h.hideCard(); await h.wait(1500); await h.point('.sp-chips') },
  },
  {
    ch: 0,
    text: 'Take the Burj Khalifa: <em>110 listings describe one product</em>. As sellers list them, you cannot tell which prices are comparable.',
    say: 'Take the Burj Khalifa. A hundred and ten listings describe one product. As sellers list them, you cannot tell which prices are actually comparable.',
    act: async (h) => { await h.scroll('.sp-tracks'); await h.wait(900); await h.point('.sp-tracks') },
  },
  {
    ch: 1,
    text: 'OfferGraph groups every listing into one product, then splits it into variants by <em>what is really included</em>: levels, time slot, transfer.',
    say: 'OfferGraph groups every listing into one product, then splits it into variants by what is really included: the levels, the time slot, the transfer. Only identical offers compete on price.',
    act: async (h) => { await h.clickText('.sp-chips button', 'Grouped'); await h.wait(900); await h.point('.sp-disc') },
  },
  {
    ch: 1,
    text: 'For Levels 124–125 without transfer, <em>12 sellers</em> offer the identical ticket: cheapest <em>$58.49</em>, dearest $165.',
    say: 'For levels one twenty four to one twenty five, without transfer, twelve sellers offer the identical ticket. The cheapest is fifty eight dollars forty nine. The dearest is a hundred and sixty five.',
    act: async (h) => { await h.point('.sp-player') },
  },
  {
    ch: 2,
    text: 'Open the product: every variant lists its sellers side by side, <em>cheapest first</em>, with each seller\'s terms.',
    say: "Open the product, and every variant lists its sellers side by side, cheapest first, with each seller's cancellation terms.",
    act: async (h) => { await h.click('.sp-player-go'); await h.wait(2600); await h.point('.ss-variants') },
  },
  {
    ch: 2,
    text: 'Every merge is explainable: the <em>Why</em> drawer shows the evidence that these listings are the same product.',
    say: 'Every merge is explainable. The why drawer shows the evidence that these listings really are the same product, so nothing is a black box.',
    act: async (h) => { await h.click('.ss-why-btn'); await h.wait(4200); await h.key('Escape') },
  },
  {
    ch: 3,
    text: 'Now an agent\'s request: <em>a family of four, a relaxed day out in Singapore</em>, with transport and free cancellation.',
    say: "Now an agent's request. A family of four wants a relaxed day out in Singapore, with transport and free cancellation. OfferGraph reads it into must-haves and preferences.",
    act: async (h) => { await h.clickText('.og-nav-btn', 'Demo'); await h.wait(500); await h.clickText('.og-menu-item', 'Offer flow'); await h.wait(3200); await h.point('.st-req') },
  },
  {
    ch: 3,
    // the Singapore demo prices and check times move, so the final count is read from the page, never typed
    text: '<em>217 candidate offers</em> are narrowed step by step: family suitable, transport, free cancellation, then low walking. <em><span data-live="fit"></span> fit everything</em>.',
    say: 'Two hundred and seventeen candidate offers are narrowed, step by step. Family suitable, transport included, free cancellation, then low walking, until only the offers that fit everything remain.',
    live: { fit: '.st-tracks li.on b' },
    act: async (h) => { await h.point('.st-tracks') },
  },
  {
    ch: 3,
    text: 'On the map, every area shows how many offers fit. <em>Select an area</em> to see its attractions, best fit and prices.',
    say: 'On the map, every area shows how many offers fit. Select an area, to see its attractions, its best fit, and its prices.',
    act: async (h) => { await h.clickText('.map-pill', 'Mandai'); await h.wait(2200); await h.point('.st-now'); await h.wait(1200); await h.clickText('.map-pill', 'Marina Bay') },
  },
  {
    ch: 4,
    text: 'The ranked list puts the <em>best fit first</em>. Open an offer to see why: supplier facts, inferences, and anything not yet verified.',
    say: 'The ranked list puts the best fit first. Open an offer to see why it ranks there: supplier facts, inferences, and anything not yet verified, next to the same variant from every supplier.',
    act: async (h) => { await h.click('.st-q .tbl-row'); await h.wait(1800); await h.point('.detail') },
  },
  {
    ch: 4,
    text: 'Before booking, <em>Recheck</em> asks the supplier for the live price and availability. The ranking updates if anything changed.',
    say: 'Before booking, recheck asks the supplier for the live price and availability, and the ranking updates if anything changed.',
    act: async (h) => { await h.click('.detail .req-go'); await h.wait(2600); await h.point('.dt-status') },
  },
  {
    ch: 4,
    text: 'Switch between <em>best match, best value and most flexible</em>: the order changes instantly.',
    say: 'Switch between best match, best value, and most flexible, and the order changes instantly.',
    act: async (h) => { await h.click('.detail button[aria-label="Close"]'); await h.wait(600); await h.clickText('.toolbar .pill-btn', 'Best value'); await h.wait(1600); await h.point('.st-q'); await h.wait(1000); await h.clickText('.toolbar .pill-btn', 'Best match') },
  },
  {
    ch: 5,
    text: 'The comparison lines up every variant of an attraction, attribute by attribute. Variants merge <em>only when every inclusion matches</em>.',
    say: 'The comparison view lines up every variant of an attraction, attribute by attribute. Variants are merged only when every inclusion matches.',
    act: async (h) => { await h.clickText('.og-nav-btn', 'Demo'); await h.wait(500); await h.clickText('.og-menu-item', 'Compare variants'); await h.wait(3000); await h.point('.mx, .cmp table, .cmp') },
  },
  {
    ch: 6,
    text: 'Hotels work the same way: <em>4 supplier listings become one property</em>, with the best photo and every room matched across suppliers.',
    say: 'Hotels work the same way. Four supplier listings of Pan Pacific Orchard become one property, with the best photo, and every room matched across suppliers.',
    act: async (h) => { await h.clickText('.og-nav-btn', 'Demo'); await h.wait(500); await h.clickText('.og-menu-item', 'Hotels'); await h.wait(3000); await h.click('.st-rm-row'); await h.wait(1500); await h.point('.st-rooms') },
  },
  {
    ch: 6,
    text: 'When the evidence cannot decide, <em>a person does</em>. Each review decision is logged as a training label.',
    say: 'When the evidence cannot decide, a person does. The review queue shows both listings side by side, and each decision becomes a training label.',
    act: async (h) => { await h.point('.st-rv'); await h.wait(2200); await h.click('.st-yes') },
  },
  {
    ch: 7,
    text: 'Everything is measured: <em>1M records matched in 37.7 s</em>, $0.033 of LLM cost per 1,000 records, a <em>148 ms</em> search.',
    say: 'Everything is measured. One million records matched in thirty seven point seven seconds, on one laptop thread. About three cents of L L M cost per thousand records. And a hundred and forty eight millisecond search.',
    act: async (h) => { await h.clickText('.og-nav-btn', 'Proof'); await h.wait(2600); await h.scroll('.rb-chart'); await h.wait(900); await h.point('.rb-chart') },
  },
  {
    ch: 8,
    text: 'It ships with zero downtime: <em>shadow mode in Singapore</em> first, then the Gulf, then an agent-ready offer API.',
    say: 'And it ships with zero downtime. Shadow mode beside T B O search in Singapore first, then the default view in the Gulf, then an agent-ready offer API.',
    act: async (h) => { await h.clickText('.og-nav-btn', 'Demo'); await h.wait(500); await h.clickText('.og-menu-item', 'Rollout network'); await h.wait(4200); await h.point('.st-plan'); await h.wait(1800); await h.clickText('.st-q .tbl-row', 'Dubai') },
  },
  {
    card: `<h1>Every seller.<br>One product.<br><i>Honest prices.</i></h1><p class="mono">OfferGraph · VoyageHack 4.0 · TBO · Team Zenithly</p>`,
    text: '<em>OfferGraph</em>: every seller, one product, honest prices.',
    say: 'OfferGraph. Every seller. One product. Honest prices.',
  },
]
