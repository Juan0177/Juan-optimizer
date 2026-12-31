import { kqmWeapons } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { beforeAll, describe, expect, it } from 'vitest'
import { agentTools } from '../catalog'
import type { FillInput } from '../catalog/inputs'
import { fillText } from '../fill'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { standardTeam } from '../standardBuilds'
import { askedTeam, teamInputOf } from '../team'
import { englishText } from './englishText'
import { named } from './testAgent'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})

const team = (fill?: FillInput) =>
  askedTeam(
    agentTools.simulate_team.input.parse({
      members: named('Hu Tao', 'Yelan'),
      rotation: 'Yelan E Q N1 -> Hu Tao E 6[N2 CA D]',
      ...(fill && { fill }),
    }),
    names,
    undefined as never
  )
const settings = (fill?: FillInput, everyWeaponOf?: CharacterKey) =>
  standardTeam(team(fill), names, { everyWeaponOf }).teamOpt.kqm!
const weaponsOf = (
  key: CharacterKey,
  fill?: FillInput,
  everyWeaponOf?: CharacterKey
) =>
  Object.fromEntries(
    kqmWeapons(key, settings(fill, everyWeaponOf)).map((weapon) => [
      weapon.key,
      weapon.refinement,
    ])
  )

describe('how missing builds are chosen', () => {
  it('is as on the KQM tab where nothing is said', () => {
    expect(weaponsOf('HuTao')).toEqual(
      Object.fromEntries(
        kqmWeapons('HuTao', defaultTeamOptKqm).map((weapon) => [
          weapon.key,
          weapon.refinement,
        ])
      )
    )
    expect(settings()).not.toHaveProperty('standard')
    expect(settings()).not.toHaveProperty('excludedSets')
  })

  it('are made for the levels given', () => {
    const at = (level?: number) =>
      standardTeam(
        askedTeam(
          agentTools.simulate_team.input.parse({
            members: [
              { character: 'Hu Tao', ...(level && { level }) },
              { character: 'Yelan' },
            ],
            rotation: 'Yelan E Q N1 -> Hu Tao E 6[N2 CA D]',
          }),
          names,
          undefined as never
        ),
        names
      ).teamOpt.kqm!.levels
    expect(at()).toBeUndefined()
    expect(at(90)).toBeUndefined()
    expect(at(95)).toEqual({ HuTao: 95 })
    expect(at(100)).toEqual({ HuTao: 100 })
  })

  it('takes limited weapons for all, or only for the one ranked', () => {
    expect(weaponsOf('HuTao')).not.toHaveProperty('StaffOfHoma')
    expect(weaponsOf('HuTao', { limitedWeapons: true })).toHaveProperty(
      'StaffOfHoma',
      1
    )
    expect(weaponsOf('HuTao', {}, 'HuTao')).toHaveProperty('StaffOfHoma')
    expect(weaponsOf('Yelan', {}, 'HuTao')).not.toHaveProperty('AquaSimulacra')
    expect(
      weaponsOf('Yelan', { limitedWeapons: true }, 'HuTao')
    ).toHaveProperty('AquaSimulacra')
  })

  it('leaves weapons and sets out, whoever is ranked', () => {
    const fill = { leaveOut: ['Dragon’s Bane', 'Fav Bow', 'Emblem'] }
    for (const ranked of [undefined, 'HuTao'] as const) {
      expect(weaponsOf('HuTao', fill, ranked)).not.toHaveProperty('DragonsBane')
      expect(weaponsOf('Yelan', fill, ranked)).not.toHaveProperty(
        'FavoniusWarbow'
      )
      expect(settings(fill, ranked).excludedSets).toEqual([
        'EmblemOfSeveredFate',
      ])
    }
    expect(() => team({ leaveOut: ['Sword of Nothing at All'] })).toThrow(
      'No weapon or artifact set is called'
    )
  })

  it('has the refinements and the artifacts asked for', () => {
    const fill: FillInput = {
      artifacts: 'great',
      limitedWeapons: true,
      refinements: { limited5: 5, battlePass: 3 },
    }
    expect(weaponsOf('HuTao', fill)).toMatchObject({
      StaffOfHoma: 5,
      Deathmatch: 3,
      PrimordialJadeWingedSpear: 1,
    })
    expect(settings(fill).standard).toBe('great')
  })

  it('goes along with a team that is given back, and is told', () => {
    const fill: FillInput = {
      artifacts: 'top',
      leaveOut: ['Dragon’s Bane', 'Emblem of Severed Fate'],
      refinements: { standard5: 2 },
    }
    const asked = team(fill)
    expect(teamInputOf(asked, names).fill).toEqual({
      ...fill,
      leaveOut: ["Dragon's Bane", 'Emblem of Severed Fate'],
    })
    expect(fillText(asked.fill!, names)).toMatch(
      /top artifacts .*without Dragon's Bane, Emblem of Severed Fate/
    )
  })
})
