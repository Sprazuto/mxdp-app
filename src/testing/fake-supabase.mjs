// In-process fake Supabase for `node --test` — a real HTTP server speaking
// just enough PostgREST (/rest/v1/*), Storage (/storage/v1/object*) and RPC
// (/rest/v1/rpc/*) for the real @supabase/supabase-js client to exercise the
// actual production code paths: real requests, real bytes on the wire.
//
// This is the ONLY mocked layer — everything above it (route handler,
// service client, supabase-js request building, MIME sniffing) is the real
// shipped code. No live Supabase project is ever contacted.
import http from 'node:http'
import { randomUUID } from 'node:crypto'

function parseEqFilters(searchParams) {
  const filters = []
  for (const [key, value] of searchParams) {
    if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') continue
    if (value.startsWith('eq.')) filters.push([key, 'eq', decodeURIComponent(value.slice(3))])
    if (value.startsWith('in.')) {
      // in.(a,b,c) — PostgREST list filter used by the parent portal's
      // .in('id', ids) query.
      const inner = value.slice(3).replace(/^\(|\)$/g, '')
      filters.push([key, 'in', inner.split(',').map(decodeURIComponent)])
    }
    if (value.startsWith('neq.')) {
      filters.push([key, 'neq', decodeURIComponent(value.slice(4))])
    }
    if (value.startsWith('lt.')) {
      filters.push([key, 'lt', decodeURIComponent(value.slice(3))])
    }
    if (value.startsWith('lte.')) {
      filters.push([key, 'lte', decodeURIComponent(value.slice(4))])
    }
    if (value.startsWith('gt.')) {
      filters.push([key, 'gt', decodeURIComponent(value.slice(3))])
    }
    if (value.startsWith('gte.')) {
      filters.push([key, 'gte', decodeURIComponent(value.slice(4))])
    }
    if (value.startsWith('not.in.')) {
      // not.in.(a,b,c) — used by the activity target pruning delete.
      const inner = value.slice(7).replace(/^\(|\)$/g, '')
      filters.push([key, 'not_in', inner.split(',').map(decodeURIComponent)])
    }
  }
  return filters
}

/* Row match shared by GET/DELETE/PATCH filter application. */
function rowMatches(row, filters) {
  return filters.every(([col, op, val]) => {
    if (op === 'in') return val.includes(String(row[col]))
    if (op === 'not_in') return !val.includes(String(row[col]))
    if (op === 'neq') return String(row[col]) !== val
    if (op === 'lt') return String(row[col]) < val
    if (op === 'lte') return String(row[col]) <= val
    if (op === 'gt') return String(row[col]) > val
    if (op === 'gte') return String(row[col]) >= val
    return String(row[col]) === val
  })
}

/* Primary keys per table — enough for merge-duplicates upsert emulation. */
const TABLE_PK = {
  registrations: ['id'],
  registration_documents: ['id'],
  registration_parents: ['registration_id', 'parent_user_id'],
  activity_posts: ['id'],
  activity_post_targets: ['post_id', 'registration_id'],
}

/* or=(col.ilike.%v%,col2.ilike.*v*) — the admin search pattern: row matches
   when ANY clause's case-insensitive substring hits. */
function parseOrClauses(searchParams) {
  const raw = searchParams.get('or')
  if (!raw) return null
  const clauses = raw
    .replace(/^\(|\)$/g, '')
    .split(',')
    .map((c) => {
      const m = c.match(/^([^.]+)\.ilike\.[%*](.*)[%*]$/)
      return m ? { col: m[1], term: decodeURIComponent(m[2]).toLowerCase() } : null
    })
    .filter(Boolean)
  return clauses.length > 0 ? clauses : null
}

function applyOrder(rows, orderParam) {
  if (!orderParam) return rows
  // PostgREST packs multi-column ordering into one comma-separated param:
  // order=attendance_date.desc,session.asc — later keys break ties.
  const keys = orderParam.split(',').map((part) => {
    const [col, dir] = part.split('.')
    return { col, desc: dir === 'desc' }
  })
  return [...rows].sort((a, b) => {
    for (const { col, desc } of keys) {
      const av = a[col] ?? ''
      const bv = b[col] ?? ''
      const cmp = av < bv ? -1 : av > bv ? 1 : 0
      if (cmp !== 0) return desc ? -cmp : cmp
    }
    return 0
  })
}

