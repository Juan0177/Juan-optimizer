import { SandboxStorage } from '@genshin-optimizer/common/database'
import { postedError } from '@genshin-optimizer/common/util'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { WriterMessage } from './writerJobs'
import { runWriterJob } from './writerJobs'

let database: ArtCharDatabase | undefined
let cancelled = false

self.onmessage = async ({ data }: MessageEvent<WriterMessage>) => {
  if ('cancel' in data) {
    cancelled = true
    return
  }
  cancelled = false
  try {
    const { snapshot, job } = data
    if (snapshot)
      database = new ArtCharDatabase(
        snapshot.dbIndex,
        new SandboxStorage(snapshot.entries)
      )
    if (!database) throw new Error('Missing writer database')
    const result = await runWriterJob(database, job, () => cancelled)
    self.postMessage(cancelled ? undefined : result)
  } catch (error) {
    self.postMessage({ failed: postedError(error) })
  }
}
