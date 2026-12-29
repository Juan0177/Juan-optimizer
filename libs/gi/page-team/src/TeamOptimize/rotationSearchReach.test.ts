import type { ErPrice } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { searchReach } from './rotationSearchReach'

const names = (['Furina', 'KaedeharaKazuha', 'Neuvillette'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const reachOf = (mayEase = true) => searchReach(names, mayEase)
type Reach = ReturnType<typeof reachOf>

/** The most a rotation may need of Furina (%) */
const mostOf = (reach: Reach) => {
  const isIn = (tenths: number) =>
    !reach.outOfReach({ er: { Furina: tenths / 10 } }).length
  let most = 0
  while (most < 4000 && isIn(most + 1)) most++
  return most / 10
}
const missed = (reach: Reach, needs: number, reached: number) =>
  reach.missed({ Furina: { needs, reached } })

describe('the Energy Recharge a team’s builds can have', () => {
  it('nothing is out of reach until builds fell short of it', () => {
    const reach = reachOf()
    reach.reached({ Furina: 180 })
    expect(reach.outOfReach({ er: { Furina: 300 } })).toEqual([])
    expect(reach.misses).toBe(0)
    missed(reach, 250, 200)
    expect(reach.misses).toBe(1)
    // (…and then for that member only)
    expect(reach.outOfReach({ er: { Furina: 300, Neuvillette: 300 } })).toEqual(
      ['Furina']
    )
    expect(reach.outOfReach({ er: {} })).toEqual([])
  })

  it('what needs about as much is out of reach too', () => {
    const reach = reachOf()
    missed(reach, 250, 200)
    expect(mostOf(reach)).toBe(225)
    // (builds that came nearer than that)
    const near = reachOf()
    missed(near, 250, 240)
    expect(mostOf(near)).toBe(240)
  })

  it('each miss can only lower it', () => {
    const reach = reachOf()
    missed(reach, 250, 200)
    missed(reach, 220, 200)
    expect(mostOf(reach)).toBe(200)
    missed(reach, 250, 240)
    expect(mostOf(reach)).toBe(200)
    expect(reach.misses).toBe(3)
  })

  it('what builds had is in reach, whatever fell short before or after', () => {
    const before = reachOf()
    before.reached({ Furina: 235 })
    missed(before, 250, 200)
    expect(mostOf(before)).toBe(235)
    const after = reachOf()
    missed(after, 250, 200)
    after.reached({ Furina: 235 })
    after.reached({ Furina: 190 })
    expect(mostOf(after)).toBe(235)
  })

  it('those who had it but missed another stat for it: a lower need', () => {
    const reach = reachOf()
    missed(reach, 200, 200)
    expect(mostOf(reach)).toBe(180)
  })

  it('to a tenth of a %, as builds are found for it', () => {
    const had = reachOf()
    missed(had, 250, 100)
    had.reached({ Furina: 230.7 })
    expect(mostOf(had)).toBe(230.7)
    // (the one just missed is out of reach, even by a fraction)
    const short = reachOf()
    short.reached({ Furina: 160.7 })
    missed(short, 160.8, 160.7)
    expect(mostOf(short)).toBe(160.7)
  })

  it('a member on a build of their own has no more than that', () => {
    const reach = reachOf()
    reach.reached({ Furina: 170.6 })
    reach.missed({ Furina: { needs: 400, reached: 170.6, isFixed: true } })
    expect(mostOf(reach)).toBe(170.6)
  })

  it('what everyone has is always in reach', () => {
    const reach = reachOf()
    missed(reach, 104, 104)
    expect(mostOf(reach)).toBe(100)
  })

  it('Energy Recharge is priced up to what is in reach', () => {
    const price: ErPrice = { roll: 0.01, er: 5, floor: 100, cap: 260 }
    const prices: Partial<Record<CharacterKey, ErPrice>> = {
      Furina: price,
      KaedeharaKazuha: { ...price, cap: 150 },
      Neuvillette: price,
    }
    const reach = reachOf()
    expect(reach.priced(prices)).toEqual(prices)
    reach.missed({
      Furina: { needs: 250, reached: 200 },
      KaedeharaKazuha: { needs: 250, reached: 200 },
    })
    expect(reach.priced(prices)).toEqual({
      Furina: { ...price, cap: 225 },
      KaedeharaKazuha: { ...price, cap: 150 },
      Neuvillette: price,
    })
  })
})

describe('a rotation with fewer Bursts of members short of Energy', () => {
  const text =
    'Furina E Q -> KaedeharaKazuha E P -> Neuvillette Q E CA CA -> Furina'
  const eased = (from: string, members: CharacterKey[]) =>
    reachOf().eased(from, members)

  it('one used every time is used when ready, then left out', () => {
    const ready = eased(text, ['Furina'])!
    expect(ready).toBe(text.replace('Furina E Q', 'Furina E Q?'))
    const without = eased(ready, ['Furina'])!
    expect(without).toBe(text.replace('Furina E Q', 'Furina E'))
    expect(eased(without, ['Furina'])).toBeUndefined()
  })

  it('of those members only', () => {
    expect(eased(text, ['Furina', 'Neuvillette'])).toBe(
      text
        .replace('E Q ->', 'E Q? ->')
        .replace('Neuvillette Q', 'Neuvillette Q?')
    )
    expect(eased(text, ['KaedeharaKazuha'])).toBeUndefined()
    expect(eased(text, [])).toBeUndefined()
  })

  it('none where the number of Bursts stays', () => {
    expect(reachOf(false).eased(text, ['Furina'])).toBeUndefined()
  })
})
