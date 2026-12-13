import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { database } from '../scripts/local-db'
import { createApp } from '../server/app'
import { validate, answer } from '../server/chat'
import { splitPages } from '../server/documents'
import { rows } from '../app/extract'

test('reconstructs PDF rows from columns and retains page boundaries', () => {
  const cell = (str: string, x: number, y: number) => ({
    str,
    width: 36,
    height: 10,
    transform: [1, 0, 0, 1, x, y],
  })
  assert.equal(
    rows([cell('Meals', 1, 50), cell('Hotel', 1, 30), cell('$75', 120, 51), cell('$180', 120, 30)]),
    'Meals | $75\nHotel | $180',
  )
  const parts = splitPages(['', 'a'.repeat(2000), 'last'])
  assert.deepEqual(
    parts.map((p) => p.page),
    [2, 2, 3],
  )
  assert.equal(parts[1].body.length, 710)
  assert.throws(() => splitPages(['  ']))
})

test('rejects invented quotes, source IDs and unsupported amounts', () => {
  const source = { doc: 'a', version: 1, body: 'Maximum budget $45', page: 2, name: 'policy' }
  const valid = { text: 'Budget $45', source: 1, quote: source.body }
  const result = validate(
    JSON.stringify({
      claims: [
        valid,
        { ...valid, text: 'Budget $90' },
        { ...valid, source: 2 },
        { ...valid, quote: 'Invented' },
      ],
    }),
    [source],
  )
  assert.equal(result.claims.length, 1)
  assert.equal(result.partial, true)
  assert.deepEqual(result.claims[0].source, source)
})

test('abstains without passages and retries a malformed model output only once', async () => {
  let calls = 0
  const model = async () => {
    calls++
    return 'not valid JSON'
  }
  const empty = await answer(model, [], 'Is there a policy?', '')
  assert.deepEqual(empty.claims, [])
  assert.equal(calls, 0)
  const passage = { name: 'limits', doc: 'a', page: 1, version: 1, body: 'Daily limit 50' }
  await assert.rejects(answer(model, [passage], 'What is the limit?', ''), { status: 502 })
  assert.equal(calls, 2)
})

test('Express and D1 enforce ownership, retire versions and discard in-flight answers', async (t) => {
  const { db, close } = await database()
  let lastPrompt = ''
  let beforeAnswer = async () => {}
  const server = createApp(db, async (_, prompt) => {
    lastPrompt = prompt
    await beforeAnswer()
    return JSON.stringify({ claims: [{ text: 'Limit is 45', quote: 'Limit is 45', source: 1 }] })
  }).listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    await close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api/'
  function session() {
    let cookie = ''
    return async (path: string, data?: object, method = data ? 'POST' : 'GET', workspace = '') => {
      const r = await fetch(base + path, {
        method,
        headers: {
          cookie,
          'content-type': 'application/json',
          'x-chatdocument': '1',
          'x-workspace': workspace,
        },
        body: JSON.stringify(data),
      })
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
      return { status: r.status, body: r.status === 204 ? null : JSON.parse(await r.text()) }
    }
  }
  const a = session(),
    b = session()
  const auth = { email: 'reader@example.com', password: 'test-password' }
  assert.equal((await a('documents')).status, 401)
  assert.equal((await fetch(base + 'signup', { method: 'POST' })).status, 403)
  assert.equal((await a('signup', auth)).status, 200)
  assert.equal((await b('signup', { ...auth, email: 'other@example.com' })).status, 200)
  const otherId = (await b('me')).body.id
  assert.equal((await a('documents', undefined, 'GET', otherId)).status, 401)
  const file = { name: 'guide.pdf', pages: ['Introduction', 'Limit is 45'] }
  const doc = (await a('documents', file)).body
  assert(doc.id)
  assert.equal((await a('documents', file)).status, 409)
  assert.equal((await b('documents', { ...file, pages: ['Private code qxyz'] })).status, 201)
  assert.equal((await b('documents/' + doc.id, undefined, 'DELETE')).status, 404)
  assert.equal((await b('documents', { ...file, replace: doc.id })).status, 404)
  const question = { revision: 1, question: 'What is the limit?' }
  assert.equal((await b('chat', { ...question, doc: doc.id })).status, 404)
  const first = await a('chat', question)
  assert.equal(first.body.claims[0].source.page, 2)
  assert(!lastPrompt.includes('qxyz'))
  const replacement = { ...file, pages: ['New policy of 32'], replace: doc.id }
  assert.equal((await a('documents', { ...replacement, pages: [''] })).status, 422)
  assert.equal((await a('documents')).body.revision, 1)
  beforeAnswer = async () => {
    assert.equal((await a('documents', replacement)).status, 201)
  }
  assert.equal((await a('chat', question)).status, 409)
  beforeAnswer = async () => {}
  assert.equal((await a('chat', question)).status, 409)
  const fresh = await a('chat', { ...question, revision: 2 })
  assert.equal(fresh.body.claims.length, 0)
  assert(!lastPrompt.includes('Limit is 45'))
  const current = (await a('documents')).body.documents[0]
  assert.equal(current.version, 2)
  assert.equal((await a('documents/' + current.id, undefined, 'DELETE')).status, 204)
  assert.equal(
    await db
      .prepare("SELECT count(*) n FROM search WHERE search MATCH 'policy OR limit'")
      .first('n'),
    0,
  )
  assert.equal((await b('documents')).body.documents.length, 1)
  await a('logout', {})
  assert.equal((await a('me')).status, 401)
  assert.equal((await a('login', { ...auth, password: 'invalid1' })).status, 401)
  assert.equal((await a('login', auth)).status, 200)
})
