import { SandboxStorage } from '@genshin-optimizer/common/database'
import { postedError } from '@genshin-optimizer/common/util'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type {
  SensitivityRequest,
  SensitivityResponse,
} from './sensitivityClient'
import { sensitivityJobs } from './sensitivityJobs'

self.onmessage = async ({ data }: MessageEvent<SensitivityRequest>) => {
  const post = (response: SensitivityResponse) => self.postMessage(response)
  try {
    const { dbIndex, entries } = data.snapshot
    const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    const table = sensitivityJobs(database, data.args)
    post({ base: table.base })
    for (const [index, job] of data.jobs.entries())
      post({ index, totals: await table.run(job) })
    post({ done: true })
  } catch (error) {
    post({ error: postedError(error) })
  }
}
