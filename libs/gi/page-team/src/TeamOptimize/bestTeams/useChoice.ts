// juanlab: find the best teams, what the player chooses: the main, the characters, the rolls
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { selectableCharacterKeys } from '@genshin-optimizer/gi/ui'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTeamOpt } from '../useTeamOpt'
import { characterName } from './characterName'
import type { ChosenConstellations } from './memberSource'
import { isMine, memberConstellation, memberSource } from './memberSource'
import { isOwned } from './ownedCharacters'
import type { Pool } from './poolChoice'
import {
  choosePool,
  poolOf,
  readyTeams,
  sameCharacter,
  toggleConsidered,
  toggleLock,
} from './poolChoice'
import type { BestTeamsPrefs, PoolBase } from './prefs'
import { readPrefs, sourceModeOf, writePrefs } from './prefs'
import type { RollChoice } from './rollChoice'
import {
  defaultRollChoice,
  exceedsMain,
  rollChoiceKey,
  rollChoiceStandard,
} from './rollChoice'
import { rotationsOfMain } from './rotationFor'
import type { SearchChoice, SearchData } from './useBestTeams'
import { useMainRolls, useSearchData } from './useBestTeams'
import type { WeaponSettings } from './weaponSettings'
import { weaponSettingsOf, withWeaponSettings } from './weaponSettings'

const noPool: Pool = { companions: [], locked: [], enough: false }

/**
 * What the browser remembers, one copy for both modes of the dialog: what they share (the characters,
 * their constellations, the rolls, and the locks a character takes with it) either may change
 */
export function usePrefs() {
  const [prefs, setPrefs] = useState(readPrefs)
  const change = (next: BestTeamsPrefs) => {
    setPrefs(next)
    writePrefs(next)
  }
  return { prefs, change }
}
export type StoredPrefs = ReturnType<typeof usePrefs>

/** Every character once the data is read, and the constellations chosen for them */
export function useCharacters(
  data: SearchData | undefined,
  teamId: string,
  { prefs, change }: StoredPrefs
) {
  const mode = sourceModeOf(prefs)
  const { t } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  // every character, the owned first
  const characters = useMemo(
    () =>
      data &&
      selectableCharacterKeys
        .map((characterKey) => {
          const source = memberSource(data.snapshot, characterKey, teamId, mode)
          return {
            characterKey,
            name: characterName(t, characterKey, gender),
            built: source.kind !== 'tc',
            savedTc: source.kind === 'own' && source.from === 'tc',
            ...(source.kind === 'free' && { made: true }),
            ...(source.kind === 'none' && { made: false }),
            constellation: memberConstellation(
              data.snapshot,
              characterKey,
              teamId,
              mode
            ),
            owned: isOwned(data.snapshot, characterKey),
          }
        })
        .sort(
          (a, b) =>
            Number(b.owned) - Number(a.owned) || a.name.localeCompare(b.name)
        ),
    [data, t, gender, teamId, mode]
  )
  /** Those chosen that count: of characters without a real build, other than their own */
  const constellations = useMemo((): ChosenConstellations => {
    const chosen = prefs.constellations ?? {}
    return Object.fromEntries(
      (characters ?? []).flatMap(({ characterKey: k, built, constellation }) =>
        built || chosen[k] === undefined || chosen[k] === constellation
          ? []
          : [[k, chosen[k]]]
      )
    )
  }, [characters, prefs.constellations])
  const lists = useMemo(
    () => ({
      owned:
        characters?.filter((c) => c.owned).map((c) => c.characterKey) ?? [],
      all: characters?.map((c) => c.characterKey) ?? [],
      out:
        characters
          ?.filter((c) => c.made === false)
          .map((c) => c.characterKey) ?? [],
    }),
    [characters]
  )
  return {
    characters,
    lists,
    constellations,
    setConstellation: (key: CharacterKey, constellation: number) => {
      const { [key]: _, ...others } = prefs.constellations ?? {}
      const own = characters?.find((c) => c.characterKey === key)?.constellation
      change({
        ...prefs,
        constellations:
          constellation === own ? others : { ...others, [key]: constellation },
      })
    },
  }
}

/** `mainBefore`: the main of the results shown at opening */
export function useChoice(
  teamId: string,
  kqm: boolean,
  mainBefore: CharacterKey | undefined,
  stored: StoredPrefs
) {
  const { i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { prefs, change } = stored
  const { data, library, failed, retry } = useSearchData(teamId, kqm)
  const [picked, setMain] = useState(mainBefore)
  const main = picked ?? data?.main
  const found = useMainRolls({ teamId, kqm, main, library })
  const mainRolls = found?.rolls
  const { characters, lists, constellations, setConstellation } = useCharacters(
    data,
    teamId,
    stored
  )
  const pool = useMemo(
    () => (main ? poolOf(prefs, lists, main) : noPool),
    [prefs, lists, main]
  )
  const companions = useMemo(
    () =>
      main
        ? characters?.filter((c) => !sameCharacter(c.characterKey, main))
        : undefined,
    [characters, main]
  )
  const rotations = useMemo(() => {
    if (!data || !main || library === undefined) return undefined
    try {
      return rotationsOfMain({
        database: data.snapshot,
        openTeamId: teamId,
        main,
        library: library ?? {},
        names: { i18n, gender },
      })
    } catch (e) {
      console.error(e)
      return null
    }
  }, [data, main, library, teamId, i18n, gender])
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
  const [{ kqm: tab = defaultTeamOptKqm }, setTeamOpt] = useTeamOpt(teamId)
  const weapons = useMemo(() => weaponSettingsOf(tab), [tab])
  /** What the search is given; undefined until the main's rolls are worked out, and for one left out */
  const mode = sourceModeOf(prefs)
  const mainCharacter = characters?.find((c) => c.characterKey === main)
  /** In the mode 'mine': the main has no build, nor is one to be made */
  const mainOut = mainCharacter?.made === false
  const choice: SearchChoice | undefined =
    main && mainCharacter && !mainOut && (found || isMine(mode))
      ? {
          main,
          pool: pool.companions,
          locked: pool.locked,
          standard: rollChoiceStandard(roll, mainRolls),
          rollKey: rollChoiceKey(roll, mainRolls),
          constellations,
          mode,
          ...(!isMine(mode) && { weapons }),
        }
      : undefined

  const mainSource = main && data?.sources.get(main)
  return {
    /** The team or its rotations could not be read */
    failed: failed || rotations === null,
    retry,
    main,
    setMain,
    /** Where the main's real build is from; undefined: it has none */
    mainBuild: mainSource?.kind === 'own' ? mainSource.from : undefined,
    mainRolls,
    /** The main among the characters: its build, its own constellation */
    mainCharacter,
    mainOut,
    constellations,
    setConstellation,
    library,
    companions,
    pool,
    ready,
    roll,
    /** KQM's settings of the open team: its weapons are the search's */
    kqmSettings: tab,
    setWeapons: (next: WeaponSettings) =>
      setTeamOpt((o) => {
        o.kqm = withWeaponSettings(o.kqm ?? defaultTeamOptKqm, next)
      }),
    exceeds: !!found && exceedsMain(roll, mainRolls),
    choice,
    setRoll: (next: RollChoice) => change({ ...prefs, roll: next }),
    setPool: (base: PoolBase) => change(choosePool(prefs, lists, base)),
    toggle: (key: CharacterKey) =>
      main && change(toggleConsidered(prefs, lists, main, key)),
    lock: (key: CharacterKey) =>
      main && change(toggleLock(prefs, lists, main, key)),
  }
}
