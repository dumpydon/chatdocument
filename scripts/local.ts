import { cleanup } from '../server/auth'
import express from 'express'
import { database } from './local-db'
import { createApp } from '../server/app'
import { z } from 'zod'
const { db, close } = await database(true)
await cleanup(db)
setInterval(() => cleanup(db).catch(() => console.error('Guest cleanup failed')), 3600000).unref()
const api = createApp(db, async (system, prompt) => {
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL || 'llama3.2',
      format: 'json',
      stream: false,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
  })
  if (!res.ok) throw Error('Ollama is unavailable')
  return z.object({ message: z.object({ content: z.string() }) }).parse(await res.json()).message
    .content
})
const site = express()
site.use(express.static('out'))
site.use(api)
const server = site.listen(3000, '127.0.0.1', () =>
  console.log('ChatDocument is running at http://localhost:3000'),
)
process.once('SIGINT', () => {
  server.close()
  void close()
})
