// juanlab: members of a KQM run that keep the build of their loadout (`KqmRunArgs.own`)
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  teamOptMembers,
  teamRuleConditionals,
} from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { KqmBuild } from './kqmTypes'

type OwnOverrides = Pick<
  TeamDataOverrides,
  'conditionalOverrides' | 'extraConditionals' | 'bonusStats'
>
type Switches = Record<string, Record<string, string>>

function memberOf(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
) {
  const member = teamOptMembers(database, teamId).find(
    (m) => m.characterKey === characterKey
  )
  if (!member) throw new Error(`${characterKey} is not in the team.`)
  return member
}

/** `over` on top of `under`, switch by switch */
function mergeSwitches(under: Switches | undefined, over: Switches): Switches {
  const merged: Switches = { ...under }
  for (const [item, values] of Object.entries(over))
    merged[item] = { ...merged[item], ...values }
  return merged
}

/** An own member's weapon, set counts (2 and 4) and main stats as a KqmBuild with no rolls */
export function kqmOwnBuild(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
): KqmBuild {
  const { loadoutDatum, isTc } = memberOf(database, teamId, characterKey)
  const weaponId = database.teams.getLoadoutWeaponId(loadoutDatum)
  if (!isTc && !(weaponId && database.weapons.get(weaponId)))
    throw new Error(`${characterKey} has no weapon of its own to keep.`)
  const { key, refinement } = database.teams.getLoadoutWeapon(loadoutDatum)
  const { setNum = {}, mains = {} } =
    database.teams.getLoadoutArtifactData(loadoutDatum)
  return {
    weapon: { key, refinement },
    sets: Object.fromEntries(
      (Object.entries(setNum) as [ArtifactSetKey, number][])
        .filter(([, count]) => count >= 2)
        .map(([set, count]) => [set, count >= 4 ? 4 : 2])
    ),
    // (an empty slot has none: named as ATK, no calculation reads an own member's)
    mains: {
      sands: mains.sands ?? 'atk_',
      goblet: mains.goblet ?? 'atk_',
      circlet: mains.circlet ?? 'atk_',
    },
    rolls: {},
  }
}

/** An own member's constellation: its loadout's */
export function kqmOwnConstellation(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
): number {
  const { loadoutDatum, isTc } = memberOf(database, teamId, characterKey)
  const buildTc = isTc
    ? database.buildTcs.get(loadoutDatum.buildTcId)
    : undefined
  return (
    (buildTc?.character ?? database.chars.get(characterKey))?.constellation ?? 0
  )
}

/** What gives own members their loadout's switches and bonus stats under `ownBuild: false` */
export function kqmOwnOverrides(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[],
  attacks: TeamOpt['attacks']
): OwnOverrides {
  if (!own.length) return {}
  const rules = teamRuleConditionals(database, teamId, attacks)
  const conditionalOverrides: NonNullable<
    OwnOverrides['conditionalOverrides']
  > = {}
  const extraConditionals: NonNullable<OwnOverrides['extraConditionals']> = {}
  const bonusStats: NonNullable<OwnOverrides['bonusStats']> = {}
  for (const ck of own) {
    const { teamChar } = memberOf(database, teamId, ck)
    // (its kit's switches too: KQM's own settings drop them with `ownKit: false`)
    conditionalOverrides[ck] = teamChar.conditional as Switches
    extraConditionals[ck] = rules[ck] ?? {}
    bonusStats[ck] = teamChar.bonusStats
  }
  return { conditionalOverrides, extraConditionals, bonusStats }
}

/**
 * A KQM calculation's overrides with the own members' (`kqmOwnOverrides`): their switches over
 * KQM's passives, the rules for their real gear instead of KQM's, their bonus stats on top of the
 * extra buffs (none while those are off, as in Team optimize)
 */
export function withKqmOwn(
  base: OwnOverrides,
  own: OwnOverrides,
  extraBuffsOff: boolean | undefined
): OwnOverrides {
  const members = Object.keys(own.bonusStats ?? {}) as CharacterKey[]
  if (!members.length) return base
  const conditionalOverrides = { ...base.conditionalOverrides }
  const bonusStats = { ...base.bonusStats }
  for (const ck of members) {
    conditionalOverrides[ck] = mergeSwitches(
      conditionalOverrides[ck],
      own.conditionalOverrides?.[ck] ?? {}
    )
    if (!extraBuffsOff)
      bonusStats[ck] = addBonusStats(bonusStats[ck], own.bonusStats?.[ck])
  }
  return {
    conditionalOverrides,
    extraConditionals: { ...base.extraConditionals, ...own.extraConditionals },
    bonusStats,
  }
}
