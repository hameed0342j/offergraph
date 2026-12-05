// One interface for every sightseeing supplier. The catalog (what exists, what is included) is built
// offline from `details`; only `prices` runs at request time, behind the call budget. Adding a supplier
// means one adapter file: the matching engine works on the normalised SupplierOffer and never sees a
// supplier's schema.
export interface LivePrice {
  optionCode: string
  price: number | null
  currency: string
  basis: 'person' | 'group'
  groupSize: number | null
}

export interface SupplierAdapter {
  id: 'viator' | 'tbo' | 'hotelbeds'
  name: string
  /** credentials present; an unconfigured adapter is skipped, never faked */
  configured(): boolean
  /** current per-option adult prices for one listing on a date: exactly one supplier call */
  prices(listingCode: string, on: string): Promise<LivePrice[]>
}

export class BudgetExhausted extends Error {}
export class SupplierError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfter: number | null = null,
  ) {
    super(message)
  }
}
