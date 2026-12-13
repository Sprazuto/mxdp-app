// Registers src/testing/node-resolve-hooks.mjs for this test process.
// Import this module FIRST in any *.test.mjs that needs to reach app source
// through "@/" aliases or next/* specifiers, then `await import()` the app
// module — static imports are resolved before this file evaluates.
import { register } from 'node:module'

register('./node-resolve-hooks.mjs', import.meta.url)
