import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { prewarmSolver, setGpuPageVisible } from '@genshin-optimizer/gi/solver'
import { createPickHost } from './pickWorker'
import {
  optionsReply,
  progressReports,
  type TeamOptWorkerMessage,
  type TeamOptWorkerReply,
} from './runClient'
import { initStatus } from './runSolver'
import { runTeamOpt } from './runTeam'
import {
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
} from './solveTypes'

const post = (reply: TeamOptWorkerReply) => self.postMessage(reply)
const picks = createPickHost(post)

self.onmessage = async ({ data }: MessageEvent<TeamOptWorkerMessage>) => {
  if ('type' in data) {
    if (data.type === 'visibility') return setGpuPageVisible(data.visible)
    if (data.type === 'openSession') {
      setGpuPageVisible(data.job.visible)
      if (typeof Worker === 'undefined')
        return post({
          type: 'unavailable',
          message: 'Nested workers unavailable',
        })
    }
    return picks.handle(data)
  }
  const req = data
  picks.close()
  if (req.visible !== undefined) setGpuPageVisible(req.visible)
  try {
    if (!req.refreshFrom) {
      if (typeof Worker === 'undefined')
        throw new Error('Nested workers unavailable')
      prewarmSolver()
    }
  } catch (error) {
    post({
      type: 'unavailable',
      message: error instanceof Error ? error.message : String(error),
    })
    return
  }
  const status = initStatus()
  const progress = progressReports(status, post)
  try {
    post({ type: 'ready' })
    const { dbIndex, entries, visible: _v, useSavedAttacks, ...job } = req
    const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    if (useSavedAttacks) {
      const saved = database.teams.get(job.teamId)?.teamOpt
      if (!saved) throw new Error('Missing saved rotation in the team snapshot')
      job.teamOpt = { ...job.teamOpt, attacks: saved.attacks }
    }
    let sent = 0
    const setsSent = new Set<CharacterKey>()
    await runTeamOpt(database, job, status, {
      onStep: progress.atStep,
      onResult: (result) => {
        progress.stop()
        post({ type: 'result', result })
      },
      onOptions: (characterKey, options) =>
        post(optionsReply(characterKey, options, setsSent)),
      onSetOptions: (characterKey, options) => {
        setsSent.add(characterKey)
        post({ type: 'setOptions', characterKey, options })
      },
      onGearComparisons: (comparisons) => {
        post({ type: 'gearComparisons', comparisons: comparisons.slice(sent) })
        sent = comparisons.length
      },
    })
    post({ type: 'done' })
  } catch (error) {
    if (error instanceof TeamOptRequirementsUnmet)
      post({
        type: 'requirements',
        shortfalls: error.shortfalls,
        kept: error.kept,
        pool: error.pool,
      })
    else if (error instanceof TeamOptSetRulesUnmet)
      post({
        type: 'sets',
        characterKeys: error.characterKeys,
        kept: error.kept,
        pool: error.pool,
      })
    else if (error instanceof TeamOptSlotsUnfilled)
      post({ type: 'slots', slots: error.slots, pool: error.pool })
    else
      post({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
        isSettings: error instanceof TeamOptSettingsError,
      })
  } finally {
    progress.stop()
  }
}
