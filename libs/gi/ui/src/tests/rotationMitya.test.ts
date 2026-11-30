import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { getCharSheet } from '@genshin-optimizer/gi/sheets'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { type UIData, uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { input, type NumNode } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../'
import { kitModels } from '../util/teamOpt/rotation/kits'
import { parseRotation } from '../util/teamOpt/rotation/parse'
import {
  rotationAttacks,
  rotationSamples,
  type SimulationResult,
  simulateRotation,
  simulateRotationSamples,
} from '../util/teamOpt/rotation/simulate'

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

describe('Mitya’s Talent tab', () => {
  it('shows the total Gradient Detonation Charged Attack damage only in Overload', () => {
    const fields = getCharSheet('Mitya', 'F')
      .getTalentOfKey('auto')!
      .sections.flatMap((s) => ('fields' in s ? (s.fields ?? []) : []))
    const total = fields.find(
      (f) => 'node' in f && f.canShow !== undefined
    ) as unknown as { node: NumNode; canShow: (data: UIData) => boolean }
    const at = (core: string, beacons: string) => {
      const ui = mitya(0, { detectionCore: core, gradientBeacons: beacons })
      const d = ui.getDisplay()
      return {
        shown: total.canShow(ui),
        value: ui.get(total.node).value,
        main: d['charged']['gradientDmg'].value,
        each: d['charged']['gradientStellarDmg'].value,
      }
    }
    const four = at('overloaded', '4')
    expect(four.shown).toBe(true)
    expect(four.value).toBeCloseTo(four.main + 4 * four.each, 6)
    const one = at('overloaded', '1')
    expect(one.value).toBeCloseTo(one.main + one.each, 6)
    // (Gradient Detonation needs an Overloaded core and a Beacon)
    expect(at('steady', '4').shown).toBe(false)
    expect(at('overloaded', '').shown).toBe(false)
  })

  it('shows Steady State detonation per beacon and in total at post-consumption EM', () => {
    const fields = getCharSheet('Mitya', 'F')
      .getTalentOfKey('skill')!
      .sections.flatMap((s) => ('fields' in s ? (s.fields ?? []) : []))
    const [perBeacon, total] = fields.filter(
      (field) => 'node' in field && typeof field.node === 'function'
    )
    if (
      !perBeacon ||
      !('node' in perBeacon) ||
      typeof perBeacon.node !== 'function' ||
      !total ||
      !('node' in total) ||
      typeof total.node !== 'function'
    )
      throw new Error('Missing Steady State detonation fields')

    for (const [constellation, count] of [
      [0, 1],
      [0, 4],
      [6, 5],
    ]) {
      const steady = { detectionCore: 'steady', a0StellarRadianceSc: 'on' }
      const before = mitya(
        constellation,
        { ...steady, gradientBeacons: `${count}` },
        true
      )
      const after = mitya(constellation, steady, true)
      const beforeSkill = before.getDisplay()['skill']
      const afterSkill = after.getDisplay()['skill']

      // Sucrose shares 20% of her EM, including Mitya's pre-detonation A1 buff.
      expect(
        before.get(input.total.eleMas).value -
          after.get(input.total.eleMas).value
      ).toBeCloseTo(30 * count * 1.2, 6)
      expect(beforeSkill['steadyConsumeDmg'].value).toBeGreaterThan(
        afterSkill['steadyConsumeDmg'].value
      )
      const preview = perBeacon.node(before)!
      expect(preview.result.value).toBeCloseTo(
        afterSkill['steadyDetonateDmg'].value,
        6
      )
      expect(preview.data.getDisplay()['skill']['steadyDetonateDmg']).toBe(
        preview.result
      )
      const totalPreview = total.node(before)!
      expect(totalPreview.result.value).toBeCloseTo(
        count * preview.result.value,
        6
      )
      expect(
        totalPreview.data.getDisplay()['skill']['steadyDetonationTotal']
      ).toBe(totalPreview.result)
      expect(total.node(after)).toBeUndefined()
    }

    for (const detectionCore of ['overloaded', '']) {
      const ui = mitya(0, { detectionCore, gradientBeacons: '4' })
      expect(total.node(ui)).toBeUndefined()
    }
  })
})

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
