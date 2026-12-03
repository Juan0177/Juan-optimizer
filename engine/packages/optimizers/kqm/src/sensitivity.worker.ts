import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type {
  SensitivityRequest,
  SensitivityResponse,
} from './sensitivityClient'
import { sensitivityJobs } from './sensitivityJobs'

self.onmessage = ({ data }: MessageEvent<SensitivityRequest>) => {
  const post = (response: SensitivityResponse) => self.postMessage(response)
  try {
    const { dbIndex, entries } = data.snapshot
    const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    const table = sensitivityJobs(database, data.args)
    post({ base: table.base })
    data.jobs.forEach((job, index) => post({ index, totals: table.run(job) }))
    post({ done: true })
  } catch (error) {
    post({ error: String((error as Error)?.message ?? error) })
  }
}
