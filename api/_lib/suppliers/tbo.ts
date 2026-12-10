// TBO sightseeing: placeholder until staging credentials arrive. It reports itself unconfigured, so the
// endpoint skips it; nothing is faked. To switch it on: set TBO_SIGHTSEEING_URL, TBO_USERNAME and
// TBO_PASSWORD, map TBO's sightseeing search response to LivePrice here, and map its product details
// to SupplierOffer in an ingest script (same shape as src/engine/match/adapters/viator.ts). The matching
// engine, catalog, budget and UI need no change.
import type { SupplierAdapter } from './types.js'

export const tbo: SupplierAdapter = {
  id: 'tbo',
  name: 'TBO',
  configured: () => !!(process.env.TBO_SIGHTSEEING_URL && process.env.TBO_USERNAME && process.env.TBO_PASSWORD),
  async prices() {
    throw new Error('TBO sightseeing adapter is not implemented yet (waiting for staging access)')
  },
}
