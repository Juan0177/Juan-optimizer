import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { HitElement } from '../../types'
import { type InfusionSource, weaponElement } from '../../weaponInfusion'
import { hitsOf, play } from '../kit'

type Attack = 'normal' | 'skill.phigh'

/** The elements of a member's own attacks of one kind, in order */
const elements = (
  text: string,
  members: CharacterKey[],
  cons: Partial<Record<CharacterKey, number>>,
  who: CharacterKey,
  attack: Attack = 'normal'
) =>
  hitsOf(play(text, members, { cons }), who)
    .filter((h) => h.path.join('.').startsWith(attack))
    .map((h) => h.element)

/** The party's infusions, each up before the wearer's turn */
const PARTY = {
  none: { text: '', members: [], cons: {} },
  pyro: { text: 'Bennett Q -> ', members: ['Bennett'], cons: { Bennett: 6 } },
  cryo: { text: 'Chongyun E -> ', members: ['Chongyun'], cons: {} },
  hydro: { text: 'Candace Q -> ', members: ['Candace'], cons: {} },
  cryoPyro: {
    text: 'Chongyun E -> Bennett Q -> ',
    members: ['Chongyun', 'Bennett'],
    cons: { Bennett: 6 },
  },
} as const satisfies Record<
  string,
  {
    text: string
    members: readonly CharacterKey[]
    cons: Partial<Record<CharacterKey, number>>
  }
>
type Party = keyof typeof PARTY

const withParty = (
  party: Party,
  who: CharacterKey,
  turn: string,
  cons = 0,
  attack: Attack = 'normal'
) => {
  const p = PARTY[party]
  return elements(
    `${p.text}${who} ${turn}`,
    [...p.members, who],
    { ...p.cons, [who]: cons },
    who,
    attack
  )
}

describe('weapon infusions', () => {
  it.each<
    [string, [HitElement, InfusionSource][], HitElement | undefined, string]
  >([
    ['nothing', [], undefined, 'none'],
    ['one of the party', [['hydro', 'party']], undefined, 'hydro'],
    ['the own one', [['electro', 'self']], undefined, 'electro'],
    [
      'the party over the own one',
      [
        ['electro', 'self'],
        ['cryo', 'party'],
      ],
      undefined,
      'cryo',
    ],
    [
      'Pyro melts Cryo away',
      [
        ['cryo', 'party'],
        ['pyro', 'party'],
      ],
      undefined,
      'pyro',
    ],
    [
      'Hydro overtakes Pyro',
      [
        ['hydro', 'party'],
        ['pyro', 'party'],
      ],
      undefined,
      'hydro',
    ],
    [
      'Hydro on Cryo freezes the weapon, which deals Cryo',
      [
        ['hydro', 'party'],
        ['cryo', 'party'],
      ],
      undefined,
      'cryo',
    ],
    [
      'Hydro on the own Cryo likewise',
      [
        ['cryo', 'self'],
        ['hydro', 'party'],
      ],
      undefined,
      'cryo',
    ],
    [
      'a conversion can’t be replaced',
      [
        ['geo', 'fixed'],
        ['pyro', 'party'],
        ['cryo', 'self'],
      ],
      undefined,
      'geo',
    ],
    ['the hit’s own', [], 'hydro', 'hydro'],
    ['the party over the hit’s own', [['pyro', 'party']], 'hydro', 'pyro'],
  ])('%s', (_, infusions, own, expected) => {
    expect(
      weaponElement(
        infusions.map(([element, source]) => ({ element, source })),
        own
      ) ?? 'none'
    ).toBe(expected)
  })

  it.each<[CharacterKey, string, number, Attack, Record<Party, string>]>([
    [
      'Keqing',
      'E E N1',
      0,
      'normal',
      {
        none: 'electro',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'hydro',
        cryoPyro: 'pyro',
      },
    ],
    [
      'KamisatoAyaka',
      'D N1',
      0,
      'normal',
      {
        none: 'cryo',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'cryo',
        cryoPyro: 'pyro',
      },
    ],
    [
      'KaedeharaKazuha',
      'E P N1',
      6,
      'normal',
      {
        none: 'anemo',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'hydro',
        cryoPyro: 'pyro',
      },
    ],
    [
      'KaedeharaKazuha',
      'E P N1',
      6,
      'skill.phigh',
      {
        none: 'anemo',
        pyro: 'anemo',
        cryo: 'anemo',
        hydro: 'anemo',
        cryoPyro: 'anemo',
      },
    ],
    [
      'Lynette',
      'E N1',
      6,
      'normal',
      {
        none: 'anemo',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'hydro',
        cryoPyro: 'pyro',
      },
    ],
    [
      'Dori',
      'E N1',
      6,
      'normal',
      {
        none: 'electro',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'hydro',
        cryoPyro: 'pyro',
      },
    ],
    [
      'Noelle',
      'Q N1',
      0,
      'normal',
      { none: 'geo', pyro: 'geo', cryo: 'geo', hydro: 'geo', cryoPyro: 'geo' },
    ],
    [
      'Navia',
      'E N1',
      0,
      'normal',
      { none: 'geo', pyro: 'geo', cryo: 'geo', hydro: 'geo', cryoPyro: 'geo' },
    ],
    [
      'HuTao',
      'E N1',
      0,
      'normal',
      {
        none: 'pyro',
        pyro: 'pyro',
        cryo: 'pyro',
        hydro: 'pyro',
        cryoPyro: 'pyro',
      },
    ],
    [
      'Kaveh',
      'Q N1',
      0,
      'normal',
      {
        none: 'dendro',
        pyro: 'dendro',
        cryo: 'dendro',
        hydro: 'dendro',
        cryoPyro: 'dendro',
      },
    ],
    [
      'Beidou',
      'N3',
      0,
      'normal',
      {
        none: 'physical',
        pyro: 'pyro',
        cryo: 'cryo',
        hydro: 'hydro',
        cryoPyro: 'pyro',
      },
    ],
  ])('%s %s (C%i, %s)', (who, turn, cons, attack, expected) => {
    const found = Object.fromEntries(
      Object.keys(PARTY).map((party) => [
        party,
        // (the last hit: the party's fields take a moment to reach who swaps in)
        withParty(party as Party, who, turn, cons, attack).pop(),
      ])
    )
    expect(found).toEqual(expected)
  })

  it('a hit pause makes an infusion last as much longer', () => {
    const text = 'Chongyun E -> Beidou N5 N5 N5 N5'
    const sim = play(text, ['Chongyun', 'Beidou'])
    const all = hitsOf(sim, 'Beidou').filter((h) => h.path[0] === 'normal')
    const cryo = all.filter((h) => h.element === 'cryo')
    expect(cryo.length).toBeGreaterThan(5)
    expect(cryo.length).toBeLessThan(all.length)
    // (the field's own end, in world time)
    expect(cryo[cryo.length - 1].t).toBeGreaterThan(cryo[0].t + 300)
  })
})

