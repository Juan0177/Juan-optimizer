import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { createEasings } from './easings'
import { createLookSearch } from './lookSearch'
import { createNearTeams, createReplayOrder, NEAR } from './nearTeams'
import { yieldBetweenSteps } from './pageTurns'
import { createPieceRanks } from './pieceRanks'
import { openIn } from './playLeans'
import type { OnTurn } from './runProgress'
import type { OptimizeTeamRequest } from './solve'
import type { TeamOptEvaluation, TeamOptTurn } from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import { createCombos } from './teamCombos'
import { settleOffers } from './teamDeals'
import { createLooks } from './teamLooks'
import { meetNeeds } from './teamNeeds'
import type { Option, Options } from './teamOffers'
import {
  bestOptions,
  choicesFrom,
  createTeamOffers,
  likeliestChoices,
} from './teamOffers'
import type { TeamSetup } from './teamSetup'
import type { Stand } from './teamStand'
import { createStands, MISS_PRICE } from './teamStand'
import type { TeamState } from './teamState'
import { bySlotOf, copyState } from './teamState'
import { createTeamWeapons } from './teamWeapons'
import type { TogetherStep } from './togetherProgress'
import { createTogetherProgress } from './togetherProgress'
import { createWearers } from './wearers'
import type { FoundTeam } from './wholeTeam'
import { createWholeTeam } from './wholeTeam'

/** Plays a team is looked for in, each with the builds found in the one before, as long as it gets better */
const PLAYS = 5
/** Times every weapon and set is looked at, each time beside a better team */
const LOOKS = 16
/** ... and times the likeliest of them are looked at again, as the team they lead to changes */
const ROUNDS = 6
/** Combinations tried before no better team is taken to be left */
const COMBOS = 12
/** How much less than the team there is they may promise, and lead to, to be gone on with */
const WITHIN = 0.02
/** ... and the rounds then, and the choices of each member (its change fixed) */
const COMBO_ROUNDS = 2
const COMBO_CHOICES = 4
/** Weapons a team that misses a requirement is dealt the pieces again with */
const MEETING = 6
/** Teams replayed with their own builds each time, when those change the play */
const REPLAYED = 8
/** What a play of a setup, and a round of going on, is taken for of what is left of its step */
const PLAY_PART = 1 / 8
const ROUND_PART = 0.3
/** How often a step says how far it is (ms) */
const TOLD_MS = 50

/** How good a team is to go on from: its log damage, less what it misses of its requirements */
const meritOf = ({ miss, value }: FoundTeam) =>
  Math.log(value) - MISS_PRICE * miss
const isBetter = (a: FoundTeam, b: FoundTeam) =>
  a.miss < b.miss - 1e-12 ||
  (a.miss <= b.miss + 1e-12 && a.value > b.value * (1 + 1e-9))
const nameOf = ({ arms, team }: FoundTeam) =>
  `${arms.kinds.join()}#${team.join('|')}`

/** A team with its own play's damage, and the requirements it misses there */
interface Replayed {
  state: TeamState
  total: number
  unmet: number
}
const isBetterReplayed = (a: Replayed, b: Replayed | undefined) =>
  !b || a.unmet < b.unmet || (a.unmet === b.unmet && a.total > b.total)
const unmetIn = ({ unmet }: TeamOptEvaluation) =>
  Object.values(unmet).flat().length

/**
 * Finds the team's weapons, sets and pieces together, as an auction would: what each member's best
 * weapon and build adds to the team is found on its own, beside the others as they are, and what two
 * of them want goes to whichever the team gains most with. Then combinations of several members'
 * changes are tried, the likeliest first, until none leads to a better team.
 */
