import {
  stygianBosses,
  stygianEnemy,
  stygianPresetKey,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { Team, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { statName } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { kqmRunNotes } from './kqmRunNotes'

/** i18next's: a key's default text, its values put in */
const t = ((key: string, options?: string | Record<string, unknown>) => {
  if (typeof options === 'string') return options
  const text = (options?.['defaultValue'] as string | undefined) ?? key
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => String(options?.[k] ?? ''))
}) as unknown as TFunction

const team = (kqm: TeamOptKqm = {}, own: Partial<Team> = {}): Team =>
  ({
    enemyOverride: {},
    ...own,
    teamOpt: { kqm },
  }) as unknown as Team
const notes = (
  kqm?: TeamOptKqm,
  own?: Partial<Team>,
  timing: Parameters<typeof kqmRunNotes>[0]['timing'] = { edits: {} }
) =>
  kqmRunNotes({
    t,
    team: team(kqm, own),
    timing,
    charName: (k: CharacterKey) => k,
    keys: ['Furina', 'Fischl', 'Bennett'],
  })
const calculator = (enemyParticles: number) =>
  ({ enemyParticles }) as TeamOptKqm['energyCalculator']
const boss = stygianBosses[0]!

describe('what a KQM family was run under', () => {
  it('says only the standard, the rotations counted and the enemy’s level by default (the Abyss unsaid)', () => {
    expect(notes()).toEqual([
      'KQM Standard · Talents 10/10/10',
      'Steady DPS (rot 3–4)',
      'Enemy Lv. 100',
    ])
    expect(
      notes(
        { talents: 10, energyCalculator: calculator(9) },
        {},
        { edits: {}, rotations: 6 }
      )
    ).toEqual(['KQM Standard · Talents 10/10/10', 'First 6', 'Enemy Lv. 100'])
    expect(notes({ talents: 9 })[0]).toBe('KQM Standard · Talents 9/9/9')
  })

  it('names the members shown who are above level 90, after the standard', () => {
    expect(notes({ levels: { Fischl: 95, Furina: 100, Bennett: 95 } })).toEqual(
      [
        'KQM Standard · Talents 10/10/10',
        'Lv. 95: Fischl, Bennett · Lv. 100: Furina',
        'Steady DPS (rot 3–4)',
        'Enemy Lv. 100',
      ]
    )
    // (one no longer in any team shown is not said; everyone at one level: no names)
    expect(notes({ levels: { Xilonen: 100 } })).toHaveLength(3)
    expect(notes({ levels: { Fischl: 95, Furina: 95, Bennett: 95 } })[1]).toBe(
      'Lv. 95'
    )
  })

  it('says Stygian Onslaught as one note more, and a start unlike its empty one', () => {
    const stygian = {
      energyCalculator: calculator(0),
      enemy: { enemyOverride: {}, fightSettings: { fullEnergy: false } },
    }
    expect(notes(stygian)).toEqual([
      'KQM Standard · Talents 10/10/10',
      'Steady DPS (rot 3–4)',
      'Stygian Onslaught (Enemy particles 0)',
      'Enemy Lv. 100',
    ])
    expect(
      notes({
        ...stygian,
        enemy: { enemyOverride: {}, fightSettings: { fullEnergy: true } },
      })
    ).toContain('Full Energy at the start')
  })

  it('says an Abyss fight started empty, and enemy particles set by hand (none with ER typed in)', () => {
    const empty = notes({
      energyCalculator: calculator(9),
      enemy: { enemyOverride: {}, fightSettings: { fullEnergy: false } },
    })
    expect(empty).toContain('No Energy at the start')
    expect(notes({ energyCalculator: calculator(5) })).toContain(
      'Enemy particles 5'
    )
    const typed = notes({
      energyCalculator: calculator(5),
      energySource: 'manual',
    })
    expect(typed).toContain('ER typed in')
    expect(typed.join()).not.toMatch(/particles/)
  })

  it('names a boss (its RES its own) and a freeze set otherwise than its', () => {
    const enemyOverride = stygianEnemy(boss.id, boss.main, 95)
    const enemyPreset = stygianPresetKey(boss.id, boss.main)
    const shown = notes({
      enemy: { enemyOverride, enemyPreset, freezeImmune: !boss.freezeImmune },
    })
    expect(shown).toContain(`${boss.id} Lv. 95`)
    expect(shown.join()).not.toMatch(/RES/)
    expect(shown).toContain(
      boss.freezeImmune ? 'Can be frozen' : 'Immune to freeze'
    )
    // (a boss's RES edited since: a custom enemy again)
    const edited = notes({
      enemy: {
        enemyOverride: { ...enemyOverride, cryo_enemyRes_: 333 },
        enemyPreset,
      },
    })
    expect(edited).toContain('Enemy Lv. 95')
    expect(edited).toContain('Cryo RES 333%')
  })

  it('says a custom enemy’s RES other than 10% (all alike: once), DEF shred and its own element', () => {
    const all = Object.fromEntries(
      [
        'physical',
        'anemo',
        'geo',
        'electro',
        'hydro',
        'pyro',
        'cryo',
        'dendro',
      ].map((e) => [`${e}_enemyRes_`, 50])
    )
    expect(notes({ enemy: { enemyOverride: all } })).toContain('RES 50%')
    const some = notes({
      enemy: {
        enemyOverride: {
          cryo_enemyRes_: 70,
          physical_enemyRes_: Number.MAX_VALUE,
          hydro_enemyRes_: 10,
          enemyDefRed_: 30,
          enemyDefIgn_: 20,
          enemyLevel: 90,
        },
        innateAura: 'hydro',
        freezeImmune: true,
      },
    })
    expect(some).toEqual(
      expect.arrayContaining([
        'Enemy Lv. 90',
        'Cryo RES 70%',
        'Physical RES immune',
        'DEF −30%',
        'DEF ignored 20%',
        'Immune to freeze',
        'Hydro aura',
      ])
    )
    expect(some.join()).not.toMatch(/Hydro RES/)
  })

  it('reads the team’s enemy while the KQM tab has none of its own', () => {
    expect(
      notes({}, { enemyOverride: { enemyLevel: 80, pyro_enemyRes_: 40 } })
    ).toEqual(expect.arrayContaining(['Enemy Lv. 80', 'Pyro RES 40%']))
  })

  it('lists extra buffs, the team’s and a member’s, and a ping of its own', () => {
    const shown = notes(
      {
        bonusStats: {
          team: { atk_: 20, eleMas: 0 },
          Anastasya: { critRate_: -5 },
          Danica: {},
        },
      },
      {},
      { edits: {}, swapFrames: 18 }
    )
    // (juanlab: the stats' names in the site's language, Italian in the tests)
    expect(shown).toContain(`Buffs: ${statName('atk_')} +20%`)
    expect(shown).toContain(`Anastasya: ${statName('critRate_')} −5%`)
    expect(shown.join()).not.toContain('Danica')
    expect(shown.join()).not.toContain(statName('eleMas'))
    expect(shown).toContain('Ping 150 ms')
    expect(notes({}, {}, { edits: {}, pingMs: 80, swapFrames: 10 })).toContain(
      'Ping 80 ms'
    )
  })

  it('leaves the player skill unsaid', () => {
    expect(notes({}, {}, { edits: {}, playerSkill: 'casual' })).toEqual(notes())
  })

  it('says Mixed when the members have standards of their own', () => {
    expect(notes({ memberStandards: { Anastasya: 'top' } })[0]).toBe(
      'Mixed · Talents 10/10/10'
    )
  })
})
