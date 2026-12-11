import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import {
  rotationSamples,
  rotationTemplates,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { expect } from 'vitest'
import { teamOptMembers } from '../../members'
import { writtenEnergy } from '../../writtenEnergy'
import type { WrittenOptions } from '../../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
  simulateWrittenWithPlay,
} from '../../writtenRotation'

/** A template's team at level 90, played as KQM (4 in a row, the last 2) or Team optimize plays it */
export function playArgs(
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
export const data = (played: ReturnType<typeof simulateWritten>) => {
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

type PlayedOnce = {
  played: ReturnType<typeof simulateWritten>
  play: ReturnType<typeof simulateWrittenWithPlay>['play']
  energy: ReturnType<typeof writtenEnergy>
}

export const playedOnce = (args: WrittenOptions): PlayedOnce => {
  const { played, play } = simulateWrittenWithPlay(args)
  const counted = played!.counted?.rotations ?? 2
  const sim = played!.counted?.sim ?? played!.sim!
  return {
    played,
    play,
    energy: writtenEnergy(sim, counted, args, true, false, play),
  }
}

type Template = (typeof rotationTemplates)[number]

/** Cheap templates for every run, one of a kit whose samples outnumber the energy's play */
const FAST = [
  'Eula-RaidenShogun-Rosaria-Zhongli',
  'Mitya-Odette-Valeriy-Sucrose',
  'Nefer-Aino-Nahida-Lauma',
  'Mavuika-Citlali-Xilonen-Bennett',
]

const cases = (templates: Template[]) =>
  templates.flatMap((t) => [
    [t.id, 'kqm', t] as const,
    [t.id, 'team', t] as const,
  ])

export const FAST_PLAY_CASES = cases(
  rotationTemplates.filter((t) => FAST.includes(t.id))
)
export const SLOW_PLAY_CASES = cases(
  rotationTemplates.filter((t) => !FAST.includes(t.id))
)

/** Whether a template's kits need more samples than the energy's play takes */
export const needsOwnSamples = (t: Template) =>
  rotationSamples(t.members, undefined, 32) !==
  rotationSamples(t.members, undefined, 4)

/** Played once for its damage and its energy, a template gives what two plays gave */
export function expectOnePlayMatchesTwo(
  how: 'kqm' | 'team',
  template: Template
) {
  const args = playArgs(template.members, template.text, how)
  const apart = playedApart(args)
  const once = playedOnce(args)
  // (a kit that needs more samples than the energy's play: played apart, as before)
  expect(once.play !== undefined).toBe(!needsOwnSamples(template))
  expect(data(once.played)).toEqual(data(apart.played))
  expect(once.energy).toEqual(apart.energy)
}
