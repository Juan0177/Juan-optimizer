import {
  mainPart,
  memberSteps,
  parseRotation,
  type RotationMember,
  rotationTemplates,
  supportPart,
  swapRotationMembers,
  templatesForTeam,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  charKeyToLocCharKey,
  signatureWeapons,
} from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'

/** A swap in a version: a member of the original, and who takes its place */
export interface VersionSwap {
  from: CharacterKey
  to: CharacterKey
}

/** A rotation and its first rotation, as they are written */
export interface VersionRotation {
  text: string
  opener: string
}

/** A part in a first rotation that starts without Energy: its Bursts only when they are ready */
const partWithoutEnergy = (part: string) => part.replace(/\bQ\b(?!\?)/g, 'Q?')

/**
 * A tab's rotation of the original (`rid`) for a version: each one swapped in plays its usual
 * support part (`supportPart`) at the first step of the one it replaces, in the first rotation too
 * when that one had a step there
 */
/** Who a rotation is played around: the member with the most actions in it (none written: the first) */
export function busiestMember(
  text: string,
  names: readonly RotationMember[]
): CharacterKey | undefined {
  const actions = new Map<CharacterKey, number>()
  for (const { characterKey, actions: own } of parseRotation(text, names).steps)
    actions.set(characterKey, (actions.get(characterKey) ?? 0) + own.length)
  const count = (key: CharacterKey) => actions.get(key) ?? 0
  const keys = names.map(({ characterKey }) => characterKey)
  return keys.length
    ? keys.reduce((a, b) => (count(b) > count(a) ? b : a))
    : undefined
}

/**
 * A team's rotation once some of its members are swapped: each new one plays its usual steps where
 * the one it replaces did, the main DPS's replacement its own main part
 */
export function swappedRotation(
  { text, opener }: VersionRotation,
  names: readonly RotationMember[],
  swaps: readonly VersionSwap[],
  {
    nameOf,
    isWithoutEnergy,
    parts: asked = {},
  }: {
    /** What a new member is written as */
    nameOf: (key: CharacterKey) => string
    /** The fight starts without Energy */
    isWithoutEnergy: boolean
    /** Steps for a new member in place of its usual ones */
    parts?: Partial<Record<CharacterKey, string>>
  }
): VersionRotation {
  const main = busiestMember(text, names)
  const parts = swaps.map(({ from, to }) => {
    const custom = asked[to]?.trim()
    return {
      from,
      name: nameOf(to),
      ...(from === main
        ? { part: custom || mainPart(to) || supportPart(to), longest: true }
        : { part: custom || supportPart(to) }),
    }
  })
  return {
    text: text.trim() ? swapRotationMembers(text, names, parts) : '',
    opener: opener.trim()
      ? swapRotationMembers(
          opener,
          names,
          parts.map(({ part, ...swap }) =>
            memberSteps(opener, names, swap.from).length
              ? {
                  ...swap,
                  part: isWithoutEnergy ? partWithoutEnergy(part) : part,
                }
              : { from: swap.from, name: swap.name }
          )
        )
      : '',
  }
}

/** Maximum total characters allowed in the batch combinations pool (original + flex) */
export const MAX_COMBO_POOL = 8

/** The most variants made at once */
export const MAX_COMBOS = 100

/** Canonical member-set signature (order-independent) for deduplicating team combinations */
export function memberSetKey(members: readonly CharacterKey[]): string {
  return [...members].sort().join(',')
}

/**
 * Canonical identity of a combination including each member's effective constellation (and optional
 * signature refinement) so raising a character's constellation is recognized as a distinct version.
 */
export function comboIdentityKey(
  members: readonly CharacterKey[],
  consOf: (k: CharacterKey) => number,
  sigOf?: (k: CharacterKey) => number | undefined
): string {
  return [...members]
    .sort()
    .map((k) => {
      const r = sigOf?.(k)
      return `${k}:C${consOf(k)}${r !== undefined ? `:R${r}` : ''}`
    })
    .join(',')
}

/**
 * Generates all `size`-character combinations from `pool` that include every member in `locked`
 * and have distinct character locations (so two Traveler elements never end up on the same team).
 * Ordered by fewest swaps from `rootMembers` first so closest variants appear at the top.
 */
