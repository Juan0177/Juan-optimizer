import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmMeasuredEnergy, withMeasuredEnergy } from '../kqmEnergy'

const members: CharacterKey[] = ['Mavuika', 'Citlali', 'Xilonen', 'Bennett']
const text =
  'Mavuika E -> Bennett E -> Xilonen E N2 -> Bennett Q -> Citlali E Q N1 -> Mavuika E C Q CD C3F D CF D CF D CD C2 D -> Mavuika'

describe('a member’s artifacts found again at another standard', () => {
  // (the more CRIT a Favonius holder has, the sooner its particles come, and the more Energy
  // Recharge a teammate can need: a start without rolls asks less than any build)
  it('are a build with its rolls, also where the first one found leaves a teammate short of Energy', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    const teamId = database.teams.new({
      loadoutData: members.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    const team = teamOptMembers(database, teamId)
    const replayOf = (teamOpt: TeamOpt) =>
      writtenKqmReplay({
        database,
        teamId,
        members: team,
        gender: 'F',
        names: members.map((key) => ({ characterKey: key, name: key })),
        teamOpt,
        text,
        opener: '',
        timing: { edits: {} },
        frameData: {},
      })!
    const base = initTeamOpt()
    const own: TeamOpt = {
      ...base,
      kqm: { ...base.kqm!, energySource: 'calculator' },
    }
    const teamOpt = withMeasuredEnergy(
      own,
      await kqmMeasuredEnergy({
        members: team,
        teamOpt: own,
        replay: replayOf(own),
      })
    )
    const run = { database, teamId, gender: 'F', inline: true } as const
    const result = (await optimizeTeamKqm({
      ...run,
      teamOpt,
      replay: replayOf(teamOpt),
    }))!
    expect(result.builds.Xilonen!.weapon.key).toBe('FavoniusSword')
    const top = (await optimizeTeamKqm({
      ...run,
      teamOpt: {
        ...teamOpt,
        attacks: result.played!.attacks,
        kqm: { ...teamOpt.kqm!, memberStandards: { Xilonen: 'top' } },
      },
      from: result.builds,
      only: ['Xilonen'],
      initialPlayed: result.played,
      maxRounds: 1,
      summaryOnly: true,
    }))!
    expect(Object.keys(top.builds.Xilonen!.rolls)).not.toEqual([])
    expect(top.after.total).toBeGreaterThan(result.after.total)
    // (found again with the Energy Recharge that build asks for)
    expect(top.after.unmet).toEqual({})
  }, 120_000)
})
