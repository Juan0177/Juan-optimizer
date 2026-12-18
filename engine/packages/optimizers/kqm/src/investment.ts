import { notEmpty } from '@genshin-optimizer/common/util'
import {
  calculateEnergyRecharge,
  energyMethod,
  isCalcEnergyWeapon,
  isFavonius,
  type RotationEnergy,
  syncEnergyCalculator,
  upgradeConstellationModes,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  evaluateTeamRotation,
  type TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  type FrameData,
  isSacrificialWeapon,
  needsRotationCalculation,
  type RotationMember,
  type RotationTimingSettings,
  type SimGear,
  TALENT_LEVEL_KITS,
  WEAPON_MODULES,
} from '@genshin-optimizer/engine/sim'
import {
  type CharacterOverride,
  favoniusHolders,
  type KqmPlayed,
  type RunAttackState,
  rotationCalculation,
  simTeamOf,
  type TeamDataOverrides,
  tabStartHp,
  teamOptBonusStats,
  teamOptMembers,
  teamRuleConditionals,
  teamStatFilters,
  withAttackStates,
  withFavoniusCrit,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  RefinementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  StatFilters,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import {
  type InvestmentPull,
  investmentKqm,
  investmentWeapon,
} from './investmentWeapon'
import { optimizeTeamKqm } from './kqm'
import { kqmSetsId } from './kqmArtifacts'
import { kqmEnergyRequirement, kqmMemberConstellation } from './kqmSettings'
import { kqmEnergyRelief, kqmSimGear } from './kqmTeam'
import type { KqmBuild } from './kqmTypes'

const SIM_WEAPONS = new Set<string>(WEAPON_MODULES.map((m) => m.weapon))

/**
 * Canonical constellation for simulation equivalence: C3 plays as C2 and C5 as C4 (talent levels
 * only), unless the member's kit reads its talent levels or the team's simulation runs
 * calculations (`calcSim`: heals and HP that the levels change)
 */
function simEquivCons(ck: CharacterKey, cons: number, calcSim: boolean) {
  if ((cons === 3 || cons === 5) && !calcSim && !TALENT_LEVEL_KITS.has(ck))
    return cons - 1
  return cons
}

const REPLAY_CACHE_MAX = 8

/**
 * True if switching between `oldKey` and `newKey` could alter rotation simulation or team ER:
 * another refinement of the same weapon too (a Sacrificial weapon's cooldown, Song of Broken
 * Pines' ATK SPD, a Favonius weapon's chance)
 */
function weaponAffectsSimulation(
  oldKey: WeaponKey | undefined,
  newKey: WeaponKey | undefined,
  oldRefinement?: number,
  newRefinement?: number
) {
  if (oldKey === newKey && oldRefinement === newRefinement) return false
  for (const key of [oldKey, newKey]) {
    if (!key) continue
    if (
      SIM_WEAPONS.has(key) ||
      key === 'PrototypeAmber' ||
      key === 'FinaleOfTheDeep' ||
      isSacrificialWeapon(key) ||
      isFavonius(key) ||
      isCalcEnergyWeapon(key)
    )
      return true
  }
  return false
}

export interface InvestRotationMeta {
  names: RotationMember[]
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

export interface KqmInvestJob extends InvestmentPull {
  mode: 'kqm'
  teamId: string
  gender: GenderKey
  setup: TeamOpt
  from: Partial<Record<CharacterKey, KqmBuild>>
  played?: KqmPlayed
  attackStates?: readonly RunAttackState[]
  cons: Partial<Record<CharacterKey, number>>
  signatures?: Partial<Record<CharacterKey, number>>
  rotation?: InvestRotationMeta
  text?: string
  /** Optional simulator-verified candidate rotations for deterministic rotation-changing cons */
  autoCandidates?: string[]
  /** Baseline ER requirements (%) per member so ER-affected teammates can be refitted automatically */
  baseEr?: Partial<Record<CharacterKey, number>>
  /** Skip full `finish()` graph rebuild when caller only needs team DPS, builds, and unmet flag */
  summaryOnly?: boolean
}

export interface InventoryInvestJob extends InvestmentPull {
  mode: 'inventory'
  teamId: string
  gender: GenderKey
  teamOpt: TeamOpt
  result: Pick<
    TeamOptResult,
    | 'builds'
    | 'weapons'
    | 'attackStates'
    | 'attacks'
    | 'rotationTime'
    | 'writtenRotation'
  >
  cons: Partial<Record<CharacterKey, number>>
  signatures?: Partial<Record<CharacterKey, number>>
  rotation?: InvestRotationMeta
  text?: string
  /** Optional simulator-verified candidate rotations for deterministic rotation-changing cons */
  autoCandidates?: string[]
}

export type InvestJob = KqmInvestJob | InventoryInvestJob

export interface InvestResult {
  team: number
  members: Partial<Record<CharacterKey, number>>
  seconds?: number
  builds: Partial<Record<CharacterKey, KqmBuild>>
  unmet?: boolean
  /** Who misses a requirement (ER or another stat target) */
  unmetMembers?: CharacterKey[]
  autoRotation?: string
}

export type InvestChanges = Pick<
  InvestJob,
  'cons' | 'signatures' | 'text' | 'autoCandidates'
> & {
  start?: KqmInvestJob['from']
  summaryOnly?: boolean
}

/** Keep at most one baseline's raw plays on a warm worker. The database copy is
 * immutable and its replacement drops this closure. Compare the full input once
 * per run so even changes in passive overrides or the initial gear invalidate it. */
export function investmentWorker(database: ArtCharDatabase) {
  let identity: string | undefined
  let replays = new Map<string, KqmPlayed>()
  return (base: InvestJob) => {
    const next = base.mode === 'kqm' ? JSON.stringify(base) : undefined
    if (next !== identity) {
      identity = next
      replays = new Map()
    }
    return investmentEvaluator(database, base, undefined, replays)
  }
}

export function investmentEvaluator(
  database: ArtCharDatabase,
  base: InvestJob,
  isCancelled: () => boolean = () => false,
  replays = new Map<string, KqmPlayed>()
) {
  return ({ start, summaryOnly, ...changes }: InvestChanges) => {
    const job: InvestJob =
      base.mode === 'kqm'
        ? {
            ...base,
            ...changes,
            summaryOnly: summaryOnly ?? base.summaryOnly,
            from: start ? { ...base.from, ...start } : base.from,
          }
        : { ...base, ...changes }
    return evaluateJob(database, job, isCancelled, replays)
  }
}

export function runInvestmentJob(
  database: ArtCharDatabase,
  job: InvestJob,
  isCancelled: () => boolean = () => false
) {
  return evaluateJob(database, job, isCancelled, new Map())
}

async function evaluateJob(
  database: ArtCharDatabase,
  job: InvestJob,
  isCancelled: () => boolean,
  replays: Map<string, KqmPlayed>
): Promise<InvestResult | undefined> {
  if (isCancelled()) return undefined
  const baseline =
    job.mode === 'kqm' ? job.rotation : job.result.writtenRotation
  const autoCandidates =
    !job.text?.trim() && job.autoCandidates?.length && job.rotation
      ? [...new Set(job.autoCandidates.map((text) => text.trim()))].filter(
          (text) => text && text !== baseline?.text.trim()
        )
      : undefined

  if (job.mode === 'kqm') {
    const baseRes = await runKqmInvestJob(database, job, isCancelled, replays)
    if (!baseRes || !autoCandidates || isCancelled()) return baseRes
    let best: InvestResult = baseRes
    for (const candText of autoCandidates) {
      if (isCancelled()) return undefined
      const candRes = await runKqmInvestJob(
        database,
        { ...job, text: candText, autoCandidates: undefined },
        isCancelled,
        replays
      )
      if (candRes && beatsInvestResult(candRes, best))
        best = { ...candRes, autoRotation: candText }
    }
    return best
  }

  const baseRes = runInventoryInvestJob(database, job)
  if (!baseRes || !autoCandidates) return baseRes
  let best: InvestResult = baseRes
  for (const candText of autoCandidates) {
    if (isCancelled()) return undefined
    const candRes = runInventoryInvestJob(database, {
      ...job,
      text: candText,
      autoCandidates: undefined,
    })
    if (candRes && beatsInvestResult(candRes, best))
      best = { ...candRes, autoRotation: candText }
  }
  return best
}

/**
 * Whether an auto-adapted rotation's result is adopted over the best so far: it meets the
 * requirements the best misses, or meets them as well and has 0.2% more DPS
 */
export function beatsInvestResult(candidate: InvestResult, best: InvestResult) {
  if (candidate.unmet && !best.unmet) return false
  if (!candidate.unmet && best.unmet) return true
  if (!candidate.seconds || !best.seconds)
    return candidate.team > best.team * 1.002
  return candidate.team / candidate.seconds > (best.team / best.seconds) * 1.002
}

async function runKqmInvestJob(
  database: ArtCharDatabase,
  job: KqmInvestJob,
  isCancelled: () => boolean,
  kqmReplayCache: Map<string, KqmPlayed>
): Promise<InvestResult | undefined> {
  const {
    teamId,
    gender,
    setup,
    from,
    played,
    attackStates,
    cons,
    signatures,
    pullWeapons,
    rotation,
    text,
    baseEr: jobBaseEr,
    summaryOnly = true,
  } = job
  const kqm = investmentKqm(
    setup.kqm ?? defaultTeamOptKqm,
    signatures,
    pullWeapons
  )
  const teamOpt: TeamOpt = {
    ...setup,
    attacks:
      Object.keys(setup.attacks ?? {}).length > 0
        ? setup.attacks
        : (played?.attacks ?? {}),
    kqm: { ...kqm, constellations: { ...kqm.constellations, ...cons } },
  }
  const raisedSet = new Set<CharacterKey>([
    ...(Object.keys(cons) as CharacterKey[]),
    ...(Object.keys(signatures ?? {}) as CharacterKey[]),
  ])
  const fromBuilds: Partial<Record<CharacterKey, KqmBuild>> = { ...from }
  let weaponSimChanged = false
  for (const [ck, ref] of Object.entries(signatures ?? {}) as [
    CharacterKey,
    number,
  ][]) {
    const sigKey = investmentWeapon(ck, pullWeapons)
    const prev = fromBuilds[ck]
    if (sigKey && ref && prev) {
      if (
        weaponAffectsSimulation(
          prev.weapon.key,
          sigKey,
          prev.weapon.refinement,
          ref
        )
      )
        weaponSimChanged = true
      fromBuilds[ck] = { ...prev, weapon: { key: sigKey, refinement: ref } }
    }
  }

  // Exact replay skip: no alt rotation, no weapon sim effect changed, and every member's
  // simulation-relevant constellation (C3->C2, C5->C4 for pure talent-level cons) is unchanged.
  const members = teamOptMembers(database, teamId)
  const memberKeys = members.map((m) => m.characterKey)
  const hasCalcSim = needsRotationCalculation(
    memberKeys,
    Object.fromEntries(
      memberKeys.flatMap((ck) =>
        fromBuilds[ck] ? [[ck, kqmSimGear(fromBuilds[ck]!)]] : []
      )
    ),
    tabStartHp(database, teamId, true)
  )
  if (hasCalcSim && signatures && Object.keys(signatures).length > 0)
    weaponSimChanged = true
  const consSimChanged = (
    Object.entries(cons) as [CharacterKey, number][]
  ).some(([ck, nextC]) => {
    const prevC = kqmMemberConstellation(ck, kqm)
    return (
      simEquivCons(ck, nextC, hasCalcSim) !==
      simEquivCons(ck, prevC, hasCalcSim)
    )
  })
  const canReusePlayed =
    !!played && !text?.trim() && !consSimChanged && !weaponSimChanged

  const activeText = text?.trim() || rotation?.text?.trim() || ''
  const replayKey =
    !canReusePlayed && activeText && rotation
      ? JSON.stringify([
          hasCalcSim ? fromBuilds : undefined,
          activeText,
          members.map(({ characterKey: ck }) => {
            const c = kqmMemberConstellation(ck, teamOpt.kqm)
            const w = fromBuilds[ck]?.weapon
            const simW =
              w && (hasCalcSim || weaponAffectsSimulation(undefined, w.key))
                ? `${w.key}@${w.refinement}`
                : ''
            const sets = fromBuilds[ck] ? kqmSetsId(fromBuilds[ck]!.sets) : ''
            return [ck, simEquivCons(ck, c, hasCalcSim), simW, sets]
          }),
        ])
      : undefined

  const cachedReplay = replayKey ? kqmReplayCache.get(replayKey) : undefined

  const baseReplay =
    !canReusePlayed && !cachedReplay && activeText && rotation
      ? writtenKqmReplay({
          database,
          teamId,
          members,
          gender,
          names: rotation.names,
          teamOpt,
          text: activeText,
          opener: rotation.opener,
          timing: rotation.timing,
          frameData: rotation.frameData,
        })
      : undefined

  // Only the original play already contains fight states. Feed raw hits through the
  // same replay callback as misses so the run applies its current states exactly once.
  const replay = cachedReplay
    ? () => cachedReplay
    : baseReplay && replayKey
      ? (input: Parameters<typeof baseReplay>[0]) => {
          const out = baseReplay(input)
          if (out) {
            kqmReplayCache.set(replayKey, out)
            if (kqmReplayCache.size > REPLAY_CACHE_MAX)
              kqmReplayCache.delete(kqmReplayCache.keys().next().value!)
          }
          return out
        }
      : baseReplay

  // Compute baseline ER targets if caller didn't pass `result.energyRecharge` minimums so we can
  // detect & refit any non-raised teammate whose ER requirement shifts after the upgrade/replay.
  let resolvedBaseEr = jobBaseEr
  if (!resolvedBaseEr || Object.keys(resolvedBaseEr).length === 0) {
    if (kqm.energySource === 'calculator' && kqm.energyCalculator) {
      const baseCons = Object.fromEntries(
        memberKeys.map((ck) => [ck, kqmMemberConstellation(ck, kqm)])
      ) as Partial<Record<CharacterKey, number>>
      const baseRotTime =
        played?.energyRotationTime ??
        played?.rotationTime ??
        setup.rotationTime ??
        kqm.energyCalculator.rotationTime
      const synced = syncEnergyCalculator(
        memberKeys,
        kqm.energyCalculator,
        baseRotTime,
        setup.onField ?? memberKeys[0],
        baseCons
      )
      const calcSettings = played?.energy
        ? withRotationEnergy(synced, memberKeys, played.energy)
        : synced
      const baseWeapons = Object.fromEntries(
        memberKeys.flatMap((ck) =>
          from[ck] ? [[ck, from[ck]!.weapon.key]] : []
        )
      ) as Partial<Record<CharacterKey, WeaponKey>>
      const baseRefs = Object.fromEntries(
        memberKeys.flatMap((ck) =>
          from[ck] ? [[ck, from[ck]!.weapon.refinement]] : []
        )
      ) as Partial<Record<CharacterKey, number>>
      const baseSets = Object.fromEntries(
        memberKeys.flatMap((ck) => (from[ck] ? [[ck, from[ck]!.sets]] : []))
      ) as Partial<Record<CharacterKey, Partial<Record<string, number>>>>
      const est = calculateEnergyRecharge(
        memberKeys,
        { ...calcSettings, rotationTime: baseRotTime },
        baseWeapons,
        baseRefs,
        baseSets
      )
      if (!est.errors.length) resolvedBaseEr = est.targets
    } else {
      const baseWeaponKeys = memberKeys
        .map((ck) => from[ck]?.weapon.key)
        .filter(notEmpty)
      const relief = kqmEnergyRelief(baseWeaponKeys, setup)
      resolvedBaseEr = Object.fromEntries(
        memberKeys.map((ck) => [
          ck,
          Math.max(100, kqmEnergyRequirement(kqm, ck) - (relief[ck] ?? 0)),
        ])
      ) as Partial<Record<CharacterKey, number>>
    }
  }

  const hasSig = !!signatures && Object.keys(signatures).length > 0
  const found = await optimizeTeamKqm({
    database,
    teamId,
    gender,
    teamOpt,
    replay,
    initialPlayed: canReusePlayed ? played : undefined,
    baseEr: resolvedBaseEr,
    attackStates,
    from: fromBuilds,
    only: [...raisedSet],
    maxRounds: 1,
    inline: true,
    summaryOnly,
    mainsSearched: hasSig ? 4 : 3,
    isCancelled,
  })
  if (!found || isCancelled()) return undefined
  const shortOfEr = (ck: CharacterKey) => {
    const er = found.energyRecharge[ck]
    return !!er && er.value + 1e-6 < er.minimum
  }
  const unmetMembers = memberKeys.filter(
    (ck) => shortOfEr(ck) || !!found.after.unmet[ck]?.length
  )
  const unmet = unmetMembers.length > 0
  return {
    team: found.after.total,
    members: found.after.members,
    seconds:
      found.played?.rotationTime ?? teamOpt.rotationTime ?? setup.rotationTime,
    builds: found.builds,
    unmet,
    ...(unmet && { unmetMembers }),
  }
}

/**
 * The ER calculator an upgrade is judged with: synced to its constellations and rotation time,
 * with the rotation's Energy when it was played again. A replay's hits have CRIT contexts of their
 * own, so its Favonius hits' chances are worked out again for the builds evaluated: the saved
 * ones are keyed by the earlier play's, and a hit without one counts as 50%.
 */
export function investmentCalculator(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  calculator: TeamOptEnergyCalculator,
  {
    memberKeys,
    onField,
    constellations,
    rotationTime,
    playedEnergy,
    overrides,
  }: {
    memberKeys: CharacterKey[]
    onField: CharacterKey
    constellations: Partial<Record<CharacterKey, number>>
    rotationTime: number
    playedEnergy?: RotationEnergy
    overrides: TeamDataOverrides
  }
): TeamOptEnergyCalculator {
  const synced = syncEnergyCalculator(
    memberKeys,
    calculator,
    rotationTime,
    onField,
    constellations
  )
  const next = {
    ...(playedEnergy
      ? withRotationEnergy(synced, memberKeys, playedEnergy)
      : upgradeConstellationModes(synced, memberKeys, constellations)),
    rotationTime,
  }
  if (!playedEnergy || energyMethod(next) !== 'timed') return next
  const holders = favoniusHolders(
    Object.fromEntries(
      memberKeys.map((ck) => [
        ck,
        overrides.weapons?.[ck]?.key ??
          database.weapons.get(database.chars.get(ck)?.equippedWeapon)?.key,
      ])
    )
  )
  return withFavoniusCrit(database, teamId, gender, next, holders, overrides)
}

function runInventoryInvestJob(
  database: ArtCharDatabase,
  job: InventoryInvestJob
): InvestResult | undefined {
  const { teamId, gender, teamOpt, result, cons, signatures, text } = job
  const customText = text?.trim()
  // Use the rotation that actually produced the result. A saved draft can coexist with
  // hand-edited attack counts and a manually chosen rotation time.
  const rotation = customText
    ? (job.rotation ?? result.writtenRotation)
    : result.writtenRotation
  const members = teamOptMembers(database, teamId)
  const memberKeys = members.map((m) => m.characterKey)
  const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
  const arts = Object.fromEntries(
    members
      .filter((m) => !m.isTc)
      .map((m) => [
        m.characterKey,
        Object.values(result.builds[m.characterKey] ?? {})
          .map((id) => (id ? database.arts.get(id) : undefined))
          .filter(notEmpty),
      ])
  ) as Partial<Record<CharacterKey, ICachedArtifact[]>>

  const weapons: Partial<Record<CharacterKey, ICachedWeapon>> = {}
  let weaponSimChanged = false
  for (const m of members) {
    const ck = m.characterKey
    const dbWeapon = m.isTc
      ? undefined
      : database.weapons.get(result.weapons?.[ck] ?? m.weaponId)
    const baseWeapon = m.isTc
      ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.weapon
      : dbWeapon
    const baseWeaponKey = baseWeapon?.key as WeaponKey | undefined
    const sigRef = signatures?.[ck]
    const sigKey = sigRef ? investmentWeapon(ck, job.pullWeapons) : undefined
    if (sigKey && sigRef) {
      if (
        weaponAffectsSimulation(
          baseWeaponKey,
          sigKey,
          baseWeapon?.refinement,
          Math.max(1, Math.min(5, Math.round(sigRef)))
        )
      )
        weaponSimChanged = true
      weapons[ck] = {
        id: `__invest_sig_${ck}_${sigKey}_r${sigRef}`,
        key: sigKey as WeaponKey,
        level: 90,
        ascension: 6,
        refinement: Math.max(
          1,
          Math.min(5, Math.round(sigRef))
        ) as RefinementKey,
        location: '',
        lock: false,
      }
      continue
    }
    if (dbWeapon) weapons[ck] = dbWeapon
  }

  const characters: Partial<Record<CharacterKey, CharacterOverride>> = {}
  for (const [ck, constellation] of Object.entries(cons) as [
    CharacterKey,
    number,
  ][]) {
    characters[ck] = { constellation }
  }

  const bonusStats = teamOptBonusStats(teamOpt, memberKeys)
  const overrides = {
    arts,
    weapons,
    characters,
    mainStatAssumptionLevel,
    bonusStats,
  }
  // (as the result played them over its `rotationTime`: its weapons may play differently)
  let attacks = result.attacks ?? teamOpt.attacks
  let seconds = result.rotationTime ?? teamOpt.rotationTime
  let playedEnergy: RotationEnergy | undefined
  let energyRotationTime: number | undefined

  const useCalc =
    teamOpt.energySource === 'calculator' && !!teamOpt.energyCalculator
  const activeText = customText || rotation?.text.trim() || ''
  const changed = customText || Object.keys(cons).length > 0 || weaponSimChanged
  const considerReplay =
    activeText && rotation && (changed || Object.keys(signatures ?? {}).length)
  const simTeam =
    useCalc || considerReplay ? simTeamOf(members, database) : undefined
  if (considerReplay && rotation && simTeam) {
    const baseGear = simTeam.gear
    const gear: Partial<Record<CharacterKey, SimGear>> = { ...baseGear }
    for (const m of members) {
      const ck = m.characterKey
      const sets: Record<string, number> = {}
      if (!m.isTc) {
        for (const art of arts[ck] ?? [])
          sets[art.setKey] = (sets[art.setKey] ?? 0) + 1
      } else {
        Object.assign(sets, baseGear[ck]?.sets ?? {})
      }
      const w = weapons[ck]
      gear[ck] = {
        sets,
        weapon: w?.key ?? baseGear[ck]?.weapon,
        refinement: w?.refinement ?? baseGear[ck]?.refinement,
      }
    }
    if (
      changed ||
      needsRotationCalculation(memberKeys, gear, tabStartHp(database, teamId))
    ) {
      const replay = writtenTeamReplay({
        database,
        teamId,
        members,
        gender,
        names: rotation.names,
        teamOpt,
        text: activeText,
        opener: rotation.opener,
        timing: rotation.timing,
        frameData: rotation.frameData,
        includeEnergy: useCalc,
      })
      if (replay) {
        // (heals, HP and the kits' other calculations with the gear and constellations evaluated)
        const calculate = rotationCalculation(
          database,
          teamId,
          gender,
          overrides
        )
        const played = replay({
          gear,
          overrides,
          calculate,
          constellations: cons,
        })
        attacks = played.attacks
        if (played.rotationTime) seconds = played.rotationTime
        playedEnergy = played.energy
        energyRotationTime = played.energyRotationTime
      }
    }
  }
  // Recompute per-member stat/ER constraints with the upgraded weapons, constellations & rotation
  // energy so `unmet` accurately reflects R1/constellation ER gains or shortfalls.
  const baseStatFilters = Object.fromEntries(
    members.map((m) => [
      m.characterKey,
      database.optConfigs.get(m.teamChar.optConfigId)?.statFilters ?? {},
    ])
  ) as Partial<Record<CharacterKey, StatFilters>>
  let effectiveTeamOpt = teamOpt
  if (useCalc && teamOpt.energyCalculator && simTeam) {
    const teamConstellations: Partial<Record<CharacterKey, number>> = {
      ...simTeam.constellations,
      ...cons,
    }
    effectiveTeamOpt = {
      ...teamOpt,
      energyCalculator: investmentCalculator(
        database,
        teamId,
        gender,
        teamOpt.energyCalculator,
        {
          memberKeys,
          onField: teamOpt.onField ?? memberKeys[0],
          constellations: teamConstellations,
          rotationTime:
            energyRotationTime ??
            seconds ??
            teamOpt.energyCalculator.rotationTime,
          playedEnergy,
          overrides,
        }
      ),
    }
  }
  const statFilters = teamStatFilters(
    baseStatFilters,
    weapons,
    effectiveTeamOpt
  )

  const finalAttacks = withAttackStates(attacks, result.attackStates)
  const extraConditionals = teamRuleConditionals(database, teamId, finalAttacks)
  const evaluated = evaluateTeamRotation(database, teamId, gender, {
    attacks: finalAttacks,
    arts,
    weapons,
    characters,
    statFilters,
    mainStatAssumptionLevel,
    onField: teamOpt.onField,
    bonusStats,
    extraConditionals,
  })
  if (!evaluated) return undefined
  const unmetMembers = memberKeys.filter((ck) => !!evaluated.unmet[ck]?.length)
  const unmet = unmetMembers.length > 0
  return {
    team: evaluated.total,
    members: evaluated.members,
    seconds,
    builds: {},
    unmet,
    ...(unmet && { unmetMembers }),
  }
}
