import {
  cadenceStart,
  everyNthBursts,
  parseRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { burstSchedule, burstStandIns } from '../burstSchedule'

const team: CharacterKey[] = ['Furina', 'Xiao', 'Bennett', 'Vesna']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const steady = { counted: false, zeroEnergy: false }
/** A schedule as a line per member: "x..x.." */
const lines = (schedule: ReturnType<typeof burstSchedule>) =>
  Object.fromEntries(
    Object.entries(schedule).map(([k, uses]) => [
      k,
      uses.map((used) => (used ? 'x' : '.')).join(''),
    ])
  )

describe('burstSchedule: which rotations have which Bursts', () => {
  it('starts every member ready', () => {
    expect(
      lines(
        burstSchedule(
          { Furina: 1, Vesna: 2, Bennett: 3, Xiao: 0 },
          names,
          steady,
          undefined
        )
      )
    ).toEqual({
      Furina: 'xxxxxx',
      Vesna: 'x.x.x.',
      Bennett: 'x..x..',
      Xiao: '......',
    })
  })

  it('goes on from a first rotation played before it, and counts one that is', () => {
    const every = { Furina: 2, Vesna: 2 }
    const text = 'Furina E Q -> Vesna E'
    expect(
      lines(burstSchedule(every, names, steady, { text, counted: false }))
    ).toEqual({ Furina: '.x.x.x', Vesna: 'x.x.x.' })
    expect(
      lines(
        burstSchedule(
          every,
          names,
          { ...steady, fromStart: true },
          { text, counted: true }
        )
      )
    ).toEqual({ Furina: 'x.x.x.', Vesna: '.x.x.x' })
  })

  it('has no Burst in the first rotation of a fight from no Energy', () => {
    const every = { Furina: 1, Vesna: 2 }
    const start = { counted: false, zeroEnergy: true, fromStart: true }
    expect(lines(burstSchedule(every, names, start, undefined))).toEqual({
      Furina: '.xxxxx',
      Vesna: '..x.x.',
    })
    // (at the pace it keeps, everyone is ready by then)
    expect(
      lines(
        burstSchedule(every, names, { ...start, fromStart: false }, undefined)
      )
    ).toEqual({ Furina: 'xxxxxx', Vesna: 'x.x.x.' })
  })

  it.each([
    ['', false],
    ['Furina E', false],
    ['Furina E Q -> Bennett E', false],
    ['Furina E Q -> Bennett E', true],
  ])('agrees with the rotations played (%s, no Energy: %s)', (text, empty) => {
    const every = { Furina: 2, Vesna: 3, Bennett: 1 }
    const rotation = parseRotation('Furina E Q -> Bennett Q -> Vesna Q', names)
    const opener = text ? parseRotation(text, names).steps : undefined
    const played = everyNthBursts(
      rotation,
      every,
      6,
      cadenceStart(opener, empty)
    )!
    const starts = played.rotation.copies!.map((c) => c.start)
    const actions = played.rotation.steps.flatMap((s) =>
      s.actions.map((a) => ({ k: s.characterKey, a }))
    )
    const uses = Object.fromEntries(
      Object.keys(every).map((k) => [
        k,
        starts
          .map((from, i) =>
            actions
              .slice(from, starts[i + 1])
              .some((x) => x.k === k && x.a.kind === 'burst' && !x.a.onlyShort)
              ? 'x'
              : '.'
          )
          .join(''),
      ])
    )
    expect(
      lines(
        burstSchedule(
          every,
          names,
          { counted: false, zeroEnergy: empty },
          text ? { text } : undefined
        )
      )
    ).toEqual(uses)
  })
})

describe("burstStandIns: what may be played in a Burst's place", () => {
  const of = (text: string, k: CharacterKey) => burstStandIns(text, names, k)

  it('has the attack strings of its own turns first, then the usual ones', () => {
    expect(of('Bennett E Q -> Vesna E 3[N2 CA] N4 Q', 'Vesna')).toEqual([
      'N2 CA',
      'N4',
      'N1 CA',
      'N3 CA',
    ])
    expect(of('Vesna E N3 E N3 N1 Q', 'Vesna')).toEqual(['N3', 'N1'])
  })

  it('reads Charged Attacks alone and plunges', () => {
    expect(of('Vesna E CA CA N1 CA Q', 'Vesna')).toEqual([
      'CA',
      'N1 CA',
      'N2 CA',
      'N3 CA',
    ])
    expect(of('Xiao E E Q J P J P J P', 'Xiao')).toEqual(['J P'])
  })

  it('has none for one who only uses their Skill and Burst', () => {
    expect(of('Bennett E Q -> Vesna E N3 Q', 'Bennett')).toEqual([])
    expect(of('Bennett E Q', 'Vesna')).toEqual([])
  })
})
