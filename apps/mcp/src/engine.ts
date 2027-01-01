import './node18'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, resolve } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { createEngine } from '@genshin-optimizer/gi/agent'
import type {
  EngineCall,
  EngineReply,
} from '@genshin-optimizer/gi/agent/threads'
import { packagedFile } from './packaged'
import { SITE_URL } from './site'
import type { Machine } from './workers'
import { giveWorkers } from './workers'

/** What an engine that may start threads of its own is started with */
export interface EngineStart {
  machine?: Machine
}

const { machine } = (workerData ?? {}) as EngineStart
if (machine) giveWorkers(machine)

const MAX_FILE_BYTES = 64 * 1024 * 1024

async function readInventoryFile(path: string) {
  const file = resolve(path.trim().replace(/^~(?=$|[/\\])/, homedir()))
  if (extname(file).toLowerCase() !== '.json')
    throw new Error('it is not a .json file.')
  const { size } = await stat(file)
  if (size > MAX_FILE_BYTES) throw new Error('it is larger than 64 MB.')
  return readFile(file, 'utf8')
}

let texts: Promise<Record<string, unknown>> | undefined
const readTexts = async () =>
  JSON.parse(await readFile(packagedFile('texts.json'), 'utf8')) as Record<
    string,
    unknown
  >

/** The engine on the thread it is asked for: what it answers a call goes to `reply` */
export const startEngine = (reply: (reply: EngineReply) => void) =>
  createEngine(
    {
      siteUrl: SITE_URL,
      readFile: readInventoryFile,
      text: async (namespace) => {
        texts ??= readTexts()
        return (await texts)[namespace]
      },
    },
    reply
  )

if (parentPort) {
  const port = parentPort
  const answer = startEngine((reply) => port.postMessage(reply))
  port.on('message', (call: EngineCall) => void answer(call))
}
