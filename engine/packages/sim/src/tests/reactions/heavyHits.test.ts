/**
 * Heavy hits (the game files' Blunt strikes) and the poise they take off a Frozen enemy, and what
 * one does to it before its own element reacts.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { KitModel } from '../../types'
import { hitsOf, play } from '../kit'

describe('which attacks are heavy', () => {
  it.each<[CharacterKey, string, string, number, number?]>([
    ['Aino', 'E W60f', 'skill.dmg2', 60],
    ['Amber', 'E W600f', 'skill.dmg', 260],
    ['Beidou', 'E W60f', 'skill.baseDmg', 100],
    ['Beidou', 'hE W60f', 'skill.dmgTwoHits', 300],
    ['Candace', 'N2', 'normal.1', 60],
    ['Candace', 'E W60f', 'skill.basicDmg', 150],
    ['Candace', 'hE W90f', 'skill.chargedDmg', 300],
    ['Chevreuse', 'Q W120f', 'burst.grenadeDmg', 100],
    ['Chevreuse', 'Q W120f', 'burst.shellDmg', 25],
    ['Chevreuse', 'hE W90f', 'constellation2.dmg', 25, 2],
    ['Danica', 'Q W200f', 'burst.hit1Dmg', 60],
    ['Danica', 'Q W200f', 'burst.hit5Dmg', 90],
    ['Diluc', 'Q W120f', 'burst.slashDmg', 100],
    ['Fischl', 'Q W60f', 'burst.dmg', 150],
    ['Freminet', 'Q W90f', 'burst.dmg', 200],
    ['Iansan', 'N3', 'normal.2', 60],
    ['Iansan', 'Q W90f', 'burst.skillDmg', 180],
    ['Klee', 'E W200f', 'skill.jumptyDumptyDmg', 40],
    ['KukiShinobu', 'E W60f', 'skill.pressDmg', 30],
    ['Mavuika', 'hE W60f', 'skill.skillDmg', 75],
    ['Mavuika', 'Q W120f', 'burst.skillDmg', 150],
    ['Odette', 'Q W200f', 'burst.slashDmg', 30],
    ['Razor', 'hE W60f', 'skill.hold', 300],
    ['Shenhe', 'Q W60f', 'burst.dmg', 250],
    ['TravelerElectro', 'Q W60f', 'burst.pressDmg', 150],
    ['Varesa', 'CA W60f', 'charged.dmg', 80],
    ['Xilonen', 'CA W60f', 'charged.dmg', 120],
    ['Yanfei', 'CA W60f', 'charged.0', 80],
    ['Yanfei', 'E W60f', 'skill.dmg', 120],
    ['Yanfei', 'Q W60f', 'burst.dmg', 200],
    ['Yoimiya', 'Q W90f', 'burst.dmg', 220],
  ])('%s %s: %s takes %d', (key, text, path, poise, cons = 0) => {
    const hits = hitsOf(play(`${key} ${text}`, [key], { cons }), key, path)
    expect([hits[0]?.blunt, hits[0]?.poiseDamage]).toEqual([true, poise])
  })

  it('Lyney: the strikes his Skill sets off, not a hat that bursts by itself', () => {
    const strikes = (text: string) =>
      hitsOf(play(`Lyney ${text}`, ['Lyney']), 'Lyney', 'charged.pyrotechnic')
    expect(strikes('CA W30f E W60f').map((h) => !!h.blunt)).toEqual([true])
    expect(strikes('CA W300f').map((h) => !!h.blunt)).toEqual([false])
  })
})

describe('a heavy hit on a Frozen enemy', () => {
  /** Freezes the enemy as Kaeya's Skill starts */
  const freezer: KitModel = {
    characterKey: 'Kaeya',
    element: 'cryo',
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const [at, element] of [
          [0, 'hydro'],
          [5, 'cryo'],
        ] as const)
          ctx.hit(at, {
            path: ['skill', 'dmg'],
            tag: 'skill',
            element,
            applies: true,
            icd: 'none',
            label: `${element} hit`,
          })
      return { frames: 1 }
    },
  }
  const reactionsOf = (by: CharacterKey, text: string) =>
    play(`Kaeya E -> ${by} ${text}`, ['Kaeya', by], {
      kits: { ...kitModels, Kaeya: freezer },
    })
      .hits.filter((h) => h.path[0] === '_reaction' && h.characterKey === by)
      .map((h) => h.path[1])

  it('Shatters it before Electro could meet its Cryo', () => {
    expect(reactionsOf('KukiShinobu', 'E W30f')).toEqual(['shattered'])
  })

  it('an ordinary Electro hit Superconducts instead', () => {
    expect(reactionsOf('Fischl', 'E W30f')[0]).toBe('superconduct')
  })
})
