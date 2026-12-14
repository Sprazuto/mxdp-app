// Unit tests for the shared NavLink pending-hint — run with:
//   node --test src/components/nav-link.test.mjs
// Same .tsx load-hook pattern as submit-button.test.mjs; assertions run on
// renderToStaticMarkup output. useLinkStatus returns { pending: false }
// outside a live router transition, so SSR markup always shows the idle hint.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import '../../src/testing/register-hooks.mjs'
register('../testing/tsx-load-hooks.mjs', import.meta.url)

const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { NavLink } = await import('./nav-link.tsx')

test('NavLink renders a real anchor for its href', () => {
  const html = renderToStaticMarkup(
    h(NavLink, { href: '/pendaftaran/masuk' }, 'Masuk')
  )
  assert.match(html, /<a[^>]+href="\/pendaftaran\/masuk"/)
  assert.match(html, />Masuk/)
})

test('NavLink always renders the fixed-size hint inside the anchor', () => {
  const html = renderToStaticMarkup(h(NavLink, { href: '/admin' }, 'Ringkasan'))
  assert.match(html, /class="navlink-hint"/)
  assert.match(html, /aria-hidden="true"/)
})

test('idle NavLink carries no pending markers', () => {
  const html = renderToStaticMarkup(h(NavLink, { href: '/dasbor' }, 'Dasbor'))
  assert.doesNotMatch(html, /data-pending/)
  assert.doesNotMatch(html, /aria-busy/)
})

test('NavLink forwards className and aria props to the anchor', () => {
  const html = renderToStaticMarkup(
    h(NavLink, { href: '/', className: 'wordmark', 'aria-label': 'Beranda' }, 'MX')
  )
  assert.match(html, /class="wordmark"/)
  assert.match(html, /aria-label="Beranda"/)
})
