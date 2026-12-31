import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { artMaxLevel } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc, Team } from '@genshin-optimizer/gi/db'
import { packTeamAttacks } from '@genshin-optimizer/gi/db'
import { kqmExactDps } from '@genshin-optimizer/gi/rotation-search'
import type { TeamLinkTeamJson } from '@genshin-optimizer/gi/team-link'
import {
  enemyInBrief,
  fightInBrief,
  memberInBrief,
  rotationInBrief,
  TEAM_LINK_FORMAT,
  TEAM_LINK_VERSION,
} from '@genshin-optimizer/gi/team-link'
import { defaultRotationTime, shareTeamData } from '@genshin-optimizer/gi/ui'
import type { i18n } from 'i18next'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import { currentDamage, currentDpsKey } from '../TeamOptimize/currentDps'
import { foundTcBuilds, shownFoundBuilds } from '../TeamOptimize/foundBuilds'
import { kqmTcBuilds, shownKqm } from '../TeamOptimize/kqmShownBuilds'
import { rotationIdOf, writtenRotationOf } from '../TeamOptimize/rotationStore'
import { kqmFinishedRun, kqmRunCurrent } from '../TeamOptimize/useKqmRun'
import { teamExportSettings } from '../teamExport'
import type { OwnTeam, SharedTab } from './ownTeam'
import { packSharedTeam } from './ownTeam'

/** How long a link may wait for a DPS that was not worked out yet */
const DPS_TIME = 2_500

export interface ShareSettings {
  /** On the KQM tab: its builds, and the results shown there; else those Team optimize shows */
  kqm: boolean
  /** The KQM builds' name in the members' lists */
  kqmName: string
  i18n: i18n
  gender: GenderKey
}

/** A team's short link */
export const makeTeamLink = async (
  database: ArtCharDatabase,
  teamId: string,
  settings: ShareSettings
) => shareTeamData(await teamToShare(database, teamId, settings))

/** A team as it is now, as a short link keeps it */
export async function teamToShare(
  database: ArtCharDatabase,
  teamId: string,
  settings: ShareSettings
): Promise<string> {
  const { kqm } = settings
  const saved = database.teams.get(teamId)
  const shown = kqm ? shownKqm(database, teamId) : undefined
  const builds = kqm
    ? kqmTcBuilds(database, teamId, settings.kqmName)
    : foundTcBuilds(database, teamId)
  const found = Object.keys(builds).length
    ? shownFoundBuilds(database, teamId)
    : undefined
  const own = ownTeamOf(database, teamId, {
    tab: kqm ? 'kqm' : 'optimize',
    builds,
    withResults: kqm,
  })
  const reference = shown
    ? kqmReference(database, teamId, shown.result)
    : found
      ? found.damage && referenceOf(found.damage.total, found.damage.seconds)
      : await ownReference(database, teamId, settings)
  const whole = own.team as ExportedTeam
  // (what is typed but not used yet stays with who types it)
  for (const document of Object.values(whole.rotationDocuments ?? {})) {
    delete document.Draft
    delete document.OpenerDraft
  }
  // (a theorycraft build is counted at its own levels: a found one at those its DPS is for)
  if (!kqm && found && saved?.teamOpt?.assumeMaxMain)
    whole.loadoutData.forEach((loadout, i) => {
      if (!loadout) return
      const isTc = saved.loadoutData[i]?.buildType === 'tc'
      if (isTc && !builds[loadout.key]) return
      for (const { artifact } of loadout.buildTcs)
        for (const slot of Object.values(artifact.slots))
          slot.level = Math.max(slot.level, artMaxLevel[slot.rarity])
    })
  const rotation = rotationInBrief(
    writtenRotationOf(database, rotationIdOf(teamId, kqm))
  )
  const tab = kqm ? saved?.teamOpt?.kqm : saved?.teamOpt
  const enemy = saved && (kqm ? kqmEnemyTeam(saved) : saved)
  const fight = enemy && fightInBrief(enemy, tab?.energyCalculator)
  const buffs = tab?.extraBuffsOff ? undefined : tab?.bonusStats
  const team: TeamLinkTeamJson = {
    name: whole.name,
    ...(whole.description && { description: whole.description }),
    members: whole.loadoutData.flatMap((loadout) => {
      if (!loadout) return []
      const { key, buildTcs, activeBuildTc = 0 } = loadout
      const build = buildTcs[activeBuildTc]
      return [build ? memberInBrief(key, build) : { character: key }]
    }),
    ...(rotation && { rotation }),
    ...(enemy && { enemy: enemyInBrief(enemy) }),
    ...(fight && { fight }),
    ...(buffs && Object.keys(buffs).length && { buffs }),
    ...(reference && { reference }),
  }
  return packSharedTeam(
    { format: TEAM_LINK_FORMAT, version: TEAM_LINK_VERSION, teams: [team] },
    { ...own, team: packTeamAttacks(whole) }
  )
}

