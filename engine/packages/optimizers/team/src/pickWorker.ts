import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamOptPickReply, TeamOptPickRequest } from './pickClient'
import { initStatus, teamOptSolver } from './runSolver'
import { teamOptResultSession } from './runTeam'
import type { TeamOptSession } from './solveTypes'

/** The worker's side of `pickClient`: a result's team, and the picks on it */
export function createPickHost(post: (reply: TeamOptPickReply) => void) {
  let session: Promise<TeamOptSession | undefined> | undefined
  const running = new Set<number>()

  const work = async (
    request: Exclude<TeamOptPickRequest, { type: 'cancelPick' }>
  ): Promise<TeamOptPickReply> => {
    const { id } = request
    const isCancelled = () => !running.has(id)
    switch (request.type) {
      case 'openSession': {
        const { dbIndex, entries, visible, useSavedAttacks, ...job } =
          request.job
        void visible
        const database = new ArtCharDatabase(
          dbIndex,
          new SandboxStorage(entries)
        )
        if (useSavedAttacks) {
          const saved = database.teams.get(job.teamId)?.teamOpt
          if (!saved)
            throw new Error('Missing saved rotation in the team snapshot')
          job.teamOpt = { ...job.teamOpt, attacks: saved.attacks }
        }
        session = teamOptResultSession(
          database,
          job,
          request.result,
          teamOptSolver(initStatus(), job.maxWorkers, () => {})
        )
        return { type: 'sessionOpen', id, best: (await session)?.best }
      }
      case 'pick': {
        const picked = await (await session)?.pick(
          request.picks,
          request.characterKey,
          {
            isCancelled,
            onFigures: (view) =>
              !isCancelled() && post({ type: 'pickFigures', id, view }),
          }
        )
        return { type: 'picked', id, picked }
      }
      case 'rankPick': {
        const rankings = await (await session)?.rankings(
          request.team,
          request.characterKey,
          request.pick,
          isCancelled,
          request.scope
        )
        return { type: 'pickRanked', id, rankings }
      }
    }
  }

  return {
    async handle(request: TeamOptPickRequest) {
      if (request.type === 'cancelPick') {
        running.delete(request.id)
        return
      }
      const { id } = request
      running.add(id)
      try {
        const reply = await work(request)
        if (running.has(id)) post(reply)
      } catch (error) {
        if (running.has(id))
          post({
            type: 'pickError',
            id,
            message: error instanceof Error ? error.message : String(error),
          })
      } finally {
        running.delete(id)
      }
    },
    /** The worker is used for a run: what the picks held goes */
    close() {
      session = undefined
      running.clear()
    },
  }
}