/**
 * Starts the fake on an ephemeral localhost port.
 * @returns {{
 *   url: string,
 *   requests: Array<{method: string, path: string, headers: object, body: Buffer}>,
 *   tables: {registrations: object[], registration_documents: object[],
 *            registration_parents: object[], invoices: object[],
 *            invoice_payments: object[], attendance_entries: object[],
 *            activity_posts: object[], activity_post_targets: object[],
 *            staff: object[], staff_attendance: object[], rombel: object[]},
 *   objects: Map<string, {bytes: Buffer, contentType: string|null}>,
 *   overrides: Array<(req: {method: string, path: string, searchParams: URLSearchParams, headers: object, body: Buffer}) => ({status: number, body?: any, headers?: object} | void)>,
 *   close: () => Promise<void>
 * }}
 */
export async function startFakeSupabase() {
  const fake = {
    url: '',
    requests: [],
    tables: {
      registrations: [],
      registration_documents: [],
      registration_parents: [],
      invoices: [],
      invoice_payments: [],
      attendance_entries: [],
      activity_posts: [],
      activity_post_targets: [],
      staff: [],
      staff_attendance: [],
      rombel: [],
    },
    // Auth user records for /auth/v1/admin/users* — GoTrue's admin surface.
    authUsers: [],
    // Email-link tokens for POST /auth/v1/verify + /admin/generate_link.
    // Shape: {tokenHash, type, userId, expiresAtMs, used} — verify enforces
    // single-use, type match and expiry exactly like GoTrue.
    authTokens: [],
    // access_token -> user, for GET/PUT /auth/v1/user and /logout.
    sessions: new Map(),
    /**
     * Mint an email-link token the verify endpoint will honor once.
     * @param {{tokenHash: string, type: string, userId?: string, email?: string, expiresAtMs?: number}} seed
     */
    seedAuthToken({ tokenHash, type, userId, email, expiresAtMs }) {
      let user = fake.authUsers.find((u) => u.id === userId || (email && u.email === email))
      if (!user) {
        user = {
          id: userId ?? `user-${fake.authUsers.length + 1}`,
          email: email ?? `user-${fake.authUsers.length + 1}@example.id`,
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        fake.authUsers.push(user)
      }
      fake.authTokens.push({
        tokenHash,
        type,
        userId: user.id,
        expiresAtMs: expiresAtMs ?? Date.now() + 60 * 60 * 1000,
        used: false,
      })
      return user
    },
    objects: new Map(),
    // Test hooks: first override returning a response wins, before defaults.
    overrides: [],
    async close() {
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
  }

  function respond(res, status, body, headers = {}) {
    const payload =
      body === undefined ? null : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
    res.writeHead(status, {
      'content-type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json' : 'application/octet-stream',
      ...headers,
    })
    res.end(payload)
  }

  function filteredRows(table, searchParams) {
    const filters = parseEqFilters(searchParams)
    let rows = fake.tables[table].filter((row) => rowMatches(row, filters))
    const orClauses = parseOrClauses(searchParams)
    if (orClauses) {
      rows = rows.filter((row) =>
        orClauses.some(({ col, term }) =>
          String(row[col] ?? '').toLowerCase().includes(term)
        )
      )
    }
    rows = applyOrder(rows, searchParams.get('order'))
    const limit = Number.parseInt(searchParams.get('limit') ?? '', 10)
    if (Number.isFinite(limit)) rows = rows.slice(0, limit)
    return rows
  }

  function handleRest(req, res, path, searchParams, body) {
    if (req.method === 'POST' && path === '/rest/v1/rpc/check_rate_limit') {
      // Mirrors public.check_rate_limit (migration 03): atomic fixed-window allow.
      respond(res, 200, { allowed: true, retry_after_seconds: 0, remaining: 9, request_count: 1 })
      return
    }
    const table = path.slice('/rest/v1/'.length)
    if (!(table in fake.tables)) {
      respond(res, 404, {
        code: 'PGRST205',
        message: `Could not find the table 'public.${table}' in the schema cache`,
      })
      return
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const rows = filteredRows(table, searchParams)
      const wantsObject = (req.headers.accept ?? '').includes('application/vnd.pgrst.object+json')
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-range': rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0' })
        res.end()
        return
      }
      if (wantsObject) {
        if (rows.length !== 1) {
          respond(res, 406, {
            code: 'PGRST116',
            details: `Results contain ${rows.length} rows, application/vnd.pgrst.object+json requires 1 row`,
            message: 'JSON object requested, multiple (or no) rows returned',
          })
          return
        }
        respond(res, 200, rows[0])
        return
      }
      respond(res, 200, rows, { 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` })
      return
    }
    if (req.method === 'POST') {
      const payload = JSON.parse(body.toString('utf8') || '[]')
      const rows = Array.isArray(payload) ? payload : [payload]
      const prefer = req.headers.prefer ?? ''
      const pk = TABLE_PK[table] ?? ['id']
      for (const row of rows) {
        row.created_at ??= new Date().toISOString()
        if (pk.includes('id')) row.id ??= randomUUID()
      }
      if (prefer.includes('resolution=')) {
        // upsert(..., {onConflict, ignoreDuplicates}) — merge on the PK;
        // for these tables the incoming row is identical anyway.
        for (const row of rows) {
          const existing = fake.tables[table].find((r) =>
            pk.every((col) => String(r[col]) === String(row[col]))
          )
          if (existing) Object.assign(existing, row)
          else fake.tables[table].push(row)
        }
        if (prefer.includes('return=minimal')) {
          respond(res, 201)
          return
        }
        const wantsObject = (req.headers.accept ?? '').includes('application/vnd.pgrst.object+json')
        respond(res, 201, wantsObject ? rows[0] : rows)
        return
      }
      if (table === 'invoices') {
        // Emulates the UNIQUE constraint on invoice_number (23505) so the
        // create-with-retry loop in lib/billing/data.ts is real-testable.
        for (const row of rows) {
          if (fake.tables.invoices.some((r) => r.invoice_number === row.invoice_number)) {
            respond(res, 409, {
              code: '23505',
              details: null,
              hint: null,
              message: `duplicate key value violates unique constraint "invoices_invoice_number_key"`,
            })
            return
          }
        }
      }
      if (table === 'invoice_payments') {
        // Emulates the invoice_payment_guard trigger (migrations 08 + 11):
        // inserts only on a SENT invoice, and the recorded total may never
        // exceed invoices.amount_idr. Both checks run before any row is
        // appended, like a trigger raise — and because this handler is
        // synchronous, concurrent requests serialize on the insert the same
        // way the real FOR UPDATE lock serializes transactions.
        for (const row of rows) {
          const inv = fake.tables.invoices.find((r) => r.id === row.invoice_id)
          if (!inv || inv.status !== 'SENT') {
            respond(res, 400, {
              code: '23514',
              details: null,
              hint: null,
              message: `invoice_not_payable: payments require a SENT invoice`,
            })
            return
          }
          const sameInvoice = rows.filter((r) => r.invoice_id === row.invoice_id)
          const batchBefore = sameInvoice
            .slice(0, sameInvoice.indexOf(row))
            .reduce((sum, r) => sum + r.amount_idr, 0)
          const paidTotal =
            fake.tables.invoice_payments
              .filter((r) => r.invoice_id === row.invoice_id)
              .reduce((sum, r) => sum + r.amount_idr, 0) + batchBefore
          if (paidTotal + row.amount_idr > inv.amount_idr) {
            respond(res, 400, {
              code: '23514',
              details: null,
              hint: null,
              message: `payment_exceeds_balance: payment of ${row.amount_idr} exceeds open balance of ${inv.amount_idr - paidTotal} on invoice ${row.invoice_id}`,
            })
            return
          }
        }
      }
      if (table === 'registration_documents') {
        // Emulates the migration-06 trigger: an atomic per-registration cap
        // of 6. A rejected trigger raise aborts the whole statement, so the
        // check runs before any row is appended — and because this handler
        // is synchronous, concurrent requests serialize on the insert the
        // same way the real FOR UPDATE lock serializes transactions.
        const over = rows.find(
          (row) =>
            fake.tables[table].filter((r) => r.registration_id === row.registration_id).length +
              rows.filter((r) => r.registration_id === row.registration_id).indexOf(row) >=
              6
        )
        if (over) {
          const count = fake.tables[table].filter((r) => r.registration_id === over.registration_id).length
          respond(res, 400, {
            code: '23514',
            details: null,
            hint: null,
            message: `document_count_exceeded: registration ${over.registration_id} already has ${count} documents`,
          })
          return
        }
        fake.tables[table].push(...rows)
      } else {
        fake.tables[table].push(...rows)
      }
      if ((req.headers.prefer ?? '').includes('return=minimal')) {
        respond(res, 201)
        return
      }
      const wantsObject = (req.headers.accept ?? '').includes('application/vnd.pgrst.object+json')
      respond(res, 201, wantsObject ? rows[0] : rows)
      return
    }
    if (req.method === 'PATCH') {
      // PostgREST update: apply the filters, merge the payload into every
      // matching row, return the patched rows.
      const payload = JSON.parse(body.toString('utf8') || '{}')
      const matched = filteredRows(table, searchParams)
      if (table === 'invoice_payments') {
        // Emulates the migration-11 order: a money-field move is re-checked
        // against the invoice balance first (payment_exceeds_balance), then
        // every UPDATE is refused outright (payment_immutable).
        for (const row of matched) {
          const nextInvoiceId = 'invoice_id' in payload ? payload.invoice_id : row.invoice_id
          const nextAmount = 'amount_idr' in payload ? payload.amount_idr : row.amount_idr
          if (nextInvoiceId === row.invoice_id && nextAmount === row.amount_idr) continue
          const inv = fake.tables.invoices.find((r) => r.id === nextInvoiceId)
          if (!inv) continue
          const paidTotal = fake.tables.invoice_payments
            .filter((r) => r.invoice_id === nextInvoiceId && r.id !== row.id)
            .reduce((sum, r) => sum + r.amount_idr, 0)
          if (paidTotal + nextAmount > inv.amount_idr) {
            respond(res, 400, {
              code: '23514',
              details: null,
              hint: null,
              message: `payment_exceeds_balance: payment of ${nextAmount} exceeds open balance of ${inv.amount_idr - paidTotal} on invoice ${nextInvoiceId}`,
            })
            return
          }
        }
        respond(res, 400, {
          code: '23514',
          details: null,
          hint: null,
          message: 'payment_immutable: delete and re-record instead',
        })
        return
      }
      if (table === 'invoices') {
        // Emulates enforce_invoice_lifecycle: transition allowlist + the
        // off-DRAFT content freeze.
        const TRANSITIONS = {
          DRAFT: ['DRAFT', 'SENT', 'VOID'],
          SENT: ['SENT', 'PAID', 'VOID'],
          PAID: ['PAID', 'SENT'],
          VOID: ['VOID'],
        }
        const FROZEN = ['invoice_number', 'registration_id', 'title', 'description', 'amount_idr', 'due_date']
        for (const row of matched) {
          const nextStatus = payload.status ?? row.status
          if (!(TRANSITIONS[row.status] ?? []).includes(nextStatus)) {
            respond(res, 400, {
              code: '23514',
              details: null,
              hint: null,
              message: `invoice_transition: ${row.status} may not become ${nextStatus}`,
            })
            return
          }
          if (row.status !== 'DRAFT' && FROZEN.some((f) => f in payload && payload[f] !== row[f])) {
            respond(res, 400, {
              code: '23514',
              details: null,
              hint: null,
              message: 'invoice_frozen: invoice content is immutable after DRAFT',
            })
            return
          }
        }
      }
      for (const row of matched) Object.assign(row, payload)
      if ((req.headers.prefer ?? '').includes('return=minimal')) {
        respond(res, 204)
        return
      }
      const wantsObject = (req.headers.accept ?? '').includes('application/vnd.pgrst.object+json')
      if (wantsObject) {
        if (matched.length !== 1) {
          respond(res, 406, {
            code: 'PGRST116',
            details: `Results contain ${matched.length} rows, application/vnd.pgrst.object+json requires 1 row`,
            message: 'JSON object requested, multiple (or no) rows returned',
          })
          return
        }
        respond(res, 200, matched[0])
        return
      }
      respond(res, 200, matched)
      return
    }
    if (req.method === 'DELETE') {
      const matched = filteredRows(table, searchParams)
      if (table === 'invoices') {
        // Emulates invoice_not_draft — published invoices are undeletable.
        const bad = matched.find((row) => row.status !== 'DRAFT')
        if (bad) {
          respond(res, 400, {
            code: '23514',
            details: null,
            hint: null,
            message: 'invoice_not_draft: only DRAFT invoices can be deleted',
          })
          return
        }
      }
      if (table === 'invoice_payments') {
        // Emulates invoice_frozen — payments removable only while the parent
        // invoice is SENT or PAID.
        const bad = matched.find((row) => {
          const inv = fake.tables.invoices.find((r) => r.id === row.invoice_id)
          return inv && inv.status !== 'SENT' && inv.status !== 'PAID'
        })
        if (bad) {
          respond(res, 400, {
            code: '23514',
            details: null,
            hint: null,
            message: 'invoice_frozen: payments on this invoice cannot be removed',
          })
          return
        }
      }
      const filters = parseEqFilters(searchParams)
      const kept = fake.tables[table].filter((row) => !rowMatches(row, filters))
      const removedRows = fake.tables[table].filter((row) => rowMatches(row, filters))
      const removed = fake.tables[table].length - kept.length
      fake.tables[table] = kept
      if (table === 'activity_posts') {
        // ON DELETE CASCADE — targets go with the post.
        const gone = new Set(removedRows.map((r) => r.id))
        fake.tables.activity_post_targets = fake.tables.activity_post_targets.filter(
          (t) => !gone.has(t.post_id)
        )
      }
      respond(res, 200, Array.from({ length: removed }, () => ({})))
      return
    }
    respond(res, 405, { message: `unsupported ${req.method}` })
  }

  function handleStorage(req, res, path, searchParams, body) {
    const match = (pattern) => path.match(pattern)
    let m
    // POST /object/sign/<bucket>/<key...> — mint a signed URL
    if (req.method === 'POST' && (m = match(/^\/object\/sign\/([^/]+)\/(.+)$/))) {
      const key = `${m[1]}/${decodeURIComponent(m[2])}`
      if (!fake.objects.has(key)) {
        respond(res, 400, { error: 'not_found', message: 'Object not found', statusCode: '404' })
        return
      }
      const expiresIn = JSON.parse(body.toString('utf8') || '{}').expiresIn
      const token = `sig-${Buffer.from(key).toString('base64url')}-${expiresIn ?? 'x'}`
      respond(res, 200, { signedURL: `/object/sign/${key}?token=${token}` })
      return
    }
    // GET /object/sign/<bucket>/<key...>?token=… — redeem a signed URL
    if (req.method === 'GET' && (m = match(/^\/object\/sign\/([^/]+)\/(.+)$/))) {
      const key = `${m[1]}/${decodeURIComponent(m[2])}`
      const token = searchParams.get('token')
      const expected = `sig-${Buffer.from(key).toString('base64url')}-`
      if (!token || !token.startsWith(expected)) {
        respond(res, 400, { error: 'invalid_token', message: 'Invalid or expired token', statusCode: '400' })
        return
      }
      const obj = fake.objects.get(key)
      if (!obj) {
        respond(res, 404, { error: 'not_found', message: 'Object not found', statusCode: '404' })
        return
      }
      const headers = { 'content-type': obj.contentType ?? 'application/octet-stream' }
      if (searchParams.has('download')) {
        headers['content-disposition'] = 'attachment'
      }
      respond(res, 200, obj.bytes, headers)
      return
    }
    // POST /object/<bucket>/<key...> — raw bytes upload
    if (req.method === 'POST' && (m = match(/^\/object\/([^/]+)\/(.+)$/))) {
      const key = `${m[1]}/${decodeURIComponent(m[2])}`
      fake.objects.set(key, { bytes: Buffer.from(body), contentType: req.headers['content-type'] ?? null })
      respond(res, 200, { Id: key, Key: key })
      return
    }
    // DELETE /object/<bucket> body {prefixes:[...]}
    if (req.method === 'DELETE' && (m = match(/^\/object\/([^/]+)$/))) {
      const bucket = m[1]
      const prefixes = JSON.parse(body.toString('utf8') || '{}').prefixes ?? []
      const deleted = []
      for (const prefix of prefixes) {
        if (fake.objects.delete(`${bucket}/${prefix}`)) deleted.push({ name: prefix })
      }
      respond(res, 200, deleted)
      return
    }
    respond(res, 404, { error: 'not_found', message: `unhandled storage route ${req.method} ${path}` })
  }

  function issueSession(user) {
    const n = fake.sessions.size + 1
    const accessToken = `at-${n}-${Buffer.from(user.id).toString('base64url')}`
    const refreshToken = `rt-${n}`
    fake.sessions.set(accessToken, user)
    return {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: 3600,
      refresh_token: refreshToken,
      user,
    }
  }

  function bearerUser(req) {
    const auth = req.headers.authorization ?? ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
    return token ? fake.sessions.get(token) ?? null : null
  }

  function handleAuth(req, res, path, searchParams, body) {
    // POST /auth/v1/verify — verifyOtp({token_hash, type}). GoTrue answers
    // 403 otp_expired for unknown/expired/used/type-mismatched tokens; a
    // valid token is consumed (single-use) and yields a session.
    if (req.method === 'POST' && path === '/auth/v1/verify') {
      const payload = JSON.parse(body.toString('utf8') || '{}')
      const { token_hash, type } = payload
      const token = fake.authTokens.find((t) => t.tokenHash === token_hash)
      const invalid =
        !token ||
        token.used ||
        token.type !== type ||
        token.expiresAtMs <= Date.now()
      if (invalid) {
        respond(res, 403, {
          code: 403,
          error_code: 'otp_expired',
          msg: 'Email link is invalid or has expired',
        })
        return
      }
      token.used = true
      const user = fake.authUsers.find((u) => u.id === token.userId)
      respond(res, 200, issueSession(user))
      return
    }
    // POST /auth/v1/token?grant_type=password — signInWithPassword.
    if (req.method === 'POST' && path === '/auth/v1/token') {
      const payload = JSON.parse(body.toString('utf8') || '{}')
      const user = fake.authUsers.find(
        (u) => u.email === payload.email && u.password === payload.password
      )
      if (!user) {
        respond(res, 400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
        })
        return
      }
      respond(res, 200, issueSession(user))
      return
    }
    // GET /auth/v1/user — getUser() against the bearer session.
    if (req.method === 'GET' && path === '/auth/v1/user') {
      const user = bearerUser(req)
      if (!user) {
        respond(res, 403, { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' })
        return
      }
      respond(res, 200, user)
      return
    }
    // PUT /auth/v1/user — updateUser() (password change etc.).
    if (req.method === 'PUT' && path === '/auth/v1/user') {
      const user = bearerUser(req)
      if (!user) {
        respond(res, 403, { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' })
        return
      }
      const payload = JSON.parse(body.toString('utf8') || '{}')
      Object.assign(user, payload, { updated_at: new Date().toISOString() })
      respond(res, 200, user)
      return
    }
    // POST /auth/v1/logout — signOut(); ?scope=others leaves this session.
    if (req.method === 'POST' && path === '/auth/v1/logout') {
      if (searchParams.get('scope') !== 'others') {
        const auth = req.headers.authorization ?? ''
        if (auth.startsWith('Bearer ')) fake.sessions.delete(auth.slice(7))
      }
      respond(res, 204)
      return
    }
    // POST /auth/v1/admin/generate_link — admin.generateLink(). Mirrors
    // GoTrue: invite creates the user when missing and errors when the email
    // is already registered; recovery requires an existing user.
    if (req.method === 'POST' && path === '/auth/v1/admin/generate_link') {
      const payload = JSON.parse(body.toString('utf8') || '{}')
      const { type, email } = payload
      const normalized = String(email ?? '').trim().toLowerCase()
      let user = fake.authUsers.find(
        (u) => String(u.email ?? '').trim().toLowerCase() === normalized
      )
      if (type === 'invite') {
        if (user) {
          respond(res, 422, {
            code: 422,
            error_code: 'email_exists',
            msg: 'A user with this email address has already been registered',
          })
          return
        }
        user = {
          id: `user-${fake.authUsers.length + 1}`,
          email: normalized,
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        fake.authUsers.push(user)
      } else if (!user) {
        respond(res, 404, {
          code: 404,
          error_code: 'user_not_found',
          msg: 'User not found',
        })
        return
      }
      const tokenHash = `ht-${fake.authTokens.length + 1}`
      fake.authTokens.push({
        tokenHash,
        type,
        userId: user.id,
        expiresAtMs: Date.now() + 60 * 60 * 1000,
        used: false,
      })
      const redirectTo = payload.redirect_to ?? ''
      const actionLink =
        `${fake.url}/auth/v1/verify?token=${encodeURIComponent(tokenHash)}` +
        `&type=${encodeURIComponent(type)}&redirect_to=${encodeURIComponent(redirectTo)}`
      respond(res, 200, {
        properties: {
          action_link: actionLink,
          email_otp: '999999',
          hashed_token: tokenHash,
          redirect_to: redirectTo,
          verification_type: type,
        },
        user,
      })
      return
    }
    // GET /auth/v1/admin/users — list. GoTrue exposes pagination via
    // x-total-count + RFC-5988 link headers (rel="next"/rel="last"), NOT in
    // the JSON body — supabase-js parses those into
    // data.{users,total,nextPage,lastPage}.
    if (req.method === 'GET' && path === '/auth/v1/admin/users') {
      const page = Number.parseInt(searchParams.get('page') ?? '1', 10) || 1
      const perPage = Number.parseInt(searchParams.get('per_page') ?? '50', 10) || 50
      const total = fake.authUsers.length
      const lastPage = Math.max(1, Math.ceil(total / perPage))
      const users = fake.authUsers.slice((page - 1) * perPage, page * perPage)
      const links = []
      if (page < lastPage) links.push(`<${fake.url}/auth/v1/admin/users?page=${page + 1}>; rel="next"`)
      links.push(`<${fake.url}/auth/v1/admin/users?page=${lastPage}>; rel="last"`)
      respond(res, 200, { users }, { 'x-total-count': String(total), link: links.join(', ') })
      return
    }
    // GET /auth/v1/admin/users/<id> — getUserById
    const m = path.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/)
    if (req.method === 'GET' && m) {
      const user = fake.authUsers.find((u) => u.id === decodeURIComponent(m[1]))
      if (!user) {
        respond(res, 404, { message: 'User not found' })
        return
      }
      respond(res, 200, user)
      return
    }
    respond(res, 404, { message: `unhandled auth route ${req.method} ${path}` })
  }

  const sockets = new Set()
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      const url = new URL(req.url ?? '/', 'http://fake.supabase.local')
      fake.requests.push({ method: req.method ?? '', path: url.pathname, searchParams: url.searchParams, headers: req.headers, body })
      for (const override of fake.overrides) {
        const out = override({ method: req.method ?? '', path: url.pathname, searchParams: url.searchParams, headers: req.headers, body })
        if (out) {
          respond(res, out.status, out.body, out.headers)
          return
        }
      }
      try {
        if (url.pathname.startsWith('/rest/v1/')) return handleRest(req, res, url.pathname, url.searchParams, body)
        if (url.pathname.startsWith('/storage/v1/')) {
          return handleStorage(req, res, url.pathname.slice('/storage/v1'.length), url.searchParams, body)
        }
        if (url.pathname.startsWith('/auth/v1/')) {
          return handleAuth(req, res, url.pathname, url.searchParams, body)
        }
        respond(res, 404, { message: `unhandled ${req.method} ${url.pathname}` })
      } catch (error) {
        respond(res, 500, { message: `fake-supabase: ${error instanceof Error ? error.message : error}` })
      }
    })
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  fake.url = `http://127.0.0.1:${address.port}`
  return fake
}

/** Count of requests the fake received matching a predicate. */
export function requestCount(fake, predicate) {
  return fake.requests.filter(predicate).length
}
