import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamSetup } from '@genshin-optimizer/engine/team'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { type investmentEvaluator, investmentWorker } from './investment'
import type { KqmBuilder } from './kqmBuild'
import { createKqmBuilder } from './kqmBuild'
import type { KqmBuildCommand, KqmBuildReply } from './kqmBuildPool'
import { PLAYS_SENT, Recent, SETUPS_SENT } from './kqmBuildSent'

/*
 * A KQM problem builder & investment evaluator (see `kqmBuildPool`): the page's database, copied
 * once per run (`data`), then builds KQM problems (`createKqmBuilder`) or runs full investment
 * evaluations (`investmentEvaluator`) across parallel worker threads.
 */
let database: ArtCharDatabase | undefined
let key: string | undefined
let build: KqmBuilder | undefined
let setups = new Recent<TeamSetup>(SETUPS_SENT)
let plays = new Recent<TeamOpt['attacks']>(PLAYS_SENT)
let dataError: string | undefined
let replay: ReturnType<typeof writtenKqmReplay>
let replayId: number | undefined
let install: ReturnType<typeof investmentWorker> | undefined
let investment:
  | { id: number; evaluate: ReturnType<typeof investmentEvaluator> }
  | undefined

const post = (reply: KqmBuildReply) => self.postMessage(reply)

self.onmessage = ({ data }: MessageEvent<KqmBuildCommand>) => {
  switch (data.type) {
    case 'data':
      // Release old DB & replay cache references before allocating the new database
      replay = undefined
      replayId = undefined
      database = undefined
      build = undefined
      setups = new Recent(SETUPS_SENT)
      plays = new Recent(PLAYS_SENT)
      key = undefined
      dataError = undefined
      investment = undefined
      install = undefined
      try {
        database = new ArtCharDatabase(
          data.dbIndex,
          new SandboxStorage(data.entries)
        )
        key = data.key
      } catch (e) {
        dataError = String((e as Error)?.message ?? e)
      }
      return
    case 'play': {
      if (dataError)
        return post({ type: 'error', id: data.id, message: dataError })
      if (!database || key !== data.key)
        return post({ type: 'missing', id: data.id })
      try {
        if (data.setup) {
          replay = writtenKqmReplay({
            ...data.setup,
            database,
            members: teamOptMembers(database, data.setup.teamId),
          })
          replayId = data.runId
        }
        if (replayId !== data.runId)
          return post({ type: 'missing', id: data.id })
        post({ type: 'played', id: data.id, played: replay?.(data.input) })
      } catch (e) {
        post({
          type: 'error',
          id: data.id,
          message: String((e as Error)?.message ?? e),
        })
      }
      return
    }
    case 'build': {
      if (dataError)
        return post({ type: 'error', id: data.id, message: dataError })
      if (!database || key !== data.key)
        return post({ type: 'missing', id: data.id })
      const setup = setups.use(data.setup.id, data.setup.value)
      const attacks = plays.use(data.attacks.id, data.attacks.value)
      if (!setup || !attacks) return post({ type: 'missing', id: data.id })
      try {
        build ??= createKqmBuilder(database)
        const built = build(setup, { ...data.settings, attacks })
        // The builder owns these fresh arrays. The page keeps them for retries and other searches.
        const graph = built?.graph
        const transfer = graph
          ? [
              graph.ops,
              graph.starts,
              graph.args,
              graph.constants,
              graph.outputs,
            ]
              .map((a) => a.buffer)
              .filter((b) => b instanceof ArrayBuffer)
          : []
        self.postMessage(
          { type: 'built', id: data.id, built } satisfies KqmBuildReply,
          { transfer }
        )
      } catch (e) {
        post({
          type: 'error',
          id: data.id,
          message: String((e as Error)?.message ?? e),
        })
      }
      return
    }
    case 'releaseInvestment':
      if (investment?.id === data.runId) investment = undefined
      return
    case 'invest': {
      if (dataError)
        return post({ type: 'error', id: data.id, message: dataError })
      if (!database || key !== data.key)
        return post({ type: 'missing', id: data.id })
      if (data.base) {
        install ??= investmentWorker(database)
        investment = { id: data.runId, evaluate: install(data.base) }
      }
      if (!investment || investment.id !== data.runId)
        return post({ type: 'missing', id: data.id })
      void investment
        .evaluate(data.changes)
        .then((result) => post({ type: 'invested', id: data.id, result }))
        .catch((e) =>
          post({
            type: 'error',
            id: data.id,
            message: String((e as Error)?.message ?? e),
          })
        )
      return
    }
  }
}
post({ type: 'ready' })
