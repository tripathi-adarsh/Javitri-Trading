/**
 * NEW YEAR OFFER CONFIGURATION
 * ─────────────────────────────
 * To activate/deactivate the offer:
 *   - Set OFFER_ACTIVE = true  → show New Year 2027 offer
 *   - Set OFFER_ACTIVE = false → hide offer, show original PlanEnquiryModal popup
 *
 * The offer also auto-hides after OFFER_END_IST regardless of this flag.
 */

// ── Admin Toggle ──────────────────────────────────────────────
export const OFFER_ACTIVE = true

// ── Offer Window (IST) ────────────────────────────────────────
// 31 Dec 2026, 5:00 PM IST  →  UTC = 31 Dec 2026, 11:30 AM
export const OFFER_START_UTC = new Date('2026-12-31T11:30:00.000Z')

// 1 Jan 2027, 5:00 PM IST   →  UTC = 1 Jan 2027, 11:30 AM
export const OFFER_END_UTC   = new Date('2027-01-01T11:30:00.000Z')

// ── Offer Details ─────────────────────────────────────────────
export const OFFER = {
  title:    'New Year 2027 Special Offer',
  discount: '10% OFF',
  subtitle: 'on All Investment Plans',
  duration: '31 Dec 2026, 5 PM – 1 Jan 2027, 5 PM (IST)',
  code:     'NEWYEAR2027',
  note:     'Limited time offer. Contact us to avail discount on plan registration.',
}

/**
 * Returns true if the offer should be shown RIGHT NOW.
 * Checks both admin toggle AND current time window.
 */
export function isOfferLive() {
  if (!OFFER_ACTIVE) return false
  const now = new Date()
  return now >= OFFER_START_UTC && now <= OFFER_END_UTC
}