/**
 * A team as it is now, to be added elsewhere (`addOwnTeam`): with its last KQM results if asked for,
 * and the members in `builds` on those instead of their own
 */
export function ownTeamOf(
  database: ArtCharDatabase,
  teamId: string,
  {
    tab = 'optimize',
    builds,
    withResults,
  }: {
    tab?: SharedTab
    builds?: Partial<Record<CharacterKey, BuildTc>>
    withResults: boolean
  }
): OwnTeam {
  const shown = withResults ? shownKqm(database, teamId) : undefined
  const run = withResults ? kqmFinishedRun(database, teamId) : undefined
  const team = JSON.parse(
    JSON.stringify(
      database.teams.export(
        teamId,
        teamExportSettings(database, teamId, {
          everyBuild: false,
          buildsInUse: builds,
        })
      )
    )
  ) as ExportedTeam
  // (what is about the database it is in, not the team: the same team is shared by the same link)
  delete team.lastEdit
  const { added: _added, ...from } = team.importedFrom ?? {}
  if (Object.keys(from).length) team.importedFrom = from
  else delete team.importedFrom
  for (const loadout of team.loadoutData) {
    if (!loadout) continue
    delete loadout.id
    delete loadout.optConfig?.id
    for (const build of loadout.buildTcs)
      for (const key of ['id', 'origin', 'srcTeamCharId'] as const)
        delete build[key]
  }
  return {
    team,
    tab,
    ...(shown &&
      run &&
      kqmRunCurrent(database, teamId, run) && {
        results: { result: { ...shown.result }, seconds: run.seconds },
      }),
  }
}

/** A team as `database.teams.export` gives it */
type ExportedTeam = Omit<Team, 'loadoutData' | 'lastEdit'> & {
  lastEdit?: number
  loadoutData: (
    | {
        id?: string
        key: CharacterKey
        buildTcs: (BuildTc & { id?: string })[]
        activeBuildTc?: number
        optConfig?: { id?: string }
      }
    | undefined
  )[]
}

const referenceOf = (damage: number, seconds: number) =>
  damage > 0 && seconds > 0
    ? {
        dps: Math.round(damage / seconds),
        damage: Math.round(damage),
        rotationSeconds: Number(seconds.toFixed(2)),
      }
    : undefined

function kqmReference(
  database: ArtCharDatabase,
  teamId: string,
  result: NonNullable<ReturnType<typeof shownKqm>>['result']
) {
  const { total } = result.after
  const time = database.teams.get(teamId)?.teamOpt?.kqm?.rotationTime
  const dps = kqmExactDps(result, time)
  return dps ? referenceOf(total, total / dps) : undefined
}

async function ownReference(
  database: ArtCharDatabase,
  teamId: string,
  at: { i18n: i18n; gender: GenderKey }
) {
  const known = database.teamOptResults.getCurrent(teamId)
  if (known && known.key === currentDpsKey(database, teamId))
    return referenceOf(known.total, known.rotationTime ?? defaultRotationTime)
  let isLate = false
  const late = new Promise<undefined>((resolve) =>
    setTimeout(() => {
      isLate = true
      resolve(undefined)
    }, DPS_TIME)
  )
  // (a team whose damage cannot be worked out is shared without it)
  const damage = await Promise.race([
    currentDamage(database, teamId, at, () => isLate).catch(() => undefined),
    late,
  ])
  return (
    damage &&
    referenceOf(damage.total, damage.rotationTime ?? defaultRotationTime)
  )
}
