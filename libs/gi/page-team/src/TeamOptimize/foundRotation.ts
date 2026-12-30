import type { BurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import {
  hash53,
  type TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import {
  kqmBurstEvery,
  parseFrameData,
  parseTiming,
  teamBurstEvery,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import type {
  FoundRun,
  RotationPlayed,
  TabRotation,
} from '@genshin-optimizer/gi/rotation-search'
import { usedSettings } from '@genshin-optimizer/gi/rotation-search'
import { runEnemyKey } from '@genshin-optimizer/gi/ui'
import type { i18n } from 'i18next'
import { startTransition } from 'react'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import { keepBursts } from './burstMemory'
import { withBurstEvery, withoutBursts } from './burstSettings'
import { kqmEnergyRotationKey, kqmEnergyUpdate } from './kqmEnergy'
import { playGivenRotation } from './rotationReplay'
import { keepSearch } from './rotationSearchMemory'
import {
  frameDataKey,
  keepRotations,
  playedRotationKey,
  readStored,
  rotationIdOf,
  saveDrafts,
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

/**
 * The tab's settings once a rotation found is its own (`written`): on Automatic ER with a Burst
 * plan's cadences, and with the Automatic ER worked out for it, as the tab saves it once it is
 * written
 */
function settingsWith(
  database: ArtCharDatabase,
  teamId: string,
  tab: 'kqm' | 'team',
  written: string,
  burstEvery: BurstEvery | undefined,
  run: FoundRun | undefined
): TeamOpt {
  const team = database.teams.get(teamId)
  const members = teamOptMembers(database, teamId)
  const saved = structuredClone(team?.teamOpt ?? initTeamOpt())
  const teamOpt = burstEvery
    ? withBurstEvery(
        tab,
        saved,
        members.map((m) => m.characterKey),
        burstEvery
      )
    : saved
  const measured = run?.measured
  if (!measured) return teamOpt
  if (!('energy' in measured))
    return {
      ...teamOpt,
      energySource: 'calculator',
      energyCalculator: structuredClone(measured),
      energyRotation: written,
    }
  const kqmTeamOpt = kqmRunTeamOpt(teamOpt)
  const update = kqmEnergyUpdate({
    members,
    teamOpt: kqmTeamOpt,
    written: kqmEnergyRotationKey(written, kqmTeamOpt, team),
    ready: true,
    rotationEnergy: measured.energy,
    playedTime: measured.energyTime,
  })
  return update
    ? {
        ...teamOpt,
        kqm: { ...(teamOpt.kqm ?? defaultTeamOptKqm), ...update.kqm },
      }
    : teamOpt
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

/** (apart from what is used: an undo kept for the visit would keep its builds, megabytes of them) */
const undoOf = (steps: readonly ((() => void) | undefined)[]) => () =>
  startTransition(() => {
    for (const step of steps) step?.()
  })

/**
 * A rotation a search found made the tab's own, its first rotation with it: written, its Automatic
 * ER saved, played, and the run that found its builds the tab's last one, so the tab shows the DPS
 * the search listed, and goes on from there where those are quick ones. Without `run` only the
 * rotation. Gives back its undo; undefined: it does not play, and nothing changed.
 *
 * It is played first; then all of it is saved at once, in a transition with `onUsed`: the page is
 * drawn once, without blocking.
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
  onUsed,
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
  /** What changes on the page with it (its window closes, and what is said of it), given its undo */
  onUsed?: (undo: () => void) => void
}): Promise<(() => void) | undefined> {
  const kqm = tab === 'kqm'
  const settings = usedSettings(saved, opener)
  const timing = JSON.stringify(settings.timing)
  const frameData = JSON.stringify(settings.frameData)
  const played = {
    text,
    opener: settings.opener,
    timing: parseTiming(timing),
    frameData: parseFrameData(frameData),
  }
  const settingsNow = () =>
    settingsWith(
      database,
      teamId,
      tab,
      playedRotationKey(text, played.opener, played.timing, played.frameData),
      burstEvery,
      run
    )
  const teamOptBefore = database.teams.get(teamId)?.teamOpt
  const teamOpt = settingsNow()
  const usePlayed = await playGivenRotation(
    database,
    teamId,
    { kqm, i18n, gender },
    {
      ...played,
      burstEvery: kqm ? kqmBurstEvery(teamOpt.kqm) : teamBurstEvery(teamOpt),
    }
  )
  if (!usePlayed) return undefined

  const use = () => {
    const putBack = keepTab(database, teamId)
    const burstsKey = burstSettingsKey(database, teamId, tab, settings)
    setWrittenRotation(database, rotationIdOf(teamId, kqm), {
      text,
      opener: settings.opener,
      timing,
    })
    writeStored(database, frameDataKey, frameData)
    if (burstEvery || run?.measured) {
      const isSame = database.teams.get(teamId)?.teamOpt === teamOptBefore
      const next = isSame ? teamOpt : settingsNow()
      database.teams.initializeSettings(teamId, (team) => {
        team.teamOpt = next
      })
    }
    if (!usePlayed()) {
      putBack()
      return undefined
    }
    // (all of it was saved as the page saves by itself, but the player chose it)
    database.teams.set(teamId, { lastEdit: Date.now() })
    const putRunBack =
      run &&
      (run.tab === 'kqm'
        ? adoptKqmRun(database, teamId, run)
        : adoptTeamRun(run))
    const putSearchBack =
      run &&
      keepSearch(
        tab,
        teamId,
        searchSettingsKey(database, teamId, tab, settings)
      )
    if (run?.tab === 'kqm' && run.isUnfinished)
      finishKqmRun(database, gender, i18n, teamId, attackStates)
    const putBurstsBack = keepBursts(
      tab,
      teamId,
      burstsKey,
      burstSettingsKey(database, teamId, tab, settings)
    )
    const undo = undoOf([putBack, putRunBack, putSearchBack, putBurstsBack])
    onUsed?.(undo)
    return undo
  }
  let undo: (() => void) | undefined
  startTransition(() => {
    undo = use()
  })
  return undo
}
