import { notEmpty, objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactSlotKey,
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  LoadoutDatum,
  TeamCharacter,
  TeamOpt,
  TeamOptBuffOwner,
} from '@genshin-optimizer/gi/db'
import { getBuildTcWeaponData } from '@genshin-optimizer/gi/wr'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'

/** Bonus stats (percent points for `_` stats), as a character's own */
export type BonusStats = Partial<Record<InputPremodKey, number>>

/** `a` and `b` added up */
export function addBonusStats(
  a: BonusStats | undefined,
  b: BonusStats | undefined
): BonusStats {
  const result: BonusStats = { ...a }
  for (const [key, value] of Object.entries(b ?? {}) as [
    InputPremodKey,
    number,
  ][])
    result[key] = (result[key] ?? 0) + value
  return result
}

/** Each member's extra buffs (`TeamOpt.bonusStats`): the whole team's and its own; none while off */
export function teamOptBonusStats(
  teamOpt: Pick<TeamOpt, 'bonusStats' | 'extraBuffsOff'>,
  characterKeys: readonly CharacterKey[]
): Partial<Record<CharacterKey, BonusStats>> {
  const { bonusStats, extraBuffsOff } = teamOpt
  if (!bonusStats || extraBuffsOff) return {}
  return Object.fromEntries(
    characterKeys.map((characterKey) => [
      characterKey,
      addBonusStats(bonusStats.team, bonusStats[characterKey]),
    ])
  )
}

/**
 * The extra buffs as the team's data takes them (`TeamDataOverrides`): each member's
 * (`teamOptBonusStats`), and whether the members' own bonus stats count (not while off)
 */
export const teamOptExtraBuffs = (
  teamOpt: Pick<TeamOpt, 'bonusStats' | 'extraBuffsOff'>,
  characterKeys: readonly CharacterKey[]
) => ({
  bonusStats: teamOptBonusStats(teamOpt, characterKeys),
  ownBonusStats: !teamOpt.extraBuffsOff,
})

/** A conditional of the team, by whose it is and its path */
export interface BuffRef {
  owner: TeamOptBuffOwner
  path: readonly string[]
}

export const buffRefKey = ({ owner, path }: BuffRef) =>
  `${owner}|${path.join('|')}`

/** Switches any member's copy of which gives the party the effect (the sheets' tally) */
const PARTY_SWITCHES = ['grandAccord']
/** The party switch `ref` is a member's copy of (undefined: a switch of its own) */
export const partySwitch = ({ owner, path }: BuffRef) =>
  path.length === 2 && path[0] === owner && PARTY_SWITCHES.includes(path[1])
    ? path[1]
    : undefined
/** `buffRefKey`, the same for every member's copy of a party switch */
export const buffStateKey = (ref: BuffRef) =>
  partySwitch(ref) ?? buffRefKey(ref)
/** `ref`, or each member's copy of it when it is a party switch */
export function switchCopies(
  ref: BuffRef,
  members: readonly { characterKey: CharacterKey }[]
): BuffRef[] {
  const name = partySwitch(ref)
  return name
    ? members.map(({ characterKey }) => ({
        owner: characterKey,
        path: [characterKey, name],
      }))
    : [ref]
}

const numbers = new Map<string, number>()
const numbersByPath = new WeakMap<
  readonly string[],
  { owner: string; number: number }[]
>()
/** A number for each buff, as long as the app runs: for keys of many buffs, compared often */
export function buffNumber({ owner, path }: BuffRef): number {
  const known = numbersByPath.get(path)
  if (known) for (const k of known) if (k.owner === owner) return k.number
  const key = buffRefKey({ owner, path })
  const number = numbers.get(key) ?? numbers.size
  numbers.set(key, number)
  if (known) known.push({ owner, number })
  else numbersByPath.set(path, [{ owner, number }])
  return number
}
const states: Map<string, number>[] = []
let stateCount = 0
/** A number for each state of a buff */
export function stateNumber(state: BuffRef & { value: string }): number {
  const ofBuff = (states[buffNumber(state)] ??= new Map())
  let number = ofBuff.get(state.value)
  if (number === undefined) ofBuff.set(state.value, (number = stateCount++))
  return number
}

export const sameBuff = (a: BuffRef, b: BuffRef) =>
  buffRefKey(a) === buffRefKey(b)

/** A team member, as Team Optimize sees it */
export interface TeamOptMember {
  characterKey: CharacterKey
  teamCharId: string
  teamChar: TeamCharacter
  loadoutDatum: LoadoutDatum
  /** Where the member's equipped artifacts are, in the database */
  location: LocationCharacterKey
  /** The artifacts of the member's build, per slot (none for a TC build) */
  artifactIds: Record<ArtifactSlotKey, string | undefined>
  /** The weapon of the member's build ('invalid' for a TC build) */
  weaponId: string
  /** The member uses a TC build: no real artifacts, kept as it is */
  isTc: boolean
}

/**
 * The level, ascension, constellation and talents a member is played and counted at: its theorycraft
 * build's own where it has them, else its character's
 */
export function memberCharacter(
  database: ArtCharDatabase,
  {
    characterKey,
    isTc,
    loadoutDatum,
  }: Pick<TeamOptMember, 'characterKey' | 'isTc' | 'loadoutDatum'>
) {
  return (
    (isTc
      ? database.buildTcs.get(loadoutDatum.buildTcId)?.character
      : undefined) ?? database.chars.get(characterKey)
  )
}

/** The weapon a member holds: its theorycraft build's own, else the one of its build */
export function memberWeapon(
  database: ArtCharDatabase,
  {
    isTc,
    loadoutDatum,
    weaponId,
  }: Pick<TeamOptMember, 'isTc' | 'loadoutDatum' | 'weaponId'>
): ICachedWeapon | undefined {
  if (!isTc) return database.weapons.get(weaponId)
  const build = database.buildTcs.get(loadoutDatum.buildTcId)
  return build && getBuildTcWeaponData(build)
}

/** The team's members, in team order (the first one is the active character, by default) */
export function teamOptMembers(
  database: ArtCharDatabase,
  teamId: string
): TeamOptMember[] {
  const team = database.teams.get(teamId)
  if (!team) return []
  return team.loadoutData.filter(notEmpty).flatMap((loadoutDatum) => {
    const teamChar = database.teamChars.get(loadoutDatum.teamCharId)
    if (!teamChar) return []
    const isTc = loadoutDatum.buildType === 'tc' && !!loadoutDatum.buildTcId
    return [
      {
        characterKey: teamChar.key,
        teamCharId: loadoutDatum.teamCharId,
        teamChar,
        loadoutDatum,
        location: charKeyToLocCharKey(teamChar.key),
        artifactIds: isTc
          ? objKeyMap(allArtifactSlotKeys, () => undefined)
          : { ...database.teams.getLoadoutArtifactIds(loadoutDatum) },
        weaponId: database.teams.getLoadoutWeapon(loadoutDatum).id,
        isTc,
      },
    ]
  })
}
