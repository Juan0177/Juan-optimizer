import {
  FIGHT_LIMIT,
  hpRun,
  phaseParts,
  phaseRes,
  radianceOf,
} from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss, StygianPhaseKey } from '../stygianBosses'

/** Battle-Hardened Domovoy Sculptor: Gale Hewing's stage (its boss id) */
export const SCULPTOR_BOSS = 1012061

/**
 * The Domovoy Sculptor's Fearless/Dire values (the game files' Karzelek_Tsereteli abilities, their
 * LeyLineChallenge pose; stygian.moe and the wiki for its cadence)
 */
export const SCULPTOR = {
  /** Its first sculpting ~8 s in, then every 16 s */
  first: 8,
  cadence: 16,
  /** Radiance on it in its cast's loop turns the sculptures into statues: ~1–5 s in (estimate) */
  lead: 1,
  window: 4,
  /** Each statue explodes 0.1 s later: 499,999 DMG to it (RES not counted), 2 a cast */
  delay: 0.1,
  explosion: 499999,
  statues: 2,
  /** …and 2 stacks of RES down (3 at most), all lasting 30 s from the last */
  perCast: 2,
  maxStacks: 3,
  last: 30,
} as const

/**
 * Battle-Hardened Domovoy Sculptor: Gale Hewing (`SCULPTOR`): 90% RES at the start. Each sculpting
 * with Radiance: Stellar Glimmer on it in its window becomes 2 statues that explode on it (499,999
 * each) and take its RES down 2 stacks (50%, Anemo 40%; at 3, 30%, Anemo 15%), for 30 s from the
 * last; without, Big-Mouthed Jack Frosts, and nothing off it.
 */
export function sculptor(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const S = SCULPTOR
  const notes: FightNote[] = ['windowEstimated']
  const radiance = radianceOf(team, notes)
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const stateOf = (stacks: number): StygianPhaseKey =>
    stacks >= 3 ? 'stacks3' : stacks >= 1 ? 'stacks2' : 'initial'
  let stacks = 0
  let expires = Number.POSITIVE_INFINITY
  // at its stacks' RES until `until`, the stacks running out on the way
  const advance = (until: number) => {
    while (expires < until - 1e-9) {
      if (
        run.to(
          stateOf(stacks),
          phaseRes(boss, stateOf(stacks))!,
          expires,
          stacks
        )
      )
        return true
      stacks = 0
      expires = Number.POSITIVE_INFINITY
    }
    return run.to(
      stateOf(stacks),
      phaseRes(boss, stateOf(stacks))!,
      until,
      stacks
    )
  }
  let casts = 0
  let interrupted = 0
  let blasts = 0
  for (
    let cast = S.first;
    run.left > 0 && cast < FIGHT_LIMIT;
    cast += S.cadence
  ) {
    casts++
    const from = cast + S.lead
    const at = radiance.firstIn(from, from + S.window)
    if (at === undefined) {
      if (advance(cast + S.cadence)) break
      continue
    }
    if (advance(at + S.delay)) break
    interrupted++
    blasts += run.take('statue', S.statues * S.explosion)
    if (run.left <= 0) break
    stacks = Math.min(S.maxStacks, stacks + S.perCast)
    expires = run.t + S.last
    if (advance(cast + S.cadence)) break
  }
  return {
    seconds: run.seconds(),
    parts: [
      { key: 'sculptures', count: casts, interrupted, hp: blasts / hp },
      ...phaseParts(run.segments, ['initial', 'stacks2', 'stacks3']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'stacks', max: S.maxStacks },
    },
    notes,
    modelled: true,
  }
}
