import type {
  KqmBuild,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmBuildRarity,
  kqmBuildRollValue,
  kqmChosenRolls,
  kqmSandsKeys,
  kqmTeamOverrides,
  kqmValues,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  damageNode,
  meetsSetRules,
  teamOptArtValues,
  teamOptPool,
  teamOptUIData,
  teamSensitivity,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  teamOptMembers,
  teamRotationNodesAsync,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { kqmRollCaps, kqmTier, yieldTask } from '@genshin-optimizer/gi/solver'
import { precompute, uiInput } from '@genshin-optimizer/gi/wr'
import type { ErStep } from './inventoryErCost'
import { inventoryErSteps } from './inventoryErCost'
import type { RotationScore } from './rotationCandidate'

/** The substats a build puts the rolls Energy Recharge does not need into */
const DAMAGE_SUBSTATS: readonly SubstatKey[] = [
  'hp_',
  'atk_',
  'def_',
  'eleMas',
  'critRate_',
  'critDMG_',
]

/** Each member's Energy Recharge price in a KQM or Team Optimize result's builds */
export interface ErPrice {
  /**
   * The team's DPS a roll of Energy Recharge takes: a roll of its best damage substat, less what
   * the roll of ER adds itself (Raiden's, an Emblem's)
   */
  roll: number
  /** One Energy Recharge roll (%) */
  er: number
  /** Its Energy Recharge without the artifact ER its build chose: its ER rolls and ER Sands (%) */
  floor: number
  /** The most ER rolls its artifacts can hold: without an ER Sands, and with one */
  rolls?: { plain: number; sands: number }
  /** An ER Sands: the ER its main stat gives (%), and the team DPS it costs over the best other one */
  sands?: { er: number; cost: number }
  /** The most Energy Recharge its builds can reach (%): a rotation that needs more can't be funded */
  cap?: number
  /**
   * What an inventory build loses at least for its needs, by the artifacts there are, team DPS:
   * more than the rolls where it takes another set to have that much
   */
  steps?: readonly ErStep[]
  /**
   * Fraction of marginal best-substat value credited when a rotation lowers ER below the baseline
   * (default 1 for liquid KQM rolls and where `steps` tell what artifacts lose; lower for other
   * inventory builds so padded/tiny ER drops do not outweigh real DPS losses while ER spikes still
   * pay full cost).
   */
  saveScale?: number
  /**
   * An inventory build's Energy Recharge without its ER Sands (%): a rotation that needs no more
   * frees a main stat, credited `TEAM_SANDS_SAVE_SCALE` of its value rather than `saveScale`
   */
  sandsFree?: number
}

/**
 * Real-inventory ER saving conversion factor: freeing ER rolls on discrete artifacts yields a
 * fraction of the single-best marginal substat's first-roll gain, while raising ER pays full cost.
 */
const TEAM_ER_SAVE_SCALE = 0.3
/**
 * Freeing an inventory build's ER Sands: one main stat swapped for a damage one is a surer gain than
 * the same ER spread over substats
 */
const TEAM_SANDS_SAVE_SCALE = 0.65

/** Needs are exact to a tenth of a %: builds with this much less than one still have it */
export const ER_EXACT = 0.05
/** The builds found for a rotation make up for this share of the DPS elsewhere */
const MADE_UP = 0.04

/**
 * What a need costs a build priced so, in team DPS: the ER rolls above its floor, or an ER Sands
 * and the rolls above it, whichever is cheaper and fits on its artifacts (none fits: the Sands'
 * way, past the cap), and no less than its artifacts make of it (`ErPrice.steps`)
 */
export function erNeedCost(price: ErPrice, need: number) {
  const { steps } = price
  if (!steps?.length) return rollsCost(price, need)
  const step = steps.find(({ er }) => er >= need - ER_EXACT) ?? steps.at(-1)!
  return Math.max(rollsCost(price, need), step.cost)
}

function rollsCost(price: ErPrice, need: number) {
  const over = Math.max(0, need - price.floor)
  const rolls = (er: number) => (price.roll * er) / price.er
  const { sands } = price
  if (!sands) return rolls(over)
  const plain =
    price.rolls && over > price.rolls.plain * price.er
      ? Number.POSITIVE_INFINITY
      : rolls(over)
  return Math.min(plain, sands.cost + rolls(Math.max(0, over - sands.er)))
}

/** The most ER each member's builds can reach, where priced (`ErPrice.cap`) */
export const erCaps = (
  prices: Partial<Record<CharacterKey, ErPrice>>
): Partial<Record<CharacterKey, number>> =>
  Object.fromEntries(
    Object.entries(prices).flatMap(([k, p]) =>
      p?.cap === undefined ? [] : [[k, p.cap]]
    )
  )

/**
 * Whether a rotation's Energy Recharge needs can be funded: each member's at most the most its
 * builds can reach (`caps`, `erCaps`) or, where that is not known, what its build has (`funded`)
 * or `slack` points over what the rotation the search starts from needs (or over 100%); never less
 * than that rotation needs. The simulation plays every Burst whatever the energy, so without it a
 * search adds Bursts the team cannot fund.
 */
export function energyFits(
  seed: RotationScore,
  slack = 20,
  funded: Partial<Record<CharacterKey, number>> = {},
  caps: Partial<Record<CharacterKey, number>> = {}
) {
  return (score: RotationScore) =>
    Object.entries(score.er).every(([key, need]) => {
      const k = key as CharacterKey
      const seedNeed = seed.er[k] ?? 100
      const cap = caps[k]
      const most =
        cap === undefined
          ? Math.max(funded[k] ?? 0, Math.max(seedNeed, 100) + slack)
          : Math.max(cap, seedNeed)
      return (need ?? 0) <= most + ER_EXACT
    })
}

/**
 * The team's damage in a KQM result's rotation with one member's build as given: its formulas are
 * worked out once for every member's stats, in slices the page stays free between
 */
async function kqmDamageWith(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  runTeamOpt: TeamOpt,
  result: KqmResult
) {
  const overrides = kqmTeamOverrides(database, teamId, runTeamOpt, result)
  const builds = Object.entries(result.builds) as [CharacterKey, KqmBuild][]
  const nodes = await teamRotationNodesAsync(database, teamId, gender, {
    ...overrides,
    arts: overrides.arts ?? {},
    dyn: builds.map(([key]) => key),
    attacks: result.played?.attacks ?? runTeamOpt.attacks,
    onField: runTeamOpt.onField,
  })
  if (!nodes) return undefined
  await yieldTask()
  const compute = precompute([damageNode(nodes, 1)], {}, (r) => r.path[1], 1)
  return (changed: CharacterKey, build: KqmBuild): number => {
    const stats = builds.flatMap(([key, own]) =>
      Object.entries(kqmValues(key === changed ? build : own)).map(
        ([stat, value]) => [`${key}|${stat}`, value]
      )
    )
    return compute([{ values: Object.fromEntries(stats) }])[0]
  }
}

/**
 * What a KQM result's builds pay for Energy Recharge, member by member: a roll of its best damage
 * substat for each roll of ER, less what the ER roll adds, above what the build has without its
 * chosen ER (its rolls and an ER Sands); an ER Sands priced against its best other Sands, and the
 * ER rolls its artifacts can hold
 */
export async function kqmErPrices(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  runTeamOpt: TeamOpt,
  result: KqmResult
): Promise<Partial<Record<CharacterKey, ErPrice>>> {
  const time =
    result.played?.exactTime ??
    result.played?.rotationTime ??
    runTeamOpt.rotationTime ??
    20
  const prices: Partial<Record<CharacterKey, ErPrice>> = {}
  if (!(time > 0)) return prices
  const damageWith = await kqmDamageWith(
    database,
    teamId,
    gender,
    runTeamOpt,
    result
  )
  if (!damageWith) return prices
  for (const [key, build] of Object.entries(result.builds) as [
    CharacterKey,
    KqmBuild,
  ][]) {
    const has = result.energyRecharge[key]?.value
    if (has === undefined) continue
    const damageOf = (own: KqmBuild) => damageWith(key, own)
    const base = damageOf(build)
    const gainOf = (stat: SubstatKey) => {
      const rolls = { ...build.rolls, [stat]: (build.rolls[stat] ?? 0) + 1 }
      return damageOf({ ...build, rolls }) - base
    }
    const best = Math.max(0, ...DAMAGE_SUBSTATS.map(gainOf))
    const er = kqmBuildRollValue(build, 'enerRech_') * 100
    const { worn, rolls, ...sands } = kqmSandsPrice(build, damageOf)
    const chosenEr = (kqmChosenRolls(build).enerRech_ ?? 0) * er
    const floor = has - chosenEr - (worn ? sands.er : 0)
    prices[key] = {
      roll: Math.max(0, best - gainOf('enerRech_')) / time,
      er,
      floor,
      sands: { er: sands.er, cost: Math.max(0, sands.damage) / time },
      rolls,
      cap: floor + Math.max(rolls.plain * er, sands.er + rolls.sands * er),
    }
  }
  return prices
}

/**
 * A KQM build's ER Sands, worn or not: the ER its main stat gives (%), the damage it costs over
 * the best other Sands (`damageOf` a build), and the ER rolls the build can hold without and with it
 */
function kqmSandsPrice(build: KqmBuild, damageOf: (build: KqmBuild) => number) {
  const withSands = (sands: KqmBuild['mains']['sands']): KqmBuild => ({
    ...build,
    mains: { ...build.mains, sands },
  })
  const worn = build.mains.sands === 'enerRech_'
  const others = kqmSandsKeys.filter((k) => k !== 'enerRech_')
  const best = worn
    ? others.reduce<{ sands: KqmBuild['mains']['sands']; damage: number }>(
        (most, sands) => {
          const damage = damageOf(withSands(sands))
          return damage > most.damage ? { sands, damage } : most
        },
        { sands: others[0], damage: Number.NEGATIVE_INFINITY }
      ).sands
    : build.mains.sands
  const plainBuild = withSands(best)
  const erBuild = withSands('enerRech_')
  // (Custom's own rolls are set: none to move onto ER)
  const distributed = kqmTier(build.standard)?.own
    ? 0
    : kqmBuildRarity(build).rolls
  return {
    worn,
    er:
      ((kqmValues(erBuild)['enerRech_'] ?? 0) -
        (kqmValues(plainBuild)['enerRech_'] ?? 0)) *
      100,
    damage: damageOf(plainBuild) - damageOf(erBuild),
    rolls: {
      plain: Math.min(
        distributed,
        kqmRollCaps(plainBuild.mains, build.standard).enerRech_
      ),
      sands: Math.min(
        distributed,
        kqmRollCaps(erBuild.mains, build.standard).enerRech_
      ),
    },
  }
}

/**
 * What a Team Optimize result's inventory builds pay for Energy Recharge, member by member: a
 * 5★ mid roll of their best damage substat for each roll of ER, less what the ER roll adds
 * (`teamSensitivity`), above their non-artifact ER floor (base + weapon + ascension + set
 * bonuses), up to what the artifacts they may use can reach (`inventoryMaxEr`), and more where
 * those have that much only in builds that lose more (`inventoryErSteps`). Kept and TC members are
 * fixed-ER (not re-optimized): their cap is what they have.
 */
export async function teamErPrices(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  result: Pick<TeamOptResult, 'builds' | 'weapons' | 'attackStates'>,
  pause: () => Promise<void> = async () => undefined
): Promise<Partial<Record<CharacterKey, ErPrice>>> {
  const time = teamOpt.rotationTime ?? 20
  const prices: Partial<Record<CharacterKey, ErPrice>> = {}
  if (!(time > 0)) return prices
  await pause()
  const sensitivity = teamSensitivity(database, teamId, gender, teamOpt, result)
  const { base } = sensitivity
  if (base === undefined) return prices
  await pause()
  const uiData = teamOptUIData(database, teamId, gender, teamOpt, result)
  const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
  const er = sensitivity.rolls.enerRech_ * 100
  if (!(er > 0)) return prices
  const valuesOf = (art: ICachedArtifact) =>
    teamOptArtValues(art, mainStatAssumptionLevel)
  const artEr = (id: string | undefined) => {
    const art = id ? database.arts.get(id) : undefined
    return art
      ? (teamOptArtValues(art, mainStatAssumptionLevel)['enerRech_'] ?? 0) * 100
      : 0
  }
  await pause()
  const maxEr = inventoryMaxEr(database, teamId, teamOpt)
  for (const member of sensitivity.members) {
    const key = member.characterKey
    const totalEr = uiData?.[key]?.get(uiInput.total.enerRech_).value
    if (typeof totalEr !== 'number' || !Number.isFinite(totalEr)) continue
    const has = totalEr * 100
    if (member.isTc || teamOpt.keep.includes(key)) {
      prices[key] = { roll: 0, er, floor: has, cap: has }
      continue
    }
    await pause()
    const worthOf = sensitivity.withArts(member)
    const own = sensitivity.arts[key] ?? []
    const worn = own.map(valuesOf)
    const gainOf = (stat: SubstatKey) =>
      worthOf
        ? worthOf([...worn, { [stat]: sensitivity.rolls[stat] }]).damage - base
        : 0
    const best = Math.max(0, ...DAMAGE_SUBSTATS.map(gainOf))
    const optConfig = database.optConfigs.get(member.teamChar.optConfigId)
    let steps: ErStep[] | undefined
    // (with weapons optimized, one of those may have what its artifacts lack)
    if (worthOf && optConfig && !teamOpt.optimizeWeapons) {
      await pause()
      const others = Object.values({ ...sensitivity.arts, [key]: [] }).flat()
      const pool = teamOptPool(
        database.arts.values,
        member,
        optConfig,
        teamOpt,
        new Set(sensitivity.members.map((m) => m.location as string)),
        new Set(others.map(({ id }) => id))
      )
      // (what its team gives it counts for its needs too)
      const given = has - worthOf(worn).er
      steps = inventoryErSteps({
        own,
        pool,
        valuesOf,
        worthOf,
        isAllowed: (arts) => meetsSetRules(arts, optConfig.artSetExclusion),
      }).map(({ er, cost }) => ({
        er: er + given,
        cost: Math.max(0, cost - MADE_UP * base) / time,
      }))
    }
    const build = result.builds[key]
    const sands = build?.sands ? database.arts.get(build.sands) : undefined
    const sandsMain = sands?.mainStatKey === 'enerRech_' ? artEr(sands.id) : 0
    const floor = Math.max(
      100,
      has - Object.values(build ?? {}).reduce((n, id) => n + artEr(id), 0)
    )
    const reach = maxEr[key]
    prices[key] = {
      roll: Math.max(0, best - gainOf('enerRech_')) / time,
      er,
      floor,
      ...(steps
        ? { steps }
        : {
            saveScale: TEAM_ER_SAVE_SCALE,
            ...(sandsMain > 0 && { sandsFree: has - sandsMain }),
          }),
      ...(reach !== undefined && { cap: Math.max(has, floor + reach) }),
    }
  }
  return prices
}

/**
 * The most Energy Recharge each optimized member's artifacts can add (%): the most of it any piece
 * it may use has (`teamOptPool`), slot by slot. With weapons optimized, none (a weapon can add
 * more).
 */
export function inventoryMaxEr(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt
): Partial<Record<CharacterKey, number>> {
  if (teamOpt.optimizeWeapons) return {}
  const members = teamOptMembers(database, teamId)
  const teamLocations = new Set(members.map((m) => m.location as string))
  const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
  const arts = database.arts.values
  const out: Partial<Record<CharacterKey, number>> = {}
  for (const member of members) {
    const optConfig = database.optConfigs.get(member.teamChar.optConfigId)
    if (!optConfig) continue
    const most = new Map<string, number>()
    for (const art of teamOptPool(
      arts,
      member,
      optConfig,
      teamOpt,
      teamLocations,
      new Set()
    )) {
      const er =
        (teamOptArtValues(art, mainStatAssumptionLevel)['enerRech_'] ?? 0) * 100
      most.set(art.slotKey, Math.max(most.get(art.slotKey) ?? 0, er))
    }
    out[member.characterKey] = [...most.values()].reduce((n, e) => n + e, 0)
  }
  return out
}

/**
 * The DPS builds priced so (`kqmErPrices`, `teamErPrices`) give up for a rotation's Energy
 * Recharge needs (`erNeedCost`). When `base` is provided and a price has `saveScale < 1`, ER
 * increases above `base` pay full marginal cost while ER decreases below `base` credit `saveScale`
 * of it (`TEAM_SANDS_SAVE_SCALE` once the build no longer needs its ER Sands).
 */
export const erCostOf =
  (prices: Partial<Record<CharacterKey, ErPrice>>) =>
  (score: RotationScore, base?: RotationScore) => {
    let cost = 0
    for (const [key, price] of Object.entries(prices) as [
      CharacterKey,
      ErPrice | undefined,
    ][]) {
      if (!price) continue
      const need = score.er[key]
      const baseNeed = base?.er[key]
      if (need === undefined && baseNeed === undefined) continue
      const own = erNeedCost(price, need ?? 100)
      if (!base || price.saveScale === undefined || price.saveScale === 1) {
        cost += own
        continue
      }
      const baseCost = erNeedCost(price, baseNeed ?? 100)
      const scale =
        price.sandsFree !== undefined && (need ?? 100) <= price.sandsFree
          ? TEAM_SANDS_SAVE_SCALE
          : price.saveScale
      cost += own < baseCost ? baseCost - (baseCost - own) * scale : own
    }
    return cost
  }
