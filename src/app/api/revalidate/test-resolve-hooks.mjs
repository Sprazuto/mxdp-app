// ESM resolve hook for route.test.mjs — registered after the shared
// src/testing/node-resolve-hooks.mjs. It short-circuits `next/cache` (and the
// `next/cache.js` specifier the shared hook rewrites it to) to the recording
// stub next-cache.stub.mjs so the route's revalidateTag calls are observable
// under plain `node --test` without a Next work store. Keep it
// dependency-free: it runs in Node's hooks thread.
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'

const STUB_URL = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'next-cache.stub.mjs')
).href

export async function resolve(specifier, context, nextResolve) {
  if (
    specifier === 'next/cache' ||
    specifier === 'next/cache.js' ||
    specifier.endsWith('/next/cache.js')
  ) {
    return { url: STUB_URL, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
