import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import {
  rotationSamples,
  rotationTemplates,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { writtenKqmReplay } from '../kqmReplay'
import { teamOptMembers } from '../members'
import { writtenEnergy } from '../writtenEnergy'
import type { WrittenOptions } from '../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
  simulateWrittenWithPlay,
} from '../writtenRotation'

/** A template's team at level 90, played as KQM (4 in a row, the last 2) or Team optimize plays it */
function playArgs(
  members: CharacterKey[],
  text: string,
  how: 'kqm' | 'team',
  gear: Partial<Record<CharacterKey, SimGear>> = {}
): WrittenOptions {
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
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  const teamMembers = teamOptMembers(database, teamId)
  const own = simTeamOf(teamMembers, database)
  return {
    text,
    opener: '',
    timing: parseTiming(null),
    frameData: parseFrameData(null),
    team: { ...own, gear: { ...own.gear, ...gear } },
    names: members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members: teamMembers,
    database,
    teamId,
    gender: 'F',
    openerWarning: (w) => w,
    ...(how === 'kqm' && { repeats: 4, keep: 'last2', samples: 32 }),
  }
}

/** What a play gives, without its conditionals' reader (a function made anew each play) */
const data = (played: ReturnType<typeof simulateWritten>) => {
  const { own: _, ...rest } = played!
  return rest
}

/** Played as before: the steady play, then the whole play its energy is tracked over, on its own */
const playedApart = (args: WrittenOptions) => {
  const played = simulateWritten(args)!
  const counted = played.counted?.rotations ?? 2
  const sim = played.counted?.sim ?? played.sim!
  return { played, energy: writtenEnergy(sim, counted, args, true, false) }
}

const playedOnce = (args: WrittenOptions) => {
  const { played, play } = simulateWrittenWithPlay(args)
  const counted = played!.counted?.rotations ?? 2
  const sim = played!.counted?.sim ?? played!.sim!
  return {
    played,
    play,
    energy: writtenEnergy(sim, counted, args, true, false, play),
  }
}

const templates = rotationTemplates.filter((_, i) => i % 4 === 0)

describe('a written rotation played once for its damage and its energy', () => {
  it.each(
    templates.flatMap((t) => [
      [t.id, 'kqm', t],
      [t.id, 'team', t],
    ])
  )(
    'plays and counts as two plays did: %s (%s)',
    (_, how, template) => {
      const args = playArgs(
        template.members,
        template.text,
        how as 'kqm' | 'team'
      )
      const apart = playedApart(args)
      const once = playedOnce(args)
      // (a kit that needs more samples than the energy's play: played apart, as before)
      expect(once.play !== undefined).toBe(
        rotationSamples(template.members, undefined, 32) ===
          rotationSamples(template.members, undefined, 4)
      )
      expect(data(once.played)).toEqual(data(apart.played))
      expect(once.energy).toEqual(apart.energy)
    },
    30_000
  )

  it('plays twice when a Sacrificial weapon resets Skills the energy’s play leaves out', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const gear = { Xingqiu: { weapon: 'SacrificialSword', refinement: 5 } }
    const args = playArgs(members, text, 'kqm', gear)
    expect(simulateWrittenWithPlay(args).play).toBeUndefined()
    // (played without the resets, as the energy is: once)
    const unreset = { ...args, sacrificial: false, timelineOnly: true }
    const once = playedOnce(unreset)
    expect(once.play).toBeDefined()
    expect(data(once.played)).toEqual(data(simulateWritten(unreset)))
  })

  it('drops stale ex-member attack keys carried in teamOpt.attacks', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const args = playArgs(members, text, 'kqm')
    const teamOpt = {
      ...initTeamOpt(),
      attacks: {
        Faruzan: [
          { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' as const },
        ],
      },
    }
    const replay = writtenKqmReplay({
      database: args.database,
      teamId: args.teamId,
      members: args.members,
      gender: args.gender,
      names: args.names,
      teamOpt,
      text: args.text,
      opener: args.opener,
      timing: args.timing,
      frameData: args.frameData,
    })!
    const played = replay({
      constellations: {},
      gear: {},
      overrides: { ownBuild: false },
    })
    expect(played.attacks.Faruzan).toBeUndefined()
    expect(Object.keys(played.attacks).sort()).toEqual([...members].sort())
  })
})
