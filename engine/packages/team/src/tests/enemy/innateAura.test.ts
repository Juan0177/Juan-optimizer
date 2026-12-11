import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { AuraTrace, SimGear } from '@genshin-optimizer/engine/sim'
import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InnateAura } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
  keepCustomEnemy,
  restoreCustomEnemy,
  validateTeamEnemy,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { itemConditionals } from '../../itemConditionals'
import { memberCtx } from '../../ruleConditionals'
import { tabEnemyInnateAura } from '../../teamEnemy'

/** A team's rotation played twice (both kept: the reactions of a short rotation come early), on an
 * enemy with its own element or none */
const play = (
  team: CharacterKey[],
  rotation: string,
  innateAura: InnateAura | undefined,
  more: {
    gear?: Partial<Record<CharacterKey, SimGear>>
    freezeImmune?: boolean
    auraTrace?: (entry: AuraTrace) => void
  } = {}
) =>
  simulateRotation({
    rotation: parseRotation(
      rotation,
      team.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members: team,
    elements: Object.fromEntries(team.map((m) => [m, getCharEle(m)])) as never,
    constellations: {},
    repeats: 2,
    keep: 'all',
    auraTimeline: true,
    innateAura,
    ...more,
  })
type Sim = ReturnType<typeof play>
const marks = (sim: Sim, reaction: string) =>
  sim.hits.filter((h) => h.path[0] === '_reaction' && h.path[1] === reaction)
const reactionHits = (sim: Sim, node: string) =>
  sim.hits.filter((h) => h.path[0] === 'reaction' && h.path[1] === node)
const statesOf = (sim: Sim, characterKey: CharacterKey, path: string) =>
  new Set(
    sim.hits
      .filter(
        (h) => h.characterKey === characterKey && !h.path[0].startsWith('_')
      )
      .flatMap((h) => h.states ?? [])
      .filter((s) => s.path.join('.') === path)
      .map((s) => s.value)
  )

describe('an enemy with its own element (a Hydro Slime’s Hydro: the game’s ElementState)', () => {
  it('reacts with every hit that applies an element, and keeps its own', () => {
    const applications: AuraTrace[] = []
    const sim = play(['Xiangling'], 'Xiangling E Q N3', 'hydro', {
      auraTrace: (entry) => applications.push(entry),
    })
    expect(applications.length).toBeGreaterThan(5)
    expect(applications.every((a) => a.reacted)).toBe(true)
    expect(applications.every((a) => a.after['hydro'] > 0)).toBe(true)
    expect(applications.every((a) => !('pyro' in a.after))).toBe(true)
    // (the hits a rotation keeps: the engine plays on past its end, so its last auras run out)
    const end = Math.max(...sim.hits.map((h) => h.t))
    const kept = applications.filter((a) => a.t <= end)
    const vaporized = sim.hits.filter((h) => h.reaction === 'vaporize')
    expect(vaporized.map((h) => `${h.t} ${h.label}`)).toEqual(
      kept.map((a) => `${a.t} ${a.label}`)
    )
    expect(sim.auras!.every((a) => 'hydro' in a.auras)).toBe(true)
    // (none: nothing for the Pyro to react with)
    const plain = play(['Xiangling'], 'Xiangling E Q N3', undefined)
    expect(plain.hits.some((h) => h.reaction)).toBe(false)
  })

  it('does not react with its own element applied again', () => {
    const applications: AuraTrace[] = []
    const sim = play(['Xingqiu'], 'Xingqiu E Q N3', 'hydro', {
      auraTrace: (entry) => applications.push(entry),
    })
    expect(applications.length).toBeGreaterThan(0)
    expect(applications.some((a) => a.reacted)).toBe(false)
    expect(sim.hits.some((h) => h.path[0] === '_reaction')).toBe(false)
    expect(
      sim.auras!.every((a) => Object.keys(a.auras).join() === 'hydro')
    ).toBe(true)
  })

  it('freezes with Cryo on Hydro and with Hydro on Cryo, unless it can’t be frozen', () => {
    const cryoOnHydro = marks(play(['Kaeya'], 'Kaeya E Q', 'hydro'), 'frozen')
    expect(cryoOnHydro.length).toBeGreaterThan(0)
    expect(cryoOnHydro.every((h) => !h.noFrozen)).toBe(true)
    const immune = marks(
      play(['Kaeya'], 'Kaeya E Q', 'hydro', { freezeImmune: true }),
      'frozen'
    )
    expect(immune.length).toBeGreaterThan(0)
    expect(immune.every((h) => h.noFrozen)).toBe(true)
    // (no member owns the enemy's Cryo: it freezes all the same)
    const hydroOnCryo = play(['Xingqiu'], 'Xingqiu E Q N3', 'cryo')
    expect(marks(hydroOnCryo, 'frozen').length).toBeGreaterThan(0)
    expect(hydroOnCryo.auras!.some((a) => 'frozen' in a.auras)).toBe(true)
  })

  it('is Electro-Charged while a member’s Electro lasts on its Hydro', () => {
    const sim = play(['Fischl'], 'Fischl E', 'hydro')
    expect(marks(sim, 'electroCharged').length).toBeGreaterThan(0)
    expect(reactionHits(sim, 'electrocharged').length).toBeGreaterThan(0)
    expect(sim.auras!.some((a) => 'electro' in a.auras)).toBe(true)
  })

  it('Swirls, Crystallizes, Quickens and Blooms with its element', () => {
    expect(
      marks(play(['Sucrose'], 'Sucrose E N3', 'pyro'), 'pyroSwirl').length
    ).toBeGreaterThan(0)
    expect(
      marks(play(['Noelle'], 'Noelle E N3', 'electro'), 'crystallize').length
    ).toBeGreaterThan(0)
    const quicken = play(['Nahida'], 'Nahida E N3', 'electro')
    expect(marks(quicken, 'quicken').length).toBeGreaterThan(0)
    expect(quicken.hits.some((h) => h.reaction === 'spread')).toBe(true)
    expect(
      marks(play(['Nahida'], 'Nahida E N3', 'hydro'), 'bloom').length
    ).toBeGreaterThan(0)
  })

  it('keeps Burning with its own Dendro as the fuel', () => {
    const sim = play(['Xiangling'], 'Xiangling E Q N3', 'dendro')
    expect(marks(sim, 'burning').length).toBeGreaterThan(0)
    expect(reactionHits(sim, 'burning').length).toBeGreaterThan(10)
    expect(sim.auras!.every((a) => 'dendro' in a.auras)).toBe(true)
  })

  it('counts for the effects of hits that land on an aura (Cryo resonance, Blizzard Strayer, Lavawalker, Thundersoother)', () => {
    const cryo = play(['Kaeya'], 'Kaeya E Q N3', 'cryo', {
      gear: { Kaeya: { sets: { BlizzardStrayer: 4 } } },
    })
    expect(statesOf(cryo, 'Kaeya', 'BlizzardStrayer.state')).toEqual(
      new Set(['cryo'])
    )
    expect(
      cryo.hits
        .filter((h) => h.characterKey === 'Kaeya' && !h.path[0].startsWith('_'))
        .every((h) =>
          h.states?.some(
            (s) => s.path.join('.') === 'resonance.ShatteringIce' && s.value
          )
        )
    ).toBe(true)
    const pyro = play(['Kaeya'], 'Kaeya E Q N3', 'pyro', {
      gear: { Kaeya: { sets: { Lavawalker: 4 } } },
    })
    expect(statesOf(pyro, 'Kaeya', 'Lavawalker.state')).toEqual(new Set(['on']))
    const electro = play(['Xiangling'], 'Xiangling E Q N3', 'electro', {
      gear: { Xiangling: { sets: { Thundersoother: 4 } } },
    })
    expect(statesOf(electro, 'Xiangling', 'Thundersoother.state')).toEqual(
      new Set(['on'])
    )
  })

  it('turns on the effects that need the enemy affected by it, and reactions of a lone member', () => {
    const rule = (innateAura?: InnateAura) =>
      JSON.stringify(
        itemConditionals(
          {
            attacks: ['skill', 'normal'],
            auras: ['pyro', ...(innateAura ? [innateAura] : [])],
            ...(innateAura ? { innateAura } : {}),
            element: 'pyro',
            elements: ['pyro'],
          },
          { sets: ['GildedDreams'], weapons: ['DragonsBane', 'Rainslasher'] }
        ).conditional
      )
    expect(rule()).not.toContain('GildedDreams')
    expect(rule()).toContain('DragonsBane')
    expect(rule()).not.toContain('Rainslasher')
    expect(rule('hydro')).toContain('GildedDreams')
    expect(rule('hydro')).toContain('Rainslasher')
    expect(rule('electro')).toContain('Rainslasher')
  })

  it('is the tab’s enemy’s: the team’s, or on the KQM tab its own', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const teamId = database.teams.new({
      innateAura: 'hydro',
      teamOpt: {
        ...initTeamOpt(),
        kqm: {
          ...defaultTeamOptKqm,
          enemy: { enemyOverride: {}, innateAura: 'cryo' },
        },
      },
    })
    expect(tabEnemyInnateAura(database, teamId)).toBe('hydro')
    expect(tabEnemyInnateAura(database, teamId, true)).toBe('cryo')
    const auras = (kqm: boolean) =>
      memberCtx(database, teamId, 'Xiangling', { attacks: {} }, kqm).auras
    expect(auras(false)).toEqual(['hydro'])
    expect(auras(true)).toEqual(['cryo'])
  })

  it('keeps a valid element in the saved enemy, and with the custom enemy while a boss is set', () => {
    const saved = (innateAura: unknown) =>
      validateTeamEnemy({ enemyOverride: {}, innateAura })?.innateAura
    expect(saved('hydro')).toBe('hydro')
    expect(saved('dendro')).toBe('dendro')
    expect(saved('anemo')).toBeUndefined()
    expect(saved('geo')).toBeUndefined()
    expect(saved('quicken')).toBeUndefined()
    expect(saved(undefined)).toBeUndefined()
    const enemy = validateTeamEnemy({ enemyOverride: {}, innateAura: 'pyro' })!
    keepCustomEnemy(enemy)
    enemy.enemyPreset = 'stygian:1001061:regular'
    delete enemy.innateAura
    restoreCustomEnemy(enemy)
    expect(enemy.innateAura).toBe('pyro')
    expect(validateTeamEnemy(enemy)?.customEnemy).toBeUndefined()
  })
})
