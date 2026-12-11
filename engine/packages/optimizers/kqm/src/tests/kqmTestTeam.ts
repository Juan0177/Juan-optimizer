import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { kqmRollCaps } from '@genshin-optimizer/gi/solver'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { expect } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmBuildRarity, kqmSets } from '../kqmArtifacts'
import type { KqmBuild, KqmResult } from '../kqmTypes'
export const ayaka: CharacterKey = 'KamisatoAyaka'
export const shenhe: CharacterKey = 'Shenhe'
export const baselineEr = { [ayaka]: 100, [shenhe]: 100 }
export const standardCharacters = {
  [ayaka]: { talent: { auto: 10, skill: 10, burst: 10 } },
  [shenhe]: { talent: { auto: 10, skill: 10, burst: 10 } },
}

export function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    [ayaka, 'MistsplitterReforged'],
    [shenhe, 'CalamityQueller'],
  ] as const) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const ayakaId = database.teamChars.new(ayaka, {
    conditional: { KamisatoAyaka: { afterBurst: 'on' } },
  })
  const shenheId = database.teamChars.new(shenhe, {
    conditional: { Shenhe: { quill: 'quill', burst: 'burst' } },
  })
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: ayakaId },
      { teamCharId: shenheId },
    ] as LoadoutDatum[],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      energyRecharge: { ...baselineEr },
    },
    attacks: {
      [ayaka]: [
        { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
        { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
      ],
      [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
    },
  }
  return { database, teamId, ayakaId, shenheId, teamOpt }
}

export const run = (
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt
) => optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, maxRounds: 2 })

/** Every build keeps to KQMS: 20 free rolls at most, per-substat caps, its weapon type */
export function expectKqms(result: KqmResult) {
  for (const [ck, b] of Object.entries(result.builds) as [
    CharacterKey,
    KqmBuild,
  ][]) {
    const caps = kqmRollCaps(b.mains)
    const total = Object.values(b.rolls).reduce((a, n) => a + (n ?? 0), 0)
    // (2 fewer for each 4★ piece: Instructor's and The Exile's)
    expect(total).toBe(kqmBuildRarity(b).rolls)
    for (const [k, n] of Object.entries(b.rolls) as [SubstatKey, number][])
      expect(n).toBeLessThanOrEqual(caps[k])
    expect(getWeaponStat(b.weapon.key)?.weaponType).toBe(getCharWeaponType(ck))
    const pieces = Object.values(b.sets).reduce((a, n) => a + (n ?? 0), 0)
    expect(pieces).toBeLessThanOrEqual(4)
    for (const k of Object.keys(b.sets)) expect(kqmSets()).toContain(k)
  }
}
