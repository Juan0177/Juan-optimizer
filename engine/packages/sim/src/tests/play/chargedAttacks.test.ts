import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { chargeFollows, leadCharges } from '../../chargedAttacks'
import { everyNthBursts } from '../../everyNth'
import { keptRotations } from '../../keptRotations'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import {
  type Cons,
  constellationsOf,
  elementsOf,
  hitsOf,
  names,
  type PlayOptions,
  play,
} from '../kit'
import { chargeRuleSuite } from './chargedAttacksSuite'

chargeRuleSuite([0, 6])

const NEEDS = 'a Charged Attack needs a Normal Attack right before it'
const CLOSED = "a Charged Attack can't follow a Normal Attack string's last hit"
const warned = (text: string, member: CharacterKey, cons?: Cons) =>
  play(text, [member, 'Bennett'], { cons }).warnings

/** Played with each Charged Attack's place, as the writer plays it */
function placed(
  text: string,
  members: CharacterKey[],
  {
    cons,
    opener,
    everyNth,
    ...options
  }: PlayOptions & {
    opener?: string
    everyNth?: Partial<Record<CharacterKey, number>>
  } = {}
) {
  const rotation = parseRotation(text, names(members), true)
  if (opener)
    rotation.opener = parseRotation(opener, names(members), true).steps
  return simulateRotation({
    rotation:
      (everyNth && everyNthBursts(rotation, everyNth)?.rotation) ?? rotation,
    members,
    elements: elementsOf(members),
    constellations: constellationsOf(members, cons),
    repeats: 1,
    keep: 'all',
    ...options,
  })
}

/** The text with the Normal Attacks its play asks for, which then asks for none */
function fixed(
  text: string,
  members: CharacterKey[],
  options?: Parameters<typeof placed>[2]
) {
  const places = (t: string) =>
    (placed(t, members, options).unledCharges ?? []).flatMap((c) => c.at ?? [])
  const after = leadCharges(text, places(text))
  expect(parseRotation(after, names(members)).warnings).toEqual([])
  expect(places(after), after).toEqual([])
  return after
}

describe('a Charged Attack needs a Normal Attack right before it', () => {
  it('says which, and plays it all the same', () => {
    const legal = play('Keqing N1 CA', ['Keqing'])
    const idle = play('Keqing CA', ['Keqing'])
    expect(legal.warnings).toEqual([])
    expect(idle.warnings).toEqual([`Keqing: ${NEEDS} ("N1 CA")`])
    expect(hitsOf(idle, 'Keqing', 'charged.0')).toHaveLength(
      hitsOf(legal, 'Keqing', 'charged.0').length
    )
    expect(idle.actions.map((a) => a.text)).toEqual(['CA'])
    expect(warned('Keqing N5 CA', 'Keqing')).toEqual([
      expect.stringContaining(CLOSED),
    ])
  })

  it('once a rotation, however often it is played', () => {
    expect(
      play('Keqing E CA', ['Keqing'], { repeats: 4, keep: 'last2' }).warnings
    ).toEqual([`Keqing: ${NEEDS} ("N1 CA")`, `Keqing: ${NEEDS} ("N1 CA")`])
  })

  it('a string longer than the member’s goes on after it starts over', () => {
    expect(warned('Keqing N6 CA', 'Keqing')).toEqual([])
    expect(warned('Kaeya N3-4 CA', 'Kaeya')).toEqual([])
    expect(warned('Kaeya N3-5 CA', 'Kaeya')).toEqual([
      expect.stringContaining(CLOSED),
    ])
  })

  it('another member’s Normal Attack is not its own', () => {
    expect(warned('Bennett N1 -> Keqing CA', 'Keqing')).toHaveLength(1)
    expect(
      warned('Keqing N1 -> Bennett entry -> Keqing CA', 'Keqing')
    ).toHaveLength(1)
  })
})

