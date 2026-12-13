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
const app = createApp(env.DB)
app.listen(3000)
export default httpServerHandler(3000)
