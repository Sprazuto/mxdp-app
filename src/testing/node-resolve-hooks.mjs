// ESM resolve hooks for `node --test` — registered via module.register() by
// src/testing/register-hooks.mjs before any test imports app source.
//
// Plain `node --test` type-strips .ts files but knows nothing about the
// tsconfig "@/…" alias or extensionless specifiers that Next's bundler
// resolution tolerates, and `next/server` has no exports entry under plain
// Node — `next/server.js` is the same module. These hooks bridge exactly
// those gaps so tests can import real route handlers and lib modules without
// a bundler. Runs in Node's hooks thread — keep it dependency-free.
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SRC_ROOT = path.join(REPO_ROOT, 'src')
const RESOLVED_EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.mjs']

/* next/server has no package.exports entry for plain Node; the published
   file is next/server.js — the exact same module Next apps import. */
const SPECIFIER_REWRITES = new Map([
  ['next/server', 'next/server.js'],
  ['next/link', 'next/link.js'],
  ['next/navigation', 'next/navigation.js'],
  ['next/headers', 'next/headers.js'],
  ['next/cache', 'next/cache.js'],
])

function filePathWithExtension(filePath) {
  if (existsSync(filePath) && statSync(filePath).isFile()) return filePath
  for (const ext of RESOLVED_EXTENSIONS) {
    if (existsSync(filePath + ext)) return filePath + ext
  }
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    for (const ext of RESOLVED_EXTENSIONS) {
      const indexPath = path.join(filePath, `index${ext}`)
      if (existsSync(indexPath)) return indexPath
    }
  }
  return null
}

export async function resolve(specifier, context, nextResolve) {
  let target = SPECIFIER_REWRITES.get(specifier) ?? specifier
  if (target.startsWith('@/')) {
    target = path.join(SRC_ROOT, target.slice(2))
  }
  if (target.startsWith('/')) {
    const filePath = filePathWithExtension(target)
    if (filePath) return { url: pathToFileURL(filePath).href, shortCircuit: true }
    // Fall through — a missing file should produce the normal resolution error.
    return nextResolve(pathToFileURL(target).href, context)
  }
  try {
    return await nextResolve(target, context)
  } catch (error) {
    // Extensionless relative/bare-path specifiers: retry with extensions.
    if (target.startsWith('./') || target.startsWith('../')) {
      const parent = context.parentURL ? fileURLToPath(context.parentURL) : REPO_ROOT
      const base = path.resolve(path.dirname(parent), target)
      const filePath = filePathWithExtension(base)
      if (filePath) return { url: pathToFileURL(filePath).href, shortCircuit: true }
    }
    throw error
  }
}
