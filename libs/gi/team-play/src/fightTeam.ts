import type { DamageTimes, FightTeam } from '@genshin-optimizer/engine/fight'
import { resMultiplier } from '@genshin-optimizer/engine/fight'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { partyHasAccord } from '@genshin-optimizer/engine/sim'
import type {
  BonusStats,
  FightApplications,
  PlayedAttacks,
  PlayedHits,
} from '@genshin-optimizer/engine/team'
import {
  PARTY_HEALERS,
  partyShield,
  stellarAttack,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  ElementWithPhyKey,
} from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { input } from '@genshin-optimizer/gi/wr'
import type { MemberData } from './attackElement'
import { attackElement } from './attackElement'

/**
 * The RES (a fraction) whose damage goes up by `ratio` when every RES is `RES_PROBE` lower: the
 * game's RES multiplier solved on a fine grid, from the enemy's own RES (`from`) down (shred only
 * lowers it; above 75% the multiplier bends back, so the nearest match wins)
 */
export function resFromRatio(ratio: number, from = 0.75) {
  let best = from
  let gap = Number.POSITIVE_INFINITY
  for (let r = from; r >= from - 3; r -= 0.0005) {
    const g = Math.abs(resMultiplier(r - RES_PROBE) / resMultiplier(r) - ratio)
    if (g < gap - 1e-9) {
      gap = g
      best = r
    }
  }
  return Math.round(best * 1000) / 1000
}

/** An evaluation's damage per second, by element (each attack's element from the members' data) */
function dpsByElement(
  members: CharacterKey[],
  evaluation: TeamOptEvaluation,
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  teamData: MemberData,
  rotationTime: number
) {
  const dps: Partial<Record<ElementWithPhyKey, number>> = {}
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const value = damage[i] ?? 0
      if (value <= 0) return
      const element = attackElement(teamData, ck, attack) as ElementWithPhyKey
      dps[element] = (dps[element] ?? 0) + value / rotationTime
    })
  }
  return dps
}

/**
 * The team in a fight, from an evaluation of its rotation: its DPS by element (each attack's
 * element from the members' data), the enemy's RES it was computed at, before and after the
 * team's shred, and its element applications (the written rotation's; without one, its Electro
 * hits estimated from the attacks entered). With `cocoon` (the same evaluation in the Moongecko's
 * Radiant Cocoon and Disentangled, `cocoonEvaluations`): its DPS in them too.
 */
