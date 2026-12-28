// juanlab: find the best teams, a candidate team set up in the search's copy of the database
import { deepClone } from '@genshin-optimizer/common/util'
import {
  kqmAutomaticCalculator,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import type { BurstEvery, KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  kqmBurstEvery,
  measuredEnergyAsync,
  parseTiming,
  simTeamOf,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  GenderKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  LoadoutDatum,
  TeamCharacter,
  TeamEnemy,
  TeamOpt,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import {
  defaultTeamOptKqm,
  initTeamOpt,
  validateTeamEnemy,
} from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { enemyOfTeam, scopedEnemyTeam } from '../../Enemy/enemyScope'
import type { GameMode } from '../../Enemy/gameMode'
import { setGameMode } from '../../Enemy/gameMode'
import { tabBurstEvery } from '../rotationReplay'
import {
  kqmRotationId,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import { kqmBackgroundReplayOf } from '../useKqmRun'
import { kqmRunTeamOpt } from '../useTeamOpt'
import type { FreeBuild } from './freeBuilds'
import { freeBuilds } from './freeBuilds'
import type {
  ChosenConstellations,
  MemberSource,
  SourceMode,
} from './memberSource'
import {
  memberSource,
  ownConstellation,
  tcKqmSettings,
  teamSources,
} from './memberSource'
import { passAdded } from './ownedCharacters'
import type { ChosenRotation } from './rotationFor'
import { playedLoadout, savedLoadout } from './savedLoadout'
import type { SkippedBursts } from './uncharged'
import { withoutFirstBursts } from './uncharged'
import type { WeaponSettings } from './weaponSettings'

/** What every team of a search shares */
export interface SearchSetting {
  /** The user's database when the search started (`searchSnapshot`): never written */
  snapshot: ArtCharDatabase
  /** A second copy, where the teams are made */
  work: ArtCharDatabase
  /** '': no open team, so default settings, no team switches and every real build the gear worn */
  openTeamId: string
  /** Opened from KQM Theorycrafting: its enemy, switches, extra buffs and rotation count */
  kqmTab: boolean
  standard: KqmStandard
  /** Of the TC members; absent ones: their own, KQM's when not owned */
  constellations?: ChosenConstellations
  /** Absent: 'mixed' */
  mode?: SourceMode
  /** Which weapons new TC builds may have, over the open tab's */
  weapons?: WeaponSettings
  /** The enemy every team is made against, over the open tab's */
  enemy?: TeamEnemy
  /** What the enemies' Energy particles are counted for, over the open tab's: a Stygian boss drops none */
  gameMode?: GameMode
  /** Weapons (ids) no TC member is dealt, and pieces no build is made of */
  taken?: ReadonlySet<string>
  /** Whether a member short of Energy leaves its Bursts out rather than being marked (Stygian Onslaught) */
  skipUncharged?: boolean
  gender: GenderKey
  i18n: i18n
}

/** A team ready to run */
export interface CandidateTeam {
  teamId: string
  teamOpt: TeamOpt
  sources: Partial<Record<CharacterKey, MemberSource>>
  /** Those on a real build, one made of the free pieces too */
  own: CharacterKey[]
  /** Those who get a TC build */
  tc: CharacterKey[]
  /** The team a real member's switches are from, by name, when not the open one (`savedLoadout`) */
  switchesFrom: Partial<Record<CharacterKey, string>>
  /** The rotation's saved timing (JSON; '': none), of the written one only */
  timing: string
  /** The Bursts left out for want of Energy */
  skipped?: SkippedBursts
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
  passAdded(database, snapshot)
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

const loadoutDatum = (
  teamCharId: string,
  buildId: string | undefined,
  buildTcId: string | undefined
): LoadoutDatum => ({
  teamCharId,
  buildType: buildTcId ? 'tc' : buildId ? 'real' : 'equipped',
  buildId: buildId ?? '',
  buildTcId: buildTcId ?? '',
  compare: false,
  compareType: 'equipped',
  compareBuildId: '',
  compareBuildTcId: '',
})

/** A member added to `work`: a real one on the build and the switches it has, a TC one with none */
export function addMember(
  {
    snapshot,
    work,
    openTeamId,
  }: Pick<SearchSetting, 'snapshot' | 'work' | 'openTeamId'>,
  characterKey: CharacterKey,
  source:
    | Pick<
        Extract<MemberSource, { kind: 'own' }>,
        'kind' | 'from' | 'buildTcId'
      >
    | { kind: Exclude<MemberSource['kind'], 'own'> },
  saved: TeamCharacter | undefined
): LoadoutDatum {
  work.chars.getWithInitWeapon(characterKey)
  const teamCharId = work.teamChars.new(
    characterKey,
    source.kind === 'tc' ? {} : playedLoadout(characterKey, saved)
  )
  const chosen = teamOptMembers(snapshot, openTeamId).find(
    (m) => m.characterKey === characterKey
  )?.loadoutDatum.buildId
  return loadoutDatum(
    teamCharId,
    source.kind === 'own' && source.from === 'team' ? chosen : undefined,
    source.kind === 'own' ? source.buildTcId : undefined
  )
}

/**
 * The members in the order the team has them (the open team's own, when it is that one), and who is
 * on the field
 */
export function teamOrder(
  { snapshot, openTeamId, kqmTab }: TabOf,
  members: readonly CharacterKey[]
) {
  const openMembers = teamOptMembers(snapshot, openTeamId).map(
    (m) => m.characterKey
  )
  const isOpen =
    openMembers.length === members.length &&
    members.every((k) => openMembers.includes(k))
  return {
    isOpen,
    order: isOpen ? openMembers : [...members],
    onField: isOpen
      ? tabTeamOpt(snapshot, openTeamId, kqmTab).onField
      : members[0],
  }
}

type TabOf = Pick<SearchSetting, 'snapshot' | 'openTeamId' | 'kqmTab'>

/**
 * The open tab's settings for another team: all that belongs to its members or rotation left out.
 * No open team: the default ones
 */
export function candidateSettings(
  {
    snapshot,
    openTeamId,
    kqmTab,
    standard,
    enemy,
    gameMode,
    taken,
    weapons,
    mode,
  }: TabOf &
    Pick<
      SearchSetting,
      'standard' | 'enemy' | 'gameMode' | 'taken' | 'weapons' | 'mode'
    >,
  sources: CandidateTeam['sources'],
  onField: CharacterKey | undefined,
  /** For the open team's own written rotation: what is set by hand for its Energy goes with it */
  ownRotation: boolean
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
  const { energySource, energyCalculator } = (kqmTab ? view.kqm : view) ?? {}
  const kqm: TeamOptKqm = {
    ...saved,
    ...weapons,
    standard,
    // (else only the fight's own settings: a Burst cadence set by hand would stay through every sync,
    // and with manual Energy Recharge the tab plays none)
    energyCalculator:
      energyCalculator && !(ownRotation && energySource === 'calculator')
        ? {
            ...energyCalculator,
            members: {},
            opening: undefined,
            timeline: undefined,
          }
        : energyCalculator,
  }
  if (open) {
    kqm.enemy = enemyOfTeam(scopedEnemyTeam(open, kqmTab ? 'kqm' : 'team'))
    if (!kqmTab || !kqm.teamConditional)
      kqm.teamConditional = deepClone(open.conditional)
  } else kqm.teamConditional = { resonance: {}, reaction: {} }
  // (with every stat it leaves out: a run reads its RES here)
  if (enemy || !open)
    kqm.enemy = validateTeamEnemy(enemy ?? { enemyOverride: {} })
  Object.assign(
    kqm,
    tcKqmSettings(snapshot, sources, kqm, mode === 'tc' ? undefined : taken)
  )
  // (a real member's: its own)
  kqm.constellations = { ...kqm.constellations }
  for (const [k, source] of Object.entries(sources) as [
    CharacterKey,
    MemberSource,
  ][])
    if (source.kind !== 'tc')
      kqm.constellations[k] = ownConstellation(snapshot, k, source)
  const settings: TeamOpt = {
    ...view,
    attacks: {},
    keep: [],
    rotationTime: undefined,
    energySource: undefined,
    energyCalculator: undefined,
    onField,
    kqm: { ...kqm, energySource: 'calculator' },
  }
  if (gameMode)
    setGameMode(
      settings,
      true,
      Object.keys(sources) as CharacterKey[],
      gameMode
    )
  return settings
}

/** Team optimize's samples of members with random effects, over KQM's 8 */
const TEAM_SAMPLES = 32
/**
 * The samples a run plays: Team optimize's where the row is to show its figure, a full run or the
 * only one of a team of real builds; KQM's own 8 for the other estimates (random kits up to 1.7%
 * apart, so those are compared with each other only)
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
  samples: number | undefined,
  late: readonly CharacterKey[] = []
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
  if (!player?.replay) {
    player?.close()
    throw new Error('No rotation to play.')
  }
  const { replay } = player
  return {
    replay: async (input: KqmReplayInput) => {
      const played = await replay({
        ...input,
        ...(burstEvery && { burstEvery }),
        ...(samples && { samples }),
      })
      return played?.energy && late.length
        ? { ...played, energy: withoutFirstBursts(played.energy, late) }
        : played
    },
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

/** The TC build the user has saved that a member plays with */
export const buildTcOf = (source: MemberSource | undefined) =>
  source?.kind === 'own' ? source.buildTcId : undefined

/** A loadout of `database` on a new saved build of these pieces */
export function wearFree(
  database: ArtCharDatabase,
  datum: LoadoutDatum,
  characterKey: CharacterKey,
  { weaponId, artifactIds }: FreeBuild,
  name = characterKey as string
): void {
  const buildId = database.builds.new({
    name,
    characterKey,
    weaponId,
    artifactIds: Object.fromEntries(
      artifactIds.flatMap((id) => {
        const slot = database.arts.get(id)?.slotKey
        return slot ? [[slot, id]] : []
      })
    ) as Record<ArtifactSlotKey, string>,
    srcTeamCharId: datum.teamCharId,
  })
  if (!buildId) throw new Error(`${characterKey}'s build could not be made.`)
  datum.buildType = 'real'
  datum.buildId = buildId
}

/** The builds of the free pieces a team was made with */
const freeOf = (
  { sources }: Pick<CandidateTeam, 'sources'>,
  free: readonly CharacterKey[]
): Partial<Record<CharacterKey, FreeBuild>> =>
  Object.fromEntries(
    free.flatMap((k) => {
      const s = sources[k]
      return s?.kind === 'own' && s.from === 'free'
        ? [[k, { weaponId: s.weaponId, artifactIds: s.artifactIds }]]
        : []
    })
  )

/** Why a team cannot be run */
export type NoTeam = 'conflicts' | 'noWeapon' | 'noPieces'

/**
 * A candidate team in the copy: its real members on the build `teamSources` picks, its enemy
 * (unless one is given), switches and extra buffs the open tab's, its Energy Recharge worked out from
 * its own rotation. Those to be built of the free pieces are, for this rotation.
 * `skipped`: the Bursts its members leave out for want of Energy; `from`: the team it was before
 * that, whose builds of the free pieces it keeps (made for as much Energy as they can give).
 * `allOwn`: everyone as they are, whatever they wear (to read the main's Energy Recharge)
 */
export async function prepareTeam(
  setting: SearchSetting,
  members: readonly CharacterKey[],
  rotation: Pick<ChosenRotation, 'kind' | 'text' | 'opener'>,
  allOwn = false,
  isCancelled?: () => boolean,
  skipped?: SkippedBursts,
  from?: Pick<CandidateTeam, 'sources'>
): Promise<CandidateTeam | NoTeam> {
  const { snapshot, work, openTeamId, kqmTab } = setting
  const sources = allOwn
    ? Object.fromEntries(
        members.map((k) => [k, asWorn(memberSource(snapshot, k, openTeamId))])
      )
    : teamSources(
        snapshot,
        members,
        openTeamId,
        setting.constellations,
        setting.mode
      )
  if (!sources) return 'conflicts'
  const { isOpen, order, onField } = teamOrder(setting, members)
  const written = isOpen && rotation.kind === 'written'
  const teamOpt = candidateSettings(setting, sources, onField, written)
  const own = order.filter((k) => sources[k]?.kind !== 'tc')
  const free = order.filter((k) => sources[k]?.kind === 'free')
  const tc = order.filter((k) => !own.includes(k))
  if (tc.some((k) => !kqmWeapons(k, teamOpt.kqm).length)) return 'noWeapon'

  const loadouts = Object.fromEntries(
    own.map((k) => [
      k,
      savedLoadout(snapshot, k, openTeamId, buildTcOf(sources[k])),
    ])
  )
  const loadoutData = order.map((k) =>
    addMember(setting, k, sources[k]!, loadouts[k]?.teamChar)
  )
  const teamId = work.teams.new({
    loadoutData,
    conditional: deepClone(teamOpt.kqm!.teamConditional!),
    ...deepClone(teamOpt.kqm!.enemy!),
  })
  if (!teamId) throw new Error('The team could not be made.')

  // (only the open team's written rotation keeps the user's timing edits and Burst cadence, as the
  // open tab plays it: they belong to that text. Any other plays with the default timing, at the
  // cadence its own Energy Recharge gives)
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
    : skipped?.every
  const played = {
    text: rotation.text,
    // (the Energy of a fight that begins with none and a rotation without Bursts: the loop's own
    // without them. A written opener has Bursts nobody could pay for)
    opener: setting.skipUncharged ? '' : rotation.opener,
    timing: parseTiming(timing || null),
  }
  const measured = async () => {
    const measuring = playerOf(
      setting,
      teamId,
      teamOpt,
      played,
      undefined,
      playedSamples(tc, 'estimate'),
      skipped?.late
    )
    try {
      return await withRotation(
        setting,
        { teamId, teamOpt, own },
        measuring,
        cadence
      )
    } finally {
      measuring.close()
    }
  }
  let ready = await measured()
  if (free.length) {
    // (a build saved for the open team may be of pieces no one wears)
    const used = Object.values(sources).flatMap((s) =>
      s?.kind === 'own' ? [s.weaponId, ...s.artifactIds] : []
    )
    const builds = from
      ? freeOf(from, free)
      : await freeBuilds(
          { ...setting, taken: new Set([...(setting.taken ?? []), ...used]) },
          { teamId, teamOpt: ready },
          free,
          played,
          isCancelled
        )
    if (!builds) return 'noPieces'
    for (const k of free) {
      const build = builds[k]!
      sources[k] = { kind: 'own', from: 'free', ...build }
      wearFree(work, loadoutData[order.indexOf(k)]!, k, build)
    }
    work.teams.set(teamId, { loadoutData })
    // (the Energy, and what gear does, are those of the builds found)
    ready = await measured()
  }
  // (the rules for real gear read the rotation's length here, and its attacks from the run's
  // settings: kept out of the database, which holds only the first `TEAM_OPT_MAX_ATTACKS`)
  work.teams.set(teamId, { teamOpt: { ...ready, attacks: {} } })
  return {
    teamId,
    teamOpt: ready,
    sources,
    own,
    tc,
    switchesFrom: Object.fromEntries(
      own.flatMap((k) => {
        const team = loadouts[k]?.team
        return team === undefined ? [] : [[k, team]]
      })
    ),
    timing,
    ...(skipped && { skipped }),
    player: (stage) =>
      playerOf(
        setting,
        teamId,
        ready,
        played,
        // (with some set, the others' as measured: a play is at one cadence for all)
        skipped ? { ...kqmBurstEvery(ready.kqm), ...skipped.every } : cadence,
        playedSamples(tc, stage),
        skipped?.late
      ),
  }
}
