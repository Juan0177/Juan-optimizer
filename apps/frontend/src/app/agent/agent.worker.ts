import { createEngine } from '@genshin-optimizer/gi/agent'
import type { EngineCall } from '@genshin-optimizer/gi/agent/threads'
import type { AgentWorkerStart } from './workerStart'
import { NAMESPACE } from './workerStart'

let answer: ReturnType<typeof createEngine> | undefined

const start = ({ siteUrl, textUrl }: AgentWorkerStart) =>
  createEngine(
    {
      siteUrl,
      howToLoad:
        'They can add it on this site: Settings, or the Import buttons of the Characters and Artifacts pages.',
      text: async (namespace) => {
        const response = await fetch(textUrl.replace(NAMESPACE, namespace))
        if (!response.ok)
          throw new Error(`The game's texts did not load (${response.status})`)
        return response.json()
      },
    },
    (reply) => self.postMessage(reply)
  )

self.onmessage = ({ data }: MessageEvent<AgentWorkerStart | EngineCall>) => {
  if ('textUrl' in data) answer = start(data)
  else void answer?.(data)
}
