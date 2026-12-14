// Unit tests for src/lib/parent/onboarding.ts + the password policy in
// access.ts — run with: node --test src/lib/parent/onboarding.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildOnboardingConfirmUrl,
  buildOnboardingDeliveryMessage,
  isOnboardingLinkType,
  isPlausibleTokenHash,
  signOnboardingGrant,
  signOnboardingStaging,
  verifyOnboardingGrant,
  verifyOnboardingStaging,
  ONBOARDING_GRANT_TTL_SECONDS,
  ONBOARDING_STAGING_TTL_SECONDS,
} from './onboarding.ts'
import { validateParentPassword } from './access.ts'

const SECRET = 'test-service-role-key-material'
const UID = 'aaaaaaaa-0000-0000-0000-0000000000aa'

// --- link-type allowlist -----------------------------------------------------

test('only invite and recovery are accepted link types', () => {
  assert.equal(isOnboardingLinkType('invite'), true)
  assert.equal(isOnboardingLinkType('recovery'), true)
  for (const bad of ['signup', 'magiclink', 'email', 'email_change', '', null, undefined, 'RECOVERY', ' invite']) {
    assert.equal(isOnboardingLinkType(bad), false, String(bad))
  }
})

// --- token_hash input gate ---------------------------------------------------

test('plausible token hashes pass the input gate', () => {
  assert.equal(isPlausibleTokenHash('abc123_-def.456~'), true)
  assert.equal(isPlausibleTokenHash('a'.repeat(512)), true)
})

test('garbage tokens are rejected before reaching GoTrue', () => {
  for (const bad of [
    undefined, null, '', 'short', 'has space here',
    'with/slash', 'with?query', 'with#frag', 'with%percent',
    'a'.repeat(513),
    '\0control',
  ]) {
    assert.equal(isPlausibleTokenHash(bad), false, String(bad))
  }
})

// --- onboarding grant --------------------------------------------------------

test('a fresh grant verifies for the same user', () => {
  const now = 1_760_000_000
  const grant = signOnboardingGrant(UID, now, SECRET)
  assert.equal(verifyOnboardingGrant(grant, UID, SECRET, now), true)
  assert.equal(verifyOnboardingGrant(grant, UID, SECRET, now + ONBOARDING_GRANT_TTL_SECONDS), true)
})

test('a grant never verifies for a different user', () => {
  const now = 1_760_000_000
  const grant = signOnboardingGrant(UID, now, SECRET)
  assert.equal(verifyOnboardingGrant(grant, 'bbbbbbbb-0000-0000-0000-0000000000bb', SECRET, now), false)
})

test('tampered, truncated and foreign grants are rejected', () => {
  const now = 1_760_000_000
  const grant = signOnboardingGrant(UID, now, SECRET)
  const [, uid, iat, sig] = grant.split('.')
  for (const bad of [
    undefined, null, '', 'v1', grant.slice(0, -1),
    `v1.${uid}.${iat}.${sig.slice(0, -1)}x`,          // flipped signature char
    `v2.${uid}.${iat}.${sig}`,                        // wrong version
    `v1.${uid}.${iat}`,                               // missing signature
    `v1.${uid}.${iat}.${sig}.extra`,                  // extra field
    `v1.${uid}.notanumber.${sig}`,                    // non-numeric iat
    signOnboardingGrant(UID, now, 'different-secret'),// signed elsewhere
  ]) {
    assert.equal(verifyOnboardingGrant(bad, UID, SECRET, now), false, String(bad))
  }
})

test('expired and future-dated grants are rejected', () => {
  const now = 1_760_000_000
  const old = signOnboardingGrant(UID, now - ONBOARDING_GRANT_TTL_SECONDS - 1, SECRET)
  assert.equal(verifyOnboardingGrant(old, UID, SECRET, now), false)
  const future = signOnboardingGrant(UID, now + 300, SECRET)
  assert.equal(verifyOnboardingGrant(future, UID, SECRET, now), false)
})

// --- password policy ---------------------------------------------------------

