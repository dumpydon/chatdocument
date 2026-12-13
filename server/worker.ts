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
  throw Error('Missing response')
})
app.listen(3000)
export default httpServerHandler(3000)