describe('conversions are read as the hit lands', () => {
  /** The element of the last Normal Attack, pressed `wait` frames after the state's start */
  const last = (
    member: CharacterKey,
    start: string,
    wait: number,
    cons: number
  ) => {
    const all = elements(
      `${member} ${start} W${wait}f N1`,
      [member],
      { [member]: cons },
      member
    )
    return all[all.length - 1]
  }

  it.each<[CharacterKey, string, number, string]>([
    ['Xiao', 'Q', 0, 'anemo'],
    ['Kaveh', 'Q', 0, 'dendro'],
    ['AratakiItto', 'Q', 0, 'geo'],
    ['TravelerPyro', 'E', 6, 'pyro'],
  ])('%s: a press in the state whose hit comes after it is Physical', (member, start, cons, element) => {
    // the first press whose hit is no longer converted
    let lo = 1
    let hi = 1500
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (last(member, start, mid, cons) === element) lo = mid
      else hi = mid
    }
    expect(last(member, start, lo, cons)).toBe(element)
    expect(last(member, start, hi, cons)).toBe('physical')
    const sim = play(`${member} ${start} W${hi}f N1`, [member], {
      cons: { [member]: cons },
    })
    const hit = hitsOf(sim, member).filter((h) => h.path[0] === 'normal')[0]
    const press = sim.actions.filter((a) => a.text === 'N1')[0]
    expect(hit.t).toBeGreaterThan(press.start)
  })

  it("Yoimiya's arrows keep Niwabi from their release, and say so to the sheet", () => {
    const state = (wait: number) => {
      const sim = play(`Yoimiya E W${wait}f N1 W60f`, ['Yoimiya'])
      return hitsOf(sim, 'Yoimiya', 'normal.0').map((h) => [
        h.element,
        h.states?.find((s) => s.path.join('.') === 'Yoimiya.skill')?.value,
      ])
    }
    for (const wait of [1, 300, 540, 560, 570, 575, 580, 590, 600, 640])
      for (const [element, value] of state(wait))
        expect(value, `W${wait}`).toBe(element === 'pyro' ? 'skill' : '')
    expect(state(1)[0][0]).toBe('pyro')
    expect(state(640)[0][0]).toBe('physical')
  })
})
