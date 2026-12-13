// Unit tests for src/lib/theme.ts — run with: node --test src/lib/theme.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_THEME, isHexColor, resolveTheme, themeToCssVars } from './theme.ts'

test('DEFAULT_THEME matches the --mx-* anchors in globals.css', () => {
  assert.deepEqual(DEFAULT_THEME, {
    pink: '#ff9fc8',
    peach: '#ffd18f',
    mint: '#91e8b8',
    sky: '#8ccdfa',
    lav: '#c0a7f5',
  })
})

test('isHexColor accepts #rgb and #rrggbb only', () => {
  assert.equal(isHexColor('#ff9fc8'), true)
  assert.equal(isHexColor('#FFF'), true)
  assert.equal(isHexColor('  #91e8b8 '), true)
  assert.equal(isHexColor('ff9fc8'), false)
  assert.equal(isHexColor('#ff9fc'), false)
  assert.equal(isHexColor('#gg0000'), false)
  assert.equal(isHexColor('rgb(1,2,3)'), false)
  assert.equal(isHexColor(null), false)
  assert.equal(isHexColor(undefined), false)
})

test('resolveTheme returns the defaults for missing input', () => {
  assert.deepEqual(resolveTheme(null), DEFAULT_THEME)
  assert.deepEqual(resolveTheme(undefined), DEFAULT_THEME)
  assert.deepEqual(resolveTheme({}), DEFAULT_THEME)
})

test('resolveTheme merges valid CMS hexes and ignores invalid ones', () => {
  const theme = resolveTheme({
    pink: ' #123456 ',
    peach: 'not-a-color',
    mint: '#abc',
    sky: '',
    lav: null,
  })
  assert.equal(theme.pink, '#123456')
  assert.equal(theme.peach, DEFAULT_THEME.peach)
  assert.equal(theme.mint, '#abc')
  assert.equal(theme.sky, DEFAULT_THEME.sky)
  assert.equal(theme.lav, DEFAULT_THEME.lav)
})

test('themeToCssVars maps each color to its --mx-* custom property', () => {
  assert.deepEqual(themeToCssVars(DEFAULT_THEME), {
    '--mx-pink': '#ff9fc8',
    '--mx-peach': '#ffd18f',
    '--mx-mint': '#91e8b8',
    '--mx-sky': '#8ccdfa',
    '--mx-lav': '#c0a7f5',
  })
})
