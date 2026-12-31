// juanlab: find the best teams, the candidate teams and their first screening
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { yieldToPage } from '@genshin-optimizer/gi/rotation-search'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { generatePoolCombinations } from '@genshin-optimizer/gi/team-play'
import type { ChosenConstellations, SourceMode } from './memberSource'
import { memberConstellation, teamSources } from './memberSource'
import { playProblems } from './playCheck'
import type {
  Choice,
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
 * The teams are tried in score order until the places are filled (the open team with its written
 * rotation before them all, when it is a possible one), so the counts say what was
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
const CHECKS_PER_PLACE = 15
/** Work between two turns of the page, ms (then a rotation is played to its end) */
const TURN = 30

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
  const aboveOf = (r: MainRotation, members: readonly CharacterKey[]) =>
    constellationsAbove(
      r.constellations,
      members,
      Object.fromEntries(members.map((k) => [k, constellationOf(k)]))
    )
  const offer = (companions: readonly CharacterKey[], r: MainRotation) => {
    if (r.dps === undefined) return
    const above = aboveOf(r, [main, ...companions])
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
  // (the best the members can play; every entry above their constellations: the best of all)
  const topOf = (list: readonly MainRotation[]) =>
    list.reduce((top, r) => Math.max(top, r.dps ?? 0), 0)
  const topDps =
    topOf(rotations.filter((r) => !aboveOf(r, r.members))) ||
    topOf(rotations) ||
    1

  /** The DPS of the library's team, or of the nearest one for the companions they share, over the main's best */
  const dpsShare = (companions: readonly CharacterKey[]) => {
    const share = (keys: readonly CharacterKey[]) => {
      const found = best.get(keyOf(keys))
      return found
        ? (Math.min(1, ((found.above ? ABOVE : 1) * found.dps) / topDps) *
            keys.length) /
            COMPANIONS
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
      400 * dpsShare(companions) +
      (100 * recurring) / COMPANIONS +
      (elements.size <= COMPANIONS ? 50 : 0)
    return { ready, adapted, score: adapted + (ready ? 1000 : 0) }
  }
}

/** Every trio with the locked ones, in parts short enough to let the page run between them */
function* trioParts(
  pool: readonly CharacterKey[],
  locked: readonly CharacterKey[]
) {
  if (locked.length >= COMPANIONS) {
    yield generatePoolCombinations(pool, locked, COMPANIONS, [])
    return
  }
  const free = pool.filter((k) => !locked.includes(k))
  // (those with this one and no free one before it)
  for (const [i, k] of free.entries())
    yield generatePoolCombinations(
      [...locked, ...free.slice(i)],
      [...locked, k],
      COMPANIONS,
      []
    )
}

/** Teams taken best score first (then as added), sorted a score's worth at a time */
class Queue<T> {
  private readonly buckets = new Map<number, { score: number; team: T }[]>()

  add(team: T, score: number) {
    const bucket = this.buckets.get(Math.floor(score))
    if (bucket) bucket.push({ score, team })
    else this.buckets.set(Math.floor(score), [{ score, team }])
  }

  *take() {
    for (const at of [...this.buckets.keys()].sort((a, b) => b - a))
      for (const { team } of this.buckets
        .get(at)!
        .sort((a, b) => b.score - a.score))
        yield team
  }
}

/**
 * The most promising teams of the main with three from `pool`, each with a rotation that plays. Lets
 * the page run after 30 ms of work, but never inside a rotation being played: most take 25-50 ms,
 * the longest measured 330 ms (Mavuika's). Rejects with the signal's reason once aborted. The
 * database must not change meanwhile.
 */
export async function candidateTeams({
  pool,
  locked,
  limit,
  suits = () => true,
  chosen = {},
  mode,
  check = playProblems,
  signal,
  ...args
}: Omit<RotationArgs, 'members' | 'constellations'> & {
  pool: readonly CharacterKey[]
  locked: readonly CharacterKey[]
  limit: number
  /** Only teams this is true of (the main first); the others are not counted at all */
  suits?: (members: readonly CharacterKey[]) => boolean
  /** Constellations of the members with a TC build, over their own */
  chosen?: ChosenConstellations
  /** What the teams are made of */
  mode?: SourceMode
  signal?: AbortSignal
}): Promise<CandidateTeams> {
  signal?.throwIfAborted()
  let turn = performance.now()
  const pause = async () => {
    if (performance.now() - turn < TURN) return
    await yieldToPage()
    signal?.throwIfAborted()
    turn = performance.now()
  }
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
  const rotations = rotationsOfMain(args)
  const known = new Map<CharacterKey, number>()
  const consOf = (k: CharacterKey) => {
    const c =
      known.get(k) ??
      chosen[k] ??
      memberConstellation(database, k, openTeamId, mode)
    known.set(k, c)
    return c
  }
  const open = openRotation(database, openTeamId)?.members
  const scoreOf = scorer(main, rotations, consOf, open)
  type Team = ReturnType<typeof scoreOf> & { companions: CharacterKey[] }
  const ready = new Queue<Team>()
  const others = new Queue<Team>()
  let openTeam: Team | undefined
  const companionPool = [...new Set([...kept, ...pool])].filter(joins)
  for (const trios of trioParts(companionPool, kept)) {
    for (const companions of trios) {
      if (!suits([main, ...companions])) continue
      const team = { companions, ...scoreOf(companions) }
      out.possible++
      if (
        open?.length === COMPANIONS + 1 &&
        [main, ...companions].every((k) => open.includes(k))
      )
        openTeam = team
      else if (team.ready) ready.add(team, team.score)
      // (nothing to adapt either: known without trying)
      else if (!rotations.length) out.noRotation++
      else others.add(team, team.score)
    }
    await pause()
  }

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
  const played = async (choice: Choice) => {
    for (;;) {
      const step = choice.next()
      await pause()
      if (step.done) return step.value
    }
  }
  const full = () =>
    out.candidates.length >= limit || checks >= limit * CHECKS_PER_PLACE
  const conflicting = (team: Team) => {
    const members = [main, ...team.companions]
    if (teamSources(database, members, openTeamId, undefined, mode))
      return false
    out.conflicts++
    return true
  }
  const add = (team: Team, rotation: ChosenRotation, score: number) =>
    out.candidates.push({
      members: [main, ...team.companions],
      rotation,
      score,
    })
  const tryReady = async (team: Team): Promise<'done' | 'adapt'> => {
    if (conflicting(team)) return 'done'
    const rotation = await played(readyRotation(argsOf(team), rotations))
    if (!rotation) return 'adapt'
    out.ready++
    add(team, rotation, team.score)
    return 'done'
  }
  const tryAdapted = async (team: Team) => {
    const rotation = await played(adaptedRotation(argsOf(team), rotations))
    if (rotation) add(team, rotation, team.adapted)
    else out.noRotation++
  }

  // places kept for adapted teams (at most half, for a very small limit)
  const places = Math.min(Math.max(4, Math.ceil(limit / 5)), limit >> 1)
  // 1. the ready ones; one whose rotation does not play waits among the others
  const failed = new Set<Team>()
  const readyFirst = ready.take()
  if (openTeam && !full()) await tryReady(openTeam)
  while (!full() && out.ready < limit - places) {
    const { value: team } = readyFirst.next()
    if (!team) break
    if ((await tryReady(team)) === 'done') continue
    failed.add(team)
    others.add(team, team.adapted)
  }
  // 2. the adapted ones, in the places left
  const othersFirst = others.take()
  while (!full()) {
    const { value: team } = othersFirst.next()
    if (!team) break
    if (failed.has(team) || !conflicting(team)) await tryAdapted(team)
  }
  // 3. places the adapted ones did not take: the rest of the ready ones
  while (!full()) {
    const { value: team } = readyFirst.next()
    if (!team) break
    if ((await tryReady(team)) === 'adapt') await tryAdapted(team)
  }
  out.notTried =
    out.possible - out.candidates.length - out.noRotation - out.conflicts
  out.candidates.sort((a, b) => b.score - a.score)
  return out
}
