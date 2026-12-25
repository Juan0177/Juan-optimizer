import type {
  ArtifactSetKey,
  CharacterKey,
  ElementKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allMainStatKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import type {
  KqmMains,
  KqmMainValues,
  KqmRolls,
  KqmSets,
} from '@genshin-optimizer/gi/solver'
import {
  KQM_FIXED_ROLLS,
  KQM_ROLLS,
  KQM_SUBSTAT_ROLLS,
  kqmOwnOf,
  kqmRarity,
  kqmRollCaps,
  kqmRollValue,
  kqmStandardOf,
  kqmStatValues,
  kqmTier,
  kqmWantedRolls,
} from '@genshin-optimizer/gi/solver'
import { getArtSetStat } from '@genshin-optimizer/gi/stats'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import type { Data } from '@genshin-optimizer/gi/wr'
import { constant, percent } from '@genshin-optimizer/gi/wr'
import type { KqmBuild, KqmCatchUp, KqmOption } from './kqmTypes'

export const kqmSandsKeys = [
  'atk_',
  'hp_',
  'def_',
  'eleMas',
  'enerRech_',
] as const satisfies readonly MainStatKey[]

export const kqmCircletKeys = [
  'critRate_',
  'critDMG_',
  'atk_',
  'hp_',
  'def_',
  'eleMas',
  'heal_',
] as const satisfies readonly MainStatKey[]

const gobletBaseKeys = [
  'atk_',
  'hp_',
  'def_',
  'eleMas',
  'physical_dmg_',
] as const satisfies readonly MainStatKey[]

export const kqmGobletKeys = (element: ElementKey): MainStatKey[] => [
  `${element}_dmg_` as MainStatKey,
  ...gobletBaseKeys,
]

const mainValue = (key: MainStatKey) => getMainStatValue(key, 5, 20)

const slotMains = (m: KqmMains): MainStatKey[] => [
  'hp',
  'atk',
  m.sands,
  m.goblet,
  m.circlet,
]

/**
 * The 4★ sets KQM builds may use (KQMS: their pieces are 4★ artifacts: 0.8 of the substats, 2
 * fewer distributed rolls each, 4★ +16 main stats; a 4-piece bonus leaves one 5★ off-piece)
 */
export const KQM_FOUR_STAR_SETS: readonly ArtifactSetKey[] = [
  'Instructor',
  'TheExile',
]

/**
 * Every 5★ +20 main stat's value (for the search kernel, which has no stat data), with the 4★
 * sets and a 4★ +16 main stat's values
 */
let mainValuesTable: KqmMainValues | undefined

export const kqmMainValues = () =>
  (mainValuesTable ??= {
    ...(Object.fromEntries(
      allMainStatKeys.map((k) => [k, mainValue(k)])
    ) as KqmMainValues),
    fourStarSets: KQM_FOUR_STAR_SETS,
    fourStarMains: Object.fromEntries(
      allMainStatKeys.map((k) => [k, getMainStatValue(k, 4, 16)])
    ),
  })

/** KQMS for a build's artifact rarities (see `kqmRarity`): its substat scale and its rolls */
export const kqmBuildRarity = (build: Pick<KqmBuild, 'sets'>) =>
  kqmRarity(build.sets, kqmMainValues())

/** One of a build's rolls of `key` (KQMS: its 4★ pieces' share in; a tier's rolls count it already) */
export const kqmBuildRollValue = (
  build: Pick<KqmBuild, 'sets' | 'standard'>,
  key: SubstatKey
) =>
  kqmTier(build.standard)
    ? kqmRollValue(key, build.standard)
    : KQM_SUBSTAT_ROLLS[key] * kqmBuildRarity(build).subScale

/**
 * Of a build's rolls, those placed where it wants them (KQMS: its distributed rolls; a tier: its
 * wanted lines and the upgrades on them, the rest being random; Custom's own rolls: none, they
 * are set)
 */
export const kqmChosenRolls = (
  build: Pick<KqmBuild, 'sets' | 'mains' | 'rolls' | 'standard' | 'layout'>
): KqmRolls =>
  kqmTier(build.standard)?.own
    ? {}
    : kqmTier(build.standard)
      ? kqmWantedRolls(
          build.layout ?? [],
          build.sets,
          build.mains,
          kqmMainValues(),
          kqmStandardOf(build.standard)
        )
      : build.rolls

/**
 * A tier build's rolls as its pieces have them, each roll 1 (a 4★ piece's too, whose rolls are
 * 0.8 as big in its stats): the wanted lines and their upgrades, the random ones, and the 4★
 * pieces; none for KQMS or a build made before pieces kept their random rolls
 */
export function kqmRollCounts(
  build: Pick<KqmBuild, 'sets' | 'standard' | 'layout'>
): { wanted: KqmRolls; random: KqmRolls; fourStar: number } | undefined {
  const layout = build.layout
  if (!kqmTier(build.standard) || !layout?.length) return undefined
  if (!layout.every((piece) => piece.random)) return undefined
  const wanted: KqmRolls = {}
  const random: KqmRolls = {}
  for (const piece of layout) {
    for (const k of piece.lines)
      wanted[k] = (wanted[k] ?? 0) + 1 + (piece.ups[k] ?? 0)
    for (const [k, n] of Object.entries(piece.random!) as [
      SubstatKey,
      number,
    ][])
      random[k] = (random[k] ?? 0) + n
  }
  return { wanted, random, fourStar: kqmBuildRarity(build).four }
}

/**
 * A build's rolls of each substat, whole, as its pieces have them (KQMS: its 2 fixed of each and
 * its distributed ones; Custom's own: as set): where Custom starts from a run's build
 */
export function kqmBuildRollTotals(
  build: Pick<KqmBuild, 'sets' | 'mains' | 'rolls' | 'standard' | 'layout'>
): KqmRolls {
  const standard = kqmStandardOf(build.standard)
  const own = kqmOwnOf(standard)
  if (own) return { ...own.subs }
  const counts = kqmRollCounts(build)
  const totals: KqmRolls = {}
  for (const k of allSubstatKeys) {
    const n = Math.round(
      counts
        ? (counts.wanted[k] ?? 0) + (counts.random[k] ?? 0)
        : (kqmTier(standard) ? 0 : KQM_FIXED_ROLLS) + (build.rolls[k] ?? 0)
    )
    if (n > 0) totals[k] = n
  }
  return totals
}

/** A build's artifact stats, as the solver reads them (`dyn`: fractions for % stats) */
export function kqmValues(
  build: Pick<KqmBuild, 'sets' | 'mains' | 'rolls' | 'standard'>
): Record<string, number> {
  return kqmStatValues(build, kqmMainValues())
}

export interface KqmArtifactStat {
  key: MainStatKey | SubstatKey
  main: number
  fixed: number
  distributed: number
  total: number
  rolls: number
}

/**
 * Artifact contributions only, without character base stats, weapons or set bonuses. In a tier
 * there are no fixed rolls: every roll is in `distributed` (`rolls` of them, fractional).
 */
export function kqmArtifactStats(
  build: Pick<KqmBuild, 'mains' | 'rolls'> &
    Partial<Pick<KqmBuild, 'sets' | 'standard'>>
): KqmArtifactStat[] {
  // (4★ sets: their pieces' main stats and the substats' scale, as the search counts them)
  const sets = build.sets ?? {}
  const { subScale } = kqmBuildRarity({ sets })
  const tier = !!kqmTier(build.standard)
  const fixedRolls = tier ? 0 : KQM_FIXED_ROLLS
  const asBuilt = kqmStatValues(
    { sets, mains: build.mains, rolls: {}, standard: build.standard },
    kqmMainValues()
  )
  const keys = [
    ...new Set<MainStatKey | SubstatKey>([
      ...allSubstatKeys,
      ...slotMains(build.mains),
    ]),
  ]
  return keys
    .map((key) => {
      const mainCount = slotMains(build.mains).filter((k) => k === key).length
      const sub = allSubstatKeys.includes(key as SubstatKey)
      const rollValue = !sub
        ? 0
        : tier
          ? kqmRollValue(key as SubstatKey, build.standard)
          : KQM_SUBSTAT_ROLLS[key as SubstatKey] * subScale
      // (its main stats: what the build has of it beyond its two fixed rolls)
      const main = mainCount ? (asBuilt[key] ?? 0) - fixedRolls * rollValue : 0
      const fixed = fixedRolls * rollValue
      const rolls = build.rolls[key as SubstatKey] ?? 0
      const distributed = rolls * rollValue
      return {
        key,
        main,
        fixed,
        distributed,
        total: main + fixed + distributed,
        rolls,
      }
    })
    .filter((stat) => stat.total > 0)
}

/** A roll's share is found to 1/`SHARES` of it */
const SHARES = 2 ** 24

/**
 * The least share of a roll that is enough, as halving it finds it: aimed at between the nearest
 * that is and that isn't (a roll's damage is almost a line), a handful of tries instead of 24
 */
export function leastShare(
  goal: number,
  none: number,
  all: number,
  at: (share: number) => { total: number; isEnough: boolean }
): number {
  let lo = 0
  let hi = SHARES
  let below = none
  let above = all
  let reach = 1
  let side = 0
  let slow = 0
  while (hi - lo > 1) {
    const width = hi - lo
    const part = above > below ? (goal - below) / (above - below) : -1
    let next = (lo + hi) >> 1
    // (not a line, seen by two tries that left most of it: halved)
    if (slow < 2 && part >= 0 && part <= 1) {
      next = Math.ceil(lo + part * width)
      // (twice on one side: on past it, further each time)
      if (side > 0) next = Math.min(next, hi - reach)
      else if (side < 0) next = Math.max(next, lo + reach)
      next = Math.min(hi - 1, Math.max(lo + 1, next))
    }
    const { total, isEnough } = at(next / SHARES)
    const now = isEnough ? 1 : -1
    reach = now === side ? reach * 2 : 1
    side = now
    if (isEnough) {
      hi = next
      above = total
    } else {
      lo = next
      below = total
    }
    slow = hi - lo <= width / 2 ? 0 : slow + 1
  }
  return hi / SHARES
}

/**
 * Greedy damage-equivalent estimate, re-evaluated for each added roll and a fractional last roll.
 * It adds up to 20 hypothetical rolls beyond the artifact standard while respecting its per-stat
 * placement caps. The build, equipment, main stats, teammates and ER constraints remain fixed.
 */
export function estimateKqmCatchUp(
  build: KqmBuild,
  target: number,
  evaluate: (values: Record<string, number>) => {
    total: number
    valid: boolean
  },
  /** The substats that can change the damage */
  substats: readonly SubstatKey[] = allSubstatKeys
): KqmCatchUp {
  const values = kqmValues(build)
  const rolls: KqmRolls = {}
  const caps = kqmRollCaps(build.mains, build.standard)
  // (a roll is worth what this build's rolls are: less with 4★ pieces)
  const subRoll = (key: SubstatKey) => kqmBuildRollValue(build, key)
  let { total, valid } = evaluate(values)
  const tolerance = Math.max(1e-6, Math.abs(target) * 1e-9)
  const result = (status: KqmCatchUp['status']): KqmCatchUp => ({
    status,
    rolls: { ...rolls },
    count: Object.values(rolls).reduce((sum, n) => sum + (n ?? 0), 0),
    total,
    target,
  })
  if (!valid) return result('limit')
  if (total + tolerance >= target) return result('tied')
  for (let i = 0; i < KQM_ROLLS; i++) {
    let chosen: SubstatKey | undefined
    let chosenTotal = total
    for (const key of substats) {
      if ((build.rolls[key] ?? 0) + (rolls[key] ?? 0) + 1 > caps[key]) continue
      values[key] += subRoll(key)
      const candidate = evaluate(values)
      values[key] -= subRoll(key)
      if (candidate.valid && candidate.total > chosenTotal + tolerance * 0.01) {
        chosen = key
        chosenTotal = candidate.total
      }
    }
    if (!chosen) return result('limit')
    let added = 1
    if (chosenTotal + tolerance >= target) {
      const key = chosen
      added = leastShare(target - tolerance, total, chosenTotal, (share) => {
        values[key] += share * subRoll(key)
        const candidate = evaluate(values)
        values[key] -= share * subRoll(key)
        return {
          total: candidate.total,
          isEnough: candidate.valid && candidate.total + tolerance >= target,
        }
      })
    }
    rolls[chosen] = (rolls[chosen] ?? 0) + added
    values[chosen] += added * subRoll(chosen)
    ;({ total, valid } = evaluate(values))
    if (valid && total + tolerance >= target) return result('matched')
  }
  return result('limit')
}

/** A build's artifacts as calculation data (what `getTeamDataWith` takes for a member) */
export function kqmArtData(
  build: Pick<KqmBuild, 'sets' | 'mains' | 'rolls' | 'standard'>
): Data {
  const values = kqmValues(build)
  const art: Record<string, ReturnType<typeof constant>> = {}
  const artSet: Record<string, ReturnType<typeof constant>> = {}
  for (const [k, v] of Object.entries(values)) {
    if (k in build.sets) artSet[k] = constant(v)
    else art[k] = k.endsWith('_') ? percent(v) : constant(v)
  }
  return { art, artSet } as Data
}

/** The artifact sets KQM builds are made of: every 5★ one, and the 4★ ones KQM guides use */
export const kqmSets = (): ArtifactSetKey[] => [
  ...fiveStarSets(),
  ...KQM_FOUR_STAR_SETS.filter((k) =>
    (allArtifactSetKeys as readonly string[]).includes(k)
  ),
]

/** The KQM sets a member's builds are locked to (`TeamOptKqm.lockedSets`); undefined: none */
export function kqmLockedSets(
  characterKey: CharacterKey,
  kqm: TeamOptKqm | undefined
): ArtifactSetKey[] | undefined {
  const sets = kqmSets()
  const locked = kqm?.lockedSets?.[characterKey]?.filter((k) =>
    sets.includes(k)
  )
  return locked?.length ? locked : undefined
}

const fiveStarSets = () =>
  (allArtifactSetKeys as readonly ArtifactSetKey[]).filter((k) =>
    (getArtSetStat(k)?.rarities as readonly number[] | undefined)?.includes(5)
  )

/** Sets whose 2-piece is a plain, well-known stat: preferred as the name of a 2-piece bonus */
const WELL_KNOWN_2PC: readonly string[] = [
  'GladiatorsFinale',
  'ShimenawasReminiscence',
  'EmblemOfSeveredFate',
  'NoblesseOblige',
  'WanderersTroupe',
  'GildedDreams',
  'TenacityOfTheMillelith',
  'VermillionHereafter',
  'HuskOfOpulentDreams',
  'HeartOfDepth',
  'CrimsonWitchOfFlames',
  'ThunderingFury',
  'BlizzardStrayer',
  'ViridescentVenerer',
  'ArchaicPetra',
  'DeepwoodMemories',
  'MaidenBeloved',
  'BloodstainedChivalry',
  'PaleFlame',
]

export const pref = (k: string) => {
  const i = WELL_KNOWN_2PC.indexOf(k)
  return i < 0 ? WELL_KNOWN_2PC.length : i
}

export const mainsId = (m: KqmMains) =>
  [m.sands, m.goblet, m.circlet].sort().join('+')

export const kqmSetsId = (sets: KqmSets) =>
  Object.entries(sets)
    .filter(([, n]) => n)
    .map(([k, n]) => `${k}:${n}`)
    .sort()
    .join('+')

export function buildId({ weapon, sets, mains, rolls }: KqmBuild) {
  let placed = ''
  for (const key of allSubstatKeys)
    if (rolls[key] !== undefined) placed += `${key}=${rolls[key]},`
  return `${weapon.key}@${weapon.refinement}|${kqmSetsId(sets)}|${mains.sands},${mains.goblet},${mains.circlet},${mains.off ?? ''}|${placed}`
}

/** What tells two teams' builds apart */
export const teamBuildsId = (
  state: Partial<Record<CharacterKey, KqmBuild>>,
  id = buildId
) =>
  Object.entries(state)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, build]) => (build ? id(build) : ''))
    .join(';')

/** A ranked option's build */
export const optionBuild = ({
  weapon,
  sets,
  mains,
  rolls,
  standard,
  layout,
}: KqmOption): KqmBuild => ({
  weapon,
  sets,
  mains,
  rolls,
  ...(standard && { standard }),
  ...(layout && { layout }),
})

/** A ranking's order: the options that meet their requirements first, then by team damage */
export const optionOrder = (
  a: Pick<KqmOption, 'unmet' | 'total'>,
  b: Pick<KqmOption, 'unmet' | 'total'>
) => Number(a.unmet) - Number(b.unmet) || b.total - a.total
