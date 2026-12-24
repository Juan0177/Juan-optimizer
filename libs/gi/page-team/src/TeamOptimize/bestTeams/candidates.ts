// juanlab: find the best teams, the candidate teams and their first screening
import { kqmConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import { templateProblems } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { generatePoolCombinations } from '../kqmVersionCombos'
import { teamSources } from './memberSource'
import type {
  ChosenRotation,
  Constellations,
  MainRotation,
  RotationArgs,
  RotationCheck,
} from './rotationFor'
import {
  adaptedRotation,
  constellationsAbove,
  openRotation,
  readyRotation,
  rotationsOfMain,
} from './rotationFor'

export interface Candidate {
  /** The main first */
  members: CharacterKey[]
  rotation: ChosenRotation
  /** For the first screening only, never shown */
  score: number
}

/**
 * The teams are tried in score order until the places are filled, so the counts say what was
 * tried: possible = candidates + noRotation + conflicts + notTried
 */
export interface CandidateTeams {
  /** Best score first */
  candidates: Candidate[]
  /** Every trio with the locked ones and one Traveler at most */
  possible: number
  /** Candidates with a rotation made for that team (not adapted) */
  ready: number
  /** Teams tried without a rotation that plays; all of them when the main has nothing to adapt */
  noRotation: number
  /** Teams tried whose real builds share a piece or a weapon */
  conflicts: number
  /** Teams left out by their score, not tried (or not to the end) */
  notTried: number
}

const COMPANIONS = 3
/** A rotation written above the members' constellations counts for less */
const ABOVE = 0.8
/** Rotations played per place at most (a team started is finished) */
const CHECKS_PER_PLACE = 6

/** The constellation a member plays at: its own, KQM's when not owned */
const constellationOf = (database: ArtCharDatabase, key: CharacterKey) =>
  database.chars.get(key)?.constellation ?? kqmConstellation(key)

/** Gives each team's score from the rotations of the main, without playing any */
function scorer(
  main: CharacterKey,
  rotations: readonly MainRotation[],
  constellationOf: (key: CharacterKey) => number,
  open: readonly CharacterKey[] | undefined
) {
  // companions, as a key whatever their order
  const ids = new Map<CharacterKey, number>()
  const id = (k: CharacterKey) => {
    const known = ids.get(k)
    if (known !== undefined) return known
    ids.set(k, ids.size + 1)
    return ids.size
  }
  const BASE = 1024
  const keyOf = (keys: readonly CharacterKey[]) =>
    keys
      .map(id)
      .sort((a, b) => a - b)
      .reduce((key, n) => key * BASE + n, 0)
  const subsets = (keys: readonly CharacterKey[]) =>
    keys.map((_, i) => keys.filter((_, j) => j !== i))

  /** The first library entry to use of those sharing some companions: the least above, then DPS */
  const best = new Map<number, { above: number; dps: number }>()
  const offer = (companions: readonly CharacterKey[], r: MainRotation) => {
    if (r.dps === undefined) return
    const members = [main, ...companions]
    const above = constellationsAbove(
      r.constellations,
      members,
      Object.fromEntries(members.map((k) => [k, constellationOf(k)]))
    )
    const key = keyOf(companions)
    const old = best.get(key)
    if (!old || above < old.above || (above === old.above && r.dps > old.dps))
      best.set(key, { above, dps: r.dps })
  }
  const exact = new Set<number>()
  const teamsWith = new Map<CharacterKey, number>()
  for (const r of rotations) {
    const companions = r.members.filter((k) => k !== main)
    if (companions.length !== COMPANIONS) continue
    const key = keyOf(companions)
    if (!exact.has(key) && r.kind !== 'written')
      for (const k of companions) teamsWith.set(k, (teamsWith.get(k) ?? 0) + 1)
    if (r.kind !== 'written') exact.add(key)
    offer(companions, r)
    for (const pair of subsets(companions)) offer(pair, r)
    for (const k of companions) offer([k], r)
  }
  // (used as it is whoever the main is)
  if (open?.includes(main) && open.length === COMPANIONS + 1)
    exact.add(keyOf(open.filter((k) => k !== main)))
  const topDps = rotations.reduce((top, r) => Math.max(top, r.dps ?? 0), 1)

  /** The DPS of the library's team, or of the nearest one for the companions they share, over the main's best */
  const dpsShare = (companions: readonly CharacterKey[]) => {
    const share = (keys: readonly CharacterKey[]) => {
      const found = best.get(keyOf(keys))
      return found
        ? ((found.above ? ABOVE : 1) * found.dps * keys.length) /
            COMPANIONS /
            topDps
        : 0
    }
    return (
      share(companions) ||
      Math.max(...subsets(companions).map(share)) ||
      Math.max(...companions.map((k) => share([k])))
    )
  }
  const mainEle = getCharEle(main)
  return (companions: readonly CharacterKey[]) => {
    const ready = exact.has(keyOf(companions))
    const recurring = companions.filter(
      (k) => (teamsWith.get(k) ?? 0) > 1
    ).length
    const elements = new Set([mainEle, ...companions.map((k) => getCharEle(k))])
    const adapted =
      400 * Math.min(1, dpsShare(companions)) +
      100 * recurring +
      (elements.size <= COMPANIONS ? 50 : 0)
    return { ready, adapted, score: adapted + (ready ? 1000 : 0) }
  }
}

/** The most promising teams of the main with three from `pool`, each with a rotation that plays */
export function candidateTeams({
  pool,
  locked,
  limit,
  check = templateProblems,
  ...args
}: Omit<RotationArgs, 'members' | 'constellations'> & {
  pool: readonly CharacterKey[]
  locked: readonly CharacterKey[]
  limit: number
}): CandidateTeams {
  const { database, openTeamId, main } = args
  const out: CandidateTeams = {
    candidates: [],
    possible: 0,
    ready: 0,
    noRotation: 0,
    conflicts: 0,
    notTried: 0,
  }
  // (the main's own place: another element of a Traveler main cannot join)
  const joins = (k: CharacterKey) =>
    charKeyToLocCharKey(k) !== charKeyToLocCharKey(main)
  const kept = [...new Set(locked)].filter((k) => k !== main)
  if (!kept.every(joins)) return out
  const trios = generatePoolCombinations(
    [...new Set([...kept, ...pool])].filter(joins),
    kept,
    COMPANIONS,
    []
  )
  out.possible = trios.length
  const rotations = rotationsOfMain(args)
  const known = new Map<CharacterKey, number>()
  const consOf = (k: CharacterKey) => {
    const c = known.get(k) ?? constellationOf(database, k)
    known.set(k, c)
    return c
  }
  const scoreOf = scorer(
    main,
    rotations,
    consOf,
    openRotation(database, openTeamId)?.members
  )
  const teams = trios.map((companions) => ({
    companions,
    ...scoreOf(companions),
  }))
  type Team = (typeof teams)[number]

  let checks = 0
  const counted: RotationCheck = (t) => {
    checks++
    return check(t)
  }
  const argsOf = (team: Team): RotationArgs => {
    const members = [main, ...team.companions]
    const constellations: Constellations = Object.fromEntries(
      members.map((k) => [k, consOf(k)])
    )
    return { ...args, members, constellations, check: counted }
  }
  const full = () =>
    out.candidates.length >= limit || checks >= limit * CHECKS_PER_PLACE
  const conflicting = (team: Team) =>
    !teamSources(database, [main, ...team.companions], openTeamId)
  const add = (team: Team, rotation: ChosenRotation, score: number) =>
    out.candidates.push({
      members: [main, ...team.companions],
      rotation,
      score,
    })
  let tried = 0
  const tryReady = (team: Team): 'done' | 'adapt' => {
    tried++
    if (conflicting(team)) {
      out.conflicts++
      return 'done'
    }
    const rotation = readyRotation(argsOf(team), rotations)
    if (!rotation) return 'adapt'
    out.ready++
    add(team, rotation, team.score)
    return 'done'
  }
  const tryAdapted = (team: Team) => {
    const rotation = adaptedRotation(argsOf(team), rotations)
    if (rotation) add(team, rotation, team.adapted)
    else out.noRotation++
  }

  const byScore = (list: Team[]) => list.sort((a, b) => b.score - a.score)
  const ready = byScore(teams.filter((t) => t.ready))
  const others = byScore(teams.filter((t) => !t.ready))
  if (!rotations.length) {
    // (nothing to adapt either: known without trying)
    out.noRotation = others.length
    others.length = 0
  }
  // places kept for adapted teams (at most half, for a very small limit)
  const places = Math.min(Math.max(4, Math.ceil(limit / 5)), limit >> 1)
  // 1. the ready ones; one whose rotation does not play waits among the others
  const failed = new Set<Team>()
  let next = 0
  while (next < ready.length && !full() && out.ready < limit - places) {
    const team = ready[next++]!
    if (tryReady(team) === 'adapt') {
      team.score = team.adapted
      failed.add(team)
    }
  }
  // 2. the adapted ones, in the places left
  for (const team of byScore([...failed, ...others])) {
    if (full()) {
      // (a failed one has not been given an adapted rotation: not tried to the end)
      if (failed.has(team)) tried--
      continue
    }
    if (!failed.has(team)) {
      tried++
      if (conflicting(team)) {
        out.conflicts++
        continue
      }
    }
    tryAdapted(team)
  }
  // 3. places the adapted ones did not take: the rest of the ready ones
  while (next < ready.length && !full()) {
    const team = ready[next++]!
    if (tryReady(team) === 'adapt') tryAdapted(team)
  }
  out.notTried = ready.length + others.length - tried
  out.candidates.sort((a, b) => b.score - a.score)
  return out
}