describe('members with a rule of their own', () => {
  it('nothing before it: Skirk, Furina, Arlecchino, bows, claymores and most catalysts', () => {
    const free = (Object.keys(kitModels) as CharacterKey[]).filter(
      (k) => chargeFollows(kitModels[k]!) === 'nothing'
    )
    for (const key of [
      'Skirk',
      'Furina',
      'Arlecchino',
      'Ganyu',
      'Diluc',
      'Yanfei',
      'Mona',
    ] as const)
      expect(free).toContain(key)
    for (const key of ['Keqing', 'HuTao', 'Wriothesley', 'Prune'] as const)
      expect(free).not.toContain(key)
  })

  it('Wriothesley: any Normal Attack, his 5th too', () => {
    expect(warned('Wriothesley E N5 CA', 'Wriothesley')).toEqual([])
    expect(warned('Wriothesley E N1 CA', 'Wriothesley')).toEqual([])
    expect(warned('Wriothesley E CA', 'Wriothesley')).toHaveLength(1)
    expect(warned('Wriothesley E N5 CA CA', 'Wriothesley')).toHaveLength(1)
  })

  it('Hu Tao: a short walk after N2, N3 or N4 (7.4 beta game files)', () => {
    const told = (text: string) => warned(`HuTao ${text}`, 'HuTao').length
    for (const text of [
      'N2 WK0.3 CA',
      'E N2 WK0.3 CA',
      'E N3 WK0.3 CA',
      'E N4 WK0.2 CA',
      'E N1 N1 WK0.3 CA',
    ])
      expect(told(text), text).toBe(0)
    // past 0.7 s, after any other attack of hers, and after anything but a walk
    for (const text of [
      'E N2 WK0.6 CA',
      'E N1 WK0.2 CA',
      'E N5 WK0.1 CA',
      'E N2 WK0.1 N1 WK0.1 CA',
      'E N2 D CA',
      'E N2 J CA',
      'E N2 -> Bennett entry -> HuTao CA',
    ])
      expect(told(text), text).toBe(1)
  })

  it('Heizou and Prune: as a sword user', () => {
    expect(warned('ShikanoinHeizou E N5 CA', 'ShikanoinHeizou')).toHaveLength(1)
    expect(warned('ShikanoinHeizou E N4 CA', 'ShikanoinHeizou')).toEqual([])
    expect(warned('Prune E CA', 'Prune')).toHaveLength(1)
    expect(warned('Prune E N1 CA', 'Prune')).toEqual([])
  })

  it('Tartaglia: in his Melee Stance only, after any of its hits', () => {
    expect(warned('Tartaglia CA', 'Tartaglia')).toEqual([])
    expect(warned('Tartaglia E N1 CA', 'Tartaglia')).toEqual([])
    expect(warned('Tartaglia E N6 CA', 'Tartaglia')).toEqual([])
    expect(warned('Tartaglia E CA', 'Tartaglia')).toHaveLength(1)
    expect(warned('Tartaglia E N1 CA E CA', 'Tartaglia')).toEqual([])
  })

  it.each([
    0, 1, 2, 4, 6,
  ])('Iansan C%i: Swift Stormflight after her Skill, once', (cons) => {
    expect(warned('Iansan E CA', 'Iansan', cons)).toEqual([])
    expect(warned('Iansan E Q CA', 'Iansan', cons)).toEqual([])
    expect(warned('Iansan E D CA', 'Iansan', cons)).toEqual([])
    expect(warned('Iansan E CA CA', 'Iansan', cons)).toHaveLength(1)
    expect(warned('Iansan CA', 'Iansan', cons)).toHaveLength(1)
  })

  it.each([0, 1, 2, 4, 6])('Valeriy C%i: with 40 Impact Momentum', (cons) => {
    expect(warned('Valeriy E CA', 'Valeriy', cons)).toEqual([])
    expect(warned('Valeriy E Q CA', 'Valeriy', cons)).toEqual([])
    expect(
      warned('Valeriy E -> Bennett Q -> Valeriy CA', 'Valeriy', cons)
    ).toEqual([])
    expect(warned('Valeriy CA', 'Valeriy', cons)).toHaveLength(1)
    expect(warned('Valeriy E CA CA', 'Valeriy', cons)).toHaveLength(1)
    expect(warned('Valeriy N1 CA E CA', 'Valeriy', cons)).toEqual([])
  })

  it.each([
    0, 3, 4, 6,
  ])('Zibai C%i: her string goes on in Lunar Phase Shift from C4', (cons) => {
    const told = cons >= 4 ? 0 : 1
    expect(warned('Zibai E N1 D CA', 'Zibai', cons)).toHaveLength(told)
    expect(warned('Zibai E N2 Q CA', 'Zibai', cons)).toHaveLength(told)
    expect(warned('Zibai E N3 CA', 'Zibai', cons)).toEqual([])
    expect(warned('Zibai E N3 D N1 CA', 'Zibai', cons)).toHaveLength(1 - told)
    expect(warned('Zibai N1 D CA', 'Zibai', cons)).toHaveLength(1)
    expect(warned('Zibai E N4 CA', 'Zibai', cons)).toHaveLength(1)
    expect(warned('Zibai E CA', 'Zibai', cons)).toHaveLength(1)
  })

  it.each([
    0, 6,
  ])('Cyno C%i: his Pactsworn string has 5 hits, his own 4', (cons) => {
    expect(warned('Cyno Q N4 CA', 'Cyno', cons)).toEqual([])
    expect(warned('Cyno Q N5 CA', 'Cyno', cons)).toHaveLength(1)
    expect(warned('Cyno Q N5 N1 CA', 'Cyno', cons)).toEqual([])
    expect(warned('Cyno N3 CA', 'Cyno', cons)).toEqual([])
    expect(warned('Cyno N4 CA', 'Cyno', cons)).toHaveLength(1)
    expect(warned('Cyno N5 CA', 'Cyno', cons)).toEqual([])
  })

  it('Durin: his tap after his Skill is an attack of its own', () => {
    expect(warned('Durin E N1 CA', 'Durin')).toHaveLength(1)
    expect(warned('Durin E N1 N1 CA', 'Durin')).toEqual([])
    expect(warned('Durin E N2 CA', 'Durin')).toEqual([])
    expect(warned('Durin Q N1 CA', 'Durin')).toEqual([])
  })

  it('Kachina: none while she rides her drill, whatever is before it', () => {
    for (const text of [
      'Kachina hE N1 CA',
      'Kachina hE CA',
      'Kachina E E CA',
    ]) {
      const sim = placed(text, ['Kachina'])
      expect(sim.warnings).toEqual([
        expect.stringContaining('no Charged Attack while she rides'),
      ])
      expect(sim.unledCharges).toBeUndefined()
    }
    expect(warned('Kachina hE N1 E N1 CA', 'Kachina')).toEqual([])
  })

  it('Xiangling’s and Vesna’s are left out: neither hits nor takes time', () => {
    for (const key of ['Xiangling', 'Vesna'] as const) {
      const sim = play(`${key} CA N1`, [key])
      expect(sim.warnings).toEqual([`${key}: ${NEEDS} ("N1 CA")`])
      expect(sim.hits.some((h) => h.tag === 'charged')).toBe(false)
      expect(sim.actions.map((a) => [a.text, a.start])).toEqual([['N1', 0]])
      expect(warned(`${key} N1 W0.1 CA`, key)).toEqual([])
      expect(warned(`Bennett N1 -> ${key} CA`, key)).toHaveLength(1)
    }
  })

  it('Xiangling’s follows her string, not only the word before it', () => {
    const charged = (text: string) =>
      play(text, ['Xiangling', 'Bennett']).hits.filter(
        (h) => h.characterKey === 'Xiangling' && h.tag === 'charged'
      ).length
    expect(charged('Xiangling N1 W0.3 CA')).toBe(1)
    expect(charged('Xiangling N6 CA')).toBe(1)
    expect(charged('Xiangling N2 N3 CA')).toBe(0)
    expect(charged('Xiangling N1 -> Bennett N1 -> Xiangling CA')).toBe(0)
  })

  it('a kit’s own reason comes first: Clorinde has none in Night Vigil', () => {
    const sim = placed('Clorinde E CA', ['Clorinde'])
    expect(sim.warnings).toEqual([expect.stringContaining('Night Vigil')])
    expect(sim.unledCharges).toBeUndefined()
  })
})

