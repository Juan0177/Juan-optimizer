import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kitModels,
  parseRotation,
  rotationAttacks,
  rotationSamples,
  type SimulationResult,
  simulateRotation,
  simulateRotationSamples,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../data'

function run(
  text: string,
  members: CharacterKey[],
  cons: Partial<Record<CharacterKey, number>> = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: cons,
    repeats: 1,
    keep: 'all',
  })
}

/** Mitya's sheet values (display, average hits) at a constellation and Detection Core state */
function sheet(constellation: number, detectionCore: string) {
  return mitya(constellation, { detectionCore }).getDisplay()
}

/** Mitya's UI data (his Talent tab in a team) with his own switches */
function mitya(
  constellation: number,
  conditional: Record<string, string>,
  withSucrose = false
) {
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  db.chars.set('Mitya', {
    key: 'Mitya',
    level: 90,
    ascension: 6,
    talent: { auto: 10, skill: 10, burst: 10 },
    constellation,
  })
  db.weapons.new({
    key: 'ApprenticesNotes',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'Mitya',
    lock: false,
  })
  const id = db.teamChars.new('Mitya', {
    conditional: { Mitya: conditional },
  })
  const teamCharIds = [id]
  if (withSucrose) {
    db.chars.set('Sucrose', { key: 'Sucrose', level: 90, ascension: 6 })
    db.weapons.new({
      key: 'SacrificialFragments',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'Sucrose',
      lock: false,
    })
    const sucrose = db.teamChars.new('Sucrose', {
      conditional: { Sucrose: { skillHit: 'hit' } },
    })
    teamCharIds.push(sucrose)
  }
  const teamId = db.teams.new({
    loadoutData: teamCharIds.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
  })
  return uiDataForTeam(getTeamDataWith(db, teamId, {})!, 'F', 'Mitya').Mitya!
    .target
}

describe('Mitya constellations', () => {
  const c4 = (text: string) =>
    run(text, ['Mitya'], { Mitya: 4 }).hits.filter(
      (h) => h.label === 'Mitya C4 (Stellar-Conduct)'
    ).length

  it('C4 counts Gradient Beacons consumed by the core, not Beacons gained', () => {
    // hold: C1's 1 Beacon (the hold makes none of its own), Q: 3 -> four gained, none consumed
    expect(c4('Mitya hE Q W1')).toBe(0)
    // Gradient Detonation consumes the four: one short of five
    expect(c4('Mitya hE Q CA W1')).toBe(0)
  })

  it('C4 carries its count of consumed Beacons over to the next Detection Core', () => {
    // four consumed under the first core, then the next hold E's C1 Beacon is the fifth. (The
    // game's _ABILITY_Mitya_C4_ConsumeCount is reset only when the ability starts; kqmsim, which
    // counts Beacons gained, and our earlier per-core count differ from it.)
    expect(c4('Mitya hE Q CA hE CA W1')).toBe(1)
  })

  it('C6 makes the C4 strike deal 115% like the rest of a Steady core, but not an Overloaded one', () => {
    // (the C4 strike and the Steady consume hit scale alike on Mitya's EM: their ratio isolates
    // the multipliers; the game's C4 formula reads AS_Constellation_6_StableDamageUp)
    const ratio = (constellation: number, core: string) => {
      const d = sheet(constellation, core)
      return (
        d['constellation4']['dmg'].value / d['skill']['steadyConsumeDmg'].value
      )
    }
    const c5 = ratio(5, 'steady')
    // at C6 both hits of a Steady core deal 115%
    expect(ratio(6, 'steady') / c5).toBeCloseTo(1, 6)
    // with an Overloaded core (Gradient Detonation's count) the C4 strike has no 115%
    expect(ratio(6, 'steady') / ratio(6, 'overloaded')).toBeCloseTo(1.15, 6)
  })
})

describe('Mitya C6 Beacon refunds roll, as in kqmsim', () => {
  const play = (constellation: number, samples?: number) =>
    simulateRotationSamples(
      {
        rotation: parseRotation('Mitya hE Q CA W1', [
          { characterKey: 'Mitya', name: 'Mitya' },
        ]),
        members: ['Mitya'],
        elements: { Mitya: 'electro' },
        constellations: { Mitya: constellation },
        repeats: 1,
        keep: 'all',
      },
      samples
    )
  /** Beacons the Overloaded charge consumed, averaged over the samples */
  const consumed = (sim: SimulationResult) =>
    (sim.samples ?? [{ probability: 1, result: sim }]).reduce(
      (n, { probability, result }) =>
        n +
        probability *
          result.hits.filter(
            (h) => h.label === 'Special Charge (Stellar-Conduct)'
          ).length,
      0
    )

  it('averages seeded samples at C6 only: below it there is nothing to roll and the rotation plays once', () => {
    expect(
      rotationSamples(['Mitya'], kitModels, undefined, undefined, { Mitya: 5 })
    ).toBe(1)
    expect(
      rotationSamples(['Mitya'], kitModels, undefined, undefined, { Mitya: 6 })
    ).toBe(64)
    expect(play(5).samples).toBeUndefined()
    expect(consumed(play(5))).toBe(4)
    expect(play(6).samples).toHaveLength(64)
  })

  it('gives each consumed Beacon a 34% chance of a new one, which the channel goes on to consume unless it came from the last', () => {
    // C1's Beacon and the Burst's 3: the first 3 each come back 34% of the time, and the last
    // one's refund comes after the channel has ended: (4 - 1) / 0.66 + 1 consumed on average
    expect(consumed(play(6, 1024))).toBeCloseTo(3 / 0.66 + 1, 1)
  })

  it('plays the same samples every time', () => {
    expect(rotationAttacks(play(6))).toEqual(rotationAttacks(play(6)))
  })
})
