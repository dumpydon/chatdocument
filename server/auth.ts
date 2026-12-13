import type { Express, Request, RequestHandler } from 'express'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { parseCookie } from 'cookie'
import { z } from 'zod'
import { Problem } from './http'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const week = 7 * 24 * 3600
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).max(128),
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

export function registerAuth(app: Express, db: D1Database) {
  app.post(['/api/signup', '/api/login'], async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const signup = req.path === '/api/signup'
    await limit(db, 'auth:' + (req.get('cf-connecting-ip') ?? 'local'), 20, 300)
    const existing = await db
      .prepare('SELECT id,salt,password_hash FROM users WHERE email=?')
      .bind(email)
      .first<{ id: string; salt: string; password_hash: string }>()
    const salt = existing?.salt ?? randomBytes(16).toString('hex')
    const hash = await derive(password, salt)
    const id = existing?.id ?? crypto.randomUUID()
    if (signup) {
      const insert = await db
        .prepare('INSERT OR IGNORE INTO users(id,email,salt,password_hash) VALUES(?,?,?,?)')
        .bind(id, email, salt, hash.toString('hex'))
        .run()
      if (!insert.meta.changes)
        throw new Problem(409, 'That email is already registered. Try signing in.')
    } else if (!existing || !timingSafeEqual(hash, Buffer.from(existing.password_hash, 'hex')))
      throw new Problem(401, 'Incorrect email or password.')
    const token = randomBytes(32).toString('hex')
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
      db.prepare('DELETE FROM limits WHERE expires<=?').bind(now),
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(digest(token), id, now + week * 1000),
    ])
    res.cookie('sid', token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: week * 1000 })
    res.json({ id, email })
  })
  app.post('/api/logout', async (req, res) => {
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(session(req)).run()
    res.clearCookie('sid').sendStatus(204)
  })
  const authenticate: RequestHandler = async (req, res, next) => {
    const user = await db
      .prepare(
        `SELECT users.id,email,revision FROM users JOIN sessions ON owner=users.id
 WHERE digest=? AND expires>?`,
      )
      .bind(session(req), Date.now())
      .first<{ id: string; email: string; revision: number }>()
    // Reject a stale browser tab after the cookie changes to a different account.
    // The query above is authoritative. This header never grants access.
    const expected = req.get('x-workspace')
    if (!user || (expected && expected !== user.id)) throw new Problem(401, 'Sign in to continue.')
    res.locals.user = user
    next()
  }
  app.use('/api', authenticate)
  app.get('/api/me', (_, res) => res.json({ id: res.locals.user.id, email: res.locals.user.email }))
}
