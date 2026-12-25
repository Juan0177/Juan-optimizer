import { dpsAt, FIGHT_LIMIT, hpRun, phaseParts, phaseRes } from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss } from '../stygianBosses'

/** Battle-Hardened Glacial Wolf: Glacial Soul's stage (its boss id) */
export const WOLF_BOSS = 1009061

/**
 * The Glacial Wolf's Fearless/Dire values (the game files' MagBeast_Steppenwolf_Elite abilities,
 * their LeyLineChallenge_MonsterLevelHigh branch); its times are stygian.moe's and the Japanese
 * wiki's: the game files have none
 */
export const WOLF = {
  /** Its alert: +100% RES (estimate; before its spirit's summon at most) */
  opening: 2.5,
  /** Its first Ancestral Wolf Spirit, ~5 s in */
  first: 5,
  /** The spirit's Frozen ward: 600 durability (24U), the wolf's HP untouched as long as it is up */
  ward: 600,
  /** Ward units off per unit a Swirl spreads: Pyro 2 (Melt), Electro 1; all else is rejected */
  wear: { pyro: 2, electro: 1 },
  /** Broken: true DMG of 10% of what the wolf took meanwhile, 60% of its Pyro and Anemo; 40% at most */
  backlash: 0.1,
  boosted: 0.5,
  cap: 0.4,
  /** Then paralyzed (12–13 s by the guides), and its next spirit ~40 s after it is up again */
  paralysis: 12,
  gap: 40,
} as const

/** A 1U Anemo application on an aura that lasts: it takes 0.5U of it and spreads 2.2U */
const SWIRL = { takes: 0.5, spreads: 2.2 * 25 } as const

/**
 * Ward durability the team's Swirls take off per second, estimated from its applications (no
 * written rotation): as many as its Anemo sets off on the Pyro and Electro it leaves
 */
function estimatedWear({ estimatedGauge: g }: FightTeam) {
  const pyro = g?.pyro ?? 0
  const electro = g?.electro ?? 0
  const aura = pyro + electro
  if (!(aura > 0)) return 0
  const swirls = Math.min(g?.anemo ?? 0, aura / SWIRL.takes)
  return (
    (swirls *
      SWIRL.spreads *
      (WOLF.wear.pyro * pyro + WOLF.wear.electro * electro)) /
    aura
  )
}

/**
 * When a ward up from `start` is worn down (fight time, the rotation looped from 0; `opening`: from
 * the end of its first one from no Energy, whose own Swirls count until then)
 */
function wornAt(team: FightTeam, start: number, opening: boolean): number {
  const never = Number.POSITIVE_INFINITY
  const cycle = team.cycle
  if (!cycle) {
    const wear = estimatedWear(team)
    return wear > 0 ? start + WOLF.ward / wear : never
  }
  const swirls = cycle.swirls ?? []
  let left: number = WOLF.ward
  const first = opening ? cycle.opening : undefined
  for (const [t, element, durability] of first?.swirls ?? []) {
    if (t < start) continue
    left -= durability * WOLF.wear[element]
    if (left <= 1e-9) return t
  }
  if (!swirls.length || !(cycle.seconds > 0)) return never
  const from = first?.seconds ?? 0
  for (
    let base =
      from +
      Math.max(0, Math.floor((start - from) / cycle.seconds)) * cycle.seconds;
    base < FIGHT_LIMIT;
    base += cycle.seconds
  )
    for (const [t, element, durability] of swirls) {
      if (base + t < start) continue
      left -= durability * WOLF.wear[element]
      if (left <= 1e-9) return base + t
    }
  return never
}

/**
 * Battle-Hardened Glacial Wolf: Glacial Soul (`WOLF`): 5 s in it summons its Ancestral Wolf Spirit,
 * and takes no damage while the spirit is there. Only the team's Pyro and Electro Swirls wear the
 * spirit's ward down. Broken: 60% of the Pyro and Anemo DMG dealt meanwhile and 10% of the rest off
 * its HP, 40% at most, then 12 s paralyzed (−60% RES, Anemo −20%); its next spirit 40 s later.
 */
export function wolf(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const W = WOLF
  const regular = phaseRes(boss, 'regular')!
  const notes: FightNote[] = ['transitionsEstimated']
  if (!team.cycle)
    notes.push(team.estimatedGauge ? 'gaugeEstimated' : 'noRotation')
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const all = dpsAt(team, regular)
  const boosted = dpsAt(
    team,
    regular,
    team.dps,
    (e) => e === 'pyro' || e === 'anemo'
  )
  const ratio = W.backlash + (all > 0 ? (W.boosted * boosted) / all : 0)
  let wards = 0
  let broken = 0
  let wardTime = 0
  let backlash = 0
  let paralyses = 0
  let paralyzed = 0
  run.to('opening', phaseRes(boss, 'opening')!, W.opening)
  run.to('regular', regular, W.first)
  while (run.left > 0 && run.t < FIGHT_LIMIT) {
    wards++
    const start = run.t
    const breaks = wornAt(team, start, run.opening)
    const took = run.hold(
      'warded',
      regular,
      breaks,
      [W.ward, breaks < FIGHT_LIMIT ? 0 : W.ward],
      { backlashRatio: ratio, backlashCap: W.cap }
    )
    wardTime += run.t - start
    if (breaks >= FIGHT_LIMIT) break
    broken++
    backlash += run.take('backlash', Math.min(ratio * took, W.cap * hp))
    if (run.left <= 0) break
    paralyses++
    const down = run.t
    const beaten = run.to(
      'weakened',
      phaseRes(boss, 'weakened')!,
      down + W.paralysis
    )
    paralyzed += run.t - down
    if (beaten || run.to('regular', regular, run.t + W.gap)) break
  }
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'spiritWards',
        count: wards,
        broken,
        seconds: wards ? wardTime / wards : 0,
      },
      ...(broken
        ? [
            {
              key: 'wardBacklash' as const,
              count: broken,
              hp: backlash / hp,
              ratio,
              cap: W.cap,
            },
          ]
        : []),
      ...(paralyses
        ? [{ key: 'paralysis' as const, count: paralyses, seconds: paralyzed }]
        : []),
      ...phaseParts(run.segments, ['regular']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'wardGauge', max: W.ward },
    },
    notes,
    modelled: true,
  }
}
