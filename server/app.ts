import { registerDocuments } from './documents'
import express from 'express'
import { registerAuth } from './auth'
import { headers, errors } from './http'
export function createApp(db: D1Database) {
  const app = express()
  app.disable('x-powered-by')
  app.use(headers)
  app.get('/api/health', (_, res) => res.json({ ok: true }))
  app.use(['/api/signup', '/api/login', '/api/chat'], express.json({ limit: '16kb' }))
  registerAuth(app, db)
  registerDocuments(app, db)
  app.use((_req, res) => res.status(404).json({ error: 'Not found.' }))
  app.use(errors)
  return app
}