describe('the Normal Attack it asks for, written where it is missing', () => {
  const K: CharacterKey[] = ['Keqing', 'Bennett', 'Kaeya']
  it.each([
    ['at the start of a step', 'Keqing CA', 'Keqing N1 CA'],
    ['each of several', 'Keqing E CA CA Q', 'Keqing E N1 CA N1 CA Q'],
    ['only the illegal one', 'Keqing 3[N1 CA] CA', 'Keqing 3[N1 CA] N1 CA'],
    ['inside a repeat', 'Keqing E 3[CA D]', 'Keqing E 3[N1 CA D]'],
    ['after a dash', 'Keqing N1 CA D CA', 'Keqing N1 CA D N1 CA'],
    ['after a string’s last hit', 'Keqing N5 CA', 'Keqing N5 N1 CA'],
    ['in one word', 'Keqing 2N1CDC', 'Keqing 2N1CDN1C'],
    [
      'with its options',
      'Keqing CA[movement=2] D',
      'Keqing N1 CA[movement=2] D',
    ],
    ['a fallback', 'Kaeya E E?/CA', 'Kaeya E E?/N1CA'],
    [
      'a fallback of several words',
      'Kaeya Q Q?/[CA D]',
      'Kaeya Q Q?/[N1 CA D]',
    ],
    ['a ternary', 'Kaeya E [E? : CA]', 'Kaeya E [E? : N1 CA]'],
    ['a Burst’s, in brackets', 'Kaeya Q (Q/CA)', 'Kaeya Q (Q/N1CA)'],
    ['a block', '{Keqing CA E? | Keqing Q}', '{Keqing N1 CA E? | Keqing Q}'],
    [
      'a block’s other part',
      'Kaeya E -> {Kaeya E? -> Bennett Q | Bennett E -> Keqing CA}',
      'Kaeya E -> {Kaeya E? -> Bennett Q | Bennett E -> Keqing N1 CA}',
    ],
    [
      'after a note, on another line',
      'Bennett E Q (first)\nKeqing (now) E CA\nBennett',
      'Bennett E Q (first)\nKeqing (now) E N1 CA\nBennett',
    ],
    [
      'the other member’s',
      'Keqing N1 CA -> Bennett CA -> Keqing N1 CA',
      'Keqing N1 CA -> Bennett N1 CA -> Keqing N1 CA',
    ],
    [
      'full-width characters',
      'Keqing ＣＡ，Bennett E',
      'Keqing N1 ＣＡ，Bennett E',
    ],
  ])('%s', (_, text, after) => {
    expect(fixed(text, K)).toBe(after)
  })

  it('in every copy of a rotation with a Burst every 2nd', () => {
    expect(
      fixed('Keqing Q CA -> Bennett E', K, { everyNth: { Keqing: 2 } })
    ).toBe('Keqing Q N1 CA -> Bennett E')
  })

  it('in the opener’s own text', () => {
    const sim = placed('Keqing N1 CA -> Bennett CA', K, {
      opener: 'Bennett E -> Keqing E CA',
    })
    const places = (opener: boolean) =>
      (sim.unledCharges ?? []).flatMap((c) =>
        !!c.opener === opener ? (c.at ?? []) : []
      )
    expect(leadCharges('Keqing N1 CA -> Bennett CA', places(false))).toBe(
      'Keqing N1 CA -> Bennett N1 CA'
    )
    expect(leadCharges('Bennett E -> Keqing E CA', places(true))).toBe(
      'Bennett E -> Keqing E N1 CA'
    )
  })

  it('after a special attack: a second one, and no third', () => {
    const step = (text: string) =>
      leadCharges(
        text,
        (placed(text, ['Durin']).unledCharges ?? []).flatMap((c) => c.at ?? [])
      )
    expect(step('Durin E CA')).toBe('Durin E N1 CA')
    expect(fixed('Durin E N1 CA', ['Durin'])).toBe('Durin E N1 N1 CA')
    for (const text of ['Durin E N1 N1 CA', 'Durin E N1N1CA'])
      expect(leadCharges(text, [text.indexOf('CA')])).toBe(text)
  })

  it('without a place when it is not asked for, and none for a rotation without one', () => {
    expect(play('Keqing CA', ['Keqing']).unledCharges).toEqual([
      { warning: `Keqing: ${NEEDS} ("N1 CA")`, rotation: 0 },
    ])
    expect(play('Keqing N1 CA', ['Keqing'])).not.toHaveProperty('unledCharges')
    expect(leadCharges('Keqing N1 CA', [])).toBe('Keqing N1 CA')
  })
})

describe('the warnings and their places, cut and merged alike', () => {
  it('to the rotations kept', () => {
    const whole = placed('Keqing E CA', ['Keqing'], {
      repeats: 4,
      keep: 'play',
    })
    expect(whole.warnings).toHaveLength(4)
    expect(whole.unledCharges).toHaveLength(4)
    const kept = keptRotations(whole, 2)
    expect(kept.warnings).toHaveLength(2)
    expect(kept.unledCharges?.map((c) => c.rotation)).toEqual([2, 3])
  })

  it('over a play’s samples', () => {
    const text = 'Keqing [E? : N1] CA -> Bennett E'
    const sim = placed(text, ['Keqing', 'Bennett'], {
      repeats: 4,
      keep: 'last2',
    })
    expect(sim.unledCharges?.every((c) => c.at === text.indexOf('CA'))).toBe(
      true
    )
  })
})
