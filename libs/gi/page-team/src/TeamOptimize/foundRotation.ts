import type { BurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import {
  hash53,
  type TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { runEnemyKey } from '@genshin-optimizer/gi/ui'
import type { i18n } from 'i18next'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import { keepBursts } from './burstMemory'
import { withBurstEvery, withoutBursts } from './burstSettings'
import { kqmEnergyRotationKey, kqmEnergyUpdate } from './kqmEnergy'
import { applySavedRotationAsync } from './rotationReplay'
import { keepSearch } from './rotationSearchMemory'
import type {
  FoundRun,
  RotationPlayed,
  TabRotation,
} from './rotationSearchSource'
import { usedSettings } from './rotationSearchSource'
import {
  frameDataKey,
  keepRotations,
  readStored,
  rotationIdOf,
  saveDrafts,
  savedPlayedRotationKey,
  setWrittenRotation,
  writeStored,
} from './rotationStore'
import { teamRoster, unorderedRoster } from './runScope'
import { adoptKqmRun, finishKqmRun } from './useKqmRun'
import {
  damageInputsKey,
  inventoryRequirementsKey,
  kqmRunKey,
  kqmRunTeamOpt,
  setByHand,
  teamOptRunKey,
} from './useTeamOpt'

/** Makes a run Team optimize's last result (`useTeamOptRun`'s `adopt`); gives back its undo */
export type AdoptTeamRun = (run: {
  result: TeamOptResult
  seconds: number
  rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
}) => () => void

/**
 * What a tab's builds are found with besides its rotation, as a short key: the members, its
 * settings and enemy, and how it counts a rotation. What follows from the rotation written (its
 * attacks, its Automatic ER) is left out.
 */
export function searchSettingsKey(
  database: ArtCharDatabase,
  teamId: string,
  tab: 'kqm' | 'team',
  { timing, frameData }: Pick<TabRotation, 'timing' | 'frameData'>,
  /** The tab's settings as they count here, from those saved */
  read: (teamOpt: TeamOpt) => TeamOpt = (teamOpt) => teamOpt
): string {
  const team = database.teams.get(teamId)
  // (each rotation found says itself whether its first one is counted)
  const { countOpener: _, ...counted } = timing
  const played = [
    counted,
    frameData,
    unorderedRoster(teamRoster(database, teamId)),
  ]
  if (tab === 'team')
    return hash53(
      JSON.stringify([
        ...played,
        teamOptRunKey(setByHand(read(team?.teamOpt ?? initTeamOpt()))),
        inventoryRequirementsKey(database, teamId),
        damageInputsKey(database, teamId),
        team && runEnemyKey(team),
      ])
    )
  const teamOpt = read(kqmRunTeamOpt(team?.teamOpt))
  const {
    energyRotation: _written,
    energyRecharge,
    energyCalculator,
    ...kqm
  } = teamOpt.kqm ?? defaultTeamOptKqm
  const manual = kqm.energySource === 'manual'
  return hash53(
    JSON.stringify([
      ...played,
      kqmRunKey({
        ...teamOpt,
        attacks: {},
        onField: undefined,
        kqm: {
          ...kqm,
          energySource: manual ? 'manual' : 'calculator',
          ...(manual && { energyRecharge }),
          energyCalculator: setByHand({ ...teamOpt, energyCalculator })
            .energyCalculator,
        },
      }),
      team && runEnemyKey(kqmEnemyTeam(team)),
    ])
  )
}

/**
 * What a rotation's Burst plans are compared with, as a short key: `searchSettingsKey` without what
 * each has of its own (its Burst cadences and frames), on Automatic ER whatever the tab has
 */
export const burstSettingsKey = (
  database: ArtCharDatabase,
  teamId: string,
  tab: 'kqm' | 'team',
  { timing, frameData }: Pick<TabRotation, 'timing' | 'frameData'>
): string =>
  searchSettingsKey(
    database,
    teamId,
    tab,
    { timing: { ...timing, edits: {} }, frameData },
    (teamOpt) => withoutBursts(tab, teamOpt)
  )

/** Automatic ER with these Burst cadences, saved in the tab's settings (`BurstPlan.burstEvery`) */
function saveBurstEvery(
  database: ArtCharDatabase,
  teamId: string,
  tab: 'kqm' | 'team',
  burstEvery: BurstEvery
) {
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  database.teams.initializeSettings(teamId, (team) => {
    const teamOpt = structuredClone(team.teamOpt ?? initTeamOpt())
    team.teamOpt = withBurstEvery(tab, teamOpt, members, burstEvery)
  })
}

/** The Automatic ER worked out for a rotation, saved as the tab saves it once it is written */
function saveMeasuredEnergy(
  database: ArtCharDatabase,
  teamId: string,
  { tab, measured }: FoundRun
) {
  if (!measured) return
  const save = (update: (teamOpt: TeamOpt) => void) =>
    database.teams.initializeSettings(teamId, (team) => {
      const teamOpt = structuredClone(team.teamOpt ?? initTeamOpt())
      update(teamOpt)
      team.teamOpt = teamOpt
    })
  const written = savedPlayedRotationKey(
    database,
    rotationIdOf(teamId, tab === 'kqm')
  )
  if (!('energy' in measured)) {
    save((teamOpt) => {
      teamOpt.energySource = 'calculator'
      teamOpt.energyCalculator = structuredClone(measured)
      teamOpt.energyRotation = written
    })
    return
  }
  const teamOpt = kqmRunTeamOpt(database.teams.get(teamId)?.teamOpt)
  const update = kqmEnergyUpdate({
    members: teamOptMembers(database, teamId),
    teamOpt,
    written: kqmEnergyRotationKey(written, teamOpt, database.teams.get(teamId)),
    ready: true,
    rotationEnergy: measured.energy,
    playedTime: measured.energyTime,
  })
  if (update)
    save((saved) => {
      saved.kqm = { ...(saved.kqm ?? defaultTeamOptKqm), ...update.kqm }
    })
}

/** The tab's rotation, settings and members' switches as they are now: puts them back */
function keepTab(database: ArtCharDatabase, teamId: string) {
  // (what was typed in the writer and not used yet is put back too)
  saveDrafts()
  const rotations = keepRotations(database, teamId)
  const frameData = readStored(database, frameDataKey)
  const switches = teamOptMembers(database, teamId).map(
    ({ teamCharId }) =>
      [
        teamCharId,
        structuredClone(database.teamChars.get(teamCharId)?.conditional ?? {}),
      ] as const
  )
  return () => {
    saveDrafts()
    rotations()
    writeStored(database, frameDataKey, frameData)
    for (const [id, conditional] of switches)
      database.teamChars.set(id, (teamChar) => {
        teamChar.conditional = conditional
      })
  }
}

/**
 * A rotation a search found made the tab's own, its first rotation with it: written, its Automatic
 * ER saved, played, and the run that found its builds the tab's last one, so the tab shows the DPS
 * the search listed, and goes on from there where those are quick ones. Without `run` only the
 * rotation. Gives back its undo; undefined: it does not play, and nothing changed.
 */
export async function applyFoundRotation({
  database,
  gender,
  i18n,
  teamId,
  tab,
  rotation: { text, opener },
  saved,
  run,
  attackStates,
  burstEvery,
  adoptTeamRun,
}: {
  database: ArtCharDatabase
  gender: GenderKey
  i18n: i18n
  teamId: string
  tab: 'kqm' | 'team'
  rotation: RotationPlayed
  /** The tab's rotation settings the search played with */
  saved: TabRotation
  run?: FoundRun
  /** The states a KQM run gives every attack */
  attackStates?: readonly RunAttackState[]
  /** A Burst plan's cadences: set on the tab's ER calculator, which is on Automatic ER from then on */
  burstEvery?: BurstEvery
  adoptTeamRun: AdoptTeamRun
}): Promise<(() => void) | undefined> {
  const kqm = tab === 'kqm'
  const putBack = keepTab(database, teamId)
  const settings = usedSettings(saved, opener)
  const burstsKey = burstSettingsKey(database, teamId, tab, settings)
  setWrittenRotation(database, rotationIdOf(teamId, kqm), {
    text,
    opener: settings.opener,
    timing: JSON.stringify(settings.timing),
  })
  writeStored(database, frameDataKey, JSON.stringify(settings.frameData))
  // (before it is played: its Bursts are played as often as this counts them)
  if (burstEvery) saveBurstEvery(database, teamId, tab, burstEvery)
  if (run) saveMeasuredEnergy(database, teamId, run)
  let isPlayed = false
  try {
    isPlayed = await applySavedRotationAsync(database, teamId, {
      kqm,
      i18n,
      gender,
    })
  } finally {
    if (!isPlayed) putBack()
  }
  if (!isPlayed) return undefined
  const putRunBack =
    run &&
    (run.tab === 'kqm' ? adoptKqmRun(database, teamId, run) : adoptTeamRun(run))
  const putSearchBack =
    run &&
    keepSearch(tab, teamId, searchSettingsKey(database, teamId, tab, settings))
  if (run?.tab === 'kqm' && run.isUnfinished)
    finishKqmRun(database, gender, i18n, teamId, attackStates)
  const putBurstsBack = keepBursts(
    tab,
    teamId,
    burstsKey,
    burstSettingsKey(database, teamId, tab, settings)
  )
  return () => {
    putBack()
    putRunBack?.()
    putSearchBack?.()
    putBurstsBack()
  }
}
