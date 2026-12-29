import { notEmpty, objKeyMap } from '@genshin-optimizer/common/util'
import { hasEnergyRecharge } from '@genshin-optimizer/engine/energy'
import { canWield, isWeaponExcludedFor } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { GearChange, GearCombo, RatedChange } from './gearCombos'
import { findCombos } from './gearCombos'
import type { SessionRequest } from './session'
import type { SessionSearch } from './sessionSearch'
import { allowedSetCounts, wearableSets } from './setRules'
import type {
  TeamOptGearComparison,
  TeamOptPick,
  TeamOptResult,
  TeamOptSearchEffort,
} from './solveTypes'
import { teamOptSetKey } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { bySlot, copyState } from './teamState'
import type { TeamSteps } from './teamSteps'

/** A member's best other weapons and sets that are combined with its own and its teammates' */
const COMBINED = 12
/** Combinations of a ranking, and those of sets shown while the weapons are ranked */
const COMBOS = { tried: 240, played: 160, wanted: 20 }
const FIRST_COMBOS = { tried: 30, played: 12, wanted: 8 }
/** Combinations listed beside the trades of gear */
const LISTED = 30
/** Rows this close to the best are searched again, member by member */
const NEAR = 0.01
/** A row of one member is listed as a whole team if that is worth so much more */
const WORTHWHILE = 0.0005
/** (hundreds of builds: a pick by hand proves its own) */
const EFFORT: TeamOptSearchEffort = { background: true, unproven: true }

type Gear = Pick<TeamOptGearComparison, 'builds' | 'weapons'>

/**
 * The ranked teams in which several members change their gear, or one its weapon and its sets:
 * every row is a whole team, scored with the pieces it wears and the requirements it has
 */