export function fightTeamOf({
  members,
  evaluation,
  attacks,
  teamData,
  rotationTime,
  enemyOverride,
  dataEnemy = enemyOverride,
  applications,
  cocoon,
}: {
  members: CharacterKey[]
  evaluation: TeamOptEvaluation | undefined
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  teamData: MemberData | undefined
  rotationTime: number | undefined
  enemyOverride: Partial<Record<string, number>>
  /**
   * The enemy `teamData` was computed against, when another (the KQM tab's own): its RES after the
   * team's shred is moved by the difference
   */
  dataEnemy?: Partial<Record<string, number>>
  applications?: FightApplications
  cocoon?: CocoonEvaluations
}): FightTeam | undefined {
  if (!evaluation || !rotationTime || !teamData) return undefined
  const shown = dpsByElement(
    members,
    evaluation,
    attacks,
    teamData,
    rotationTime
  )
  const base =
    cocoon?.base &&
    dpsByElement(members, cocoon.base, attacks, teamData, rotationTime)
  /**
   * Another play's DPS: each element's as its evaluation changes it from the rotation's own (the
   * damage shown may be a run's, found with its own settings)
   */
  const playedDps = (
    played: PlayedAttacks | undefined,
    of: TeamOptEvaluation | undefined
  ): Partial<Record<ElementWithPhyKey, number>> | undefined => {
    if (!played || !of || !base) return undefined
    const own = dpsByElement(
      members,
      of,
      played.attacks,
      teamData,
      played.seconds
    )
    return Object.fromEntries(
      allElementWithPhyKeys.map((el) => {
        const from = base[el] ?? 0
        const to = own[el] ?? 0
        return [el, from > 0 ? ((shown[el] ?? 0) * to) / from : to]
      })
    )
  }
  // the first rotation from no energy, then (counted from the start, the damage shown has that one
  // in it) the steady pace's
  const open = applications?.opening
  const opening = playedDps(open, cocoon?.opening)
  const steady = opening && playedDps(applications?.steady, cocoon?.steady)
  const dps = steady ?? shown
  // (its Electro hits per rotation, Stellar Glimmer DMG and the others; its Stellar Glimmer DMG)
  let stellarHits = 0
  let electroHits = 0
  let stellarDamage = 0
  let damageTotal = 0
  let cryoHits = 0
  // (its damaging hits by kind: the Chimeric Shellspinner's Rage)
  const damagingHits = { cryoStellar: 0, cryo: 0, other: 0 }
  // (no written rotation: every 3rd hit of an element applying 1U)
  const hitsByElement: Partial<Record<ElementWithPhyKey, number>> = {}
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const element = attackElement(teamData, ck, attack) as ElementWithPhyKey
      const stellar = stellarAttack(ck, attack)
      if (element === 'cryo') cryoHits += attack.hits
      if (element !== 'physical')
        hitsByElement[element] = (hitsByElement[element] ?? 0) + attack.hits
      if (element === 'electro') {
        if (stellar) stellarHits += attack.hits
        else electroHits += attack.hits
      }
      const value = damage[i] ?? 0
      if (value <= 0) return
      damagingHits[
        element !== 'cryo' ? 'other' : stellar ? 'cryoStellar' : 'cryo'
      ] += attack.hits
      damageTotal += value
      if (stellar) stellarDamage += value
    })
  }
  const baseRes = Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const v = enemyOverride[`${e}_enemyRes_`] ?? 10
      return [e, v === Number.MAX_VALUE ? Number.POSITIVE_INFINITY : v / 100]
    })
  ) as Record<ElementWithPhyKey, number>
  // the RES after the team's shred: one member's (the enemy's debuffs are the team's); with the
  // RES probe, each element's as the rotation's damage shows it (its buffs' shred included)
  const data = members.map((ck) => teamData[ck]?.target).find((d) => d)
  const probe =
    cocoon?.base &&
    cocoon.shifted &&
    dpsByElement(members, cocoon.shifted, attacks, teamData, rotationTime)
  const probeBase =
    probe &&
    dpsByElement(members, cocoon!.base!, attacks, teamData, rotationTime)
  const effRes = Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const from = probeBase?.[e] ?? 0
      const to = probe?.[e] ?? 0
      if (from > 0 && to > 0 && Number.isFinite(baseRes[e]))
        return [e, resFromRatio(to / from, baseRes[e])]
      const v = data?.get(input.total[`${e}_enemyRes_`]).value
      const dataBase = (dataEnemy[`${e}_enemyRes_`] ?? 10) / 100
      return [
        e,
        typeof v === 'number' && Number.isFinite(v) && Number.isFinite(dataBase)
          ? v + (baseRes[e] - dataBase)
          : baseRes[e],
      ]
    })
  ) as Record<ElementWithPhyKey, number>
  // its DPS in the cocoon and Disentangled: each element's, as their evaluation changes it from
  // the same one without them
  const variant = (e: TeamOptEvaluation | undefined) => {
    if (!e || !base) return undefined
    const changed = dpsByElement(members, e, attacks, teamData, rotationTime)
    return Object.fromEntries(
      Object.entries(dps).map(([el, v]) => {
        const from = base[el as ElementWithPhyKey] ?? 0
        const to = changed[el as ElementWithPhyKey] ?? 0
        return [el, from > 0 ? (v * to) / from : v]
      })
    ) as Partial<Record<ElementWithPhyKey, number>>
  }
  const cocooned = variant(cocoon?.cocooned)
  const disentangled = variant(cocoon?.disentangled)
  const after = steady && applications?.steady
  const rotationTimes = after
    ? damageTimesOf(members, cocoon?.steady, after.attacks, {
        seconds: after.seconds,
        hits: after.hits ?? [],
      })
    : damageTimesOf(members, evaluation, attacks, applications?.played)
  const openingTimes =
    open?.hits &&
    damageTimesOf(members, cocoon?.opening, open.attacks, {
      seconds: open.seconds,
      hits: open.hits,
    })
  return {
    dps,
    baseRes,
    effRes,
    stellarShare: damageTotal > 0 ? stellarDamage / damageTotal : 0,
    hitRates: {
      cryoStellar: damagingHits.cryoStellar / rotationTime,
      cryo: damagingHits.cryo / rotationTime,
      other: damagingHits.other / rotationTime,
    },
    ...(applications
      ? {
          gauge: applications.gauge,
          electroHits: applications.electroHits,
          wardSeconds: applications.wardSeconds,
          ...(applications.cycle ? { cycle: applications.cycle } : {}),
          ...(applications.firstCycle
            ? { firstCycle: applications.firstCycle }
            : {}),
          ...(applications.reactions
            ? { reactions: applications.reactions }
            : {}),
        }
      : {
          cryoRate: cryoHits / rotationTime,
          estimatedGauge: Object.fromEntries(
            Object.entries(hitsByElement).map(([e, n]) => [
              e,
              (n ?? 0) / 3 / rotationTime,
            ])
          ) as Partial<Record<ElementWithPhyKey, number>>,
          // (no written rotation: every 3rd other hit applying 1U, as the standard ICD lets it)
          electroHits: {
            stellar: stellarHits / rotationTime,
            units: electroHits / 3 / rotationTime,
            plain: (electroHits * 2) / 3 / rotationTime,
            estimated: true,
          },
        }),
    ...(cocooned ? { cocooned } : {}),
    ...(disentangled ? { disentangled } : {}),
    ...(opening && open
      ? { opening: { dps: opening, seconds: open.seconds } }
      : {}),
    ...(rotationTimes
      ? {
          damageTimes: {
            rotation: rotationTimes,
            ...(openingTimes ? { opening: openingTimes } : {}),
          },
        }
      : {}),
    healer: members.some((ck) => PARTY_HEALERS.has(ck)),
    shielder: partyShield(members),
    accord: partyHasAccord(members),
  }
}

