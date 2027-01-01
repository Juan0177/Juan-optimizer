import {
  FIGHT_LIMIT,
  hpRun,
  phaseParts,
  phaseRes,
  playedCycles,
} from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightShield,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss, StygianRes } from '../stygianBosses'

/** Primo Geovishap: Flashing Thunderscales' stage (its boss id) */
export const PRIMO_GEOVISHAP_BOSS = 1015061

const resOf = (all: number, geo: number, physical: number): StygianRes => ({
  physical,
  anemo: all,
  geo,
  electro: all,
  dendro: all,
  hydro: all,
  pyro: all,
  cryo: all,
})

/**
 * The Primo Geovishap's Fearless/Dire values (the game files' Drake_Primo_Rock abilities, their
 * LeyLineChallenge branch, and its AI config)
 */
export const PRIMO_GEOVISHAP = {
  /**
   * Its explosive scales, one turning into a Geovishap, then a Primordial Shower: twice in a fight
   * (its AI's counter). When they come: estimates (tools/stygian/research/1015061.md)
   */
  rounds: 2,
  summonAt: 3,
  every: 50,
  /** From a Geovishap to the Shower's blast, and how long before that it self-destructs */
  showerAfter: 26,
  selfDestruct: 1,
  /** The Geovishap: 20% of its Max HP, 10% RES (Geo 50%, Physical 30%) */
  summonHp: 0.2,
  summonRes: resOf(10, 50, 30),
  /** First hit by an Enlightened character with Grand Accord: half its Max HP off, −50% RES */
  reveal: 0.5,
  revealedRes: resOf(-40, 0, -20),
  /** Defeated once revealed: 12% of the boss's Max HP off */
  defeated: 0.12,
  /** A Shower into a shield: 4% of its Max HP off, 12% for a Geo or Electro one, then 6 s weaker */
  shield: { geoElectro: 0.12, other: 0.04 },
  weakened: 6,
  /** How far from the blast a shield still counts (its moment is an estimate) */
  slack: 1.5,
  /** No written rotation: Grand Accord up this long after a Geovishap appears */
  accordAfter: 3,
} as const

/**
 * Primo Geovishap: Flashing Thunderscales (`PRIMO_GEOVISHAP`): one of its scales turns into a
 * Geovishap, all its RES +200% while that one lives. An Enlightened character's hit with Grand
 * Accord takes half the Geovishap's HP and lowers its RES; defeated before the Primordial Shower
 * makes it self-destruct, it takes 12% off the boss. The team turns to it only when it can be
 * defeated in time (its damage then all into it, none splashing onto the boss), and before the boss
 * itself would be. The Shower into a shield takes 4% off the boss (12%: Geo or Electro) and lowers
 * its RES for 6 s. Then the same once more.
 */
export function primoGeovishap(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const G = PRIMO_GEOVISHAP
  const regular = phaseRes(boss, 'regular')!
  const enhanced = phaseRes(boss, 'enhanced')!
  const weakened = phaseRes(boss, 'weakened')!
  const notes: FightNote[] = ['attacksEstimated']
  const cycles = playedCycles(team, settings)
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  if (
    settings.summonDefeated !== undefined ||
    settings.blastShield !== undefined
  )
    notes.push('playSet')

  const summonMax = G.summonHp * hp
  const accordIn = (from: number, to: number) =>
    cycles
      ? cycles.firstIn(
          (c) => c.accordHits?.map((t) => [t, t + 1 / 60]),
          from,
          to
        )
      : team.accord
        ? from + G.accordAfter
        : undefined
  const defeatedAt: number[] = []
  let summons = 0
  let unrevealed = 0
  let summonLoss = 0
  /** A Geovishap up now, gone by `goneBy`: the team on it, or on the boss meanwhile */
  const geovishap = (goneBy: number) => {
    const up = run.t
    summons++
    const revealAt =
      accordIn(up, goneBy) ?? (settings.summonDefeated ? up : undefined)
    const plainly = run.dealtAt(G.summonRes, summonMax)
    const revealed = revealAt !== undefined && revealAt < plainly
    if (!revealed) unrevealed++
    const left = revealed
      ? summonMax * (1 - G.reveal) - run.deals(G.summonRes, revealAt)
      : 0
    const falls = revealed
      ? run.dealtAt(G.revealedRes, left, revealAt)
      : plainly
    const inTime =
      settings.summonDefeated ??
      (falls <= goneBy && falls < run.dealtAt(enhanced, run.left))
    if (!inTime) {
      run.to('enhanced', enhanced, goneBy)
      return
    }
    const gone = Math.min(falls, goneBy)
    const percent = (v: number) => (100 * Math.max(0, v)) / summonMax
    if (revealed) {
      run.hold(
        'summoned',
        G.summonRes,
        revealAt,
        [100, percent(left + summonMax * G.reveal)],
        { res: G.summonRes }
      )
      run.hold('summonRevealed', G.revealedRes, gone, [percent(left), 0], {
        res: G.revealedRes,
      })
      summonLoss += run.take('summonDefeated', G.defeated * hp)
    } else
      run.hold('summoned', G.summonRes, gone, [100, 0], { res: G.summonRes })
    defeatedAt.push(gone)
  }

  const shieldAt = (blast: number): FightShield | 'none' => {
    if (settings.blastShield) return settings.blastShield
    if (!cycles) return team.shielder ?? 'none'
    const up = (kind: 'any' | 'geoElectro') =>
      cycles.firstIn(
        (c) => c.shields?.[kind],
        blast - G.slack,
        blast + G.slack
      ) !== undefined
    return up('geoElectro') ? 'geoElectro' : up('any') ? 'other' : 'none'
  }
  let showers = 0
  let shielded = 0
  let geoElectro = 0
  let showerLoss = 0
  const shower = () => {
    showers++
    const shield = shieldAt(run.t)
    if (shield === 'none') return
    shielded++
    if (shield === 'geoElectro') geoElectro++
    showerLoss += run.take('showerShield', G.shield[shield] * hp)
    run.to('weakened', weakened, run.t + G.weakened)
  }

  for (let round = 0; round < G.rounds; round++) {
    const up = G.summonAt + round * G.every
    const blast = up + G.showerAfter
    if (run.to('regular', regular, up)) break
    geovishap(blast - G.selfDestruct)
    if (run.to('regular', regular, blast)) break
    shower()
  }
  if (summons && !cycles && team.accord) notes.push('accordAssumed')
  if (unrevealed) notes.push('noAccord')
  if (shielded && !cycles && !settings.blastShield) notes.push('shieldAssumed')
  if (shielded < showers) notes.push('noShield')
  run.to('regular', regular, FIGHT_LIMIT)
  return {
    seconds: run.seconds(),
    parts: [
      ...(summons
        ? [
            {
              key: 'summon' as const,
              count: summons,
              defeatedAt,
              hp: summonLoss / hp,
            },
          ]
        : []),
      {
        key: 'showers',
        count: showers,
        shielded,
        geoElectro,
        hp: showerLoss / hp,
      },
      ...phaseParts(run.segments, ['regular', 'enhanced', 'weakened']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      ...(defeatedAt.length
        ? { meter: { key: 'summonHp' as const, max: 100 } }
        : {}),
    },
    notes,
    modelled: true,
  }
}
