import { onDemand } from '@genshin-optimizer/common/react-util'
import type { AgentGear } from '@genshin-optimizer/gi/agent/catalog'
import { AgentError } from '@genshin-optimizer/gi/agent/catalog'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import type { TeamLinkTeam } from '@genshin-optimizer/gi/team-link'
import type { AgentPage } from './page'

const loadTeamImport = onDemand(
  () => import('@genshin-optimizer/gi/page-team/teamLinkApply')
)

/** The entries a new team brings: itself, its members' loadouts and builds, characters it lacked */
const MADE_WITH_A_TEAM = [
  'teams',
  'teamChars',
  'buildTcs',
  'chars',
  'weapons',
] as const

const keysOf = (database: ArtCharDatabase) =>
  new Set<string>(
    MADE_WITH_A_TEAM.flatMap((manager) => [...database[manager].keys])
  )

/** Adds a team as its link would be imported; what comes back undoes it */
export async function addTeam(
  { database, gender }: AgentPage,
  team: TeamLinkTeam,
  buildName: string
) {
  const { importTeamFromLink } = await loadTeamImport()
  const before = keysOf(database)
  const adding = importTeamFromLink(database, team, { i18n, gender, buildName })
  // (all of it is there by now: only its rotation is played later)
  const made = MADE_WITH_A_TEAM.map(
    (manager) =>
      [
        manager,
        database[manager].keys.filter((key) => !before.has(key)),
      ] as const
  )
  const teamId = await adding
  if (!teamId) throw new Error('the team could not be saved')
  const isUsed = (manager: (typeof MADE_WITH_A_TEAM)[number], key: string) =>
    manager === 'chars'
      ? database.teamChars.values.some((loadout) => loadout.key === key) ||
        Object.values(
          database.chars.get(key as CharacterKey)?.equippedArtifacts ?? {}
        ).some(Boolean)
      : manager === 'weapons'
        ? !!database.weapons.get(key)?.location
        : manager === 'teamChars' &&
          database.teams.values.some(({ loadoutData }) =>
            loadoutData.some((datum) => datum?.teamCharId === key)
          )
  return {
    teamId,
    undo: () => {
      for (const [manager, keys] of made)
        for (const key of keys)
          if (!isUsed(manager, key))
            (database[manager] as { remove: (key: string) => void }).remove(key)
    },
  }
}

/** Where every artifact and weapon is */
const locationsOf = ({ arts, weapons }: ArtCharDatabase) =>
  new Map(
    [...arts.values, ...weapons.values].map(({ id, location }) => [
      id,
      location,
    ])
  )

function checkGear(database: ArtCharDatabase, gear: AgentGear) {
  for (const [key, { artifacts, weapon }] of Object.entries(gear)) {
    const isThere =
      !!database.chars.get(key as CharacterKey) &&
      (!weapon || !!database.weapons.get(weapon)) &&
      Object.entries(artifacts).every(
        ([slot, id]) => !id || database.arts.get(id)?.slotKey === slot
      )
    if (!isThere)
      throw new AgentError(
        'Some of these pieces or characters are gone or changed since they were found. Call optimize_artifacts again.'
      )
  }
}

/**
 * Puts gear on characters: a piece swaps with the one worn in its place, which goes where it came
 * from. What comes back tells how many pieces moved, and undoes it.
 */
export function wear(database: ArtCharDatabase, gear: AgentGear) {
  checkGear(database, gear)
  const before = locationsOf(database)
  for (const [key, { artifacts, weapon }] of Object.entries(gear)) {
    const location = charKeyToLocCharKey(key as CharacterKey)
    for (const slot of allArtifactSlotKeys) {
      const id = artifacts[slot]
      const worn = database.chars.get(key as CharacterKey)?.equippedArtifacts[
        slot as ArtifactSlotKey
      ]
      if (id) database.arts.set(id, { location })
      else if (worn) database.arts.set(worn, { location: '' })
    }
    if (weapon) database.weapons.set(weapon, { location })
  }
  const after = locationsOf(database)
  const moved = [...after].filter(([id, at]) => before.get(id) !== at)
  const put = (id: string) => {
    const location = before.get(id) ?? ''
    if (database.arts.get(id)) database.arts.set(id, { location })
    // (a character always holds a weapon: one from the inventory leaves with the swap back)
    else if (location && database.weapons.get(id))
      database.weapons.set(id, { location })
  }
  return {
    moved: moved.length,
    /** Pieces moved again since then stay where they are now */
    undo: () => {
      const now = locationsOf(database)
      const back = moved.flatMap(([id, at]) => (now.get(id) === at ? id : []))
      for (const id of back) if (before.get(id)) put(id)
      for (const id of back) if (!before.get(id)) put(id)
    },
  }
}
