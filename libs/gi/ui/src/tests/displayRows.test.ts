import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allWeaponKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { afterAll, describe, expect, it, vi } from 'vitest'

const at90 = { level: 90, ascension: 6 } as const
type Kit = {
  level: number
  ascension: 0 | 1 | 2 | 3 | 4 | 5 | 6
  constellation: number
}

/** The rows "Stats and damage" shows for a character alone in a team, for each of the kits */
async function shownRows(key: CharacterKey, kits: Kit[]) {
  const { ArtCharDatabase } = await import('@genshin-optimizer/gi/db')
  const { getTeamDataWith } = await import('@genshin-optimizer/engine/team')
  const { uiDataForTeam } = await import('@genshin-optimizer/gi/uidata')
  const { infoManager } = await import('@genshin-optimizer/gi/wr')
  await import('@genshin-optimizer/gi/sheets')
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  const type = getCharWeaponType(key)
  db.weapons.new({
    ...at90,
    key: (allWeaponKeys as readonly WeaponKey[]).find(
      (w) => getWeaponStat(w)?.weaponType === type
    )!,
    refinement: 1,
    location: charKeyToLocCharKey(key),
    lock: false,
  })
  const teamCharId = db.teamChars.new(key, {})
  const teamId = db.teams.new({
    loadoutData: [{ teamCharId }] as LoadoutDatum[],
  })
  return kits.flatMap((kit) => {
    db.chars.set(key, { ...kit, key, talent: { auto: 1, skill: 1, burst: 1 } })
    const teamData = getTeamDataWith(db, teamId, {})!
    const display = uiDataForTeam(teamData as never, 'F', key)[
      key
    ]!.target.getDisplay()
    return Object.entries(display).flatMap(([section, nodes]) =>
      Object.entries(nodes)
        .filter(([, node]) => !node.isEmpty)
        .map(([row, node]) => {
          const name = infoManager[node.info.path ?? '']?.name as
            | { props?: { key18?: string } }
            | undefined
          return { kit, section, row, name: name?.props?.key18 ?? '' }
        })
    )
  })
}

/** Shown without the passive on purpose: they then read as the hit, or the 100%, it would raise */
const PLAIN_WITHOUT_PASSIVE = [
  'Durin passive2.a4Stack_burstPeriodic_mult_',
  'Qingping passive2.captureDmg',
  'Qingping passive2.captureBlackDmg',
]

describe('the rows of "Stats and damage"', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('leave out the constellations and passives a character does not have', async () => {
    const kits: Kit[] = [
      { level: 1, ascension: 0, constellation: 0 },
      { level: 40, ascension: 3, constellation: 0 },
      { ...at90, constellation: 0 },
    ]
    const found: string[] = []
    for (const key of allCharacterKeys)
      for (const { kit, section, row } of await shownRows(key, kits)) {
        const shown = `${key} ${section}.${row}`
        const lacks =
          section.startsWith('constellation') ||
          (section === 'passive1' && kit.ascension < 1) ||
          (section === 'passive2' && kit.ascension < 4)
        if (lacks && !PLAIN_WITHOUT_PASSIVE.includes(shown))
          found.push(`A${kit.ascension} ${shown}`)
      }
    expect(found).toEqual([])
  })

  it('leave out the beta kits on the released-only build', async () => {
    vi.stubGlobal('__GO_BETA_KITS__', false)
    vi.resetModules()
    const names: string[] = []
    for (const key of allCharacterKeys)
      for (const { kit, name } of await shownRows(key, [
        { ...at90, constellation: 0 },
        { ...at90, constellation: 6 },
      ]))
        if (name) names.push(`${key} C${kit.constellation}: ${name}`)
    expect(names.length).toBeGreaterThan(1000)
    expect(names.filter((name) => name.includes('enlightened.'))).toEqual([])
  })
})
