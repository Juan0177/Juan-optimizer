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
  /** Its explosive scales, one turning into a Geovishap (estimate) */
  summonAt: 3,
  /** Its Primordial Shower's cooldown: 5 s from the scales, then 20 s */
  showerAfter: 5,
  showerEvery: 20,
  /** Into a Shower: the Geovishap self-destructs, then the blast (estimates) */
  selfDestruct: 3,
  blast: 4,
  /** Its AI unleashes two Showers in a fight, and no scales after them */
  showers: 2,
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
  /** No written rotation: Grand Accord up this long after the Geovishap appears */
  accordAfter: 3,
} as const

/**
 * Primo Geovishap: Flashing Thunderscales (`PRIMO_GEOVISHAP`): one of its scales turns into a
 * Geovishap, all its RES +200% while that one lives. An Enlightened character's hit with Grand
 * Accord takes half the Geovishap's HP and lowers its RES; defeated before the Primordial Shower
 * makes it self-destruct, it takes 12% off the boss. The team turns to it only when it can be
 * defeated in time (its damage then all into it, none splashing onto the boss). Each Shower into a
 * shield takes 4% off the boss (12%: Geo or Electro) and lowers its RES for 6 s.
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

  const firstShower = G.summonAt + G.showerAfter
  const goneBy = firstShower + G.selfDestruct
  const summonMax = G.summonHp * hp
  const accordAt = () => {
    if (cycles)
      return cycles.firstIn(
        (c) => c.accordHits?.map((t) => [t, t + 1 / 60]),
        G.summonAt,
        goneBy
      )
    if (!team.accord) return undefined
    notes.push('accordAssumed')
    return G.summonAt + G.accordAfter
  }
  const accord = accordAt()
  const revealAt = accord ?? (settings.summonDefeated ? G.summonAt : undefined)
  const beforeReveal = run.dealtAt(G.summonRes, summonMax, G.summonAt)
  const revealed = revealAt !== undefined && revealAt < beforeReveal
  const leftAtReveal = revealed
    ? summonMax * (1 - G.reveal) - run.deals(G.summonRes, revealAt, G.summonAt)
    : 0
  const natural = revealed
    ? run.dealtAt(G.revealedRes, leftAtReveal, revealAt)
    : beforeReveal
  const inTime = settings.summonDefeated ?? natural <= goneBy
  const defeatedAt = Math.min(natural, goneBy)
  if (!revealed) notes.push('noAccord')

  let summonLoss = 0
  run.to('regular', regular, G.summonAt)
  const summoned = run.left > 0
  if (summoned) {
    if (inTime) {
      const percent = (left: number) => (100 * Math.max(0, left)) / summonMax
      if (revealed) {
        run.hold(
          'summoned',
          G.summonRes,
          revealAt,
          [100, percent(leftAtReveal + summonMax * G.reveal)],
          { res: G.summonRes }
        )
        run.hold(
          'summonRevealed',
          G.revealedRes,
          defeatedAt,
          [percent(leftAtReveal), 0],
          { res: G.revealedRes }
        )
        summonLoss = run.take('summonDefeated', G.defeated * hp)
      } else
        run.hold('summoned', G.summonRes, defeatedAt, [100, 0], {
          res: G.summonRes,
        })
    } else run.to('enhanced', enhanced, goneBy)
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
  while (run.left > 0 && showers < G.showers) {
    const blast = firstShower + showers * G.showerEvery + G.blast
    if (run.to('regular', regular, blast)) break
    showers++
    const shield = shieldAt(blast)
    if (shield === 'none') continue
    shielded++
    if (shield === 'geoElectro') geoElectro++
    showerLoss += run.take('showerShield', G.shield[shield] * hp)
    if (run.left > 0) run.to('weakened', weakened, run.t + G.weakened)
  }
  if (shielded && !cycles && !settings.blastShield) notes.push('shieldAssumed')
  if (shielded < showers) notes.push('noShield')
  if (run.left > 0) run.to('regular', regular, FIGHT_LIMIT)
  return {
    seconds: run.seconds(),
    parts: [
      ...(summoned
        ? [
            {
              key: 'summon' as const,
              defeated: inTime,
              ...(revealed && inTime ? { revealedAt: revealAt } : {}),
              goneAt: inTime ? defeatedAt : goneBy,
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
      ...(inTime ? { meter: { key: 'summonHp' as const, max: 100 } } : {}),
    },
    notes,
    modelled: true,
  }
}
