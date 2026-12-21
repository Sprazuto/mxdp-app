/* Row/view shapes for migration 19 (registration_claim_codes). Codes are
   minted by staff leaders via RPC, redeemed once by a parent, and never
   readable through the table itself (zero public-role grants). */

/* The currently-active (unused, unexpired, unrevoked) code for one
   registration — the shape the admin/staff panel displays. */
export interface ActiveClaimCode {
  code: string
  expiresAt: string
}

/* A code ready to hand to the parent: the raw code plus the prebuilt
   WhatsApp handoff (message + wa.me deep link, null when the registration
   carries no parent phone). */
export interface ClaimCodeGrantView extends ActiveClaimCode {
  message: string
  waHref: string | null
}

/* Result of the parent's "Tautkan anak dengan kode" submit. childName is
   only populated on success so the UI can name what was linked. */
export interface ParentClaimState {
  ok: boolean
  error: string | null
  childName: string | null
}
