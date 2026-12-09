import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'

/** A saved build (`build`) or a theorycraft build (`buildTc`, Direct stats too) */
export interface BuildRef {
  kind: 'build' | 'buildTc'
  id: string
}

/** A team slot on a build: as its build, its comparison, or the build it goes back to */
export interface BuildUse {
  teamId: string
  teamName: string
  characterKey: CharacterKey
  as: 'active' | 'compare' | 'previous'
}

function slotUse(
  datum: LoadoutDatum,
  { kind, id }: BuildRef
): BuildUse['as'] | undefined {
  if (kind === 'build') {
    if (datum.buildType === 'real' && datum.buildId === id) return 'active'
    if (datum.compareType === 'real' && datum.compareBuildId === id)
      return 'compare'
    if (datum.buildType === 'tc' && datum.previousBuild?.buildId === id)
      return 'previous'
    return undefined
  }
  if (datum.buildType === 'tc' && datum.buildTcId === id) return 'active'
  if (datum.compareType === 'tc' && datum.compareBuildTcId === id)
    return 'compare'
  return undefined
}

/** The team slots on a build, in team order */
export function buildUses(database: ArtCharDatabase, ref: BuildRef) {
  return database.teams.entries.flatMap(([teamId, team]) =>
    team.loadoutData.flatMap((datum) => {
      const as = datum && slotUse(datum, ref)
      const characterKey =
        datum && database.teamChars.get(datum.teamCharId)?.key
      return as && characterKey
        ? [{ teamId, teamName: team.name, characterKey, as }]
        : []
    })
  )
}

/**
 * Deletes a build; the teams on it fall back as they do (to Equipped). Returns the undo: the build
 * again, with the same id, and each team slot it changed back on it (a slot changed since is left).
 */
export function removeBuildWithUndo(database: ArtCharDatabase, ref: BuildRef) {
  const store = ref.kind === 'build' ? database.builds : database.buildTcs
  const value = store.get(ref.id)
  if (!value) return undefined
  const saved = structuredClone(value)
  const teamIds = new Set(buildUses(database, ref).map((use) => use.teamId))
  const before = new Map(
    [...teamIds].map((teamId) => [
      teamId,
      structuredClone(database.teams.get(teamId)!.loadoutData),
    ])
  )
  store.remove(ref.id)
  const after = new Map(
    [...teamIds].map((teamId) => [
      teamId,
      JSON.stringify(database.teams.get(teamId)?.loadoutData ?? []),
    ])
  )
  return () => {
    if (store.get(ref.id)) return
    ;(store.set as (id: string, value: object) => boolean)(ref.id, saved)
    for (const [teamId, slots] of before) {
      const left = JSON.parse(after.get(teamId)!) as (LoadoutDatum | null)[]
      database.teams.set(teamId, (team) => {
        team.loadoutData = team.loadoutData.map((datum, i) =>
          datum &&
          slots[i]?.teamCharId === datum.teamCharId &&
          JSON.stringify(datum) === JSON.stringify(left[i])
            ? slots[i]
            : datum
        )
      })
    }
  }
}
