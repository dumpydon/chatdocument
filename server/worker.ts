import { cleanup } from './auth'
import { z } from 'zod'
import { httpServerHandler } from 'cloudflare:node'
import { env } from 'cloudflare:workers'
import type { InferEnv } from 'cf/config'
import type config from '../cloudflare.config'
import { createApp } from './app'
declare global {
  namespace Cloudflare {
    interface Env extends InferEnv<typeof config.worker> {}
  }
}
const app = createApp(env.DB, async (system, prompt) => {
  const result = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt },
    ],
    temperature: 0,
    max_tokens: 1100,
  })
  if (typeof result === 'string') return result
  if ('response' in result && typeof result.response === 'string') return result.response
  const completion = z
    .object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })) })
    .safeParse(result)
  if (completion.success && completion.data.choices.length)
    return completion.data.choices[0].message.content
  if ('response' in result && typeof result.response === 'object')
    return JSON.stringify(result.response)
  console.error({ event: 'unexpected_ai_format', fields: Object.keys(result).slice(0, 12) })
  throw Error('Missing response')
})
app.listen(3000)
const http = httpServerHandler(3000)
export default { fetch: http.fetch, scheduled: () => cleanup(env.DB) }
