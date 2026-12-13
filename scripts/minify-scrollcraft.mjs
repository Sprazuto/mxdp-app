import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { minify } = require('next/dist/compiled/terser')

const src = new URL('../vendor/scrollcraft/scrollcraft.js', import.meta.url)
const out = new URL('../public/scrollcraft/scrollcraft.js', import.meta.url)

const code = await readFile(src, 'utf8')
const result = await minify(code, {
  compress: { passes: 2 },
  mangle: true,
  format: { comments: false, preamble: '/* scrollcraft (minified from vendor/scrollcraft/scrollcraft.js) */' },
})
await writeFile(out, `${result.code}\n`)
console.log(`scrollcraft.js ${code.length} -> ${result.code.length} bytes`)
