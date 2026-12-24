import type { AscensionKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import { useContext, useMemo } from 'react'
import { BuildTcContext } from './BuildTcContext'

/** Sets the open build's levels: a theorycraft build's own, else the character's */
export function useSetLevels() {
  const database = useDatabase()
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { buildTc, setBuildTc } = useContext(BuildTcContext)
  const ofBuild = !!buildTc?.character
  return useMemo(() => {
    const setOfBuild = (
      change: (character: NonNullable<BuildTc['character']>) => void
    ) =>
      setBuildTc((buildTc) => {
        if (buildTc.character) change(buildTc.character)
      })
    return {
      ofBuild,
      setLevel: (level: { level?: number; ascension?: AscensionKey }) => {
        if (ofBuild)
          setOfBuild((character) => {
            Object.assign(character, level)
          })
        // (one Traveler, whatever the element)
        else if ((allTravelerKeys as readonly string[]).includes(characterKey))
          for (const key of allTravelerKeys) database.chars.set(key, level)
        else database.chars.set(characterKey, level)
      },
      setConstellation: (constellation: number) => {
        if (ofBuild)
          setOfBuild((character) => {
            character.constellation = constellation
          })
        else database.chars.set(characterKey, { constellation })
      },
      setTalent: (key: keyof ICharacter['talent'], level: number) => {
        if (ofBuild)
          setOfBuild((character) => {
            character.talent[key] = level
          })
        else
          database.chars.set(characterKey, (character) => {
            character.talent[key] = level
          })
      },
    }
  }, [database, characterKey, ofBuild, setBuildTc])
}