export function createGearRanking(
  {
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
  }: TeamSetup & TeamSteps,
  {
    found,
    played,
    database,
    isCancelled,
    rotationForWeapons,
    teamOpt,
  }: SessionRequest,
  {
    best,
    betterAround,
    breathe,
    memberOf,
    needsIn,
    poolIn,
    ranked,
    search,
    teammatesEr,
  }: SessionSearch,
  /** The team with a member's pick, its teammates settled */
  withPick: (
    s: TeamState,
    ck: CharacterKey,
    pick: TeamOptPick,
    cancelled: () => boolean,
    effort: TeamOptSearchEffort
  ) => Promise<TeamState | undefined>
) {
  type CompareChoice = GearChange & {
    setDonor?: CharacterKey
    value: number
  }
  const weaponSpec = (id: string) => {
    const w = database.weapons.get(id)
    return w ? `${w.key}:${w.level}:${w.ascension}:${w.refinement}` : id
  }
  /** The set bonuses of a build */
  const bonusesOf = (build: TeamOptPick['artifactIds']) => {
    const worn = new Map<ArtifactSetKey, number>()
    for (const id of Object.values(build ?? {})) {
      const setKey = database.arts.get(id ?? '')?.setKey
      if (setKey) worn.set(setKey, (worn.get(setKey) ?? 0) + 1)
    }
    return [...worn]
      .filter(([, count]) => count >= 2)
      .map(([set, count]) => ({ set, pieces: count >= 4 ? 4 : 2 }))
      .sort((a, b) => (a.set < b.set ? -1 : 1))
  }
  /** The member's gear as a list shows it: weapon and set bonuses */
  const wornBy = (
    ck: CharacterKey,
    { builds, weapons }: Gear = {
      builds: found.builds,
      weapons: found.weaponIds,
    }
  ) =>
    [
      weaponSpec(weapons[ck] ?? ''),
      ...bonusesOf(builds[ck]).map(({ set, pieces }) => `${set}${pieces}`),
    ].join()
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
      const result = await search(s, member, weapon, choice, EFFORT)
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
  const dpsOf = ({ after, rotationTime }: TeamOptGearComparison) =>
    after.total / (rotationTime ?? played?.rotationTime ?? 1)
  /**
   * The team with each member's pieces searched again, with the set bonuses and the weapon it has:
   * a change of gear frees pieces and takes others, which may be worth another build on a teammate
   */
  const refined = async (
    gear: TeamOptGearComparison,
    changes: readonly GearChange[]
  ) => {
    let team = gear
    let settled = 0
    for (let i = 0; settled < order.length && i < 3 * order.length; i++) {
      await breathe()
      if (isCancelled()) break
      settled++
      const member = order[i % order.length]
      const state = copyState({ builds: team.builds, weaponIds: team.weapons })
      const better = await betterAround(state, member)
      if (!better) continue
      state.builds[member.characterKey] = bySlot(database, better.artifactIds)
      const next = scoreAssignment(state, changes)
      if (!next || dpsOf(next) <= dpsOf(team) * (1 + 1e-6)) continue
      team = next
      settled = 1
    }
    return team
  }
  /** The combinations ranked so far: the weapons' ranking goes on from that of the sets */
  const combosFound: GearCombo[] = []
  /** What rows of one member are worth once the others are searched again */
  const onesRefined = new Map<string, number>()
  const combosLooked = new Set<string>()
  /** What the rows sent are worth, by their gear */
  const gearListed = new Map<string, number>()
  const refinedOf = new WeakMap<TeamOptGearComparison, TeamOptGearComparison>()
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
          ...weapons.get(ck)!.slice(0, COMBINED),
          ...sets.get(ck)!.slice(0, COMBINED),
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
    /** Whether the change's weapon has Energy Recharge, and the one it replaces has not */
    const givesEnergy = ({ ck, weaponId }: GearChange) =>
      hasEnergy(weaponId) && !hasEnergy(current(ck))
    const hasEnergy = (weaponId: string) => {
      const key = database.weapons.get(weaponId)?.key
      return !!key && hasEnergyRecharge(key)
    }
    const rated = (gear: TeamOptGearComparison | undefined) =>
      gear && { gear, worth: dpsOf(gear) / bestDps }
    const play = async (changes: readonly GearChange[]) => {
      let state: TeamState | undefined = found
      for (const { ck, weaponId, set, setPair } of changes) {
        await breathe()
        if (isCancelled()) return undefined
        state = await withPick(
          state,
          ck,
          { weaponId, set, setPair },
          isCancelled,
          EFFORT
        )
        if (!state) return undefined
      }
      return rated(scoreAssignment(state, changes))
    }
    const gearOf = (gear: Gear) => keys.map((ck) => wornBy(ck, gear)).join('|')
    /** The rows there are, those of one member's changes among them, by their gear */
    const listedAlready = new Map(gearListed)
    for (const [ck, changes] of changesOf)
      for (const { change, worth } of changes)
        if (change.artifactIds)
          listedAlready.set(
            gearOf({
              builds: { ...found.builds, [ck]: change.artifactIds },
              weapons: { ...found.weaponIds, [ck]: change.weaponId },
            }),
            worth
          )
    const ones = [...changesOf.values()].flat()
    /** What a team is worth that is among the best, by what is known so far */
    const nearTop = () =>
      ([
        ...ones.map(({ worth }) => worth),
        ...results.map(({ gear }) => dpsOf(gear) / bestDps),
      ].sort((a, b) => b - a)[COMBOS.wanted - 1] ?? 0) - NEAR
    for (const one of ones.filter(({ worth }) => worth >= nearTop())) {
      const key = changesKey([one.change])
      const known = onesRefined.get(key)
      if (known === undefined) {
        const team = await play([one.change])
        if (isCancelled()) return []
        const gear = team && (await refined(team.gear, [one.change]))
        const worth = gear ? dpsOf(gear) / bestDps : 0
        onesRefined.set(key, worth)
        if (gear && worth > one.worth + WORTHWHILE)
          results.push({ choices: [one.change], gear, direct: false })
      }
      one.worth = Math.max(one.worth, onesRefined.get(key)!)
    }
    const combos = await findCombos({
      members: keys,
      swaps: ordered.flatMap(({ choices, direct }) =>
        direct && choices.length === 2 && choices.every(({ set }) => !set)
          ? [choices]
          : []
      ),
      changesOf: (ck) => changesOf.get(ck)!,
      bothOf: ({ ck, weaponId, artifactIds }, { set, setPair, ...sets }) => {
        if (sets.weaponId !== current(ck)) return undefined
        const worn = bonusesOf(artifactIds)
        const wears = set
          ? worn.some((bonus) => bonus.set === set && bonus.pieces === 4)
          : setPair!.every((key) => worn.some((bonus) => bonus.set === key))
        return wears ? undefined : { ck, weaponId, set, setPair }
      },
      freedFor: (ck, given) =>
        [
          given.weaponId !== current(given.ck)
            ? takesWeapon(ck, given.ck)
            : undefined,
          given.set || given.setPair ? takesSet(ck, given.ck) : undefined,
        ].filter(notEmpty),
      makesUpFor: (a, b) => {
        const raised = (by: GearChange, ck: CharacterKey) =>
          (needsWith(by)[ck] ?? 0) - (needs[ck] ?? 0)
        return (
          keys.some((ck) => raised(a, ck) * raised(b, ck) < 0) ||
          (raised(a, b.ck) > 0 && givesEnergy(b)) ||
          (raised(b, a.ck) > 0 && givesEnergy(a))
        )
      },
      isOpen: hasOwnWeapons,
      keyOf: changesKey,
      tryOn: async (changes) => {
        await breathe()
        return isCancelled()
          ? undefined
          : rated(scoreAssignment(seedAssignment(changes), changes))
      },
      play,
      looked: combosLooked,
      earlier: combosFound,
      known: ones.map(({ worth }) => worth),
      limits: teamOpt.optimizeWeapons && !withWeapons ? FIRST_COMBOS : COMBOS,
    })
    if (isCancelled()) return []
    combosFound.push(...combos)
    for (const { changes, gear } of combosFound)
      results.push({ choices: changes, gear, direct: false })
    const near = nearTop()
    for (const result of results) {
      if (
        result.choices.length < 2 &&
        onesRefined.has(changesKey(result.choices))
      )
        continue
      if (dpsOf(result.gear) / bestDps < near) continue
      const known = refinedOf.get(result.gear)
      const gear = known ?? (await refined(result.gear, result.choices))
      if (isCancelled()) return []
      refinedOf.set(result.gear, gear)
      result.gear = gear
    }
    const listed = new Map<string, (typeof results)[number]>()
    for (const result of results.sort((a, b) => byDamage(a.gear, b.gear))) {
      const key = gearOf(result.gear)
      const worth = dpsOf(result.gear) / bestDps
      if (worth <= (listedAlready.get(key) ?? -1) + WORTHWHILE) continue
      const known = listed.get(key)
      if (!known) listed.set(key, result)
      else known.direct ||= result.direct
    }
    let left = LISTED
    return [...listed].flatMap(([key, { gear, direct }]) => {
      if (!direct && left-- <= 0) return []
      gearListed.set(key, dpsOf(gear) / bestDps)
      return [gear]
    })
  }
  return rankGearComparisons
}
