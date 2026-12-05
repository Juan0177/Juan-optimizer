import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { RotationScore } from './rotationSearch'
import type {
  RotationSearchCommand,
  RotationSearchReply,
} from './rotationSearchPool'
import type { OpenerPlay } from './rotationSearchScore'
import { rotationScorer } from './rotationSearchScore'

/*
 * A rotation search's player (see `rotationSearchPool`): the page's database, copied once
 * (`data`), the search's builds (`setup`), and the rotations it is sent played with them
 */
let database: ArtCharDatabase | undefined
let dataKey: string | undefined
let setupKey: string | undefined
let play:
  | ((
      text: string,
      swapOffset?: number,
      opener?: OpenerPlay
    ) => RotationScore | undefined)
  | undefined
let failed: string | undefined

const post = (reply: RotationSearchReply) => self.postMessage(reply)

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
        failed = String((e as Error)?.message ?? e)
      }
      return
    case 'setup':
      if (!database) return
      setupKey = data.key
      try {
        failed = undefined
        play = rotationScorer(database, data.setup)
      } catch (e) {
        failed = String((e as Error)?.message ?? e)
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
        scores: data.texts.map((text) => {
          try {
            return player(text, 0, data.opener)
          } catch {
            return undefined
          }
        }),
      })
      return
    }
    case 'verify': {
      // (a setup that failed, or a database that did not load: sent again, it would fail again)
      if (failed && (setupKey === data.key || !database))
        return post({ type: 'error', id: data.id, message: failed })
      if (!play || setupKey !== data.key || dataKey !== data.dataKey)
        return post({ type: 'missing', id: data.id })
      const player = play
      post({
        type: 'verified',
        id: data.id,
        scores: data.texts.map((text) =>
          data.offsets.map((offset) => {
            try {
              return player(text, offset)
            } catch {
              return undefined
            }
          })
        ),
      })
      return
    }
  }
}
