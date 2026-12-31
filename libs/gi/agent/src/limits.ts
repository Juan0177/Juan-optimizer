import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  LocationCharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ArtSetExclusion,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import {
  allArtifactSetExclusionKeys,
  isSetRule,
} from '@genshin-optimizer/gi/db'
import type { AgentInput } from './catalog'
import type { LimitsInput } from './catalog/inputs'
import { AgentError } from './catalog/types'
import type { AgentNames } from './names'
import { mainSlots } from './team'

/** Only these sets' bonuses: 4 pieces of one or 2 + 2, with one piece of any other */
const onlySets = (sets: readonly ArtifactSetKey[]): ArtSetExclusion =>
  Object.fromEntries(
    allArtifactSetExclusionKeys
      .filter(
        (key) =>
          key === 'mixed' ||
          (!isSetRule(key) && !(sets as readonly string[]).includes(key))
      )
      .map((key) => [key, [2, 4]])
  )

/** Sets what the members may wear, as their own optimizers' settings have it */
export function setLimits(
  database: ArtCharDatabase,
  teamId: string,
  limits: Record<string, LimitsInput>,
  names: AgentNames
) {
  const members = teamOptMembers(database, teamId)
  for (const [name, { sets, minStats, ...asked }] of Object.entries(limits)) {
    const key = names.character(name)
    const member = members.find(({ characterKey }) => characterKey === key)
    if (!member)
      throw new AgentError(
        `"limits" names ${names.characterName(key)}, who is not in the team.`
      )
    const mains = mainSlots.flatMap((slot) =>
      asked[slot]?.length ? [[slot, asked[slot] as MainStatKey[]] as const] : []
    )
    database.optConfigs.set(member.teamChar.optConfigId, (config) => ({
      ...(sets?.length && { artSetExclusion: onlySets(sets.map(names.set)) }),
      mainStatKeys: { ...config.mainStatKeys, ...Object.fromEntries(mains) },
      ...(minStats && {
        statFilters: Object.fromEntries(
          Object.entries(minStats).map(([stat, value]) => [
            JSON.stringify(['total', stat]),
            [{ value, disabled: false }],
          ])
        ),
      }),
    }))
  }
}

const weaponsNamed = (
  database: ArtCharDatabase,
  asked: readonly string[],
  names: AgentNames
) => {
  const keys = new Set(asked.map((name) => names.weapon(name)))
  return database.weapons.values
    .filter(({ key }) => keys.has(key))
    .map(({ id }) => id)
}

/** The player's artifacts by the ids the tools list them with */
function artifactIds(database: ArtCharDatabase, asked: readonly string[]) {
  const unknown = asked.find((id) => !database.arts.get(id))
  if (unknown !== undefined)
    throw new AgentError(
      `There is no artifact "${unknown}". list_inventory with a character, and what this tool finds, have each artifact's "id".`
    )
  return [...asked]
}

/** What a run may take from the inventory, as the tab's settings have it */
export function poolSettings(
  database: ArtCharDatabase,
  {
    chooseWeapons = false,
    useOthersArtifacts = false,
    notFrom = [],
    levels: { from = 0, to = 20 } = {},
    countAsLeveled = false,
    leaveOutWeapons = [],
    leaveOutArtifacts = [],
    shareWeapons,
  }: AgentInput<'optimize_artifacts'>,
  names: AgentNames
): Partial<TeamOpt> {
  if (from > to)
    throw new AgentError(`"levels" goes from ${from} to ${to}: none is left.`)
  const asked = (is: boolean, name: string, needed: string) => {
    if (is) throw new AgentError(`"${name}" goes with "${needed}": true.`)
  }
  asked(
    !!notFrom.length && !useOthersArtifacts,
    'notFrom',
    'useOthersArtifacts'
  )
  asked(
    !!leaveOutWeapons.length && !chooseWeapons,
    'leaveOutWeapons',
    'chooseWeapons'
  )
  asked(!!shareWeapons && !chooseWeapons, 'shareWeapons', 'chooseWeapons')
  return {
    useOtherChars: useOthersArtifacts,
    ...(notFrom.length && {
      excludedLocations: notFrom.map(
        (name): LocationCharacterKey =>
          charKeyToLocCharKey(names.character(name) as CharacterKey)
      ),
    }),
    levelLow: from,
    levelHigh: to,
    assumeMaxMain: countAsLeveled,
    excludedArts: artifactIds(database, leaveOutArtifacts),
    optimizeWeapons: chooseWeapons,
    ...(shareWeapons && { shareWeapons }),
    ...(leaveOutWeapons.length && {
      excludedWeapons: weaponsNamed(database, leaveOutWeapons, names),
    }),
  }
}
