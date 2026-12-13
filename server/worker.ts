import { httpServerHandler } from 'cloudflare:node'
import express from 'express'
const app = express()
app.disable('x-powered-by')
app.get('/api/health', (_, res) => res.json({ ok: true }))
app.listen(3000)
export default httpServerHandler(3000)
