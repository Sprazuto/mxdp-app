// Unit tests for the nav-progress pending store — run with:
//   node --test src/components/nav-progress.test.mjs
// The store is the single pending signal shared by link clicks, the history
// patch, popstate, and SubmitButton; phases must transition predictably and
// always drain back to idle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import '../../src/testing/register-hooks.mjs'
register('../testing/tsx-load-hooks.mjs', import.meta.url)

const { startNavPending, stopNavPending, getNavPendingPhase } = await import(
  './nav-progress.tsx'
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('start marks pending, stop drains through done to idle', async () => {
  startNavPending()
  assert.equal(getNavPendingPhase(), 'pending')
  stopNavPending()
  assert.equal(getNavPendingPhase(), 'done')
  await sleep(700)
  assert.equal(getNavPendingPhase(), 'idle')
})

test('restarting during the done phase goes straight back to pending', async () => {
  startNavPending()
  stopNavPending()
  assert.equal(getNavPendingPhase(), 'done')
  startNavPending()
  assert.equal(getNavPendingPhase(), 'pending')
  stopNavPending()
  await sleep(700)
  assert.equal(getNavPendingPhase(), 'idle')
})

test('stop while idle is a no-op', () => {
  assert.equal(getNavPendingPhase(), 'idle')
  stopNavPending()
  assert.equal(getNavPendingPhase(), 'idle')
})
