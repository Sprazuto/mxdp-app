// Unit tests for src/lib/messaging/core.ts — run with:
//   node --test src/lib/messaging/core.test.mjs
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  decodeRecipient,
  encodeRecipient,
  isOwnMessage,
  MESSAGE_BODY_MAX,
  MESSAGE_SUBJECT_MAX,
  messagePreview,
  unreadBadgeLabel,
  unreadTotal,
  validateMessageBody,
  validateThreadSubject,
} from './core.ts'

test('validateThreadSubject mirrors the migration-22 CHECK', () => {
  assert.notEqual(validateThreadSubject(''), null)
  assert.equal(validateThreadSubject('Perkembangan anak'), null)
  assert.equal(validateThreadSubject('x'.repeat(MESSAGE_SUBJECT_MAX)), null)
  assert.notEqual(validateThreadSubject('x'.repeat(MESSAGE_SUBJECT_MAX + 1)), null)
})

test('validateMessageBody mirrors the migration-22 CHECK', () => {
  assert.notEqual(validateMessageBody(''), null)
  assert.equal(validateMessageBody('Assalamu’alaikum, Bu Guru.'), null)
  assert.equal(validateMessageBody('x'.repeat(MESSAGE_BODY_MAX)), null)
  assert.notEqual(validateMessageBody('x'.repeat(MESSAGE_BODY_MAX + 1)), null)
})

test('messagePreview flattens whitespace and ellipsizes', () => {
  assert.equal(messagePreview('halo\n\n  dunia  '), 'halo dunia')
  assert.equal(messagePreview('pendek'), 'pendek')
  const long = 'a'.repeat(200)
  const out = messagePreview(long, 90)
  assert.ok(out.length <= 90)
  assert.ok(out.endsWith('…'))
})

test('unreadTotal sums per-thread counts', () => {
  assert.equal(unreadTotal([]), 0)
  assert.equal(unreadTotal([{ unread_count: 2 }, { unread_count: 5 }]), 7)
})

test('unreadBadgeLabel hides zero and caps at 99+', () => {
  assert.equal(unreadBadgeLabel(0), '')
  assert.equal(unreadBadgeLabel(3), '3')
  assert.equal(unreadBadgeLabel(99), '99')
  assert.equal(unreadBadgeLabel(120), '99+')
})

test('recipient codec round-trips and rejects bad input', () => {
  const reg = '8ef7e7fa-e64f-4891-b28f-2bcc63f75d33'
  const staf = '458f7246-8676-4dab-afd6-bb61c9dd6a98'
  assert.deepEqual(decodeRecipient(encodeRecipient(reg, staf)), {
    registrationId: reg,
    staffId: staf,
  })
  // school inbox = empty staff id
  assert.deepEqual(decodeRecipient(encodeRecipient(reg, null)), {
    registrationId: reg,
    staffId: null,
  })
  assert.equal(decodeRecipient(''), null)
  assert.equal(decodeRecipient('no-colon'), null)
  assert.equal(decodeRecipient(':abc'), null)
  assert.equal(decodeRecipient('not-a-uuid:'), null)
  assert.equal(decodeRecipient(`${reg}:not-a-uuid`), null)
})

test('isOwnMessage aligns bubbles to the viewer side', () => {
  assert.equal(isOwnMessage('PARENT', 'PARENT'), true)
  assert.equal(isOwnMessage('STAFF', 'PARENT'), false)
  assert.equal(isOwnMessage('STAFF', 'STAFF'), true)
  assert.equal(isOwnMessage('PARENT', 'STAFF'), false)
})
