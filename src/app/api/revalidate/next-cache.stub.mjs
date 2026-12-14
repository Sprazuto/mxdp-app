// Test double for next/cache — the real revalidate* functions throw
// "static generation store missing" outside a Next request context, so
// route.test.mjs resolves `next/cache`/`next/cache.js` here instead (see
// test-resolve-hooks.mjs) and asserts on the recorded calls.
export const calls = []

export function revalidateTag(tag, profile) {
  calls.push({ fn: 'revalidateTag', tag, profile })
}

export function revalidatePath(path, type) {
  calls.push({ fn: 'revalidatePath', path, type })
}

export function updateTag(tag) {
  calls.push({ fn: 'updateTag', tag })
}

export function refresh() {
  calls.push({ fn: 'refresh' })
}

export function unstable_cache(cb) {
  return typeof cb === 'function' ? cb : undefined
}

export function unstable_noStore() {}

export function cacheTag() {}

export function cacheLife() {}
