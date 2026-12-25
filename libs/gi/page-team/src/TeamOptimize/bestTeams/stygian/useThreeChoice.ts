// juanlab: three teams for Stygian Onslaught, what the player chooses: the on-field characters, the difficulty, the others
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianDifficulties } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { useMemo } from 'react'
import type { Pool } from '../poolChoice'
import {
  choosePool,
  poolOf,
  sameCharacter,
  toggleConsidered,
} from '../poolChoice'
import type { PoolBase } from '../prefs'
import type { RollChoice } from '../rollChoice'
import { useSearchData } from '../useBestTeams'
import type { StoredPrefs } from '../useChoice'
import { useCharacters } from '../useChoice'
import { canSearchMains, defaultMains } from './mainsChoice'
import type { ThreeChoice } from './useThreeTeams'
import { NO_TEAM } from './useThreeTeams'

/** The characters, their constellations and the rolls are "One team"'s too */
export function useThreeChoice(
  stored: StoredPrefs,
  bosses: readonly StygianBoss[]
) {
  const { prefs, change } = stored
  const { data, library, failed, retry } = useSearchData(NO_TEAM, false)
  const { characters, lists, constellations, setConstellation } = useCharacters(
    data,
    NO_TEAM,
    stored
  )
  /** Those chosen that can still be, else the best ones (known once the library is) */
  const mains = useMemo(() => {
    if (!characters || library === undefined) return undefined
    return prefs.mains
      ? prefs.mains.filter((k) => characters.some((c) => c.characterKey === k))
      : defaultMains(
          characters.filter((c) => c.built).map((c) => c.characterKey),
          library ?? {}
        )
  }, [characters, library, prefs.mains])
  /** The others: a main may be in any team */
  const { companions, pool } = useMemo(() => {
    const others = (k: CharacterKey) => !mains?.some((m) => sameCharacter(m, k))
    const considered = mains
      ? poolOf(prefs, lists).companions.filter(others)
      : []
    return {
      companions: mains && characters?.filter((c) => others(c.characterKey)),
      pool: {
        companions: considered,
        locked: [],
        enough: true,
      } satisfies Pool,
    }
  }, [mains, characters, prefs, lists])

  const difficulty = prefs.difficulty ?? stygianDifficulties[0].key
  const roll: RollChoice = prefs.roll ?? { kind: 'main' }
  /** What the search is given; undefined until the data is read, and with too few mains */
  const choice: ThreeChoice | undefined =
    mains && canSearchMains(mains)
      ? {
          mains,
          pool: pool.companions,
          bosses,
          difficulty,
          roll,
          constellations,
        }
      : undefined
  return {
    /** The characters could not be read */
    failed,
    retry,
    library,
    characters: mains && characters,
    mains,
    companions,
    pool,
    /** How many characters the teams can be made of (the Travelers count as one) */
    available:
      mains &&
      new Set([...mains, ...pool.companions].map(charKeyToLocCharKey)).size,
    constellations,
    setConstellation,
    difficulty,
    roll,
    choice,
    setMains: (next: CharacterKey[]) => change({ ...prefs, mains: next }),
    setDifficulty: (next: ThreeChoice['difficulty']) =>
      change({ ...prefs, difficulty: next }),
    setRoll: (next: RollChoice) => change({ ...prefs, roll: next }),
    setPool: (base: PoolBase) => change(choosePool(prefs, lists, base)),
    toggle: (key: CharacterKey) =>
      change(toggleConsidered(prefs, lists, undefined, key)),
  }
}
