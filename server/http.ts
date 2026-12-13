import type { RequestHandler, ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export const headers: RequestHandler = (req, res, next) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
  // Requiring a custom header prevents cross-origin form writes. No CORS opt-in.
  if (req.method !== 'GET' && req.get('x-chatdocument') !== '1')
    throw new Problem(403, 'Please refresh the page.')
  next()
}
export const errors: ErrorRequestHandler = (error, req, res, _next) => {
  if (error instanceof Problem) return res.status(error.status).json({ error: error.message })
  if (error instanceof ZodError || error.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Check your input and try again.' })
  if (error.type === 'entity.too.large')
    return res.status(413).json({ error: 'This document contains too much text.' })
  console.error({ event: 'request_failed', method: req.method, kind: error.name })
  res.status(500).json({ error: 'Something went wrong. Please try again.' })
}