export function generatePoolCombinations(
  pool: readonly CharacterKey[],
  locked: readonly CharacterKey[],
  size: number,
  rootMembers: readonly CharacterKey[]
): CharacterKey[][] {
  if (size <= 0 || pool.length < size) return []
  const lockedSet = new Set(locked.filter((k) => pool.includes(k)))
  if (lockedSet.size > size) return []
  // Check locked characters don't collide on Traveler location
  const lockedLocs = new Set<string>()
  for (const k of lockedSet) {
    const loc = charKeyToLocCharKey(k)
    if (lockedLocs.has(loc)) return []
    lockedLocs.add(loc)
  }
  const lockedList = pool.filter((k) => lockedSet.has(k))
  const flex = pool.filter((k) => !lockedSet.has(k))
  const need = size - lockedList.length
  const results: CharacterKey[][] = []
  const chosen: CharacterKey[] = []

  const pick = (start: number, locs: Set<string>) => {
    if (chosen.length === need) {
      results.push([...lockedList, ...chosen])
      return
    }
    const left = need - chosen.length
    for (let i = start; i <= flex.length - left; i++) {
      const k = flex[i]
      const loc = charKeyToLocCharKey(k)
      if (locs.has(loc)) continue
      chosen.push(k)
      locs.add(loc)
      pick(i + 1, locs)
      locs.delete(loc)
      chosen.pop()
    }
  }
  pick(0, new Set(lockedLocs))

  const rootSet = new Set(rootMembers)
  const swapCount = (combo: readonly CharacterKey[]) =>
    combo.reduce((n, k) => n + (rootSet.has(k) ? 0 : 1), 0)
  results.sort((a, b) => swapCount(a) - swapCount(b))
  return results
}

/** The constellations and signature weapons to compare each character at (absent: the family's) */
export interface ComboInvestments {
  cons: Partial<Record<CharacterKey, number[]>>
  sig: Partial<Record<CharacterKey, (number | undefined)[]>>
}

type ByMember = Partial<Record<CharacterKey, number>>

/** A variant that can be made: who is in it, and what is its own */
export interface VersionCombo {
  /** Its members at their constellations and weapons (`comboIdentityKey`) */
  key: string
  /** Its members (`memberSetKey`) */
  setKey: string
  /** By the original's slots */
  members: CharacterKey[]
  swaps: VersionSwap[]
  cons: ByMember
  sig: ByMember
}

const sigChoices = ({ sig }: ComboInvestments, k: CharacterKey) =>
  (signatureWeapons[k] && sig[k]) || [undefined]

/** A team at each of its members' constellations with each of their weapons */
function* investedTeams(
  members: readonly CharacterKey[],
  investments: ComboInvestments,
  usualCons: (k: CharacterKey) => number
): Generator<{ cons: ByMember; sig: ByMember }> {
  const [k, ...rest] = members
  if (!k) {
    yield { cons: {}, sig: {} }
    return
  }
  const usual = usualCons(k)
  for (const c of investments.cons[k] ?? [usual])
    for (const r of sigChoices(investments, k))
      for (const { cons, sig } of investedTeams(rest, investments, usualCons))
        yield {
          cons: c === usual ? cons : { [k]: c, ...cons },
          sig: r === undefined ? sig : { [k]: r, ...sig },
        }
}

/**
 * The variants a pool of characters makes: every team of them, at every constellation and with
 * every weapon ticked. The variants the family has (`existing`) are counted, the first `MAX_COMBOS`
 * of the rest listed.
 */
export function versionCombos({
  pool,
  locked,
  rootMembers,
  mainDps,
  investments,
  usualCons,
  existing,
}: {
  pool: readonly CharacterKey[]
  locked: readonly CharacterKey[]
  rootMembers: readonly CharacterKey[]
  mainDps?: CharacterKey
  investments: ComboInvestments
  usualCons: (k: CharacterKey) => number
  existing: ReadonlySet<string>
}): { combos: VersionCombo[]; total: number; inFamily: number } {
  const combos: VersionCombo[] = []
  let total = 0
  let inFamily = 0
  let isOriginalIn = false
  for (const team of generatePoolCombinations(
    pool,
    locked,
    rootMembers.length,
    rootMembers
  )) {
    total += team.reduce(
      (n, k) =>
        n *
        (investments.cons[k]?.length ?? 1) *
        sigChoices(investments, k).length,
      1
    )
    if (combos.length >= MAX_COMBOS) continue
    const swaps = swapsForCombo(rootMembers, team, mainDps)
    const members = rootMembers.map(
      (k) => swaps.find((s) => s.from === k)?.to ?? k
    )
    for (const { cons, sig } of investedTeams(
      members,
      investments,
      usualCons
    )) {
      const key = comboIdentityKey(
        members,
        (k) => cons[k] ?? usualCons(k),
        (k) => sig[k]
      )
      if (existing.has(key)) {
        const isOriginal =
          !swaps.length && !Object.keys(cons).length && !Object.keys(sig).length
        if (isOriginal) isOriginalIn = true
        else inFamily++
      } else
        combos.push({
          key,
          setKey: memberSetKey(members),
          members,
          swaps,
          cons,
          sig,
        })
      if (combos.length >= MAX_COMBOS) break
    }
  }
  return { combos, total: total - inFamily - Number(isOriginalIn), inFamily }
}

