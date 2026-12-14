// Unit tests for the shared SubmitButton busy-state — run with:
//   node --test src/components/submit-button.test.mjs
// The component is .tsx, which node's type stripping cannot parse, so this
// test registers src/testing/tsx-load-hooks.mjs (TypeScript transpile hook)
// alongside the usual alias/next-specifier resolve hooks before importing
// app source. Assertions run on renderToStaticMarkup output — the same
// markup the server ships before hydration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import '../../src/testing/register-hooks.mjs'
register('../testing/tsx-load-hooks.mjs', import.meta.url)

const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { SubmitButton } = await import('./submit-button.tsx')

test('idle submit button: type=submit, enabled, renders children, not busy', () => {
  const html = renderToStaticMarkup(
    h(SubmitButton, { className: 'mx-btn mx-btn--primary' }, 'Simpan')
  )
  assert.match(html, /type="submit"/)
  assert.doesNotMatch(html, /disabled/)
  assert.doesNotMatch(html, /aria-busy/)
  assert.doesNotMatch(html, /class="[^"]*spin/)
  assert.match(html, />Simpan</)
})

test('pending: disabled + aria-busy + spinner + label swap', () => {
  const html = renderToStaticMarkup(
    h(
      SubmitButton,
      {
        pending: true,
        pendingLabel: 'Menyimpan…',
        className: 'mx-btn mx-btn--primary',
      },
      'Simpan'
    )
  )
  assert.match(html, /disabled/)
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /class="[^"]*spin/)
  assert.match(html, /Menyimpan…/)
  assert.doesNotMatch(html, /Simpan</)
})

test('pending without pendingLabel keeps the idle content and still spins', () => {
  const html = renderToStaticMarkup(
    h(SubmitButton, { pending: true }, 'Hapus')
  )
  assert.match(html, /disabled/)
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /class="[^"]*spin/)
  assert.match(html, />Hapus</)
})

test('explicit disabled stays disabled while idle', () => {
  const html = renderToStaticMarkup(
    h(SubmitButton, { disabled: true }, 'Kirim')
  )
  assert.match(html, /disabled/)
  assert.doesNotMatch(html, /aria-busy/)
})

test('type can be overridden for transition-driven (non-submit) callers', () => {
  const html = renderToStaticMarkup(
    h(SubmitButton, { type: 'button', onClick: () => {} }, 'Unduh')
  )
  assert.match(html, /type="button"/)
  assert.doesNotMatch(html, /disabled/)
})

test('inside a <form> it still renders enabled while nothing is in flight', () => {
  const html = renderToStaticMarkup(
    h('form', null, h(SubmitButton, null, 'Masuk'))
  )
  assert.match(html, /type="submit"/)
  assert.doesNotMatch(html, /disabled/)
})