test('password policy rejects short, long and weak secrets', () => {
  assert.match(validateParentPassword('short1') ?? '', /minimal 10 karakter/)
  assert.match(validateParentPassword('a'.repeat(129)) ?? '', /maksimal 128 karakter/)
  assert.match(validateParentPassword('abcdefghijkl') ?? '', /huruf dan angka/)
  assert.match(validateParentPassword('123456789012') ?? '', /huruf dan angka/)
  assert.equal(validateParentPassword('sandiKu2026'), null)
  assert.equal(validateParentPassword('a'.repeat(127) + '1'), null)
})

// --- staged-redemption cookie -------------------------------------------------

const NOW = 1_760_000_000

test('staging signs and verifies token, type and next', () => {
  const wire = signOnboardingStaging('invite', 'tok-123_ABC.xyz', '/dasbor/sandi', NOW, SECRET)
  // Both the raw and the percent-encoded (Set-Cookie-serialized) forms verify.
  for (const raw of [wire, encodeURIComponent(wire)]) {
    const staged = verifyOnboardingStaging(raw, SECRET, NOW)
    assert.equal(staged?.type, 'invite')
    assert.equal(staged?.tokenHash, 'tok-123_ABC.xyz')
    assert.equal(staged?.next, '/dasbor/sandi')
  }
})

test('staging rejects malformed, tampered and hostile values', () => {
  const good = signOnboardingStaging('invite', 'tok-12345', '/dasbor', NOW, SECRET)
  const [, iat, type, token, next, sig] = good.split('|')
  for (const bad of [
    undefined, null, '', 'v1', good.slice(0, -1),
    `v1|${iat}|${type}|${token}|${next}`,                          // missing signature
    `v1|${iat}|${type}|${token}|${next}|${sig.slice(0, -1)}x`,     // flipped sig char
    `v1|${iat}|${type}|other-token-1|${next}|${sig}`,              // swapped token
    `v1|${iat}|recovery|${token}|${next}|${sig}`,                  // swapped type
    `v1|${iat}|${type}|${token}|%2Fevil|${sig}`,                   // swapped next
    signOnboardingStaging('invite', 'tok-12345', '/dasbor', NOW, 'different-secret'),
    signOnboardingStaging('invite', 'tok-12345', '/dasbor', NOW - ONBOARDING_STAGING_TTL_SECONDS - 1, SECRET), // expired
    signOnboardingStaging('invite', 'tok-12345', '/dasbor', NOW + 300, SECRET), // future-dated
  ]) {
    assert.equal(verifyOnboardingStaging(bad, SECRET, NOW), null, String(bad))
  }
})

test('staging never verifies without the secret', () => {
  const wire = signOnboardingStaging('invite', 'tok-12345', '/dasbor', NOW, SECRET)
  assert.equal(verifyOnboardingStaging(wire, '', NOW), null)
  assert.equal(verifyOnboardingStaging(wire, 'wrong', NOW), null)
})

// --- confirm URL + delivery message -------------------------------------------

test('confirm URL carries the token on our own origin only', () => {
  const url = buildOnboardingConfirmUrl('https://sekolah.example.id/', {
    tokenHash: 'tok-123_ABC.xyz',
    type: 'invite',
  })
  const parsed = new URL(url)
  assert.equal(parsed.origin, 'https://sekolah.example.id')
  assert.equal(parsed.pathname, '/pendaftaran/atur-sandi')
  assert.equal(parsed.searchParams.get('token_hash'), 'tok-123_ABC.xyz')
  assert.equal(parsed.searchParams.get('type'), 'invite')
})

test('delivery message embeds the link and a do-not-forward warning', () => {
  const msg = buildOnboardingDeliveryMessage('Sekolah Ceria', 'https://x.id/pendaftaran/atur-sandi?token_hash=t&type=recovery', 'recovery')
  assert.match(msg, /Sekolah Ceria/)
  assert.match(msg, /jangan diteruskan/i)
  assert.match(msg, /mengatur ulang kata sandi/)
  assert.ok(msg.includes('https://x.id/pendaftaran/atur-sandi?token_hash=t&type=recovery'))
})
