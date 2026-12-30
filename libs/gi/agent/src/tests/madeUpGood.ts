import type {
  ArtifactSetKey,
  LocationCharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { vi } from 'vitest'

const TEAM: [
  LocationCharacterKey,
  WeaponKey,
  number,
  number,
  ArtifactSetKey,
][] = [
  ['RaidenShogun', 'TheCatch', 5, 2, 'EmblemOfSeveredFate'],
  ['Xingqiu', 'SacrificialSword', 4, 6, 'EmblemOfSeveredFate'],
  ['Bennett', 'AquilaFavonia', 1, 5, 'NoblesseOblige'],
  ['Xiangling', 'DragonsBane', 3, 6, 'CrimsonWitchOfFlames'],
]
const SETS = [...new Set(TEAM.map(([, , , , set]) => set))]

/** A player with four characters, what they wear and `spare` more artifacts: always the same ones */
export function madeUpGood(spare = 100) {
  let seed = 7
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  const best = { rarity: 5, level: 20 } as const
  const artifacts = [
    ...TEAM.flatMap(([location, , , , setKey]) =>
      allArtifactSlotKeys.map((slotKey) =>
        randomizeArtifact({ ...best, setKey, slotKey, location })
      )
    ),
    ...Array.from({ length: spare }, (_, i) =>
      randomizeArtifact({
        ...best,
        setKey: SETS[i % SETS.length]!,
        location: '',
      })
    ),
  ]
  random.mockRestore()
  const levels = { level: 90, ascension: 6 }
  return {
    format: 'GOOD',
    version: 2,
    source: 'made up',
    characters: TEAM.map(([key, , , constellation]) => ({
      ...levels,
      key,
      constellation,
      talent: { auto: 6, skill: 9, burst: 10 },
    })),
    weapons: TEAM.map(([location, key, refinement]) => ({
      ...levels,
      key,
      refinement,
      location,
      lock: false,
    })),
    artifacts,
  }
}
