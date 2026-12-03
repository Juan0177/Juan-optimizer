import { stygianEnemy } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import {
  attackInfusions,
  condensedRes,
  enemyDetails,
  infusionsText,
} from './cardDetails'

/** i18next as English: each text's default, its values filled in */
const t = ((_key: string, opts?: string | Record<string, unknown>) => {
  if (typeof opts === 'string') return opts
  let out = String(opts?.['defaultValue'] ?? _key)
  for (const [k, v] of Object.entries(opts ?? {}))
    out = out.replaceAll(`{{${k}}}`, String(v))
  return out
}) as unknown as TFunction

const hit = (path: string[], element?: string, more = {}): TeamOptAttack =>
  ({ path, hits: 1, hitMode: 'avgHit', element, ...more }) as TeamOptAttack

describe('the team pictures’ enemy and infusion lines', () => {
  it('condenses the RES: the value most share, then the elements that differ', () => {
    expect(condensedRes(t, {})).toBe('RES 10%')
    expect(
      condensedRes(t, {
        pyro_enemyRes_: 50,
        hydro_enemyRes_: 50,
        geo_enemyRes_: Number.MAX_VALUE,
        physical_enemyRes_: -20,
      })
    ).toBe('RES 10%, Physical -20%, Hydro/Pyro 50%, Geo immune')
    // (most elements at another value: that one is the RES)
    expect(
      condensedRes(t, {
        physical_enemyRes_: 70,
        anemo_enemyRes_: 70,
        geo_enemyRes_: 70,
        electro_enemyRes_: 70,
        hydro_enemyRes_: 70,
      })
    ).toBe('RES 70%, Pyro/Cryo/Dendro 10%')
  })

  it('says the enemy in one line: its level, RES, DEF changes, freezing and innate aura', () => {
    expect(enemyDetails(t, { enemyOverride: { enemyLevel: 100 } })).toBe(
      'Lv. 100 · RES 10%'
    )
    expect(
      enemyDetails(t, {
        enemyOverride: { enemyLevel: 95, enemyDefRed_: 20, enemyDefIgn_: 0 },
        freezeImmune: true,
        innateAura: 'hydro',
      })
    ).toBe('Lv. 95 · RES 10% · DEF −20% · Immune to freeze · Innate Hydro')
  })

  it('names the boss of a preset still applied', () => {
    // (the Hydro Tulpa, a boss: it can't be frozen by its preset)
    const line = enemyDetails(t, {
      enemyOverride: stygianEnemy(1001061, 'regular', 100),
      enemyPreset: 'stygian:1001061:regular',
    })
    expect(line.startsWith('1001061 · Lv. 100 · RES')).toBe(true)
    expect(line).toContain('Immune to freeze')
  })

  it('finds the infusions of Physical attacks, not elements a weapon type has already', () => {
    const infusions = attackInfusions({
      Xiangling: [hit(['normal', '0'], 'pyro'), hit(['skill', 'dmg'], 'pyro')],
      Chongyun: [hit(['charged', 'spinning'], 'cryo')],
      Beidou: [hit(['normal', '0'], 'physical')],
      Fischl: [
        hit(['charged', 'fullyAimed'], 'electro'),
        hit(['normal', '0'], 'physical', { infusionAura: 'cryo' }),
      ],
      Nahida: [hit(['normal', '0'], 'dendro')],
      Keqing: [hit(['normal', '0'], 'electro', { hits: 0 })],
    } as Partial<Record<CharacterKey, TeamOptAttack[]>>)
    expect(infusions).toEqual({
      Xiangling: ['pyro'],
      Chongyun: ['cryo'],
      Fischl: ['cryo'],
    })
    expect(infusionsText(t, infusions, (k) => k)).toBe(
      'Xiangling: Pyro Infusion · Chongyun: Cryo Infusion · Fischl: Cryo Infusion'
    )
    expect(infusionsText(t, {}, (k) => k)).toBe('')
  })
})
