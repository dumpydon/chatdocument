export type DocumentInfo = {
  id: string
  name: string
  pages: number
  version: number
  created: number
}
export const maxPages = 500
export const maxText = 1_200_000
export const canonical = (name: string) => name.trim().normalize('NFKC').toLowerCase()
export type Chunk = { page: number; body: string }

export type Passage = Chunk & { name: string; version: number; doc: string }
export type Claim = { text: string; quote: string; source: Passage }
export type Answer = { claims: Claim[]; partial: boolean }
