import type { Express, Request, RequestHandler, Response } from 'express'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { parseCookie } from 'cookie'
import { z } from 'zod'
import { Problem } from './http'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const day = 24 * 3600 * 1000
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).max(128),
  save: z.boolean().default(false),
})
const session = (req: Request) => digest(parseCookie(req.headers.cookie ?? '').sid ?? '')

async function derive(password: string, salt: string) {
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', bytes.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: bytes.encode(salt), iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  )
  return Buffer.from(bits)
}

export async function limit(db: D1Database, key: string, max: number, seconds = 60) {
  const now = Date.now()
  const bucket = digest(key) + Math.floor(now / (seconds * 1000))
  const row = await db
    .prepare(
      `INSERT INTO limits VALUES(?,1,?)
 ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits`,
    )
    .bind(bucket, now + seconds * 1000)
    .first<{ hits: number }>()
  if (!row || row.hits > max) throw new Problem(429, 'Too many requests. Please try again later.')
}

type Identity = { id: string; email: string | null; revision: number; expires: number | null }

function current(db: D1Database, req: Request) {
  return db
    .prepare(
      `SELECT u.id, u.revision, g.expires,
 CASE WHEN g.owner IS NULL THEN u.email END AS email
 FROM sessions s JOIN users u ON u.id=s.owner LEFT JOIN guests g ON g.owner=u.id
 WHERE s.digest=? AND s.expires>? AND (g.owner IS NULL OR g.expires>?)`,
    )
    .bind(session(req), Date.now(), Date.now())
    .first<Identity>()
}

function issue(db: D1Database, owner: string, lifetime: number) {
  const token = randomBytes(32).toString('hex')
  const expires = Date.now() + lifetime
  return {
    expires,
    insert: db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(digest(token), owner, expires),
    setCookie: (res: Response) =>
      res.cookie('sid', token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: lifetime }),
  }
}

// Expiry is enforced at read time, independently of when cleanup runs.
async function cleanup(db: D1Database) {
  const now = Date.now()
  await db.batch([
    db
      .prepare(
        'DELETE FROM users WHERE id IN (SELECT owner FROM guests WHERE expires<=? ORDER BY expires LIMIT 20)',
      )
      .bind(now),
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM limits WHERE expires<=?').bind(now),
  ])
}

export function registerAuth(app: Express, db: D1Database) {
  app.post('/api/workspace', async (req, res) => {
    // Reclaim expired rows on visits without a separate scheduler. Cap each
    // sweep so a backlog of large uploads cannot block new sessions.
    await cleanup(db)
    const active = await current(db, req)
    if (active) return res.json(active)
    await limit(db, 'guest:' + (req.get('cf-connecting-ip') ?? 'local'), 40, 300)
    const id = crypto.randomUUID()
    const issued = issue(db, id, day)
    // This internal identifier cannot pass the email validator. Guests have no login credentials.
    await db.batch([
      db
        .prepare("INSERT INTO users(id,email,salt,password_hash) VALUES(?,?,'','')")
        .bind(id, 'guest:' + id),
      db.prepare('INSERT INTO guests VALUES(?,?)').bind(id, issued.expires),
      issued.insert,
    ])
    issued.setCookie(res)
    res.json({ id, email: null, revision: 0, expires: issued.expires })
  })

  app.post(['/api/signup', '/api/login'], async (req, res) => {
    const { email, password, save } = credentials.parse(req.body)
    const signup = req.path === '/api/signup'
    await limit(db, 'auth:' + (req.get('cf-connecting-ip') ?? 'local'), 20, 300)
    const active = await current(db, req)
    const expected = req.get('x-workspace')
    if ((expected && active?.id !== expected) || (save && !active?.expires))
      throw new Problem(409, 'The workspace changed. Reload before saving.')
    const existing = await db
      .prepare('SELECT id,salt,password_hash FROM users WHERE email=?')
      .bind(email)
      .first<{ id: string; salt: string; password_hash: string }>()
    const salt = existing?.salt ?? randomBytes(16).toString('hex')
    const hash = await derive(password, salt)
    if (signup && existing)
      throw new Problem(409, 'That email is already registered. Try signing in.')
    if (
      !signup &&
      (!existing || !timingSafeEqual(hash, Buffer.from(existing.password_hash, 'hex')))
    )
      throw new Problem(401, 'Incorrect email or password.')
    const id = existing?.id ?? crypto.randomUUID()
    const issued = issue(db, id, 7 * day)
    const writes: D1PreparedStatement[] = []
    if (signup)
      writes.push(
        db
          .prepare('INSERT INTO users(id,email,salt,password_hash) VALUES(?,?,?,?)')
          .bind(id, email, salt, hash.toString('hex')),
      )
    if (active?.expires) {
      if (save) {
        // Only the guest authenticated by the cookie can be transferred. Changing ownership
        // keeps page IDs intact. A duplicate name rolls back the entire batch.
        const total = await db
          .prepare('SELECT count(*) n FROM documents WHERE owner IN (?,?)')
          .bind(id, active.id)
          .first<number>('n')
        if ((total ?? 0) > 30)
          throw new Problem(
            409,
            'The combined library would exceed 30 documents. Remove some guest documents first.',
          )
        writes.push(db.prepare('UPDATE documents SET owner=? WHERE owner=?').bind(id, active.id))
      }
      writes.push(
        db
          .prepare('DELETE FROM users WHERE id=? AND id IN (SELECT owner FROM guests)')
          .bind(active.id),
      )
    } else if (active)
      writes.push(db.prepare('DELETE FROM sessions WHERE digest=?').bind(session(req)))
    writes.push(issued.insert)
    try {
      await db.batch(writes)
    } catch (e) {
      if (e instanceof Error && e.message.includes('UNIQUE constraint failed: documents'))
        throw new Problem(
          409,
          'A saved file has the same name. Remove the guest copy or uncheck Save to sign in without it.',
        )
      if (e instanceof Error && e.message.includes('UNIQUE constraint failed: users.email'))
        throw new Problem(409, 'That email is already registered. Try signing in.')
      throw e
    }
    issued.setCookie(res)
    res.json({ id, email, expires: null })
  })
  app.post('/api/logout', async (req, res) => {
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(session(req)).run()
    res.clearCookie('sid').sendStatus(204)
  })
  const authenticate: RequestHandler = async (req, res, next) => {
    const user = await current(db, req)
    const expected = req.get('x-workspace')
    if (!user || (expected && expected !== user.id))
      throw new Problem(401, 'Your workspace has changed. Please refresh.')
    res.locals.user = user
    next()
  }
  app.use('/api', authenticate)
  app.get('/api/me', (_, res) => res.json(res.locals.user))
}