/**
 * Maps a generated combination onto the original team's slots as `VersionSwap[]`:
 * - Original members staying in the combination keep their slots.
 * - If the original main DPS is swapped out, pair it with an incoming carry (one with a template
 *   `mainPart`, preferring a template match with the combo) so it receives the main-DPS field time.
 * - Remaining supports are paired by matching element first so aura/buff order stays natural.
 */
export function swapsForCombo(
  rootMembers: readonly CharacterKey[],
  comboMembers: readonly CharacterKey[],
  mainDps?: CharacterKey
): VersionSwap[] {
  const outs = rootMembers.filter((k) => !comboMembers.includes(k))
  const ins = comboMembers.filter((k) => !rootMembers.includes(k))
  if (!outs.length || outs.length !== ins.length) return []

  const remainingOuts = [...outs]
  const remainingIns = [...ins]
  const swaps: VersionSwap[] = []

  // 1. Pair outgoing main DPS with best incoming carry candidate
  if (mainDps && remainingOuts.includes(mainDps)) {
    const exactMatch = templatesForTeam([...comboMembers]).find(
      (tm) =>
        tm.members.length === comboMembers.length &&
        tm.members.every((m) => comboMembers.includes(m)) &&
        remainingIns.includes(tm.characterKey)
    )
    const carry =
      exactMatch?.characterKey ??
      remainingIns.find((k) => !!mainPart(k)) ??
      remainingIns[0]
    if (carry) {
      swaps.push({ from: mainDps, to: carry })
      remainingOuts.splice(remainingOuts.indexOf(mainDps), 1)
      remainingIns.splice(remainingIns.indexOf(carry), 1)
    }
  }

  // 2. Pair remaining members by same element first
  for (let i = 0; i < remainingOuts.length; ) {
    const out = remainingOuts[i]
    const outEle = getCharEle(out)
    const matchIdx = remainingIns.findIndex((k) => getCharEle(k) === outEle)
    if (matchIdx >= 0) {
      swaps.push({ from: out, to: remainingIns[matchIdx] })
      remainingOuts.splice(i, 1)
      remainingIns.splice(matchIdx, 1)
    } else {
      i++
    }
  }

  // 3. Pair the rest in order
  for (let i = 0; i < remainingOuts.length; i++)
    swaps.push({ from: remainingOuts[i], to: remainingIns[i] })

  // Keep swaps ordered by original slot order for predictable display
  swaps.sort(
    (a, b) => rootMembers.indexOf(a.from) - rootMembers.indexOf(b.from)
  )
  return swaps
}

/**
 * Common teammates to suggest for 1-click pool addition, ranked by co-occurrence with the team's
 * main DPS and current pool members in built-in KQM rotation templates.
 */
export function suggestedPoolAdditions(
  pool: readonly CharacterKey[],
  mainDps?: CharacterKey,
  limit = 6
): CharacterKey[] {
  const inPool = new Set(pool)
  const scores = new Map<CharacterKey, number>()
  for (const tm of rotationTemplates) {
    const isMainTeam = !!mainDps && tm.characterKey === mainDps
    const overlap = tm.members.filter((m) => inPool.has(m)).length
    if (!isMainTeam && overlap < 2) continue
    const weight = isMainTeam ? 3 + overlap : overlap
    for (const m of tm.members) {
      if (inPool.has(m)) continue
      scores.set(m, (scores.get(m) ?? 0) + weight)
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([k]) => k)
}
