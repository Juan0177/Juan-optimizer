// juanlab: find the best teams, what the player chooses: the main, the characters, the rolls
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { selectableCharacterKeys } from '@genshin-optimizer/gi/ui'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { characterName } from './characterName'
import { memberSource } from './memberSource'
import type { Pool } from './poolChoice'
import {
  choosePool,
  poolOf,
  readyTeams,
  sameCharacter,
  toggleConsidered,
  toggleLock,
} from './poolChoice'
import type { BestTeamsPrefs } from './prefs'
import { readPrefs, writePrefs } from './prefs'
import type { RollChoice } from './rollChoice'
import {
  defaultRollChoice,
  exceedsMain,
  rollChoiceKey,
  rollChoiceStandard,
} from './rollChoice'
import { rotationsOfMain } from './rotationFor'
import type { SearchChoice } from './useBestTeams'
import { useMainRolls, useSearchData } from './useBestTeams'

const noPool: Pool = { companions: [], locked: [], enough: false }

export function useChoice(teamId: string, kqm: boolean) {
  const { t, i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [prefs, setPrefs] = useState(readPrefs)
  const change = (next: BestTeamsPrefs) => {
    setPrefs(next)
    writePrefs(next)
  }
  const { data, library } = useSearchData(teamId, kqm)
  const [picked, setMain] = useState<CharacterKey>()
  const main = picked ?? data?.main
  const found = useMainRolls({ teamId, kqm, main, library })
  const mainRolls = found?.rolls

  // every character, the owned first
  const characters = useMemo(
    () =>
      data &&
      selectableCharacterKeys
        .map((characterKey) => ({
          characterKey,
          name: characterName(t, characterKey, gender),
          built:
            memberSource(data.snapshot, characterKey, teamId).kind === 'own',
          owned: !!data.snapshot.chars.get(characterKey),
        }))
        .sort(
          (a, b) =>
            Number(b.owned) - Number(a.owned) || a.name.localeCompare(b.name)
        ),
    [data, teamId, t, gender]
  )
  const owned = useMemo(
    () => characters?.filter((c) => c.owned).map((c) => c.characterKey) ?? [],
    [characters]
  )
  const pool = useMemo(
    () => (main ? poolOf(prefs, owned, main) : noPool),
    [prefs, owned, main]
  )
  const companions = useMemo(
    () =>
      main
        ? characters?.filter((c) => !sameCharacter(c.characterKey, main))
        : undefined,
    [characters, main]
  )
  const rotations = useMemo(
    () =>
      data && main && library !== undefined
        ? rotationsOfMain({
            database: data.snapshot,
            openTeamId: teamId,
            main,
            library: library ?? {},
            names: { i18n, gender },
          })
        : undefined,
    [data, main, library, teamId, i18n, gender]
  )
  /** How many possible teams have a rotation; undefined until it is known */
  const ready = useMemo(
    () => (rotations && main ? readyTeams(rotations, main, pool) : undefined),
    [rotations, main, pool]
  )

  // what was chosen before, when this main can have it
  const roll: RollChoice =
    prefs.roll && (prefs.roll.kind !== 'main' || mainRolls)
      ? prefs.roll
      : defaultRollChoice(
          mainRolls,
          kqmStandardOf(database.teams.get(teamId)?.teamOpt?.kqm?.standard)
        )
  /** What the search is given; undefined until the main's rolls are worked out */
  const choice: SearchChoice | undefined =
    found && main
      ? {
          main,
          pool: pool.companions,
          locked: pool.locked,
          standard: rollChoiceStandard(roll, mainRolls),
          rollKey: rollChoiceKey(roll, mainRolls),
        }
      : undefined

  return {
    main,
    setMain,
    mainBuilt: !!characters?.find((c) => c.characterKey === main)?.built,
    mainRolls,
    library,
    companions,
    pool,
    ready,
    roll,
    exceeds: !!found && exceedsMain(roll, mainRolls),
    choice,
    setRoll: (next: RollChoice) => change({ ...prefs, roll: next }),
    /** Mine (undefined), All or None */
    setPool: (keys: CharacterKey[] | undefined) =>
      change(choosePool(prefs, owned, keys)),
    toggle: (key: CharacterKey) =>
      main && change(toggleConsidered(prefs, owned, main, key)),
    lock: (key: CharacterKey) =>
      main && change(toggleLock(prefs, owned, main, key)),
  }
}
