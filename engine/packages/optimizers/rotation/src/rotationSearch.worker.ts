import { SandboxStorage } from '@genshin-optimizer/common/database'
import { isOutOfMemory } from '@genshin-optimizer/common/util'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type {
  RotationSearchCommand,
  RotationSearchReply,
} from './rotationSearchPool'
import { rotationScorer } from './rotationSearchScore'

/*
 * A rotation search's player (see `rotationSearchPool`): the page's database, copied once
 * (`data`), the search's builds (`setup`), and the rotations it is sent played with them
 */
let database: ArtCharDatabase | undefined
let dataKey: string | undefined
let setupKey: string | undefined
let play: ReturnType<typeof rotationScorer> | undefined
let failed: string | undefined

const post = (reply: RotationSearchReply) => self.postMessage(reply)

/** Out of memory it fails as a whole: a rotation it can't play then is another worker's to play */
function endIfFull(e: unknown) {
  if (isOutOfMemory(e)) throw e
}
function messageOf(e: unknown) {
  endIfFull(e)
  return String((e as Error)?.message ?? e)
}

self.onmessage = ({ data }: MessageEvent<RotationSearchCommand>) => {
  switch (data.type) {
    case 'data':
      database = undefined
      dataKey = undefined
      setupKey = undefined
      play = undefined
      failed = undefined
      try {
        database = new ArtCharDatabase(
          data.dbIndex,
          new SandboxStorage(data.entries)
        )
        dataKey = data.key
      } catch (e) {
        failed = messageOf(e)
      }
      return
    case 'setup':
      if (!database) return
      setupKey = data.key
      try {
        failed = undefined
        play = rotationScorer(database, data.setup)
      } catch (e) {
        failed = messageOf(e)
        play = undefined
      }
      return
    case 'play': {
      // (a setup that failed, or a database that did not load: sent again, it would fail again)
      if (failed && (setupKey === data.key || !database))
        return post({ type: 'error', id: data.id, message: failed })
      if (!play || setupKey !== data.key || dataKey !== data.dataKey)
        return post({ type: 'missing', id: data.id })
      const player = play
      post({
        type: 'played',
        id: data.id,
        scores: data.plays.map(({ text, ...options }) => {
          try {
            return player(text, options)
          } catch (e) {
            endIfFull(e)
            return undefined
          }
        }),
      })
      return
    }
  }
}
