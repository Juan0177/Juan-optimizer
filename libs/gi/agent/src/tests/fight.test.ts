import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import { beforeAll, describe, expect, it } from 'vitest'
import { agentTools } from '../catalog'
import type { TeamInput } from '../catalog/inputs'
import { fightText, tabRotation } from '../fight'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { askedTeam, teamInputOf, teamJson } from '../team'
import { scratchTeam } from '../teamDatabase'
import { englishText } from './englishText'
import { named } from './testAgent'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})

type Fight = Pick<TeamInput, 'enemy' | 'fight' | 'buffs'>
const asked = (fight: Fight) =>
  askedTeam(
    agentTools.simulate_team.input.parse({
      members: named('Hu Tao', 'Yelan'),
      rotation: 'Yelan E Q N1 -> Hu Tao E 6[N2 CA D]',
      opener: 'Yelan Q E -> Hu Tao E 6[N2 CA D]',
      ...fight,
    }),
    names,
    undefined as never
  )

const everything: Fight = {
  enemy: { boss: 'wavebinder', difficulty: 'fearless', freezeImmune: true },
  fight: {
    mode: 'abyss',
    startingEnergy: 'empty',
    startingHp: { tao: 40 },
    rotationsCounted: 3,
    openerCounted: true,
    playerSkill: 'casual',
    ping: 40,
    enemyParticles: 5,
    clearTime: 70,
    particleLuck: 'worst',
    wardSeconds: 10,
    healSeconds: -1,
    summonDefeated: true,
    blastShield: 'none',
    hitsTaken: 2,
  },
  buffs: { team: { atk_: 20 }, yelan: { burst_dmg_: 30 } },
}

describe('a team’s fight', () => {
  it('is any other where nothing is said of it', () => {
    expect(teamInputOf(asked({}), names)).not.toHaveProperty('enemy')
    expect(
      teamInputOf(asked({ enemy: {}, fight: {}, buffs: {} }), names)
    ).toEqual(teamInputOf(asked({}), names))
    expect(fightText(asked({}), names)).toBe('one level 100 enemy with 10% RES')
  })

  it('reaches both tabs of the team played', () => {
    const team = asked(everything)
    const { database, teamId } = scratchTeam(team, names)
    const saved = database.teams.get(teamId)!
    for (const { enemy, tab } of [
      { enemy: saved, tab: saved.teamOpt! },
      { enemy: saved.teamOpt!.kqm!.enemy!, tab: saved.teamOpt!.kqm! },
    ]) {
      expect(enemy.enemyPreset).toMatch(/^stygian:1013061:/)
      expect(enemy.enemyOverride.enemyLevel).toBe(105)
      expect(startsWithoutEnergy(enemy)).toBe(true)
      expect(enemy.fightSettings).toMatchObject({
        startHp: { HuTao: 40 },
        wardSeconds: 10,
        healSeconds: -1,
        summonDefeated: true,
        blastShield: 'none',
        hitsTaken: 2,
      })
      expect(tab.energyCalculator).toMatchObject({
        enemyParticles: 5,
        clearTime: 70,
        rng: 'worst',
      })
      expect(tab.bonusStats).toEqual({
        team: { atk_: 20 },
        Yelan: { burst_dmg_: 30 },
      })
    }
    expect(tabRotation(team)).toMatchObject({
      opener: team.opener,
      timing: {
        rotations: 3,
        countOpener: true,
        playerSkill: 'casual',
        pingMs: 40,
      },
    })
    expect(fightText(team, names)).toBe(
      'Wavebinder: Stormfang (Fearless, level 105), starting with empty Energy, counted over the first 3 rotations, the opener included, casual play, 40 ms ping, with extra buffs'
    )
  })

  it.each<[string, Fight]>([
    ['all of it', everything],
    ['the Stygian mode', { fight: { mode: 'stygian' } }],
    [
      'an enemy of its own',
      { enemy: { level: 95, resistance: 0, resistances: { pyro: 70 } } },
    ],
    [
      'a boss at a phase',
      { enemy: { boss: 'Tenebrous Papilla', phase: 'weakened' } },
    ],
  ])('comes back as it was given: %s', (_, fight) => {
    const once = asked(fight)
    const again = asked(teamInputOf(once, names))
    expect(teamInputOf(again, names)).toEqual(teamInputOf(once, names))
    expect(teamJson(again, names)).toEqual(teamJson(once, names))
  })

  it('says what is wrong with it', () => {
    const failing = (fight: Fight) => expect(() => asked(fight))
    failing({ enemy: { boss: 'Dvalin' } }).toThrow(
      'No Stygian Onslaught boss is called "Dvalin"'
    )
    failing({ enemy: { boss: 'Wavebinder', level: 100, hp: 5 } }).toThrow(
      'has its own level, hp'
    )
    failing({ enemy: { boss: 'Wavebinder', phase: 'shielded' } }).toThrow(
      'played through all of its phases'
    )
    failing({ enemy: { boss: 'Papilla', phase: 'asleep' } }).toThrow(
      'has no phase "asleep": regular, weakened'
    )
    failing({ enemy: { difficulty: 'dire' } }).toThrow('name it in "boss"')
    failing({ fight: { openerCounted: true } }).toThrow('rotationsCounted')
    failing({ fight: { startingHp: { Bennett: 50 } } }).toThrow(
      '"startingHp" names Bennett, who is not in the team'
    )
    failing({ buffs: { team: { luck: 5 } } }).toThrow(
      'No stat is called "luck"'
    )
  })
})
