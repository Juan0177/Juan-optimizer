// juanlab: members of a KQM run that keep the build of their loadout (`KqmRunArgs.own`)
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  teamOptMembers,
  teamRuleConditionals,
} from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { ConstantNode, Data } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dataObjForArtifact,
  getBuildTcArtifactData,
  percent,
} from '@genshin-optimizer/gi/wr'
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
    // (an empty slot has none: named as ATK, see `KqmResult.own`)
    mains: {
      sands: mains.sands ?? 'atk_',
      goblet: mains.goblet ?? 'atk_',
      circlet: mains.circlet ?? 'atk_',
    },
    rolls: {},
  }
}

/** Own members' real gear as a problem holds it: the weapon, the artifacts' stats summed as data */
export function kqmOwnGear(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[]
) {
  const arts: Partial<Record<CharacterKey, Data>> = {}
  const weapons: Partial<Record<CharacterKey, ICachedWeapon>> = {}
  for (const ck of own) {
    const { loadoutDatum, isTc } = memberOf(database, teamId, ck)
    weapons[ck] = database.teams.getLoadoutWeapon(loadoutDatum)
    const buildTc = isTc
      ? database.buildTcs.get(loadoutDatum.buildTcId)
      : undefined
    arts[ck] = buildTc
      ? getBuildTcArtifactData(buildTc)
      : summed(
          Object.values(database.teams.getLoadoutArtifacts(loadoutDatum))
            .filter((art) => !!art)
            .map((art) => dataObjForArtifact(art))
        )
  }
  return { arts, weapons }
}

/** Artifacts' data as one: their stats and set pieces added up (not what is in each slot) */
function summed(pieces: readonly Data[]): Data {
  const add = (part: 'art' | 'artSet') => {
    const sums: Record<string, number> = {}
    for (const piece of pieces)
      for (const [key, node] of Object.entries(piece[part] ?? {})) {
        const { operation, value } = node as ConstantNode<number>
        if (operation === 'const') sums[key] = (sums[key] ?? 0) + value
      }
    return Object.fromEntries(
      Object.entries(sums).map(([key, value]) => [
        key,
        key.endsWith('_') ? percent(value) : constant(value),
      ])
    )
  }
  return { art: add('art'), artSet: add('artSet') } as Data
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

/** What an own member's damage comes from, as saved now: work kept for a run holds only for it */
export function kqmOwnStamp(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[]
): string {
  return JSON.stringify(
    own.map((ck) => {
      const { loadoutDatum, isTc } = memberOf(database, teamId, ck)
      return [
        database.chars.get(ck),
        isTc
          ? database.buildTcs.get(loadoutDatum.buildTcId)
          : [
              database.teams.getLoadoutWeapon(loadoutDatum),
              database.teams.getLoadoutArtifacts(loadoutDatum),
            ],
      ]
    })
  )
}

/** The effects of own members' real gear that nobody set up, by rule */
export function kqmOwnRules(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[],
  attacks: TeamOpt['attacks']
): NonNullable<OwnOverrides['extraConditionals']> {
  if (!own.length) return {}
  const rules = teamRuleConditionals(database, teamId, attacks)
  return Object.fromEntries(own.map((ck) => [ck, rules[ck] ?? {}]))
}

/** Own members' saved switches and bonus stats, which KQM's own settings drop */
export function kqmOwnSaved(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[]
): Pick<OwnOverrides, 'conditionalOverrides' | 'bonusStats'> {
  const saved = own.map(
    (ck) => [ck, memberOf(database, teamId, ck).teamChar] as const
  )
  return {
    // (its kit's switches too: KQM's own settings drop them with `ownKit: false`)
    conditionalOverrides: Object.fromEntries(
      saved.map(([ck, { conditional }]) => [ck, conditional as Switches])
    ),
    bonusStats: Object.fromEntries(
      saved.map(([ck, { bonusStats }]) => [ck, bonusStats])
    ),
  }
}

/** What gives own members their loadout's switches and bonus stats under `ownBuild: false` */
export function kqmOwnOverrides(
  database: ArtCharDatabase,
  teamId: string,
  own: readonly CharacterKey[],
  attacks: TeamOpt['attacks']
): OwnOverrides {
  if (!own.length) return {}
  return {
    ...kqmOwnSaved(database, teamId, own),
    extraConditionals: kqmOwnRules(database, teamId, own, attacks),
  }
}

/**
 * A KQM calculation's overrides with the own members' (`kqmOwnOverrides`): their switches and the
 * rules for their real gear instead of KQM's (its `passives` too), their bonus stats on top of the
 * extra buffs (none while those are off, as in Team optimize)
 */
export function withKqmOwn(
  base: OwnOverrides,
  own: OwnOverrides,
  extraBuffsOff: boolean | undefined
): OwnOverrides {
  const members = Object.keys(own.bonusStats ?? {}) as CharacterKey[]
  if (!members.length) return base
  const bonusStats = { ...base.bonusStats }
  if (!extraBuffsOff)
    for (const ck of members)
      bonusStats[ck] = addBonusStats(bonusStats[ck], own.bonusStats?.[ck])
  return {
    conditionalOverrides: {
      ...base.conditionalOverrides,
      ...own.conditionalOverrides,
    },
    extraConditionals: { ...base.extraConditionals, ...own.extraConditionals },
    bonusStats,
  }
}