/**
 * A played rotation's damage over its time: each attack's damage shared among its hits (by sheet
 * node, weighted), the rest (no hit of its node played) spread over the rotation
 */
function damageTimesOf(
  members: CharacterKey[],
  evaluation: TeamOptEvaluation | undefined,
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  played: PlayedHits | undefined
): DamageTimes | undefined {
  if (!evaluation || !played?.hits.length || !(played.seconds > 0))
    return undefined
  const keyOf = (ck: CharacterKey, path: readonly string[]) =>
    `${ck}|${path.join('.')}`
  const damageOf = new Map<string, number>()
  let total = 0
  for (const ck of members) {
    const damage = evaluation.attacks?.[ck] ?? []
    ;(attacks[ck] ?? []).forEach((attack, i) => {
      const value = damage[i] ?? 0
      if (!(value > 0)) return
      total += value
      const key = keyOf(ck, attack.path)
      damageOf.set(key, (damageOf.get(key) ?? 0) + value)
    })
  }
  const weightOf = new Map<string, number>()
  for (const hit of played.hits) {
    const key = keyOf(hit.characterKey, hit.path)
    if (damageOf.has(key))
      weightOf.set(key, (weightOf.get(key) ?? 0) + hit.weight)
  }
  const hits: [number, number][] = []
  let timed = 0
  for (const hit of played.hits) {
    const key = keyOf(hit.characterKey, hit.path)
    const weight = weightOf.get(key)
    if (!weight) continue
    const value = (damageOf.get(key)! * hit.weight) / weight
    hits.push([hit.t, value])
    timed += value
  }
  return {
    seconds: played.seconds,
    hits: hits.sort((a, b) => a[0] - b[0]),
    spread: Math.max(0, total - timed) / played.seconds,
  }
}

/** Radiant Cocoon's stats on a member (percent points): −100% CRIT Rate, −50% DMG Bonus */
export const COCOON_BONUS: BonusStats = { critRate_: -100, all_dmg_: -50 }
/** Disentangled's: +15% CRIT Rate, +50% DMG Bonus */
export const DISENTANGLED_BONUS: BonusStats = { critRate_: 15, all_dmg_: 50 }

/**
 * The rotation's damage in the Moongecko's Radiant Cocoon, and with Disentangled, and the same
 * evaluation without them
 */
export interface CocoonEvaluations {
  base?: TeamOptEvaluation
  cocooned?: TeamOptEvaluation
  disentangled?: TeamOptEvaluation
  /** The first rotation from no energy (`FightApplications.opening`'s attacks) */
  opening?: TeamOptEvaluation
  /** What follows it, where the damage shown has it in it (`FightApplications.steady`'s) */
  steady?: TeamOptEvaluation
  /**
   * The rotation against every RES `RES_PROBE` lower: what each element's RES really is under
   * the rotation's own shred (its buffs, not the members' resting stats)
   */
  shifted?: TeamOptEvaluation
}

/** How far the RES probe lowers every RES (a fraction) */
export const RES_PROBE = 0.6
