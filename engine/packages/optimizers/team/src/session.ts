import { notEmpty, objKeyMap } from '@genshin-optimizer/common/util'
import { canWield, isWeaponExcludedFor } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { GearChange, RatedChange } from './gearCombos'
import { findCombos } from './gearCombos'
import { createSessionSearch } from './sessionSearch'
import { allowedSetCounts, wearableSets } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptGearComparison,
  TeamOptPick,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
} from './solveTypes'
import { teamOptSetKey } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { bySlot, copyState } from './teamState'
import type { TeamSteps } from './teamSteps'

/** A member's best other weapons and sets that are combined with its teammates' */
const COMBINED_WEAPONS = 3
const COMBINED_SETS = 3
/** Combinations of a ranking: with a weapon changed, with sets only (theirs comes first) */
const WEAPON_COMBOS = {
  pairs: { tried: 40, played: 10 },
  triples: { tried: 16, played: 3 },
}
const SET_COMBOS = {
  pairs: { tried: 20, played: 4 },
  triples: { tried: 8, played: 1 },
}
/** Combinations listed beside the trades of gear, of two members and of three */
const LISTED = { 2: 10, 3: 3 }

export interface SessionRequest
  extends Pick<
      OptimizeTeamRequest,
      'database' | 'rotationForWeapons' | 'solve' | 'teamOpt'
    >,
    Required<Pick<OptimizeTeamRequest, 'isCancelled'>> {
  found: TeamState
  played:
    | ReturnType<NonNullable<OptimizeTeamRequest['rotationForWeapons']>>
    | undefined
}

/**
 * The team found, to try other equipment on (`TeamOptSession`): what a member's pick (a weapon,
 * a set) makes of its build, the others as they are, and its rankings under it
 */
