import { bindings, defineConfig, triggers } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'chatdocument',
    compatibilityDate: '2026-12-13',
    entrypoint: './server/worker.ts',
    workersDev: true,
    triggers: [triggers.scheduled({ schedule: '17 * * * *' })],
    env: {
      DB: bindings.d1({ name: 'chatdocument', id: '7d370ea1-6c0c-4284-8df4-5ed4648b3e76' }),
      AI: bindings.ai({ dev: { remote: true } }),
    },
    observability: { enabled: true, traces: { enabled: true, headSamplingRate: 0.1 } },
  },
})
