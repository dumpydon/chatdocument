import express, { type Express } from 'express'
import { z } from 'zod'
import { canonical, maxPages, maxText, type Chunk, type DocumentInfo } from '../shared/library'
import { limit } from './auth'
import { Problem } from './http'

const upload = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .regex(/\.(pdf|txt|md|csv)$/i),
  pages: z.array(z.string()).min(1).max(maxPages),
  replace: z.uuid().optional(),
})

export function splitPages(pages: string[]) {
  if (pages.reduce((sum, p) => sum + p.length, 0) > maxText)
    throw new Problem(413, 'The document exceeds 1.2 million characters.')
  const chunks: Chunk[] = []
  pages.forEach((raw, i) => {
    const text = raw.replace(/\u0000/g, '').trim()
    let start = 0
    while (start < text.length) {
      let end = Math.min(start + 1450, text.length)
      if (end < text.length) {
        const line = text.lastIndexOf('\n', end)
        const space = text.lastIndexOf(' ', end)
        if (line > start + 850) end = line
        else if (space > start + 850) end = space
      }
      chunks.push({ page: i + 1, body: text.slice(start, end) })
      if (end === text.length) break
      start = end - 160
    }
  })
  if (!chunks.length) throw new Problem(422, 'No readable text found. Scanned PDFs need OCR first.')
  return chunks
}

export function registerDocuments(app: Express, db: D1Database) {
  app.get('/api/documents', async (_, res) => {
    const { results } = await db
      .prepare(
        'SELECT id,name,pages,created,version FROM documents WHERE owner=? ORDER BY created DESC',
      )
      .bind(res.locals.user.id)
      .all<DocumentInfo>()
    res.json({ documents: results, revision: res.locals.user.revision })
  })
  app.post('/api/documents', express.json({ limit: '6mb' }), async (req, res) => {
    const { id: owner } = res.locals.user
    await limit(db, 'upload:' + owner, 20)
    const { name, pages, replace } = upload.parse(req.body)
    const chunks = splitPages(pages)
    const key = canonical(name)
    const { results } = await db
      .prepare('SELECT id,key,version FROM documents WHERE owner=?')
      .bind(owner)
      .all<{ id: string; key: string; version: number }>()
    const old = results.find((d) => d.id === replace)
    if (replace && !old)
      throw new Problem(404, 'That version no longer exists. Refresh your library.')
    if (results.some((d) => d.key === key && d.id !== replace))
      throw new Problem(409, 'That name is already in use. Choose Replace to update it.')
    if (!old && results.length >= 30)
      throw new Problem(409, 'Your library holds up to 30 documents.')
    const item = {
      id: crypto.randomUUID(),
      name,
      pages: pages.length,
      version: (old?.version ?? 0) + 1,
      created: Date.now(),
    }
    // The version ID is a compare-and-swap token. Only a successful update
    // fires the trigger that retires its chunks, inside this same transaction.
    const write = old
      ? db
          .prepare(
            `UPDATE documents SET id=?,name=?,key=?,version=?,pages=?,created=?
          WHERE owner=? AND id=? AND NOT EXISTS(
            SELECT 1 FROM documents WHERE owner=? AND key=? AND id<>?)`,
          )
          .bind(
            item.id,
            name,
            key,
            item.version,
            item.pages,
            item.created,
            owner,
            old.id,
            owner,
            key,
            old.id,
          )
      : db
          .prepare(
            `INSERT OR IGNORE INTO documents(id,owner,name,key,version,pages,created)
          SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM documents WHERE owner=?)<30`,
          )
          .bind(item.id, owner, name, key, item.version, item.pages, item.created, owner)
    const statements = [write]
    for (let i = 0; i < chunks.length; i += 100) {
      statements.push(
        db
          .prepare(
            `INSERT INTO chunks(doc,page,body)
 SELECT ?,json_extract(value,'$.page'),json_extract(value,'$.body') FROM json_each(?)
 WHERE EXISTS(SELECT 1 FROM documents WHERE id=? AND owner=?)`,
          )
          .bind(item.id, JSON.stringify(chunks.slice(i, i + 100)), item.id, owner),
      )
    }
    const batch = await db.batch(statements)
    if (!batch[0].meta.changes)
      throw new Problem(409, 'Your library changed. Refresh and try again.')
    res.status(201).json(item)
  })
  app.delete('/api/documents/:id', async (req, res) => {
    const result = await db
      .prepare('DELETE FROM documents WHERE owner=? AND id=?')
      .bind(res.locals.user.id, req.params.id)
      .run()
    if (!result.meta.changes) throw new Problem(404, 'Document not found.')
    res.sendStatus(204)
  })
}
