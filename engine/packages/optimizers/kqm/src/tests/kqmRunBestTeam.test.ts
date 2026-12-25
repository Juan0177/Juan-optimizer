import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it, vi } from 'vitest'
import { createKqmLostTeams } from '../kqmLostTeams'
import { createKqmRunBestTeam } from '../kqmRunBestTeam'
import type { KqmBuild } from '../kqmTypes'

type Parts = Parameters<typeof createKqmRunBestTeam>
type Team = Partial<Record<CharacterKey, KqmBuild>>

const ck = 'Furina' as const
const teamOf = (set: ArtifactSetKey, er = 0): Team => ({
  [ck]: {
    weapon: { key: 'FavoniusSword', refinement: 1 },
    sets: { [set]: 4 },
    mains: {},
    rolls: { enerRech_: er },
  } as unknown as KqmBuild,
})
const worn = (team: Team) => {
  const { sets, rolls } = team[ck]!
  return {
    set: Object.keys(sets)[0] as ArtifactSetKey,
    er: rolls.enerRech_ ?? 0,
  }
}

/** By the set worn as the rotation plays: its length, the damage of each set, the ER rolls needed */
type Plays = Partial<
  Record<
    ArtifactSetKey,
    {
      time: number
      damage: Partial<Record<ArtifactSetKey, number>>
      needs?: number
    }
  >
>

/** A member's team, on the play of what she wore last; a roll of Energy Recharge costs 1 damage */
function world(start: Team, plays: Plays, most = 9) {
  const builds = { ...start }
  const descent = { changes: 0 }
  const lastReplayed = { value: { ...start } }
  const lastChange = {}
  const settled = { [ck]: 0 }
  const now = () => plays[worn(lastReplayed.value).set]!
  const take = (team: Team) => {
    if (JSON.stringify(team[ck]) === JSON.stringify(builds[ck])) return
    Object.assign(builds, team)
    descent.changes++
  }
  const replayFor = vi.fn(async () => {
    const played = now()
    lastReplayed.value = { ...builds }
    return now() !== played
  })
  const lost = createKqmLostTeams(builds)
  const best = createKqmRunBestTeam(
    {
      exactTimeNow: () => now().time,
      optimized: [{ characterKey: ck }],
    } as unknown as Parts[0],
    { builds },
    { descent, lastChange, lastReplayed, settled } as unknown as Parts[2],
    {
      settleShort: async () => {
        const { set, er } = worn(builds)
        const { needs = 0 } = now()
        if (er >= needs) return []
        take(teamOf(set, Math.min(needs, most)))
        return needs > most ? [ck] : []
      },
      take,
      teamScore: async (team: Team) => {
        const { set, er } = worn(team)
        const { damage, needs = 0 } = now()
        return {
          total: (damage[set] ?? 0) - er,
          deficit: Math.max(0, needs - er) / 10,
        }
      },
    } as unknown as Parts[3],
    { replayFor } as unknown as Parts[4],
    lost
  )
  return { best, builds, lastReplayed, lost, replayFor, take }
}

const A = 'EmblemOfSeveredFate' as const
const B = 'GoldenTroupe' as const

describe('the best team, each as it plays itself', () => {
  // (each set looks better while the other is worn)
  const flips = (needs: number): Plays => ({
    [A]: { time: 1, damage: { [A]: 100, [B]: 110 } },
    [B]: { time: 1, damage: { [A]: 120, [B]: 105 }, needs },
  })

  it('takes the Energy Recharge that its play asks for before it is judged', async () => {
    const { best, builds, lastReplayed, lost, take } = world(
      teamOf(A),
      flips(3)
    )
    take(teamOf(B))
    await best.settlePlay()
    expect(worn(builds)).toEqual({ set: B, er: 3 })
    expect(lastReplayed.value).toEqual(builds)
    expect(lost.isLost(ck, teamOf(A)[ck]!)).toBe(true)
    expect(lost.isLost(ck, teamOf(B)[ck]!)).toBe(false)
  })

  it('goes back where that costs more, or is out of reach', async () => {
    for (const [needs, most] of [
      [7, 9],
      [3, 1],
    ]) {
      const { best, builds, lastReplayed, lost, take } = world(
        teamOf(A),
        flips(needs),
        most
      )
      take(teamOf(B))
      await best.settlePlay()
      expect(worn(builds)).toEqual({ set: A, er: 0 })
      expect(lastReplayed.value).toEqual(builds)
      expect(lost.isLost(ck, teamOf(B)[ck]!)).toBe(true)
    }
  })

  it('leaves a team that plays as the last one did', async () => {
    const { best, builds, replayFor, take } = world(teamOf(A), flips(3))
    take(teamOf(A, 2))
    await best.settlePlay()
    expect(worn(builds)).toEqual({ set: A, er: 2 })
    expect(replayFor).toHaveBeenCalledTimes(1)
  })

  it('keeps the best team a pass took, though its rounds led away from it', async () => {
    const taken = async (needs: number) => {
      const it = world(teamOf(A), flips(needs))
      expect(await it.best.keepBestTeam()).toBe(false)
      it.take(teamOf(B))
      it.best.noteTaken()
      await it.best.noteAdopted()
      it.take(teamOf(A, 1))
      return { ...it, wentBack: await it.best.keepBestTeam() }
    }
    const held = await taken(3)
    expect(worn(held.builds)).toEqual({ set: B, er: 3 })
    expect(held.wentBack).toBe(false)
    // (the team before is better than what it comes to: its rankings still hold)
    const lost = await taken(7)
    expect(worn(lost.builds)).toEqual({ set: A, er: 0 })
    expect(lost.wentBack).toBe(true)
    expect(lost.lost.isLost(ck, teamOf(B)[ck]!)).toBe(true)
  })
})
