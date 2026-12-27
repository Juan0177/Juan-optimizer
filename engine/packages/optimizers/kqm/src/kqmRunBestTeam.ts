import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { buildId } from './kqmArtifacts'
import type { KqmLostTeams } from './kqmLostTeams'
import type { KqmRunPlays } from './kqmRunPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling } from './kqmRunSettling'
import { SETTLE_AGAIN } from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import { better } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>
type Settled = { builds: Team; score: Score | undefined }

const wins = (a: Settled, b: Settled) =>
  !!a.score && (!b.score || better(a.score, b.score))

/**
 * The best team so far. Gear can change the rotation, and what a team is worth on another one's
 * play may not hold: each is judged as it plays itself.
 */
export function createKqmRunBestTeam(
  {
    exactTimeNow,
    optimized,
  }: Pick<KqmRunSettings, 'exactTimeNow' | 'optimized'>,
  { builds }: Pick<KqmRunProblems, 'builds'>,
  {
    descent,
    lastChange,
    lastReplayed,
    settled,
  }: Pick<
    KqmRunSearches,
    'descent' | 'lastChange' | 'lastReplayed' | 'settled'
  >,
  {
    settleShort,
    take,
    teamScore,
  }: Pick<KqmRunSettling, 'settleShort' | 'take' | 'teamScore'>,
  { replayFor }: Pick<KqmRunPlays, 'replayFor'>,
  { loseGear, loseTeam }: Pick<KqmLostTeams, 'loseGear' | 'loseTeam'>
) {
  /** The builds with their score (damage per second: plays differ in length) */
  const scored = async (): Promise<Settled> => {
    const score = await teamScore(builds)
    const time = exactTimeNow()
    return {
      builds: { ...builds },
      score: score && time ? { ...score, total: score.total / time } : score,
    }
  }
  /**
   * On the builds' own play, whoever it leaves short of Energy Recharge takes more of it: what a
   * better team lacks for its play is no reason to turn it down
   */
  const settleOnPlay = async () => {
    for (let n = 0; n < SETTLE_AGAIN; n++) {
      const { changes } = descent
      await settleShort()
      if (descent.changes === changes || !(await replayFor(builds, true)))
        return
    }
  }
  /**
   * When the builds still play differently from the rotation played last (gear that changes the
   * play can flip two builds, each the better on the other's play): the better one kept, with its
   * play
   */
  const settlePlay = async () => {
    const last = lastReplayed.value
    if (optimized.some(({ characterKey: ck }) => !last[ck])) return
    // (only a play that changes with them can flip the builds)
    if (!(await replayFor(builds, true))) return
    await settleOnPlay()
    const now = await scored()
    Object.assign(builds, last)
    await replayFor(builds, true)
    const then = await scored()
    const keepLast = wins(then, now)
    const [kept, lost] = keepLast ? [then, now] : [now, then]
    loseGear(lost.builds, kept.builds)
    if (!keepLast) {
      Object.assign(builds, now.builds)
      await replayFor(builds, true)
      return
    }
    for (const { characterKey: ck } of optimized)
      if (buildId(now.builds[ck]!) !== buildId(then.builds[ck]!)) {
        lastChange[ck] = ++descent.changes
        delete settled[ck]
      }
  }

  const takeTeam = async (state: Team) => {
    take(state)
    await replayFor(builds, true)
  }
  /** The builds make way for `state` where that is better, each on its own play */
  const takeBetter = async (state: Team) => {
    const now = await scored()
    await takeTeam(state)
    if (wins(await scored(), now)) return true
    await takeTeam(now.builds)
    return false
  }
  let accepted: Settled | undefined
  let adopted: Settled | undefined
  let takenAs: Team[] = []
  /** A better team a pass takes, as it was found: its rounds and its play move it on */
  const noteTaken = () => {
    takenAs.push({ ...builds })
  }
  /** After them, before the pass goes on: the best of those it takes is kept */
  const noteAdopted = async () => {
    const now = await scored()
    if (!adopted || wins(now, adopted)) adopted = now
  }
  /**
   * The best of the team before a pass, the best one it took and the one it ended on: what follows
   * a find can drift away from it. True when that is the team before, whose rankings still hold.
   */
  const keepBestTeam = async () => {
    const now = await scored()
    const before = accepted
    const taken = adopted
    const lost = takenAs
    adopted = undefined
    takenAs = []
    accepted = now
    if (!before?.score) return false
    // (the first rounds with everything the run may use: from the team it had settled on)
    if (!taken) {
      if (wins(before, now)) {
        await takeTeam(before.builds)
        accepted = before
      }
      return false
    }
    if (wins(now, before) && !wins(taken, now)) return false
    await takeTeam(taken.builds)
    await settleOnPlay()
    const real = await scored()
    accepted = before
    if (wins(now, accepted)) accepted = now
    if (wins(real, accepted)) accepted = real
    if (accepted !== real) await takeTeam(accepted.builds)
    if (accepted === now) return false
    // (a look would only find them again)
    for (const team of lost) loseTeam(team)
    if (accepted === real) return false
    loseTeam(taken.builds)
    return true
  }

  return { keepBestTeam, noteAdopted, noteTaken, settlePlay, takeBetter }
}
