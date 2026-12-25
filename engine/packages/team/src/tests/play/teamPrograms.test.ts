/** Which of a run's rotations share one calculation of the team, and which get their own */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  LoadoutDatum,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { TeamSetup } from '../../teamPrograms'
import { createTeamPrograms } from '../../teamPrograms'

const members = ['Bennett', 'Xiangling'] as const
const weapon = (
  location: (typeof members)[number],
  key: WeaponKey
): ICachedWeapon => ({
  id: `${location}-${key}`,
  key,
  level: 90,
  ascension: 6,
  refinement: 1,
  location,
  lock: false,
})

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const ids = members.map((key) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    return database.teamChars.new(key)
  })
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const worn = {
    Bennett: weapon('Bennett', 'SkywardBlade'),
    Xiangling: weapon('Xiangling', 'TheCatch'),
  }
  const team = (): TeamSetup => ({
    teamId,
    gender: 'F',
    settings: {},
    weapons: { Bennett: [worn.Bennett], Xiangling: [worn.Xiangling] },
  })
  return { programOf: createTeamPrograms(database), team, worn }
}
/** Her Bursts, each with Bennett's Burst on or off, and with this passive of a set */
const play = (
  bursts: ('on' | '')[],
  passive?: string,
  path = ['NoblesseOblige', 'set4']
): TeamOpt['attacks'] => ({
  Xiangling: bursts.map((value) => ({
    path: ['burst', 'dmgNado'],
    hits: 1,
    hitMode: 'avgHit',
    states: [
      { owner: 'Bennett', path: ['Bennett', 'burst'], value },
      ...(passive ? [{ owner: 'Bennett' as const, path, value: passive }] : []),
    ],
  })),
})

describe('a run’s team programs', () => {
  it('one for the rotations that have the same buffs in the same states', () => {
    const { programOf, team, worn } = setup()
    const run = team()
    const both = programOf(run, play(['on', '']), worn)
    expect(both).toBeDefined()
    expect(programOf(run, play(['']), worn)).toBe(both)
    expect(programOf(run, play(['on', 'on']), worn)).toBe(both)
  })

  it('another for a rotation with a new state, which has those of the earlier ones too', () => {
    const { programOf, team, worn } = setup()
    const run = team()
    // (a buff that is off needs no state of its own)
    const [first, second] = [play(['on', '']), play([''], '4')]
    const one = programOf(run, first, worn)
    const other = programOf(run, second, worn)
    expect(other).toBeDefined()
    expect(other).not.toBe(one)
    expect(programOf(run, first, worn)).toBe(other)
    expect(programOf(run, second, worn)).toBe(other)
    expect(programOf(run, play(['on'], '4'), worn)).toBe(other)
  })

  it('the same whatever count a buff has, and another for one that is no count', () => {
    const { programOf, team, worn } = setup()
    const run = team()
    const song = (healing: string) =>
      play(['on', ''], healing, ['SongOfDaysPast', 'healing'])
    const one = programOf(run, play(['on', '']), worn)
    expect(one).toBeDefined()
    for (const healing of ['1000', '7000', '15000', '0'])
      expect(programOf(run, song(healing), worn)).toBe(one)
    const other = programOf(run, song('16000'), worn)
    expect(other).toBeDefined()
    expect(other).not.toBe(one)
  })

  it('the same for a buff it does not know that is off', () => {
    const { programOf, team, worn } = setup()
    const run = team()
    const one = programOf(run, play(['on', '']), worn)
    expect(programOf(run, play(['on'], ''), worn)).toBe(one)
  })

  it('others once a member may hold one more weapon, and for another setup', () => {
    const { programOf, team, worn } = setup()
    const run = team()
    const attacks = play(['on'])
    const one = programOf(run, attacks, worn)
    const more = { ...worn, Bennett: weapon('Bennett', 'TheFlute') }
    const larger = programOf(run, attacks, more)
    expect(larger).not.toBe(one)
    // (it has both weapons)
    expect(programOf(run, attacks, worn)).toBe(larger)
    expect(programOf(team(), attacks, worn)).not.toBe(larger)
  })
})