export function createTeamAuction(
  setup: TeamSetup,
  {
    database,
    isCancelled,
    onBest,
    onStep,
    teamOpt,
  }: Pick<OptimizeTeamRequest, 'database' | 'teamOpt'> & {
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    /** Given each better team as it is found, and as it is played with its own builds */
    onBest?: (s: TeamState) => void
    onStep?: OnTurn
  }
) {
  const { order, playKeyIn, samplesIn, settledIn, useContext, weaponsIn } =
    setup
  /** Times the team was looked at */
  let looked = 0
  const progress = createTogetherProgress(order.length)
  let turn: Partial<TeamOptTurn> & { m: number } = { m: 0 }
  let toldAt = 0
  const tell = () => {
    toldAt = performance.now()
    const { m, ...rest } = turn
    return onStep?.({
      round: Math.max(1, looked),
      maxRounds: LOOKS,
      step: m + 1,
      steps: order.length,
      characterKey: order[m].characterKey,
      together: progress.now(),
      ...rest,
    })
  }
  /** `part` of what was left of the step is through */
  const tellPart = (part: number, more?: Partial<TeamOptTurn>) => {
    progress.go(part)
    turn = { ...turn, ...more }
    if (performance.now() - toldAt >= TOLD_MS) void tell()
  }
  /** A new step: `m`'s turn (none: whose it was); `nth`: its place among the first ones */
  const pause = async (step: TogetherStep, m = turn.m, nth?: number) => {
    if (isCancelled()) throw new TeamOptCancelled()
    progress.next(step, nth)
    const isExchange =
      step === 'combination' || (step !== 'options' && turn.exchange)
    turn = { m, ...(isExchange && { exchange: true }) }
    // (the caller may let the page show the step before the work starts)
    await tell()
    if (isCancelled()) throw new TeamOptCancelled()
    await yieldBetweenSteps()
  }
  /** The teams played with their own builds so far, and the best of them */
  const replays: Replayed[] = []
  let bestReplayed: Replayed | undefined
  const replay = (state: TeamState): Replayed | undefined => {
    const own = settledIn(state)
    if (!own) return undefined
    const replayed = { state, total: own.total, unmet: unmetIn(own) }
    replays.push(replayed)
    if (isBetterReplayed(replayed, bestReplayed)) {
      bestReplayed = replayed
      onBest?.(state)
    }
    return replayed
  }
  const playOf = (s: TeamState, builds = s.builds) =>
    playKeyIn(weaponsIn(s), { builds, weaponIds: s.weaponIds })

  /** Looks for better teams from `s`, the rotation played as with it, and replays the likeliest */
  const lookFrom = async (s: TeamState) => {
    const isFirst = !looked
    // (the first setup may find that the team has no such formula: told once it is under way)
    if (isFirst) progress.next('setup', 0)
    else await pause('setup')
    const weapons = createTeamWeapons(setup, s, { database, teamOpt })
    const whole = createWholeTeam(setup, s, weapons, () => tellPart(PLAY_PART))
    if (!whole) return
    const {
      amountsOf,
      armsAtStart,
      armsNow,
      armsOf,
      climb,
      isArmed,
      isDressed,
      leans,
      own,
      pieces,
      scoreOf,
    } = whole
    const shortOf = (team: Pick<FoundTeam, 'team' | 'arms'>) =>
      whole.needsBy(team).short.reduce((sum, x) => sum + x, 0)
    const wearers = createWearers(whole)
    const ranks = createPieceRanks(wearers)
    const looks = createLooks(ranks, () => whole.columns.size)
    const search = createLookSearch(ranks, looks)
    const easings = createEasings(wearers, ranks, looks, search)
    const { createStand } = createStands(whole, wearers, looks, search, easings)
    const offers = createTeamOffers(
      whole,
      weapons,
      wearers,
      ranks,
      looks,
      search
    )
    const { bidderOf, optionAt, optionsOf } = offers
    const samples = samplesIn(weaponsIn(s))
    const near = openIn(NEAR, samples)
    const nearTeams = createNearTeams(
      whole,
      weapons,
      wearers,
      ranks,
      looks,
      near
    )
    const copiesOf = (kind: number) =>
      teamOpt.shareWeapons
        ? Number.POSITIVE_INFINITY
        : weapons.copies[kind].length

    /** A team with a copy of its own of each weapon (none: there are too few) */
    const stateOf = ({ arms, team }: FoundTeam) => {
      const held = weapons.handOut(arms.kinds)
      if (!held) return undefined
      const state = copyState(s)
      for (const [m, { characterKey }] of own.entries()) {
        state.builds[characterKey] = bySlotOf(
          (slot) => pieces[team[m][slot]].id
        )
        state.weaponIds[characterKey] = held[m].id
      }
      return state
    }
    const isWorn = ({ team }: FoundTeam) =>
      team.every((_, m) => isDressed(team, m))
    const start = scoreOf(whole.from, armsNow)
    const isTicked = armsNow === armsAtStart
    let best = isTicked ? start : scoreOf(whole.from, armsAtStart)
    /** Every team found with a full build for each member within its set rules */
    const teams = new Map<string, FoundTeam>()
    const keep = (found: FoundTeam) => {
      if (!isWorn(found)) return
      teams.set(nameOf(found), found)
      if (isBetter(found, best) || !isWorn(best)) best = found
    }
    if (isTicked) keep(start)
    if (!replays.length && teams.size) replay(s)

    /**
     * The best team of the members' offers beside `stand`, each made of some weapons and sets;
     * `isFree`: whether a member may keep what it has
     */
    const settle = (
      stand: Stand,
      options: readonly (readonly Option[])[],
      isFree: (m: number) => boolean = () => true
    ) => {
      // (weapons that are not ticked go to who has no other: some deals without them, some with)
      const ticked = options.map((list, m) =>
        list.filter(({ kind }) => weapons.isTicked(m, kind))
      )
      const isAll = ticked.every((list, m) => list.length === options[m].length)
      let found: FoundTeam | undefined
      for (const lists of isAll ? [options] : [ticked, options]) {
        const bidders = lists.map((list, m) =>
          bidderOf(stand, m, list, isFree(m))
        )
        for (const { kinds, team } of settleOffers(bidders, copiesOf)) {
          const arms = weapons.isAllowed(kinds) && armsOf(kinds)
          if (!arms) continue
          const dealt = scoreOf(team, arms)
          for (const next of [dealt, climb(dealt)]) {
            keep(next)
            if (!found || meritOf(next) > meritOf(found)) found = next
          }
        }
      }
      return found
    }
    const seen = new Set<string>()
    /** Goes on from a team, its members' likeliest choices looked at again beside it each round */
    const goOn = async (
      from: FoundTeam,
      options: readonly Options[],
      rounds: number
    ) => {
      let now = from
      for (let round = 0; round < rounds; round++) {
        const name = nameOf(now)
        if (seen.has(name)) return
        seen.add(name)
        if (isCancelled()) throw new TeamOptCancelled()
        tellPart(ROUND_PART, { weapon: undefined })
        await yieldBetweenSteps()
        const stand = createStand(now)
        const next = settle(
          stand,
          options.map((all, m) =>
            choicesFrom(all, {
              kind: stand.arms.kinds[m],
              plan: stand.homes[m].plan,
            }).flatMap((choice) => optionAt(stand, m, choice) ?? [])
          )
        )
        if (!next) return
        now = next
      }
    }
    /** Tries what several members could change together: whether it led to a better team */
    const combine = async (stand: Stand, options: readonly Options[]) => {
      const from = best
      const combos = createCombos(stand, options, easings, offers, {
        copiesOf,
        leftFor: weapons.leftFor,
      })
      for (let tries = 0; tries < COMBOS; tries++) {
        const combo = combos.next()
        if (!combo || combo.expected < stand.damage * (1 - WITHIN)) break
        await pause('combination', combo.changes[0].m)
        const changed = own.map((_, m) => {
          const mine = combo.changes.filter((change) => change.m === m)
          return {
            kind: mine.find(({ plan }) => !plan)?.kind,
            plan: mine.find(({ plan }) => plan)?.plan,
          }
        })
        const arms = armsOf(
          stand.arms.kinds.map((kind, m) => changed[m].kind ?? kind)
        )
        if (!arms) continue
        const there = createStand({
          team: stand.team,
          arms,
          plans: changed.map(({ plan }) => plan),
        })
        const next = settle(
          there,
          options.map((all, m) =>
            likeliestChoices(all, changed[m])
              .slice(0, COMBO_CHOICES)
              .flatMap((choice) => optionAt(there, m, choice) ?? [])
          ),
          (m) => !changed[m].plan && changed[m].kind === undefined
        )
        combo.gave(next)
        if (!next || meritOf(next) < meritOf(best) - WITHIN) continue
        await goOn(next, options, COMBO_ROUNDS)
        if (best !== from) return true
      }
      return false
    }

    /**
     * Gives a team no change helped to meet its requirements the pieces that do, with the weapons
     * found so far that leave the least to them: whether some do
     */
    const meetAll = () => {
      if (!(best.miss > 0 && isWorn(best))) return false
      const from = best
      const arms = new Set([
        from.arms,
        armsNow,
        armsAtStart,
        ...[...teams.values()].map((found) => found.arms),
      ])
      const leastFirst = [...arms]
        .map((arms) => ({ arms, short: shortOf({ team: from.team, arms }) }))
        .sort((a, b) => a.short - b.short)
      for (const { arms } of leastFirst.slice(0, MEETING)) {
        const met = meetNeeds(whole, { team: from.team, arms })
        if (!met) continue
        keep(met)
        keep(climb(met))
      }
      return best.miss < 1e-12
    }

    /** The last look at the team, with what each member could do beside it */
    let last: { stand: Stand; options: readonly Options[] } | undefined
    for (let look = 0; look < LOOKS; look++) {
      looked++
      const from = best
      const stand = createStand(from)
      const options: Options[] = []
      for (const m of own.keys()) {
        await pause('options', m, isFirst && !look ? m : undefined)
        options.push(
          optionsOf(stand, m, (weapon, weapons) =>
            tellPart(weapon > 1 ? 1 / (weapons - weapon + 2) : 0, {
              weapon,
              weapons,
            })
          )
        )
      }
      last = { stand, options }
      let next: FoundTeam | undefined
      // (all at once can end below what is there: then the weapons stay, then the sets too)
      for (const keeps of [undefined, 'weapon', 'all'] as const) {
        const settled = settle(
          stand,
          options.map((all) => bestOptions(all, keeps))
        )
        if (best === from) continue
        next = settled
        break
      }
      if (next) await goOn(next, options, ROUNDS)
      else if (!(await combine(stand, options)) && !meetAll()) break
      if (onBest && isWorn(best)) {
        const state = stateOf(best)
        if (state) onBest(state)
      }
    }

    const [top = best] = [...teams.values()].sort(
      (x, y) => x.miss - y.miss || y.value - x.value
    )
    /** A replayed team as this play tells it (none: it would have to be played with its weapons first) */
    const toldAs = ({ state }: Replayed) => {
      const kinds = own.map(({ characterKey }) =>
        weapons.kindOf(database.weapons.get(state.weaponIds[characterKey]!)!)
      )
      return isArmed(kinds)
        ? scoreOf(
            own.map(({ characterKey }) =>
              allArtifactSlotKeys.map(
                (slotKey) => placeOf.get(state.builds[characterKey]![slotKey]!)!
              )
            ),
            armsOf(kinds)!
          )
        : undefined
    }
    const placeOf = new Map(pieces.map(({ id }, i) => [id, i]))
    const placeIn = (team: FoundTeam) => ({
      amounts: amountsOf(team),
      kinds: team.arms.kinds,
    })
    const hopes = createReplayOrder(leans, samples)
    if (isWorn(start)) hopes.learn({ amounts: amountsOf(start) }, 0)
    const known = new Set<string>()
    for (const replayed of replays) {
      const team = toldAs(replayed)
      if (!team) continue
      known.add(nameOf(team))
      hopes.learn(placeIn(team), Math.log(replayed.total / team.value))
    }
    for (const team of last ? nearTeams(last.stand, last.options) : [])
      if (!teams.has(nameOf(team))) keep(team)
    const left = [...teams.values()]
      .filter(
        (team) =>
          team.miss <= top.miss + 1e-12 &&
          team.value >= top.value * (1 - near) &&
          !known.has(nameOf(team))
      )
      .map((team) => ({ team, place: placeIn(team) }))
    for (let i = 0; i < REPLAYED && left.length; i++) {
      const told = left.map(({ place, team }) =>
        hopes.hopeOf(place, team.value)
      )
      const most = Math.max(...told)
      if (
        bestReplayed &&
        !bestReplayed.unmet &&
        most <= Math.log(bestReplayed.total)
      )
        break
      const [{ place, team }] = left.splice(told.indexOf(most), 1)
      await pause('replay')
      const state = stateOf(team)
      const replayed = state && replay(state)
      if (replayed) hopes.learn(place, Math.log(replayed.total / team.value))
    }
  }

  /** The best team found from `s` (none: the team has no formula, or no full builds) */
  return async (s: TeamState): Promise<TeamState | undefined> => {
    if (!order.length) return undefined
    let from = s
    for (let play = 0; play < PLAYS; play++) {
      const was = bestReplayed
      useContext(from)
      await lookFrom(from)
      if (!bestReplayed || bestReplayed === was) break
      if (playOf(bestReplayed.state) === playOf(from)) break
      from = bestReplayed.state
    }
    return bestReplayed?.state
  }
}