export function sessionOf(
  {
    found,
    played,
    database,
    isCancelled,
    rotationForWeapons,
    teamOpt,
    solve: solveRaw,
  }: SessionRequest,
  run: TeamSetup & TeamSteps
): TeamOptSession & {
  rankGearComparisons(
    options: NonNullable<TeamOptResult['options']>,
    weapons: boolean
  ): Promise<TeamOptGearComparison[]>
} {
  const {
    artsIn,
    breaksSetRules,
    evaluateIn,
    keepsSetRules,
    mayUse,
    optConfigs,
    order,
    shownIn,
    weaponsIn,
    worsened,
  } = run
  const sessionSearch = createSessionSearch(run, {
    database,
    found,
    solve: solveRaw,
    teamOpt,
  })
  const {
    best,
    breathe,
    keepPicked,
    memberOf,
    needsIn,
    picked,
    pickKeyOf,
    poolIn,
    ranked,
    rankings,
    search,
    settle,
    teammatesEr,
  } = sessionSearch

  type CompareChoice = GearChange & {
    setDonor?: CharacterKey
    value: number
  }
  const weaponSpec = (id: string) => {
    const w = database.weapons.get(id)
    return w ? `${w.key}:${w.level}:${w.ascension}:${w.refinement}` : id
  }
  /** The member's gear as a list shows it: weapon and set bonuses */
  const wornBy = (
    ck: CharacterKey,
    { builds, weapons }: Pick<TeamOptGearComparison, 'builds' | 'weapons'> = {
      builds: found.builds,
      weapons: found.weaponIds,
    }
  ) => {
    const worn = new Map<string, number>()
    for (const id of Object.values(builds[ck] ?? {})) {
      const setKey = database.arts.get(id ?? '')?.setKey
      if (setKey) worn.set(setKey, (worn.get(setKey) ?? 0) + 1)
    }
    return [
      weaponSpec(weapons[ck] ?? ''),
      ...[...worn]
        .filter(([, count]) => count >= 2)
        .map(([setKey, count]) => `${setKey}${count >= 4 ? 4 : 2}`)
        .sort(),
    ].join()
  }
  const scoreAssignment = (s: TeamState, choices: readonly GearChange[]) => {
    if (
      choices.some(({ ck, set, setPair }) => {
        const pieces: ICachedArtifact[] = artsIn(s, ck)
        return (
          pieces.length !== allArtifactSlotKeys.length ||
          pieces.some((piece) => !mayUse(memberOf(ck)!, piece)) ||
          !keepsSetRules(ck, pieces) ||
          (set && pieces.filter((art) => art.setKey === set).length < 4) ||
          setPair?.some(
            (key) => pieces.filter((art) => art.setKey === key).length < 2
          )
        )
      })
    )
      return undefined
    const ids = Object.values(s.builds).flatMap((build) =>
      Object.values(build ?? {}).filter(notEmpty)
    )
    if (new Set(ids).size !== ids.length) return undefined
    const ev = evaluateIn(s)
    if (
      !ev ||
      !ranked ||
      !Number.isFinite(ev.total) ||
      order.some(({ characterKey }) => ev.unmet[characterKey]?.length) ||
      worsened(ranked, ev) ||
      breaksSetRules(found, s)
    )
      return undefined
    const changedWeapons = choices.some(
      ({ ck }) => s.weaponIds[ck] !== found.weaponIds[ck]
    )
    const replay = changedWeapons
      ? rotationForWeapons?.(weaponsIn(s), found)
      : undefined
    const gear = { builds: s.builds, weapons: s.weaponIds }
    const er = teammatesEr(s)
    return {
      ...gear,
      // (a teammate searched again for its Energy may end in other sets)
      changed: [
        ...new Set([
          ...choices.map(({ ck }) => ck),
          ...order
            .map(({ characterKey }) => characterKey)
            .filter((ck) => wornBy(ck, gear) !== wornBy(ck)),
        ]),
      ],
      after: shownIn(s, ev),
      ...(er.length && { teammatesEr: er }),
      ...(replay && {
        rotationTime: replay.rotationTime,
        pace: replay.pace,
        fieldTime: replay.fieldTime,
        ...(replay.attacks !== played?.attacks && {
          attacks: replay.attacks,
        }),
      }),
    }
  }
  const withWeaponsOf = (changes: readonly GearChange[]) => {
    const s = copyState(found)
    for (const { ck, weaponId } of changes) s.weaponIds[ck] = weaponId
    return s
  }
  /** No weapon in two hands, unless they are shared */
  const hasOwnWeapons = (changes: readonly GearChange[]) => {
    const ids = Object.values(withWeaponsOf(changes).weaponIds).filter(notEmpty)
    return !!teamOpt.shareWeapons || new Set(ids).size === ids.length
  }
  const comparisonState = (choices: readonly GearChange[]) =>
    hasOwnWeapons(choices) ? withWeaponsOf(choices) : undefined
  const seedAssignment = (choices: readonly GearChange[]) => {
    const state = comparisonState(choices)!
    for (const { ck, artifactIds } of choices) {
      if (artifactIds) state.builds[ck] = { ...artifactIds }
      else delete state.builds[ck]
    }
    return state
  }
  const transferSets = (choices: CompareChoice[]) => {
    const donors = choices.filter(({ setDonor }) => setDonor)
    if (!donors.length) return undefined
    const state = seedAssignment(choices)
    for (const { ck } of donors) delete state.builds[ck]
    const taken = new Set(
      Object.values(state.builds).flatMap((build) =>
        Object.values(build ?? {}).filter(notEmpty)
      )
    )
    const free = copyState(state)
    const requests = donors.map(({ ck, set, setDonor }) => {
      const member = memberOf(ck)!
      const original = found.builds[setDonor!]
      const build = objKeyMap(allArtifactSlotKeys, (slot) => {
        const art = database.arts.get(original?.[slot] ?? '')
        return art && art.setKey === set && mayUse(member, art)
          ? art.id
          : undefined
      })
      const slots = allArtifactSlotKeys.filter((slot) => build[slot])
      const offSlot = allArtifactSlotKeys.find((slot) => !build[slot])
      let pool: ICachedArtifact[] | undefined
      const offPieces = (slot: ArtifactSlotKey) => {
        // Cache the pool with all participating donors' builds released.
        pool ??= poolIn(free, member)
        const preferred = [
          original?.[slot],
          found.builds[ck]?.[slot],
          ...choices.map((choice) => found.builds[choice.ck]?.[slot]),
        ]
        const rank = (id: string) => {
          const index = preferred.indexOf(id)
          return index < 0 ? preferred.length : index
        }
        return pool
          .filter((art) => art.slotKey === slot && !taken.has(art.id))
          .sort((a, b) => rank(a.id) - rank(b.id))
      }
      return { ck, build, slots, offSlot, offPieces }
    })
    if (requests.some(({ slots }) => slots.length < 4)) return undefined
    const offSlots: { index: number; slot: ArtifactSlotKey }[] = []
    const matchOffPieces = (i: number): boolean => {
      if (i === offSlots.length) return true
      const { index, slot } = offSlots[i]
      const { ck, offPieces } = requests[index]
      const build = state.builds[ck]!
      const counts = new Map<string, number>()
      for (const art of offPieces(slot)) {
        // Each further request can take at most one of these pieces. Set
        // rules only depend on the set key of this slot.
        const count = counts.get(art.setKey) ?? 0
        counts.set(art.setKey, count + 1)
        if (count >= offSlots.length - i) continue
        build[slot] = art.id
        if (!keepsSetRules(ck, artsIn(state, ck))) continue
        taken.add(art.id)
        if (matchOffPieces(i + 1)) return true
        taken.delete(art.id)
      }
      build[slot] = undefined
      return false
    }
    const reserveSets = (index: number): boolean => {
      if (index === requests.length) return matchOffPieces(0)
      const { ck, build, slots, offSlot } = requests[index]
      // A five-piece donor can spare any slot if another member needs it.
      for (const spare of offSlot ? [offSlot] : [undefined, ...slots]) {
        const pieces = slots.filter((slot) => slot !== spare)
        if (pieces.some((slot) => taken.has(build[slot]!))) continue
        state.builds[ck] = { ...build }
        if (spare) {
          state.builds[ck]![spare] = undefined
          offSlots.push({ index, slot: spare })
        } else if (!keepsSetRules(ck, artsIn(state, ck))) {
          continue
        }
        for (const slot of pieces) taken.add(build[slot]!)
        if (reserveSets(index + 1)) return true
        for (const slot of pieces) taken.delete(build[slot]!)
        if (spare) offSlots.pop()
      }
      delete state.builds[ck]
      return false
    }
    return reserveSets(0) ? state : undefined
  }
  const searchAssignment = async (
    choices: readonly GearChange[],
    seed?: TeamOptGearComparison
  ) => {
    const searchMember = async (s: TeamState, choice: GearChange) => {
      await breathe()
      if (isCancelled()) return false
      const member = memberOf(choice.ck)
      const weapon = database.weapons.get(choice.weaponId)
      if (!member || !weapon) return false
      const result = await search(s, member, weapon, choice, true)
      if (!result?.found || isCancelled()) return false
      s.builds[choice.ck] = bySlot(database, result.found.artifactIds)
      return true
    }
    if (seed) {
      const state = copyState({
        builds: seed.builds,
        weaponIds: seed.weapons,
      })
      for (const choice of choices) await searchMember(state, choice)
      if (isCancelled()) return seed
      const result = scoreAssignment(state, choices)
      return result && result.after.total > seed.after.total ? result : seed
    }
    // Releasing the pieces together allows mutually dependent moves. Trying
    // both allocation orders lets either member take a scarce off-piece first.
    for (const ordered of [choices, [...choices].reverse()]) {
      const state = comparisonState(choices)
      if (!state || isCancelled()) return undefined
      for (const { ck } of ordered) delete state.builds[ck]
      let complete = true
      for (const choice of ordered) {
        if (await searchMember(state, choice)) continue
        complete = false
        break
      }
      if (!complete) continue
      // (each again but the last, which saw everyone's: the others searched before it was built)
      for (const choice of ordered.slice(0, -1))
        await searchMember(state, choice)
      if (isCancelled()) return undefined
      const result = scoreAssignment(state, choices)
      if (result) return result
    }
    return undefined
  }
  const rankGearComparisons = async (
    options: NonNullable<TeamOptResult['options']>,
    withWeapons: boolean
  ) => {
    if (order.length < 2 || !(best > 0)) return []
    const keys = order.map(({ characterKey }) => characterKey)
    const current = (ck: CharacterKey) =>
      found.weaponIds[ck] ?? memberOf(ck)!.weaponId
    // (two copies of a weapon at one level and refinement are the same gear: no change)
    const isCurrent = (ck: CharacterKey, weaponId: string) =>
      weaponSpec(weaponId) === weaponSpec(current(ck))
    const fullSet = (ck: CharacterKey) =>
      wearableSets(artsIn(found, ck), optConfigs[ck]!.artSetExclusion)[0]
    const foundSets = new Map(keys.map((ck) => [ck, fullSet(ck)]))
    const alternatives = (ck: CharacterKey, weapon: boolean): CompareChoice[] =>
      ((weapon ? options[ck]?.weapons : options[ck]?.sets) ?? []).flatMap(
        (option) => {
          if (!option.artifactIds || !Number.isFinite(option.value)) return []
          if (
            weapon
              ? isCurrent(ck, option.weaponId)
              : option.set
                ? option.set === foundSets.get(ck)
                : option.setPair?.every(
                    (key) =>
                      (artsIn(found, ck) as ICachedArtifact[]).filter(
                        (art) => art.setKey === key
                      ).length >= 2
                  )
          )
            return []
          return [{ ...option, ck }]
        }
      )
    const sets = new Map(keys.map((ck) => [ck, alternatives(ck, false)]))
    const weapons = new Map(
      keys.map((ck) => [ck, withWeapons ? alternatives(ck, true) : []])
    )
    const changesKey = (changes: readonly GearChange[]) =>
      changes
        .map(
          (pick) =>
            `${pick.ck}:${weaponSpec(pick.weaponId)}:${teamOptSetKey(pick)}`
        )
        .sort()
        .join('|')
    const proposals = new Map<
      string,
      {
        choices: CompareChoice[]
        priority: number
        transfer: boolean
        direct: boolean
      }
    >()
    const propose = (
      choices: (CompareChoice | undefined)[],
      transfer = false,
      direct = false
    ) => {
      const complete = choices.filter(notEmpty)
      if (
        complete.length !== choices.length ||
        withWeapons !==
          complete.some(({ ck, weaponId }) => weaponId !== current(ck)) ||
        !comparisonState(complete)
      )
        return
      const key = changesKey(complete)
      if (!proposals.has(key) || (direct && !proposals.get(key)!.direct))
        proposals.set(key, {
          choices: complete,
          transfer,
          direct,
          priority:
            complete.reduce((sum, choice) => sum + choice.value / best, 0) /
            complete.length,
        })
    }
    const takesSet = (
      ck: CharacterKey,
      donor: CharacterKey
    ): CompareChoice | undefined => {
      const set = foundSets.get(donor)
      if (
        !set ||
        set === foundSets.get(ck) ||
        !allowedSetCounts(optConfigs[ck]!.artSetExclusion, set).includes(4)
      )
        return undefined
      const ranked = sets.get(ck)?.find((choice) => choice.set === set)
      return {
        ck,
        set,
        setDonor: donor,
        weaponId: current(ck),
        value: ranked?.value ?? best,
        artifactIds: ranked?.artifactIds,
      }
    }
    const takesWeapon = (
      ck: CharacterKey,
      donor: CharacterKey
    ): CompareChoice | undefined => {
      const weaponId = current(donor)
      const weapon = database.weapons.get(weaponId)
      if (
        !weapon ||
        isCurrent(ck, weaponId) ||
        !canWield(ck, weapon) ||
        isWeaponExcludedFor(ck, weapon, teamOpt)
      )
        return undefined
      return { ck, weaponId, artifactIds: found.builds[ck], value: best }
    }
    const withSet = (
      weapon: CompareChoice | undefined,
      set: CompareChoice | undefined
    ) =>
      weapon &&
      set && {
        ...set,
        weaponId: weapon.weaponId,
      }
    for (const [i, a] of keys.entries()) {
      for (const [j, b] of keys.entries()) {
        if (j <= i) continue
        const [aSet] = sets.get(a)!
        const [bSet] = sets.get(b)!
        if (!withWeapons) {
          const aTakes = takesSet(a, b)
          const bTakes = takesSet(b, a)
          propose([aTakes, bTakes], true, true)
        } else {
          const aTakes = takesWeapon(a, b)
          const bTakes = takesWeapon(b, a)
          propose([aTakes, bTakes], true, true)
          propose(
            [withSet(aTakes, takesSet(a, b)), withSet(bTakes, takesSet(b, a))],
            true,
            true
          )
          propose([withSet(aTakes, aSet), bTakes], true)
          propose([aTakes, withSet(bTakes, bSet)], true)
        }
        for (const c of keys.slice(j + 1)) {
          const transfer = withWeapons ? takesWeapon : takesSet
          const recipients = [a, b, c]
          for (const donors of [
            [b, c, a],
            [c, a, b],
          ]) {
            propose(
              recipients.map((ck, i) => transfer(ck, donors[i])),
              true,
              true
            )
            if (withWeapons)
              propose(
                recipients.map((ck, i) =>
                  withSet(takesWeapon(ck, donors[i]), takesSet(ck, donors[i]))
                ),
                true,
                true
              )
          }
        }
      }
    }
    // Use the per-member rankings only to prioritize which assignments to test.
    // Each row is evaluated as a whole team, with the actual gear and requirements.
    const ordered = [...proposals.values()].sort(
      (a, b) => b.priority - a.priority
    )
    const seeds = [
      ...ordered.filter(({ direct }) => direct),
      ...ordered.filter(({ direct }) => !direct),
    ]
    const results: {
      choices: GearChange[]
      gear: TeamOptGearComparison
      direct: boolean
    }[] = []
    let repair: (typeof seeds)[number] | undefined
    for (const seed of seeds) {
      await breathe()
      if (isCancelled()) return []
      const { choices, transfer, direct } = seed
      const assigned = transferSets(choices)
      const seeded = scoreAssignment(seedAssignment(choices), choices)
      const donated = assigned && scoreAssignment(assigned, choices)
      const gear =
        donated && (!seeded || donated.after.total > seeded.after.total)
          ? donated
          : seeded
      if (gear) results.push({ choices, gear, direct })
      else if (
        transfer &&
        !repair &&
        choices.every(({ ck, set }) => {
          const member = memberOf(ck)!
          if (!set) return true
          const free = copyState(found)
          for (const choice of choices) delete free.builds[choice.ck]
          return wearableSets(
            poolIn(free, member),
            optConfigs[ck]!.artSetExclusion
          ).includes(set)
        })
      )
        repair = seed
    }
    const dpsOf = ({ after, rotationTime }: TeamOptGearComparison) =>
      after.total / (rotationTime ?? played?.rotationTime ?? 1)
    const byDamage = (a: TeamOptGearComparison, b: TeamOptGearComparison) =>
      dpsOf(b) - dpsOf(a)
    if (repair) {
      const gear = await searchAssignment(repair.choices)
      if (gear) results.push({ ...repair, gear })
    } else if (withWeapons && results.length) {
      const strongest = results.reduce((best, next) =>
        byDamage(next.gear, best.gear) < 0 ? next : best
      )
      const gear = await searchAssignment(strongest.choices, strongest.gear)
      if (gear) strongest.gear = gear
    }
    const bestDps = shownIn(found, ranked!).total / (played?.rotationTime ?? 1)
    const changesOf = new Map(
      keys.map((ck) => [
        ck,
        [
          ...weapons.get(ck)!.slice(0, COMBINED_WEAPONS),
          ...sets.get(ck)!.slice(0, COMBINED_SETS),
        ].map(
          ({ weaponId, set, setPair, artifactIds, value }): RatedChange => ({
            change: { ck, weaponId, set, setPair, artifactIds },
            worth: value / best,
          })
        ),
      ])
    )
    const needs = needsIn(found)
    const needsOf = new Map<string, typeof needs>()
    const needsWith = ({ ck, weaponId }: GearChange) => {
      const key = `${ck}:${weaponId}`
      const known = needsOf.get(key)
      if (known) return known
      const changed = needsIn(withWeaponsOf([{ ck, weaponId }]))
      needsOf.set(key, changed)
      return changed
    }
    const rated = (gear: TeamOptGearComparison | undefined) =>
      gear && { gear, worth: dpsOf(gear) / bestDps }
    const combos = await findCombos({
      members: keys,
      swaps: ordered.flatMap(({ choices, direct }) =>
        direct && choices.length === 2 && choices.every(({ set }) => !set)
          ? [choices]
          : []
      ),
      changesOf: (ck) => changesOf.get(ck)!,
      freedFor: (ck, given) =>
        [
          given.weaponId !== current(given.ck)
            ? takesWeapon(ck, given.ck)
            : undefined,
          given.set || given.setPair ? takesSet(ck, given.ck) : undefined,
        ].filter(notEmpty),
      makesUpFor: (a, b) => {
        const [ofA, ofB] = [needsWith(a), needsWith(b)]
        return keys.some((ck) => {
          const now = needs[ck] ?? 0
          return ((ofA[ck] ?? 0) - now) * ((ofB[ck] ?? 0) - now) < 0
        })
      },
      isOpen: (changes) =>
        withWeapons ===
          changes.some(({ ck, weaponId }) => weaponId !== current(ck)) &&
        hasOwnWeapons(changes),
      keyOf: changesKey,
      tryOn: async (changes) => {
        await breathe()
        return isCancelled()
          ? undefined
          : rated(scoreAssignment(seedAssignment(changes), changes))
      },
      play: async (changes) => {
        let state: TeamState | undefined = found
        for (const { ck, weaponId, set, setPair } of changes) {
          await breathe()
          if (isCancelled()) return undefined
          const pick = { weaponId, set, setPair }
          state = await withPick(state, ck, pick, isCancelled)
          if (!state) return undefined
        }
        return rated(scoreAssignment(state, changes))
      },
      ...(withWeapons ? WEAPON_COMBOS : SET_COMBOS),
    })
    if (isCancelled()) return []
    for (const { changes, gear } of combos)
      results.push({ choices: changes, gear, direct: false })
    const size = ({ length }: readonly GearChange[]) => (length > 2 ? 3 : 2)
    const listed = new Map<string, (typeof results)[number]>()
    for (const result of results.sort((a, b) => byDamage(a.gear, b.gear))) {
      const key = keys.map((ck) => wornBy(ck, result.gear)).join('|')
      const known = listed.get(key)
      if (!known) listed.set(key, result)
      else known.direct ||= result.direct
    }
    const rows = [...listed.values()]
    const left = { ...LISTED }
    return rows
      .filter(({ choices, direct }) => direct || left[size(choices)]-- > 0)
      .map(({ gear }) => gear)
  }
  const pending = new Map<
    string,
    {
      listeners: (() => boolean)[]
      result: Promise<TeamState | undefined>
    }
  >()
  /** `s` with these very pieces on the member (`undefined`: a teammate has one, or it may not) */
  const withPieces = (
    s: TeamState,
    ck: CharacterKey,
    artifactIds: NonNullable<TeamOptPick['artifactIds']>
  ) => {
    const member = memberOf(ck)
    const ids = new Set(Object.values(artifactIds).filter(notEmpty))
    if (
      !member ||
      poolIn(s, member).filter((a) => ids.has(a.id)).length <
        allArtifactSlotKeys.length
    )
      return undefined
    const team = copyState(s)
    team.builds[ck] = bySlot(database, [...ids])
    return keepsSetRules(ck, artsIn(team, ck)) ? team : undefined
  }
  const withPick = async (
    s: TeamState,
    ck: CharacterKey,
    { artifactIds, ...pick }: TeamOptPick,
    cancelled: () => boolean
  ): Promise<TeamState | undefined> => {
    if (artifactIds) {
      const own = s.weaponIds[ck] ?? memberOf(ck)?.weaponId
      const isOwn = pick.weaponId === own && !teamOptSetKey(pick)
      const chosen = isOwn ? s : await withPick(s, ck, pick, cancelled)
      return chosen && (withPieces(chosen, ck, artifactIds) ?? chosen)
    }
    const key = pickKeyOf(s, ck, pick)
    const cached = picked.get(key)
    if (cached) return cached
    const shared = pending.get(key)
    if (shared) {
      shared.listeners.push(cancelled)
      return shared.result
    }
    const member = memberOf(ck)
    const weapon = database.weapons.get(pick.weaponId)
    if (!member || !weapon) return undefined
    // A newer selection may still need the same first pick.
    const listeners = [cancelled]
    const detach = () => {
      if (pending.get(key)?.listeners === listeners) pending.delete(key)
    }
    const abandoned = () => {
      if (!listeners.every((stopped) => stopped())) return false
      detach()
      return true
    }
    const result = (async () => {
      const searched = await search(s, member, weapon, pick)
      if (!searched?.found || abandoned()) return undefined
      const team = copyState(s)
      team.builds[ck] = bySlot(database, searched.found.artifactIds)
      team.weaponIds[ck] = weapon.id
      if (pick.setPair)
        team.lockedPairs = { ...s.lockedPairs, [ck]: pick.setPair }
      const settled = await settle(team, s, ck, pick, abandoned)
      if (abandoned()) return undefined
      keepPicked(key, settled)
      return settled
    })().finally(detach)
    pending.set(key, { listeners, result })
    return result
  }
  return {
    best,
    rankings,
    rankGearComparisons,
    async pick(
      picks,
      ck,
      { onFigures, isCancelled: cancelled = () => false } = {}
    ) {
      if (cancelled()) return undefined
      let s: TeamState | undefined = copyState(found)
      for (const [m, pick] of Object.entries(picks) as [
        CharacterKey,
        TeamOptPick,
      ][]) {
        if (!pick || !s) continue
        s = await withPick(s, m, pick, cancelled)
        if (cancelled()) return undefined
      }
      if (!s) return undefined
      await breathe()
      if (cancelled()) return undefined
      const ev = evaluateIn(s)
      if (!ev) return undefined
      const er = teammatesEr(s)
      const played = rotationForWeapons?.(weaponsIn(s), found)
      const view: TeamOptPickView = {
        builds: s.builds,
        weapons: { ...s.weaponIds },
        after: shownIn(s, ev),
        ...(played && {
          attacks: played.attacks,
          rotationTime: played.rotationTime,
          pace: played.pace,
          fieldTime: played.fieldTime,
        }),
        ...(er.length && { teammatesEr: er }),
      }
      onFigures?.(view)
      if (cancelled()) return undefined
      const own = picks[ck] ?? {
        weaponId: s.weaponIds[ck] ?? memberOf(ck)?.weaponId ?? '',
      }
      const ranked = await rankings(s, ck, own, cancelled)
      return ranked && { ...view, rankings: ranked }
    },
  }
}
