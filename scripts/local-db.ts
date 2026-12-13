import { Miniflare } from 'miniflare'
import { readFileSync, readdirSync } from 'node:fs'

export async function database(persist = false) {
  const runtime = new Miniflare({
    cf: false,
    resourcePersistencePath: persist ? '.cloudflare/demo' : undefined,
    workers: [
      {
        config: {
          name: 'local',
          compatibilityDate: '2026-12-01',
          manifest: {
            mainModule: 'index.js',
            modules: { 'index.js': { type: 'esm', contents: 'export default {}' } },
          },
          env: { DB: { type: 'd1', name: 'local' } },
        },
      },
    ],
  })
  try {
    const db = await runtime.getD1Database('DB')
    await db.prepare('CREATE TABLE IF NOT EXISTS migrations(file TEXT PRIMARY KEY)').run()
    for (const file of readdirSync('migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      if (await db.prepare('SELECT 1 FROM migrations WHERE file=?').bind(file).first()) continue
      // Each migration consists of CREATE statements. Keep trigger bodies intact.
      const source = readFileSync('migrations/' + file, 'utf8').trim()
      const statements = source.split(/\n(?=CREATE )/).map((sql) => db.prepare(sql))
      await db.batch([...statements, db.prepare('INSERT INTO migrations VALUES(?)').bind(file)])
    }
    return { db, close: () => runtime.dispose() }
  } catch (e) {
    await runtime.dispose()
    throw e
  }
}
