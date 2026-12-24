// juanlab: find the best teams, a candidate team set up in the search's copy of the database
import { deepClone } from '@genshin-optimizer/common/util'
import { kqmWeapons } from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { HEXEREI_CHARACTERS } from '@genshin-optimizer/engine/sim'
import type { BurstEvery, KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  measuredEnergyAsync,
  parseTiming,
  simTeamOf,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  LoadoutDatum,
  TeamCharacter,
  TeamOpt,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { enemyOfTeam, scopedEnemyTeam } from '../../Enemy/enemyScope'
import { kqmAutomaticCalculator } from '../kqmEnergy'
import { tabBurstEvery } from '../rotationReplay'
import {
  kqmRotationId,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import { kqmBackgroundReplayOf } from '../useKqmRun'
import { kqmRunTeamOpt } from '../useTeamOpt'
import type { MemberSource } from './memberSource'
import {
  memberConstellation,
  memberSource,
  tcKqmSettings,
  teamSources,
} from './memberSource'
import type { ChosenRotation } from './rotationFor'

/** What every team of a search shares */
export interface SearchSetting {
  /** The user's database when the search started (`searchSnapshot`): never written */
  snapshot: ArtCharDatabase
  /** A second copy, where the teams are made */
  work: ArtCharDatabase
  openTeamId: string
  /** Opened from KQM Theorycrafting: its enemy, switches, extra buffs and rotation count */
  kqmTab: boolean
  standard: KqmStandard
  gender: GenderKey
  i18n: i18n
}

/** A team ready to run */
export interface CandidateTeam {
  teamId: string
  teamOpt: TeamOpt
  sources: Partial<Record<CharacterKey, MemberSource>>
  /** Those on a real build */
  own: CharacterKey[]
  /** Those who get a TC build */
  tc: CharacterKey[]
  /** The rotation's saved timing (JSON; '': none), of the written one only */
  timing: string
  /** Opens a player of its rotation, for one run (`playedSamples`) */
  player: (stage: 'estimate' | 'full') => {
    replay: ReturnType<typeof playerOf>['replay']
    close: () => void
  }
}

/**
 * The database as a search reads it, a copy: the open tab's written rotation is the team's (the
 * helpers of the search read the KQM tab's; Team optimize without one leaves that)
 */
export function searchSnapshot(
  database: ArtCharDatabase,
  openTeamId: string,
  kqmTab: boolean
): ArtCharDatabase {
  const snapshot = database.clone() as ArtCharDatabase
  if (kqmTab || readStored(database, manualAttacksKey(openTeamId)) === '1')
    return snapshot
  const { text, opener, timing } = writtenRotationOf(database, openTeamId)
  // (not `setWrittenRotation`: it forgets the drafts typed, which the copies share)
  if (text.trim())
    snapshot.teams.setRotationFields(kqmRotationId(openTeamId), {
      Text: text,
      Opener: opener || null,
      Timing: timing || null,
      UseAttacks: null,
      Played: null,
    })
  return snapshot
}

/** The open tab's settings, as its runs read them */
export function tabTeamOpt(
  database: ArtCharDatabase,
  teamId: string,
  kqmTab: boolean
): TeamOpt {
  const saved = database.teams.get(teamId)?.teamOpt
  return kqmTab
    ? kqmRunTeamOpt(saved)
    : { ...(saved ?? initTeamOpt()), assumeMaxMain: false }
}

/**
 * The loadout a real member's saved switches and bonus stats come from: the open team's for its
 * members; else the one in the team edited last; else, in no team, the last one made
 */
export function savedLoadout(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId: string
): TeamCharacter | undefined {
  const teamIds = database.teams.keys
    .filter((id) => id !== openTeamId)
    .sort(
      (a, b) =>
        (database.teams.get(b)?.lastEdit ?? 0) -
          (database.teams.get(a)?.lastEdit ?? 0) || (a < b ? -1 : 1)
    )
  for (const id of [openTeamId, ...teamIds])
    for (const m of teamOptMembers(database, id))
      if (m.characterKey === characterKey) return m.teamChar
  return database.teamChars.values.filter((t) => t.key === characterKey).at(-1)
}

const loadoutDatum = (
  teamCharId: string,
  buildId: string | undefined
): LoadoutDatum => ({
  teamCharId,
  buildType: buildId ? 'real' : 'equipped',
  buildId: buildId ?? '',
  buildTcId: '',
  compare: false,
  compareType: 'equipped',
  compareBuildId: '',
  compareBuildTcId: '',
})

/** A member of the copy: a real one on the build and the switches it has, a TC one with none */
function addMember(
  { snapshot, work, openTeamId }: SearchSetting,
  characterKey: CharacterKey,
  source: MemberSource
): LoadoutDatum {
  work.chars.getWithInitWeapon(characterKey)
  const saved =
    source.kind === 'own'
      ? savedLoadout(snapshot, characterKey, openTeamId)
      : undefined
  const conditional = deepClone(saved?.conditional ?? {})
  // (Witch's Homework counts as done, as when Team optimize uses a rotation)
  if (source.kind === 'own' && HEXEREI_CHARACTERS.includes(characterKey))
    conditional[characterKey] = {
      ...conditional[characterKey],
      lockHomework: 'on',
    }
  const teamCharId = work.teamChars.new(characterKey, {
    ...(saved && {
      bonusStats: deepClone(saved.bonusStats),
      hitMode: saved.hitMode,
      reaction: saved.reaction,
      infusionAura: saved.infusionAura,
    }),
    conditional,
  })
  const chosen = teamOptMembers(snapshot, openTeamId).find(
    (m) => m.characterKey === characterKey
  )?.loadoutDatum.buildId
  return loadoutDatum(
    teamCharId,
    source.kind === 'own' && source.from === 'team' ? chosen : undefined
  )
}

/** The open tab's settings for another team: all that belongs to its members or rotation left out */
function candidateSettings(
  { snapshot, openTeamId, kqmTab, standard }: SearchSetting,
  sources: CandidateTeam['sources'],
  onField: CharacterKey | undefined
): TeamOpt {
  const view = tabTeamOpt(snapshot, openTeamId, kqmTab)
  const open = snapshot.teams.get(openTeamId)
  const {
    attacks: _attacks,
    rotationTime: _time,
    memberStandards: _standards,
    energyRecharge: _targets,
    energyRotation: _rotation,
    keepTeammates: _kept,
    ...saved
  } = view.kqm ?? defaultTeamOptKqm
  const kqm: TeamOptKqm = { ...saved, standard }
  if (open) {
    kqm.enemy = enemyOfTeam(scopedEnemyTeam(open, kqmTab ? 'kqm' : 'team'))
    if (!kqmTab || !kqm.teamConditional)
      kqm.teamConditional = deepClone(open.conditional)
  }
  Object.assign(kqm, tcKqmSettings(snapshot, sources, kqm))
  // (a real member's: its own)
  kqm.constellations = { ...kqm.constellations }
  for (const [k, source] of Object.entries(sources) as [
    CharacterKey,
    MemberSource,
  ][])
    if (source.kind === 'own')
      kqm.constellations[k] = memberConstellation(snapshot, k)
  return {
    ...view,
    attacks: {},
    keep: [],
    rotationTime: undefined,
    energySource: undefined,
    energyCalculator: undefined,
    onField,
    kqm: { ...kqm, energySource: 'calculator' },
  }
}

/** Team optimize's samples of members with random effects, over KQM's 8 */
const TEAM_SAMPLES = 32
/**
 * The samples a run plays: as Team optimize where the row is to show its figure (random kits can
 * differ 2% at KQM's own); a team of real builds is played once, so its estimate can afford them
 */
const playedSamples = (
  tc: readonly CharacterKey[],
  stage: 'estimate' | 'full'
) => (stage === 'full' || !tc.length ? TEAM_SAMPLES : undefined)

/** A player of the rotation for the team; `burstEvery`: at this cadence whatever the settings say */
function playerOf(
  { work, gender, i18n }: SearchSetting,
  teamId: string,
  teamOpt: TeamOpt,
  rotation: { text: string; opener: string; timing: RotationTimingSettings },
  burstEvery: BurstEvery | undefined,
  samples: number | undefined
) {
  const player = kqmBackgroundReplayOf(
    work,
    gender,
    i18n,
    teamId,
    teamOpt,
    rotation,
    true
  )
  if (!player?.replay) throw new Error('No rotation to play.')
  const { replay } = player
  return {
    replay: (input: KqmReplayInput) =>
      replay({
        ...input,
        ...(burstEvery && { burstEvery }),
        ...(samples && { samples }),
      }),
    close: () => player.close(),
  }
}

/**
 * The settings with what the team's own rotation gives: Automatic ER, as the KQM tab works it out,
 * and the attacks and length as played. A run reads its rules for gear effects nobody set from
 * those, before it plays the rotation against them: without, a team of real builds, played once,
 * would count effects as always on that the rotation turns off (2.6% too much damage)
 */
async function withRotation(
  setting: SearchSetting,
  team: Pick<CandidateTeam, 'teamId' | 'teamOpt' | 'own'>,
  player: ReturnType<typeof playerOf>,
  fixed: BurstEvery | undefined
): Promise<TeamOpt> {
  const { work } = setting
  const { teamOpt, own } = team
  const kqm = teamOpt.kqm!
  const members = teamOptMembers(work, team.teamId)
  const keys = members.map((m) => m.characterKey)
  const worn = simTeamOf(members, work).gear
  const played = await measuredEnergyAsync(
    keys,
    async (burstEvery) =>
      player.replay({
        constellations: kqm.constellations ?? {},
        gear: Object.fromEntries(
          keys.map((k) => [
            k,
            own.includes(k)
              ? (worn[k] ?? {})
              : {
                  candidates: { weapons: kqmWeapons(k, kqm).map((w) => w.key) },
                },
          ])
        ),
        overrides: {},
        burstEvery: burstEvery ?? {},
      }),
    fixed
  )
  return {
    ...teamOpt,
    attacks: played?.attacks ?? {},
    rotationTime: played?.rotationTime,
    kqm: {
      ...kqm,
      energyCalculator: kqmAutomaticCalculator(
        members,
        teamOpt,
        played?.energy,
        played?.rotationTime ?? 20
      ),
    },
  }
}

/** A member as it is, complete build or not */
const asWorn = (source: MemberSource): MemberSource =>
  source.kind === 'own'
    ? source
    : { kind: 'own', from: 'equipped', weaponId: '', artifactIds: [] }

/** Why a team cannot be run */
export type NoTeam = 'conflicts' | 'noWeapon'

/**
 * A candidate team in the copy: its real members on the build `teamSources` picks, its enemy,
 * switches and extra buffs the open tab's, its Energy Recharge worked out from its own rotation.
 * `allOwn`: everyone as they are, whatever they wear (to read the main's Energy Recharge)
 */
export async function prepareTeam(
  setting: SearchSetting,
  members: readonly CharacterKey[],
  rotation: Pick<ChosenRotation, 'kind' | 'text' | 'opener'>,
  allOwn = false
): Promise<CandidateTeam | NoTeam> {
  const { snapshot, work, openTeamId, kqmTab } = setting
  const sources = allOwn
    ? Object.fromEntries(
        members.map((k) => [k, asWorn(memberSource(snapshot, k, openTeamId))])
      )
    : teamSources(snapshot, members, openTeamId)
  if (!sources) return 'conflicts'
  const openMembers = teamOptMembers(snapshot, openTeamId).map(
    (m) => m.characterKey
  )
  const isOpen =
    openMembers.length === members.length &&
    members.every((k) => openMembers.includes(k))
  const order = isOpen ? openMembers : [...members]
  const teamOpt = candidateSettings(
    setting,
    sources,
    isOpen ? tabTeamOpt(snapshot, openTeamId, kqmTab).onField : order[0]
  )
  const own = order.filter((k) => sources[k]?.kind === 'own')
  const tc = order.filter((k) => !own.includes(k))
  if (tc.some((k) => !kqmWeapons(k, teamOpt.kqm).length)) return 'noWeapon'

  const loadoutData = order.map((k) => addMember(setting, k, sources[k]!))
  const teamId = work.teams.new({
    loadoutData,
    conditional: deepClone(teamOpt.kqm!.teamConditional!),
    ...deepClone(teamOpt.kqm!.enemy!),
  })
  if (!teamId) throw new Error('The team could not be made.')

  // (the written rotation: as the open tab plays it, timing and Burst cadence too)
  const written = isOpen && rotation.kind === 'written'
  const timing = written
    ? writtenRotationOf(snapshot, kqmRotationId(openTeamId)).timing
    : ''
  const cadence = written
    ? Object.fromEntries(
        order.map((k) => [
          k,
          tabBurstEvery(snapshot, openTeamId, kqmTab)?.[k] ?? 1,
        ])
      )
    : undefined
  const played = {
    text: rotation.text,
    opener: rotation.opener,
    timing: parseTiming(timing || null),
  }
  const measuring = playerOf(
    setting,
    teamId,
    teamOpt,
    played,
    undefined,
    playedSamples(tc, 'estimate')
  )
  try {
    const ready = await withRotation(
      setting,
      { teamId, teamOpt, own },
      measuring,
      cadence
    )
    // (the rules for real gear read the team's own settings)
    work.teams.set(teamId, { teamOpt: ready })
    return {
      teamId,
      teamOpt: ready,
      sources,
      own,
      tc,
      timing,
      player: (stage) =>
        playerOf(
          setting,
          teamId,
          ready,
          played,
          cadence,
          playedSamples(tc, stage)
        ),
    }
  } finally {
    measuring.close()
  }
}
