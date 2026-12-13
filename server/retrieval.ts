import type { Passage } from '../shared/library'

const stop = new Set(
  'a an i you we my in me is it all and an what how much many long there from can on for of give be at so any did if explain tell do does that these this are our about the to with was were would could should according document documents pdf file files says say please which who has have as its'.split(
    ' ',
  ),
)
export function terms(question: string) {
  return [
    ...new Set(
      question
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.filter((t) => !stop.has(t) && t.length < 64),
    ),
  ].slice(0, 18)
}

const columns = 'c.body,c.page,c.doc,d.name,d.version'
const scope = 'd.owner=? AND (? IS NULL OR d.id=?)'
export async function retrieve(
  db: D1Database,
  owner: string,
  doc: string | null,
  question: string,
  previous: string,
) {
  const overview =
    /\b(summary|summari[sz]e|overview|main points|key points|outline|gist|about|compare)\b/i.test(
      question,
    )
  const words = terms(question)
  const followup =
    /\b(it|that|they|these|those|them|also|instead|there|what about|and)\b/i.test(question) ||
    words.length < 3
  if (followup && previous) words.push(...terms(previous).slice(0, 6))
  const hits: Passage[] = []
  if (words.length) {
    // Never interpolate user input into SQL or accept raw FTS operators.
    const query = words.map((t) => '"' + t + '"').join(' OR ')
    const { results } = await db
      .prepare(
        `SELECT ${columns} FROM search
 JOIN chunks c ON c.id=search.rowid JOIN documents d ON d.id=c.doc
 WHERE search MATCH ? AND ${scope} ORDER BY rank LIMIT 12`,
      )
      .bind(query, owner, doc, doc)
      .all<Passage>()
    hits.push(...results)
  }
  // Sample the beginning, middle and end for overviews and sparse matches.
  // Round-robin across files so a single long report cannot consume every slot.
  if (overview || hits.length < 5) {
    const { results } = await db
      .prepare(
        `WITH samples AS (
 SELECT c.id,ntile(5) OVER(PARTITION BY c.doc ORDER BY c.id) AS part,
 row_number() OVER(PARTITION BY c.doc ORDER BY c.id) AS n
 FROM chunks c JOIN documents d ON c.doc=d.id WHERE ${scope})
 SELECT ${columns} FROM samples s JOIN chunks c ON s.id=c.id JOIN documents d ON d.id=c.doc
 ORDER BY s.part, s.n, d.created DESC LIMIT 16`,
      )
      .bind(owner, doc, doc)
      .all<Passage>()
    if (overview) hits.splice(4, 0, ...results)
    else hits.push(...results)
  }
  return [...new Map(hits.map((p) => [p.doc + ':' + p.page + ':' + p.body, p])).values()].slice(
    0,
    12,
  )
}
